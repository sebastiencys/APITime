import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_SCHEMA_VERSION,
  buildBackupPayload,
  parseAndValidateBackupJson,
} from './backupConfig.ts';
import { createInitialStopwatchState, createTimerState } from './timerEngine.ts';

test('builds and validates a full APITime backup JSON payload accurately', () => {
  const timer = createTimerState('t-1', 'Focus', 1500_000, { alarmLoop: true });
  const sw = createInitialStopwatchState('sw-1', 'Sprint');

  const payload = buildBackupPayload({
    tzMode: 'manual',
    manualTimezone: 'Europe/Paris',
    use24h: false,
    isDark: true,
    pinnedSlugs: ['paris', 'tokyo', 'new-york'],
    comparatorTargets: ['paris', 'london'],
    holidayCountry: 'CH',
    soundEnabled: false,
    calendarNotes: [
      {
        id: 'n-1',
        date: '2026-12-20',
        time: '14:30',
        title: 'Réunion bilan',
        notifiedAtMs: null,
      },
    ],
    timers: [timer],
    stopwatches: [sw],
    now: new Date('2026-12-08T10:00:00.000Z'),
  });

  assert.equal(payload.schema, BACKUP_SCHEMA_VERSION);
  assert.equal(payload.exportedAtUtc, '2026-12-08T10:00:00.000Z');

  const parsed = parseAndValidateBackupJson(JSON.stringify(payload));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.payload.preferences.tzMode, 'manual');
    assert.equal(parsed.payload.preferences.manualTimezone, 'Europe/Paris');
    assert.equal(parsed.payload.preferences.use24h, false);
    assert.equal(parsed.payload.preferences.isDark, true);
    assert.equal(parsed.payload.preferences.holidayCountry, 'CH');
    assert.equal(parsed.payload.preferences.soundEnabled, false);
    assert.deepEqual(parsed.payload.preferences.pinnedSlugs, ['paris', 'tokyo', 'new-york']);
    assert.equal(parsed.summary.notesCount, 1);
    assert.equal(parsed.summary.timersCount, 1);
    assert.equal(parsed.summary.stopwatchesCount, 1);
    assert.equal(parsed.payload.timers[0].alarmLoop, true);
  }
});

test('rejects invalid JSON or unknown backup schema cleanly', () => {
  const badJson = parseAndValidateBackupJson('{not valid json');
  assert.equal(badJson.ok, false);

  const wrongSchema = parseAndValidateBackupJson(
    JSON.stringify({ schema: 'other-app/v9', preferences: {} })
  );
  assert.equal(wrongSchema.ok, false);

  const missingPrefs = parseAndValidateBackupJson(
    JSON.stringify({ schema: BACKUP_SCHEMA_VERSION })
  );
  assert.equal(missingPrefs.ok, false);
});
