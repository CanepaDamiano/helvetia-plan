import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
const STATE_TTL_MS = 10 * 60 * 1000;
const CALENDAR_SUMMARY = 'HelvetiaPlan';

export const DEFAULT_GOOGLE_PREFERENCES = {
  includeClasses: true,
  includeExams: true,
  includeHomework: true,
  includeProjects: true,
  includeReadings: true,
  includeEvents: true,
  includeHolidays: true,
  includeCompleted: false,
};

function normalizePreferences(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    includeClasses:
      typeof src.includeClasses === 'boolean'
        ? src.includeClasses
        : DEFAULT_GOOGLE_PREFERENCES.includeClasses,
    includeExams:
      typeof src.includeExams === 'boolean'
        ? src.includeExams
        : DEFAULT_GOOGLE_PREFERENCES.includeExams,
    includeHomework:
      typeof src.includeHomework === 'boolean'
        ? src.includeHomework
        : DEFAULT_GOOGLE_PREFERENCES.includeHomework,
    includeProjects:
      typeof src.includeProjects === 'boolean'
        ? src.includeProjects
        : DEFAULT_GOOGLE_PREFERENCES.includeProjects,
    includeReadings:
      typeof src.includeReadings === 'boolean'
        ? src.includeReadings
        : DEFAULT_GOOGLE_PREFERENCES.includeReadings,
    includeEvents:
      typeof src.includeEvents === 'boolean'
        ? src.includeEvents
        : DEFAULT_GOOGLE_PREFERENCES.includeEvents,
    includeHolidays:
      typeof src.includeHolidays === 'boolean'
        ? src.includeHolidays
        : DEFAULT_GOOGLE_PREFERENCES.includeHolidays,
    includeCompleted:
      typeof src.includeCompleted === 'boolean'
        ? src.includeCompleted
        : DEFAULT_GOOGLE_PREFERENCES.includeCompleted,
  };
}

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

function parseISODate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateOnly(date) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function formatDateCompact(date) {
  return `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}`;
}

function formatLocalDateTime(date, timeStr) {
  const match = typeof timeStr === 'string' ? /^(\d{1,2}):(\d{2})/.exec(timeStr.trim()) : null;
  const h = match ? Number(match[1]) : 0;
  const m = match ? Number(match[2]) : 0;
  return `${formatDateOnly(date)}T${pad2(h)}:${pad2(m)}:00`;
}

function parseValidTime(timeStr) {
  if (typeof timeStr !== 'string') return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return { h, m };
}

function computeTaskEnd(due, startParts, dueEndTime, estimatedMinutes) {
  const endParts = parseValidTime(dueEndTime);
  if (endParts && endParts.h * 60 + endParts.m > startParts.h * 60 + startParts.m) {
    return { endDate: due, endTime: `${pad2(endParts.h)}:${pad2(endParts.m)}` };
  }
  const durationMin =
    typeof estimatedMinutes === 'number' &&
    Number.isFinite(estimatedMinutes) &&
    estimatedMinutes >= 15 &&
    estimatedMinutes <= 720
      ? Math.round(estimatedMinutes)
      : 60;
  const totalMin = startParts.h * 60 + startParts.m + durationMin;
  const extraDays = Math.floor(totalMin / 1440);
  const remMin = totalMin % 1440;
  const endDate = extraDays > 0 ? addDaysUTC(due, extraDays) : due;
  const endTime = `${pad2(Math.floor(remMin / 60))}:${pad2(remMin % 60)}`;
  return { endDate, endTime };
}

function addDaysUTC(date, days) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function firstOccurrenceOnOrAfter(startDate, dayOfWeek) {
  const jsDay = startDate.getUTCDay();
  const normalizedCurrent = jsDay === 0 ? 7 : jsDay;
  const delta = (dayOfWeek - normalizedCurrent + 7) % 7;
  return addDaysUTC(startDate, delta);
}

function taskTypeLabel(type) {
  switch (type) {
    case 'exam':
      return 'Exam';
    case 'project':
      return 'Project';
    case 'reading':
      return 'Reading';
    case 'event':
      return 'Event';
    case 'holiday':
      return 'Holiday';
    default:
      return 'Homework';
  }
}

function hashEventPayload(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24);
}

function shouldIncludeTask(task, preferences) {
  if (!preferences.includeCompleted && task.status === 'done') return false;
  switch (task.type) {
    case 'exam':
      return preferences.includeExams;
    case 'project':
      return preferences.includeProjects;
    case 'reading':
      return preferences.includeReadings;
    case 'event':
      return preferences.includeEvents;
    case 'holiday':
      return preferences.includeHolidays;
    case 'homework':
    default:
      return preferences.includeHomework;
  }
}

function buildDesiredEvents(appState, timeZone, rawPreferences) {
  const preferences = normalizePreferences(rawPreferences);
  const events = new Map();
  if (!appState || typeof appState !== 'object') return events;

  const semesters = Array.isArray(appState.semesters) ? appState.semesters : [];
  const activeSemester =
    semesters.find((s) => s.id === appState.activeSemesterId) || semesters[0] || null;
  if (!activeSemester) return events;

  const subjects = Array.isArray(appState.subjects) ? appState.subjects : [];
  const subjectById = new Map();
  for (const s of subjects) {
    if (s && typeof s.id === 'string') subjectById.set(s.id, s);
  }

  const enableWeekAB = Boolean(appState.settings?.enableWeekAB);
  const startDate = parseISODate(activeSemester.startDate) || new Date();
  const endDate = parseISODate(activeSemester.endDate) || addDaysUTC(startDate, 120);
  const untilStr = `${formatDateCompact(endDate)}T235959Z`;

  if (preferences.includeClasses) {
    const scheduleSlots = Array.isArray(appState.scheduleSlots) ? appState.scheduleSlots : [];
    for (const slot of scheduleSlots) {
      if (!slot || slot.semesterId !== activeSemester.id || !slot.id) continue;
      const subject = subjectById.get(slot.subjectId);
      const firstDate = firstOccurrenceOnOrAfter(startDate, Number(slot.dayOfWeek) || 1);
      const effectiveWeekType =
        enableWeekAB && (slot.weekType === 'A' || slot.weekType === 'B') ? slot.weekType : 'both';
      const eventDate = effectiveWeekType === 'B' ? addDaysUTC(firstDate, 7) : firstDate;
      const interval = effectiveWeekType === 'both' ? 1 : 2;
      const weekSuffix = effectiveWeekType === 'both' ? '' : ` (Week ${effectiveWeekType})`;

      const descParts = [];
      if (subject?.shortCode) descParts.push(`Code: ${subject.shortCode}`);
      if (subject?.teacher) descParts.push(`Teacher: ${subject.teacher}`);
      descParts.push(
        effectiveWeekType === 'both' ? 'Schedule: Every week' : `Schedule: Week ${effectiveWeekType}`,
      );

      const payload = {
        summary: `${subject?.name || 'Class'}${weekSuffix}`,
        location: slot.room || subject?.room || undefined,
        description: descParts.join('\n'),
        start: {
          dateTime: formatLocalDateTime(eventDate, slot.startTime),
          timeZone,
        },
        end: {
          dateTime: formatLocalDateTime(eventDate, slot.endTime),
          timeZone,
        },
        recurrence: [`RRULE:FREQ=WEEKLY;INTERVAL=${interval};UNTIL=${untilStr}`],
      };

      events.set(`slot:${slot.id}`, {
        payload,
        hash: hashEventPayload(payload),
      });
    }
  }

  const tasks = Array.isArray(appState.tasks) ? appState.tasks : [];
  for (const task of tasks) {
    if (!task || task.semesterId !== activeSemester.id || !task.id) {
      continue;
    }
    if (!shouldIncludeTask(task, preferences)) {
      continue;
    }
    const due = parseISODate(task.dueDate);
    if (!due) continue;
    const parsedEnd = parseISODate(task.endDate);
    const hasMultiDayEnd = Boolean(parsedEnd && parsedEnd.getTime() > due.getTime());
    const lastDay = hasMultiDayEnd ? parsedEnd : due;
    const nextDay = addDaysUTC(lastDay, 1);
    const subject = task.subjectId ? subjectById.get(task.subjectId) : undefined;

    const descParts = [];
    descParts.push(`Type: ${taskTypeLabel(task.type)}`);
    if (task.status === 'done') descParts.push('Status: Done');
    if (subject) descParts.push(`Subject: ${subject.name}${subject.shortCode ? ` (${subject.shortCode})` : ''}`);
    if (task.priority) descParts.push(`Priority: ${task.priority}`);
    if (task.description) descParts.push(task.description);

    const startParts = parseValidTime(task.dueTime);
    const location = typeof task.room === 'string' && task.room.trim() ? task.room.trim() : undefined;
    let startField;
    let endField;
    if (startParts) {
      const startTimeStr = `${pad2(startParts.h)}:${pad2(startParts.m)}`;
      if (hasMultiDayEnd) {
        const endParts = parseValidTime(task.dueEndTime);
        const endTimeStr = endParts ? `${pad2(endParts.h)}:${pad2(endParts.m)}` : startTimeStr;
        startField = { dateTime: formatLocalDateTime(due, startTimeStr), timeZone };
        endField = { dateTime: formatLocalDateTime(lastDay, endTimeStr), timeZone };
      } else {
        const { endDate, endTime } = computeTaskEnd(due, startParts, task.dueEndTime, task.estimatedMinutes);
        startField = { dateTime: formatLocalDateTime(due, startTimeStr), timeZone };
        endField = { dateTime: formatLocalDateTime(endDate, endTime), timeZone };
      }
    } else {
      startField = { date: formatDateOnly(due) };
      endField = { date: formatDateOnly(nextDay) };
    }

    const payload = {
      summary: task.title || 'Task',
      location,
      description: descParts.join('\n'),
      start: startField,
      end: endField,
    };

    events.set(`task:${task.id}`, {
      payload,
      hash: hashEventPayload(payload),
    });
  }

  return events;
}

export function createGoogleCalendarManager({
  dataDir,
  clientId = '',
  clientSecret = '',
  publicBaseUrl = '',
  timeZone = 'Europe/Zurich',
}) {
  const storePath = path.join(path.resolve(dataDir), 'google-calendar.json');
  const trimmedClientId = String(clientId || '').trim();
  const trimmedClientSecret = String(clientSecret || '').trim();
  const trimmedBaseUrl = String(publicBaseUrl || '').trim().replace(/\/+$/, '');
  const pendingStates = new Map();

  let syncInFlight = false;
  let pendingSyncState = null;
  let hasPendingSync = false;

  const isConfigured = () => Boolean(trimmedClientId && trimmedClientSecret && trimmedBaseUrl);
  const getRedirectUri = () => (trimmedBaseUrl ? `${trimmedBaseUrl}/api/google/callback` : '');

  function readStore() {
    if (!fs.existsSync(storePath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  function writeStore(data) {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    const tmp = `${storePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, storePath);
  }

  function cleanupExpiredStates() {
    const now = Date.now();
    for (const [key, expiresAt] of pendingStates.entries()) {
      if (expiresAt <= now) pendingStates.delete(key);
    }
  }

  function getStatus() {
    const stored = readStore();
    return {
      configured: isConfigured(),
      connected: Boolean(stored?.refreshToken),
      calendarId: stored?.calendarId || null,
      calendarName: CALENDAR_SUMMARY,
      lastSyncedAt: stored?.lastSyncedAt || null,
      syncedEventCount: typeof stored?.syncedEventCount === 'number' ? stored.syncedEventCount : 0,
      lastError: stored?.lastError || null,
      redirectUri: getRedirectUri() || null,
      preferences: normalizePreferences(stored?.preferences),
    };
  }

  function createAuthUrl() {
    if (!isConfigured()) {
      throw new Error('Google Calendar OAuth credentials are not configured on the server.');
    }
    cleanupExpiredStates();
    const state = crypto.randomBytes(24).toString('hex');
    pendingStates.set(state, Date.now() + STATE_TTL_MS);

    const params = new URLSearchParams({
      client_id: trimmedClientId,
      redirect_uri: getRedirectUri(),
      response_type: 'code',
      scope: CALENDAR_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    return `${GOOGLE_AUTH_URL}?${params.toString()}`;
  }

  async function exchangeToken(params) {
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error_description || body.error || `Google token error (${res.status})`);
    }
    return body;
  }

  async function ensureAccessToken() {
    const stored = readStore();
    if (!stored?.refreshToken) {
      throw new Error('Google Calendar is not connected.');
    }
    if (stored.accessToken && typeof stored.expiresAt === 'number' && stored.expiresAt - Date.now() > 60_000) {
      return stored.accessToken;
    }

    const refreshed = await exchangeToken({
      client_id: trimmedClientId,
      client_secret: trimmedClientSecret,
      refresh_token: stored.refreshToken,
      grant_type: 'refresh_token',
    });

    const next = {
      ...stored,
      accessToken: refreshed.access_token,
      expiresAt: Date.now() + (Number(refreshed.expires_in) || 3600) * 1000,
    };
    writeStore(next);
    return next.accessToken;
  }

  async function gcalFetch(accessToken, apiPath, options = {}) {
    const res = await fetch(`${GOOGLE_CALENDAR_API}${apiPath}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    return res;
  }

  async function ensureCalendar(accessToken, stored) {
    if (stored.calendarId) {
      const checkRes = await gcalFetch(
        accessToken,
        `/calendars/${encodeURIComponent(stored.calendarId)}`,
      );
      if (checkRes.ok) {
        return stored.calendarId;
      }
      if (checkRes.status !== 404 && checkRes.status !== 410) {
        const errBody = await checkRes.json().catch(() => ({}));
        throw new Error(errBody.error?.message || `Failed to verify calendar (${checkRes.status})`);
      }
    }

    const createRes = await gcalFetch(accessToken, '/calendars', {
      method: 'POST',
      body: JSON.stringify({
        summary: CALENDAR_SUMMARY,
        description: 'Managed automatically by HelvetiaPlan.',
        timeZone,
      }),
    });
    const created = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !created.id) {
      throw new Error(created.error?.message || `Failed to create HelvetiaPlan calendar (${createRes.status})`);
    }
    return created.id;
  }

  async function runSingleSync(appState) {
    const stored = readStore();
    if (!stored?.refreshToken || !isConfigured()) return getStatus();

    try {
      const accessToken = await ensureAccessToken();
      const calendarId = await ensureCalendar(accessToken, stored);
      const calendarPath = `/calendars/${encodeURIComponent(calendarId)}/events`;

      const prevMap = stored.eventMap && typeof stored.eventMap === 'object' ? stored.eventMap : {};
      const desired = buildDesiredEvents(appState, timeZone, stored.preferences);
      const nextMap = {};

      // Create or update desired events
      for (const [localKey, entry] of desired.entries()) {
        const existing = prevMap[localKey];
        if (existing?.googleEventId && existing.hash === entry.hash) {
          nextMap[localKey] = existing;
          continue;
        }

        if (existing?.googleEventId) {
          const updateRes = await gcalFetch(
            accessToken,
            `${calendarPath}/${encodeURIComponent(existing.googleEventId)}`,
            { method: 'PUT', body: JSON.stringify(entry.payload) },
          );
          if (updateRes.ok) {
            const updated = await updateRes.json().catch(() => ({}));
            nextMap[localKey] = {
              googleEventId: updated.id || existing.googleEventId,
              hash: entry.hash,
            };
            continue;
          }
          if (updateRes.status !== 404 && updateRes.status !== 410) {
            const errBody = await updateRes.json().catch(() => ({}));
            throw new Error(errBody.error?.message || `Failed to update event (${updateRes.status})`);
          }
        }

        const insertRes = await gcalFetch(accessToken, calendarPath, {
          method: 'POST',
          body: JSON.stringify(entry.payload),
        });
        const inserted = await insertRes.json().catch(() => ({}));
        if (!insertRes.ok || !inserted.id) {
          throw new Error(inserted.error?.message || `Failed to create event (${insertRes.status})`);
        }
        nextMap[localKey] = {
          googleEventId: inserted.id,
          hash: entry.hash,
        };
      }

      // Delete removed or completed events
      for (const [localKey, existing] of Object.entries(prevMap)) {
        if (desired.has(localKey) || !existing?.googleEventId) continue;
        const delRes = await gcalFetch(
          accessToken,
          `${calendarPath}/${encodeURIComponent(existing.googleEventId)}`,
          { method: 'DELETE' },
        );
        if (!delRes.ok && delRes.status !== 404 && delRes.status !== 410) {
          const errBody = await delRes.json().catch(() => ({}));
          throw new Error(errBody.error?.message || `Failed to delete event (${delRes.status})`);
        }
      }

      const latestStored = readStore() || stored;
      writeStore({
        ...latestStored,
        calendarId,
        eventMap: nextMap,
        lastSyncedAt: new Date().toISOString(),
        syncedEventCount: Object.keys(nextMap).length,
        lastError: null,
      });
    } catch (err) {
      const latestStored = readStore() || stored;
      const message = err instanceof Error ? err.message : 'Google Calendar sync failed.';
      writeStore({
        ...latestStored,
        lastError: message,
      });
      console.error('Google Calendar sync error:', message);
    }

    return getStatus();
  }

  async function syncState(appState) {
    if (syncInFlight) {
      pendingSyncState = appState;
      hasPendingSync = true;
      return getStatus();
    }

    syncInFlight = true;
    try {
      let current = appState;
      await runSingleSync(current);
      while (hasPendingSync) {
        current = pendingSyncState;
        pendingSyncState = null;
        hasPendingSync = false;
        await runSingleSync(current);
      }
    } finally {
      syncInFlight = false;
    }

    return getStatus();
  }

  async function handleCallback(code, state, currentState) {
    if (!isConfigured()) {
      throw new Error('Google Calendar OAuth credentials are not configured on the server.');
    }
    cleanupExpiredStates();
    if (!state || !pendingStates.has(state)) {
      const err = new Error('Invalid or expired OAuth state. Please try connecting again.');
      err.statusCode = 400;
      throw err;
    }
    pendingStates.delete(state);

    if (!code) {
      const err = new Error('Missing authorization code from Google.');
      err.statusCode = 400;
      throw err;
    }

    const tokens = await exchangeToken({
      code,
      client_id: trimmedClientId,
      client_secret: trimmedClientSecret,
      redirect_uri: getRedirectUri(),
      grant_type: 'authorization_code',
    });

    const existing = readStore() || {};
    const refreshToken = tokens.refresh_token || existing.refreshToken;
    if (!refreshToken) {
      throw new Error('Google did not return a refresh token. Please disconnect and reconnect.');
    }

    writeStore({
      ...existing,
      accessToken: tokens.access_token,
      refreshToken,
      expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000,
      eventMap: existing.eventMap || {},
      lastError: null,
    });

    await syncState(currentState);
    return { ok: true, status: getStatus() };
  }

  async function updatePreferences(patch, currentState) {
    const existing = readStore() || {};
    const nextPreferences = normalizePreferences({
      ...normalizePreferences(existing.preferences),
      ...(patch && typeof patch === 'object' ? patch : {}),
    });
    writeStore({
      ...existing,
      preferences: nextPreferences,
    });
    if (existing.refreshToken && isConfigured()) {
      await syncState(currentState);
    }
    return getStatus();
  }

  async function disconnect() {
    const stored = readStore();
    let calendarDeleted = false;

    if (stored?.refreshToken && stored?.calendarId && isConfigured()) {
      try {
        const accessToken = await ensureAccessToken();
        const delRes = await gcalFetch(
          accessToken,
          `/calendars/${encodeURIComponent(stored.calendarId)}`,
          { method: 'DELETE' },
        );
        if (delRes.ok || delRes.status === 404 || delRes.status === 410) {
          calendarDeleted = true;
        } else {
          const errBody = await delRes.json().catch(() => ({}));
          console.error(
            'Failed to delete Google Calendar on disconnect:',
            errBody.error?.message || `HTTP ${delRes.status}`,
          );
        }
      } catch (err) {
        console.error(
          'Failed to delete Google Calendar on disconnect:',
          err instanceof Error ? err.message : err,
        );
      }
    }

    if (fs.existsSync(storePath)) {
      try {
        fs.unlinkSync(storePath);
      } catch {
        // Ignore cleanup errors
      }
    }

    return { calendarDeleted, status: getStatus() };
  }

  return {
    isConfigured,
    getRedirectUri,
    getStatus,
    createAuthUrl,
    handleCallback,
    syncState,
    updatePreferences,
    disconnect,
  };
}
