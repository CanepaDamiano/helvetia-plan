import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { generateCalendarICS } from './ics.mjs';
import { createGoogleCalendarManager } from './googleCalendar.mjs';

const VERSION = '1.0.0';
const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB
const VALID_CALENDAR_FEEDS = new Set(['all', 'classes', 'tasks']);

function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  try {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIndex = line.indexOf('=');
      if (eqIndex <= 0) continue;
      const key = line.slice(0, eqIndex).trim();
      let value = line.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  } catch (err) {
    console.warn('Warning: could not read .env file:', err.message);
  }
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function isTokenValid(provided, expected) {
  if (!expected || !provided) return false;
  return crypto.timingSafeEqual(sha256(provided), sha256(expected));
}

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendHtml(res, statusCode, html) {
  const body = Buffer.from(html, 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function renderOAuthPage(title, message, isError = false) {
  const accent = isError ? '#D52B1E' : '#16a34a';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} — HelvetiaPlan</title>
  <style>
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#0B0B0D; color:#F4F4F5; display:grid; place-items:center; min-height:100vh; padding:24px; }
    .card { max-width:420px; width:100%; background:#131316; border:1px solid #27272A; border-radius:10px; padding:28px; text-align:center; }
    .dot { width:10px; height:10px; border-radius:999px; background:${accent}; display:inline-block; margin-bottom:14px; }
    h1 { margin:0 0 8px; font-size:18px; font-weight:600; }
    p { margin:0; font-size:13px; color:#A1A1AA; line-height:1.5; }
  </style>
</head>
<body>
  <div class="card">
    <span class="dot"></span>
    <h1>${title}</h1>
    <p>${message}</p>
  </div>
</body>
</html>`;
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw) {
          resolve({});
          return;
        }
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', reject);
  });
}

function readStoredState(stateFile) {
  if (!fs.existsSync(stateFile)) {
    return {
      revision: 0,
      updatedAt: null,
      deviceId: null,
      state: null,
    };
  }
  const raw = fs.readFileSync(stateFile, 'utf8');
  const parsed = JSON.parse(raw);
  return {
    revision: typeof parsed.revision === 'number' ? parsed.revision : 0,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : null,
    state: parsed.state ?? null,
  };
}

function writeAtomicJson(targetPath, data) {
  const tmpPath = `${targetPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

function saveBackupSnapshot(backupsDir, record, maxBackups) {
  if (maxBackups <= 0) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `state-rev-${String(record.revision).padStart(6, '0')}-${stamp}.json`;
  const backupPath = path.join(backupsDir, filename);
  writeAtomicJson(backupPath, record);

  const entries = fs
    .readdirSync(backupsDir)
    .filter((f) => f.endsWith('.json'))
    .map((name) => {
      const full = path.join(backupsDir, name);
      const stat = fs.statSync(full);
      return { name, full, mtimeMs: stat.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const stale of entries.slice(maxBackups)) {
    try {
      fs.unlinkSync(stale.full);
    } catch {
      // Ignore cleanup failures
    }
  }
}

export function deriveCalendarToken(syncToken) {
  return crypto
    .createHmac('sha256', String(syncToken).trim())
    .update('helvetia-calendar-feed-v1')
    .digest('hex')
    .slice(0, 40);
}

export function createSyncServer({
  dataDir,
  token,
  calendarToken,
  maxBackups = 30,
  googleClientId = '',
  googleClientSecret = '',
  publicBaseUrl = '',
  timeZone = 'Europe/Zurich',
}) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    throw new Error('SYNC_TOKEN must be set to a non-empty secret string.');
  }

  const effectiveCalendarToken =
    typeof calendarToken === 'string' && calendarToken.trim()
      ? calendarToken.trim()
      : deriveCalendarToken(token);

  const resolvedDataDir = path.resolve(dataDir);
  const backupsDir = path.join(resolvedDataDir, 'backups');
  const stateFile = path.join(resolvedDataDir, 'state.json');

  const googleCal = createGoogleCalendarManager({
    dataDir: resolvedDataDir,
    clientId: googleClientId,
    clientSecret: googleClientSecret,
    publicBaseUrl,
    timeZone,
  });

  fs.mkdirSync(backupsDir, { recursive: true });

  const server = http.createServer(async (req, res) => {
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    let pathname = '/';
    let searchParams = new URLSearchParams();
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      pathname = url.pathname.replace(/\/+$/, '') || '/';
      searchParams = url.searchParams;
    } catch {
      sendJson(res, 400, { error: 'Invalid request URL' });
      return;
    }

    // Public OAuth callback for Google Calendar API
    if (req.method === 'GET' && pathname === '/api/google/callback') {
      const oauthError = searchParams.get('error');
      if (oauthError) {
        sendHtml(
          res,
          400,
          renderOAuthPage(
            'Authorization Cancelled',
            `Google returned an error: ${oauthError}. You can close this tab and try again in HelvetiaPlan.`,
            true,
          ),
        );
        return;
      }
      const code = searchParams.get('code') || '';
      const oauthState = searchParams.get('state') || '';
      try {
        const current = readStoredState(stateFile);
        await googleCal.handleCallback(code, oauthState, current.state);
        sendHtml(
          res,
          200,
          renderOAuthPage(
            'Google Calendar Connected',
            'Your HelvetiaPlan calendar is now synced in real time. You can close this tab and return to HelvetiaPlan.',
            false,
          ),
        );
      } catch (err) {
        const statusCode = err?.statusCode || 500;
        const msg = err instanceof Error ? err.message : 'Failed to connect Google Calendar.';
        sendHtml(res, statusCode, renderOAuthPage('Connection Failed', msg, true));
      }
      return;
    }

    // Public health check
    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'helvetia-sync',
        version: VERSION,
        time: new Date().toISOString(),
      });
      return;
    }

    // Read-only subscribable iCalendar (.ics) feeds authenticated by separate calendarToken
    const calMatch = /^\/api\/calendar\/([^/]+)\/([^/]+)\.ics$/.exec(pathname);
    if (req.method === 'GET' && calMatch) {
      const providedCalToken = decodeURIComponent(calMatch[1]);
      const feedName = decodeURIComponent(calMatch[2]);
      if (!isTokenValid(providedCalToken, effectiveCalendarToken)) {
        sendJson(res, 401, { error: 'Unauthorized: invalid calendar feed token.' });
        return;
      }
      if (!VALID_CALENDAR_FEEDS.has(feedName)) {
        sendJson(res, 404, { error: 'Calendar feed not found.' });
        return;
      }
      try {
        const current = readStoredState(stateFile);
        const ics = generateCalendarICS(current.state, feedName);
        setCorsHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': `inline; filename="helvetiaplan-${feedName}.ics"`,
          'Content-Length': Buffer.byteLength(ics, 'utf8'),
          'Cache-Control': 'no-cache',
        });
        res.end(ics);
      } catch (err) {
        console.error('Failed to generate calendar feed:', err);
        sendJson(res, 500, { error: 'Failed to generate calendar feed.' });
      }
      return;
    }

    // Protected endpoints require valid Bearer token
    const providedToken = extractBearerToken(req);
    if (!isTokenValid(providedToken, token.trim())) {
      sendJson(res, 401, { error: 'Unauthorized: missing or invalid Bearer token.' });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/calendar/feeds') {
      sendJson(res, 200, {
        calendarToken: effectiveCalendarToken,
        feeds: {
          all: `/api/calendar/${effectiveCalendarToken}/all.ics`,
          classes: `/api/calendar/${effectiveCalendarToken}/classes.ics`,
          tasks: `/api/calendar/${effectiveCalendarToken}/tasks.ics`,
        },
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/google/status') {
      sendJson(res, 200, googleCal.getStatus());
      return;
    }

    if (req.method === 'POST' && pathname === '/api/google/auth-url') {
      if (!googleCal.isConfigured()) {
        sendJson(res, 400, {
          error:
            'Google Calendar OAuth credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, PUBLIC_BASE_URL) are not configured on the server.',
        });
        return;
      }
      sendJson(res, 200, { authUrl: googleCal.createAuthUrl() });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/google/sync') {
      try {
        const current = readStoredState(stateFile);
        const status = await googleCal.syncState(current.state);
        sendJson(res, 200, { ok: !status.lastError, ...status });
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Failed to sync Google Calendar.',
        });
      }
      return;
    }

    if (req.method === 'PUT' && pathname === '/api/google/preferences') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || 'Invalid body' });
        return;
      }
      try {
        const current = readStoredState(stateFile);
        const status = await googleCal.updatePreferences(body, current.state);
        sendJson(res, 200, { ok: !status.lastError, ...status });
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Failed to update calendar preferences.',
        });
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/google/disconnect') {
      try {
        const { calendarDeleted, status } = await googleCal.disconnect();
        sendJson(res, 200, { ok: true, calendarDeleted, ...status });
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Failed to disconnect Google Calendar.',
        });
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/sync') {
      try {
        const current = readStoredState(stateFile);
        sendJson(res, 200, current);
      } catch (err) {
        console.error('Failed to read sync state:', err);
        sendJson(res, 500, { error: 'Failed to read stored state.' });
      }
      return;
    }

    if (req.method === 'PUT' && pathname === '/api/sync') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || 'Invalid body' });
        return;
      }

      const { baseRevision, deviceId, force, state } = body ?? {};
      if (
        !state ||
        typeof state !== 'object' ||
        Array.isArray(state) ||
        !Array.isArray(state.semesters)
      ) {
        sendJson(res, 400, {
          error: 'Invalid payload: state must be an object containing a semesters array.',
        });
        return;
      }

      try {
        const current = readStoredState(stateFile);
        const numericBase = typeof baseRevision === 'number' ? baseRevision : 0;

        if (!force && current.revision > 0 && numericBase !== current.revision) {
          sendJson(res, 409, {
            error: 'conflict',
            serverRevision: current.revision,
            serverUpdatedAt: current.updatedAt,
            serverDeviceId: current.deviceId,
            serverState: current.state,
          });
          return;
        }

        const nextRecord = {
          revision: current.revision + 1,
          updatedAt: new Date().toISOString(),
          deviceId: typeof deviceId === 'string' && deviceId.trim() ? deviceId.trim() : null,
          state,
        };

        writeAtomicJson(stateFile, nextRecord);
        saveBackupSnapshot(backupsDir, nextRecord, maxBackups);

        if (googleCal.getStatus().connected) {
          void googleCal.syncState(nextRecord.state);
        }

        sendJson(res, 200, {
          ok: true,
          revision: nextRecord.revision,
          updatedAt: nextRecord.updatedAt,
        });
      } catch (err) {
        console.error('Failed to write sync state:', err);
        sendJson(res, 500, { error: 'Failed to persist sync state.' });
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/backups') {
      try {
        const backups = fs
          .readdirSync(backupsDir)
          .filter((f) => f.endsWith('.json'))
          .map((filename) => {
            const stat = fs.statSync(path.join(backupsDir, filename));
            return {
              filename,
              sizeBytes: stat.size,
              createdAt: stat.mtime.toISOString(),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        sendJson(res, 200, { backups });
      } catch (err) {
        console.error('Failed to list backups:', err);
        sendJson(res, 500, { error: 'Failed to list backup snapshots.' });
      }
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  });

  return server;
}

// Start automatically when executed directly
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  loadDotEnv(path.resolve(process.cwd(), '.env'));

  const port = Number.parseInt(process.env.PORT || '8787', 10);
  const dataDir = process.env.DATA_DIR || './data';
  const token = process.env.SYNC_TOKEN || '';
  const maxBackups = Number.parseInt(process.env.MAX_BACKUPS || '30', 10);

  if (!token.trim()) {
    console.error('Error: SYNC_TOKEN environment variable is required.');
    console.error('Create a .env file from .env.example or pass SYNC_TOKEN=your-secret.');
    process.exit(1);
  }

  const server = createSyncServer({
    dataDir,
    token,
    calendarToken: process.env.CALENDAR_TOKEN || '',
    maxBackups: Number.isFinite(maxBackups) && maxBackups >= 0 ? maxBackups : 30,
    googleClientId: process.env.GOOGLE_CLIENT_ID || '',
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    publicBaseUrl: process.env.PUBLIC_BASE_URL || '',
    timeZone: process.env.TIMEZONE || 'Europe/Zurich',
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`HelvetiaPlan Sync Server v${VERSION} listening on http://0.0.0.0:${port}`);
    console.log(`Data directory: ${path.resolve(dataDir)} (max backups: ${maxBackups})`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
