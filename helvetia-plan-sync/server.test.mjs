import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSyncServer } from './server.mjs';

const TEST_TOKEN = 'test-secret-token-helvetia-12345';

async function startTempServer() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'helvetia-sync-test-'));
  const server = createSyncServer({ dataDir, token: TEST_TOKEN, maxBackups: 5 });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const close = async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  };

  return { baseUrl, close, dataDir };
}

function sampleState(label = 'Autumn 2026') {
  return {
    version: 1,
    activeSemesterId: 'sem-1',
    semesters: [{ id: 'sem-1', name: label }],
    subjects: [],
    grades: [],
    scheduleSlots: [],
    tasks: [],
    studySessions: [],
    settings: { theme: 'system', enableWeekAB: false },
  };
}

test('health endpoint is public and returns service metadata', async () => {
  const { baseUrl, close } = await startTempServer();
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, 'helvetia-sync');
  } finally {
    await close();
  }
});

test('protected endpoints reject missing or invalid Bearer tokens', async () => {
  const { baseUrl, close } = await startTempServer();
  try {
    const missing = await fetch(`${baseUrl}/api/sync`);
    assert.equal(missing.status, 401);

    const wrong = await fetch(`${baseUrl}/api/sync`, {
      headers: { Authorization: 'Bearer wrong-token' },
    });
    assert.equal(wrong.status, 401);
  } finally {
    await close();
  }
});

test('empty GET /api/sync returns revision 0 and null state', async () => {
  const { baseUrl, close } = await startTempServer();
  try {
    const res = await fetch(`${baseUrl}/api/sync`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.revision, 0);
    assert.equal(body.state, null);
  } finally {
    await close();
  }
});

test('PUT /api/sync creates revision 1, detects stale 409 conflict, supports force, and saves backups', async () => {
  const { baseUrl, close } = await startTempServer();
  const authHeaders = {
    Authorization: `Bearer ${TEST_TOKEN}`,
    'Content-Type': 'application/json',
  };

  try {
    // Initial push: rev 0 -> 1
    const put1 = await fetch(`${baseUrl}/api/sync`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        baseRevision: 0,
        deviceId: 'dev-debian',
        state: sampleState('Autumn 2026 v1'),
      }),
    });
    assert.equal(put1.status, 200);
    const body1 = await put1.json();
    assert.equal(body1.ok, true);
    assert.equal(body1.revision, 1);

    // Pull confirms stored state
    const get1 = await fetch(`${baseUrl}/api/sync`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    assert.equal(get1.status, 200);
    const pulled = await get1.json();
    assert.equal(pulled.revision, 1);
    assert.equal(pulled.deviceId, 'dev-debian');
    assert.equal(pulled.state.semesters[0].name, 'Autumn 2026 v1');

    // Stale push: baseRevision 0 !== server revision 1 -> 409 conflict
    const conflict = await fetch(`${baseUrl}/api/sync`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        baseRevision: 0,
        deviceId: 'dev-android',
        state: sampleState('Autumn 2026 android'),
      }),
    });
    assert.equal(conflict.status, 409);
    const conflictBody = await conflict.json();
    assert.equal(conflictBody.error, 'conflict');
    assert.equal(conflictBody.serverRevision, 1);
    assert.equal(conflictBody.serverDeviceId, 'dev-debian');
    assert.equal(conflictBody.serverState.semesters[0].name, 'Autumn 2026 v1');

    // Force overwrite: rev 1 -> 2
    const forced = await fetch(`${baseUrl}/api/sync`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        baseRevision: 0,
        deviceId: 'dev-android',
        force: true,
        state: sampleState('Autumn 2026 android'),
      }),
    });
    assert.equal(forced.status, 200);
    const forcedBody = await forced.json();
    assert.equal(forcedBody.revision, 2);

    // Backups list contains both snapshots
    const backupsRes = await fetch(`${baseUrl}/api/backups`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    assert.equal(backupsRes.status, 200);
    const backupsBody = await backupsRes.json();
    assert.equal(backupsBody.backups.length, 2);
  } finally {
    await close();
  }
});

test('calendar feed endpoints require separate tokens and serve filtered RFC 5545 ICS', async () => {
  const { baseUrl, close } = await startTempServer();
  const authHeaders = {
    Authorization: `Bearer ${TEST_TOKEN}`,
    'Content-Type': 'application/json',
  };

  try {
    // Feed listing endpoint requires Bearer SYNC_TOKEN
    const unauthFeeds = await fetch(`${baseUrl}/api/calendar/feeds`);
    assert.equal(unauthFeeds.status, 401);

    const feedsRes = await fetch(`${baseUrl}/api/calendar/feeds`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    assert.equal(feedsRes.status, 200);
    const feedsBody = await feedsRes.json();
    assert.ok(feedsBody.calendarToken);
    assert.notEqual(feedsBody.calendarToken, TEST_TOKEN);

    // Invalid calendar token is rejected
    const badCal = await fetch(`${baseUrl}/api/calendar/wrong-token/all.ics`);
    assert.equal(badCal.status, 401);

    // Empty state still produces a valid VCALENDAR
    const emptyIcsRes = await fetch(`${baseUrl}${feedsBody.feeds.all}`);
    assert.equal(emptyIcsRes.status, 200);
    assert.match(emptyIcsRes.headers.get('content-type') || '', /text\/calendar/);
    const emptyIcs = await emptyIcsRes.text();
    assert.ok(emptyIcs.includes('BEGIN:VCALENDAR'));
    assert.ok(emptyIcs.includes('END:VCALENDAR'));

    // Upload state with 1 class slot and 1 active exam task
    const state = {
      version: 1,
      activeSemesterId: 'sem-1',
      semesters: [{ id: 'sem-1', name: 'Autumn 2026', startDate: '2026-09-14', endDate: '2026-12-23' }],
      subjects: [{ id: 'subj-1', semesterId: 'sem-1', name: 'Linear Algebra', shortCode: 'MATH', room: 'B-204' }],
      grades: [],
      scheduleSlots: [
        { id: 'slot-1', semesterId: 'sem-1', subjectId: 'subj-1', dayOfWeek: 1, startTime: '08:15', endTime: '10:00', weekType: 'both' },
      ],
      tasks: [
        { id: 't-1', semesterId: 'sem-1', subjectId: 'subj-1', title: 'Midterm Exam', type: 'exam', status: 'todo', priority: 'high', dueDate: '2026-11-10' },
        { id: 't-2', semesterId: 'sem-1', subjectId: 'subj-1', title: 'Oral Exam', type: 'exam', status: 'todo', priority: 'high', dueDate: '2026-11-12', dueTime: '09:30', dueEndTime: '11:15', room: 'HEIA_C20.18', estimatedMinutes: 90 },
        { id: 't-3', semesterId: 'sem-1', title: 'Christmas Break', type: 'holiday', status: 'todo', priority: 'low', dueDate: '2026-12-24', endDate: '2026-12-26' },
      ],
      studySessions: [],
      settings: { enableWeekAB: false },
    };

    const putRes = await fetch(`${baseUrl}/api/sync`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ baseRevision: 0, deviceId: 'dev-test', state }),
    });
    assert.equal(putRes.status, 200);

    const allIcs = await (await fetch(`${baseUrl}${feedsBody.feeds.all}`)).text();
    assert.ok(allIcs.includes('SUMMARY:Linear Algebra'));
    assert.ok(allIcs.includes('SUMMARY:Midterm Exam'));
    assert.ok(!allIcs.includes('SUMMARY:[Exam]'));

    const classesIcs = await (await fetch(`${baseUrl}${feedsBody.feeds.classes}`)).text();
    assert.ok(classesIcs.includes('SUMMARY:Linear Algebra'));
    assert.ok(!classesIcs.includes('Midterm Exam'));

    const tasksIcs = await (await fetch(`${baseUrl}${feedsBody.feeds.tasks}`)).text();
    assert.ok(tasksIcs.includes('SUMMARY:Midterm Exam'));
    assert.ok(tasksIcs.includes('DTSTART:20261112T093000'));
    assert.ok(tasksIcs.includes('DTEND:20261112T111500'));
    assert.ok(tasksIcs.includes('LOCATION:HEIA_C20.18'));
    assert.ok(tasksIcs.includes('SUMMARY:Christmas Break'));
    assert.ok(tasksIcs.includes('DTSTART;VALUE=DATE:20261224'));
    assert.ok(tasksIcs.includes('DTEND;VALUE=DATE:20261227'));
    assert.ok(!tasksIcs.includes('SUMMARY:Linear Algebra'));

    const unknownFeed = await fetch(`${baseUrl}/api/calendar/${feedsBody.calendarToken}/unknown.ics`);
    assert.equal(unknownFeed.status, 404);
  } finally {
    await close();
  }
});

test('google calendar oauth endpoints enforce configuration and validate CSRF state', async () => {
  // 1. Unconfigured server reports configured: false and rejects auth-url with 400
  const unconf = await startTempServer();
  try {
    const statusRes = await fetch(`${unconf.baseUrl}/api/google/status`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.configured, false);
    assert.equal(statusBody.connected, false);

    const authRes = await fetch(`${unconf.baseUrl}/api/google/auth-url`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    assert.equal(authRes.status, 400);
  } finally {
    await unconf.close();
  }

  // 2. Configured server generates valid OAuth URL and rejects invalid callback state
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'helvetia-gcal-test-'));
  const server = createSyncServer({
    dataDir,
    token: TEST_TOKEN,
    googleClientId: '12345.apps.googleusercontent.com',
    googleClientSecret: 'secret-value',
    publicBaseUrl: 'https://example.test/helvetia-sync',
    timeZone: 'Europe/Zurich',
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const statusRes = await fetch(`${baseUrl}/api/google/status`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    const statusBody = await statusRes.json();
    assert.equal(statusBody.configured, true);
    assert.equal(statusBody.redirectUri, 'https://example.test/helvetia-sync/api/google/callback');
    assert.deepEqual(statusBody.preferences, {
      includeClasses: true,
      includeExams: true,
      includeHomework: true,
      includeProjects: true,
      includeReadings: true,
      includeEvents: true,
      includeHolidays: true,
      includeCompleted: false,
    });

    const prefsRes = await fetch(`${baseUrl}/api/google/preferences`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ includeReadings: false, includeCompleted: true }),
    });
    assert.equal(prefsRes.status, 200);
    const prefsBody = await prefsRes.json();
    assert.equal(prefsBody.preferences.includeReadings, false);
    assert.equal(prefsBody.preferences.includeCompleted, true);
    assert.equal(prefsBody.preferences.includeClasses, true);

    const authRes = await fetch(`${baseUrl}/api/google/auth-url`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    assert.equal(authRes.status, 200);
    const authBody = await authRes.json();
    assert.ok(authBody.authUrl.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
    assert.ok(authBody.authUrl.includes('12345.apps.googleusercontent.com'));

    const badCb = await fetch(`${baseUrl}/api/google/callback?code=abc&state=forged`);
    assert.equal(badCb.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
