import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTimerState,
  startOrResumeTimer,
  pauseTimer,
  resetTimer,
  markTimerFinished,
  computeTimerRemaining,
  computeDurationUntilTargetTime,
  advancePomodoroPhase,
  createInitialStopwatchState,
  startStopwatch,
  pauseStopwatch,
  recordStopwatchLap,
  resetStopwatch,
  renameStopwatch,
  computeStopwatchStats,
  pickPriorityRunningStopwatch,
  computeAggregateStopwatchesStats,
  exportAllStopwatchesCsv,
  exportAllStopwatchesJson,
  addTimeToTimer,
  exportStopwatchLapsCsv,
  exportStopwatchJson,
  setTimerAlarmLoop,
} from './timerEngine.ts';

test('countdown timer handles start, pause, resume, completion across persisted timestamps, and reset', () => {
  const t0 = 1_700_000_000_000;
  let timer = createTimerState('t1', 'Pause café', 90_000); // 1m 30s
  assert.equal(timer.status, 'idle');

  timer = startOrResumeTimer(timer, t0);
  assert.equal(timer.status, 'running');
  assert.equal(timer.endTimeMs, t0 + 90_000);

  // 35 seconds elapsed
  const snap1 = computeTimerRemaining(timer, t0 + 35_000);
  assert.equal(snap1.isComplete, false);
  assert.equal(snap1.formattedHms, '00:00:55');

  // Pause at +35s
  timer = pauseTimer(timer, t0 + 35_000);
  assert.equal(timer.status, 'paused');
  assert.equal(timer.remainingMsWhenPaused, 55_000);

  // Resume 10 minutes later
  const tResume = t0 + 600_000;
  timer = startOrResumeTimer(timer, tResume);
  assert.equal(timer.endTimeMs, tResume + 55_000);

  // Simulate reopening page 60 seconds later (5s past completion)
  const snapDone = computeTimerRemaining(timer, tResume + 60_000);
  assert.equal(snapDone.isComplete, true);
  assert.equal(snapDone.remainingMs, 0);
  assert.equal(snapDone.overtimeMs, 5_000);

  timer = markTimerFinished(timer, tResume + 55_000);
  assert.equal(timer.status, 'finished');
  assert.equal(timer.notified, true);

  timer = resetTimer(timer);
  assert.equal(timer.status, 'idle');
  assert.equal(timer.remainingMsWhenPaused, 90_000);
});

test('stopwatch preserves initial start timestamp across pauses and computes unit totals and laps', () => {
  const t0 = 1_700_000_000_000;
  let sw = createInitialStopwatchState();

  sw = startStopwatch(sw, t0);
  assert.equal(sw.status, 'running');
  assert.equal(sw.firstStartedAtMs, t0);

  // Run for 1h 15m 30.25s = 4530.25s = 4_530_250 ms
  const tLap1 = t0 + 4_530_250;
  sw = recordStopwatchLap(sw, tLap1);
  assert.equal(sw.laps.length, 1);
  assert.equal(sw.laps[0].totalMs, 4_530_250);
  assert.equal(sw.laps[0].splitMs, 4_530_250);

  // Pause at tLap1 + 10s
  sw = pauseStopwatch(sw, tLap1 + 10_000);
  assert.equal(sw.status, 'paused');
  assert.equal(sw.firstStartedAtMs, t0); // still preserved
  assert.equal(sw.accumulatedMs, 4_540_250);

  // Resume 1 hour later -> elapsed must remain 4_540_250 + new segment
  const tResume = tLap1 + 3_600_000;
  sw = startStopwatch(sw, tResume);
  assert.equal(sw.firstStartedAtMs, t0);

  const stats = computeStopwatchStats(sw, tResume + 19_750); // total = 4_560_000 ms = 76 minutes = 1h 16m 00s
  assert.equal(stats.elapsedMs, 4_560_000);
  assert.equal(stats.formattedHms, '01:16:00');
  assert.equal(stats.formattedClock, '01:16:00.00');
  assert.equal(stats.totalMinutes, 76);
  assert.equal(stats.totalSeconds, 4560);
  assert.equal(stats.totalHours, 1.27);

  sw = resetStopwatch();
  assert.equal(sw.status, 'idle');
  assert.equal(sw.firstStartedAtMs, null);
});

test('adds +1m/+5m to timers in any status and exports stopwatch laps to CSV and JSON', () => {
  const t0 = 1_700_000_000_000;
  let timer = createTimerState('t2', 'Focus', 60_000);
  timer = startOrResumeTimer(timer, t0);
  timer = addTimeToTimer(timer, 300_000, t0 + 10_000); // 50s left + 300s = 350s left
  const snap = computeTimerRemaining(timer, t0 + 10_000);
  assert.equal(snap.formattedHms, '00:05:50');
  assert.equal(timer.durationMs, 360_000);

  // Adding +1 min to finished timer restarts it immediately
  let done = markTimerFinished(timer, t0 + 400_000);
  done = addTimeToTimer(done, 60_000, t0 + 405_000);
  assert.equal(done.status, 'running');
  assert.equal(computeTimerRemaining(done, t0 + 405_000).formattedHms, '00:01:00');

  let sw = createInitialStopwatchState();
  sw = startStopwatch(sw, t0);
  sw = recordStopwatchLap(sw, t0 + 5_000);
  sw = recordStopwatchLap(sw, t0 + 12_500);

  const csv = exportStopwatchLapsCsv(sw, t0 + 12_500);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^1,5000,00:00:05\.00,5000,00:00:05\.00/);
  assert.match(lines[2], /^2,7500,00:00:07\.50,12500,00:00:12\.50/);

  const parsedJson = JSON.parse(exportStopwatchJson(sw, t0 + 12_500));
  assert.equal(parsedJson.laps.length, 2);
  assert.equal(parsedJson.totals.seconds, 12.5);
});

test('supports running multiple independent stopwatches simultaneously with rename, priority pick, and aggregate exports', () => {
  const t0 = 1_700_000_000_000;
  let swA = startStopwatch(createInitialStopwatchState('sw-a', 'Sprint A'), t0);
  let swB = startStopwatch(createInitialStopwatchState('sw-b', 'Cuisine'), t0 + 30_000);

  // At t0 + 45s: swA = 45s, swB = 15s -> total = 60s
  assert.equal(computeStopwatchStats(swA, t0 + 45_000).formattedHms, '00:00:45');
  assert.equal(computeStopwatchStats(swB, t0 + 45_000).formattedHms, '00:00:15');
  assert.equal(pickPriorityRunningStopwatch([swB, swA])?.id, 'sw-a');

  const agg = computeAggregateStopwatchesStats([swB, swA], t0 + 45_000);
  assert.equal(agg.count, 2);
  assert.equal(agg.runningCount, 2);
  assert.equal(agg.totalElapsedMs, 60_000);
  assert.equal(agg.formattedHms, '00:01:00');

  const bulkCsv = exportAllStopwatchesCsv([swB, swA], t0 + 45_000);
  assert.match(bulkCsv, /Total_Cumule,,.*,60000,00:01:00\.00/);
  const bulkJson = JSON.parse(exportAllStopwatchesJson([swB, swA], t0 + 45_000));
  assert.equal(bulkJson.aggregate.totalElapsedMs, 60_000);
  assert.equal(bulkJson.stopwatches.length, 2);

  // Pause swA at +45s while swB keeps running until +90s
  swA = pauseStopwatch(swA, t0 + 45_000);
  assert.equal(computeStopwatchStats(swA, t0 + 90_000).formattedHms, '00:00:45');
  assert.equal(computeStopwatchStats(swB, t0 + 90_000).formattedHms, '00:01:00');
  assert.equal(pickPriorityRunningStopwatch([swB, swA])?.id, 'sw-b');

  // Rename and reset swA preserves its id and new label
  swA = renameStopwatch(swA, 'Sprint A (v2)');
  const resetA = resetStopwatch(swA);
  assert.equal(resetA.id, 'sw-a');
  assert.equal(resetA.label, 'Sprint A (v2)');
  assert.equal(resetA.status, 'idle');

  const jsonB = JSON.parse(exportStopwatchJson(swB, t0 + 90_000));
  assert.equal(jsonB.id, 'sw-b');
  assert.equal(jsonB.label, 'Cuisine');
});

test('computes duration until target wall-clock time and advances Pomodoro work/break cycles', () => {
  // 2026-12-07T14:00:00Z in UTC -> target 17:30 is +3h30m = 12_600_000 ms (today)
  const utc14 = Date.UTC(2026, 11, 7, 14, 0, 0);
  const sameDay = computeDurationUntilTargetTime('17:30', utc14, 'UTC');
  assert.ok(sameDay);
  assert.equal(sameDay.isTomorrow, false);
  assert.equal(sameDay.durationMs, 3.5 * 3600_000);

  // Target 13:00 when it's 14:00 -> wraps to tomorrow (+23h)
  const nextDay = computeDurationUntilTargetTime('13:00', utc14, 'UTC');
  assert.ok(nextDay);
  assert.equal(nextDay.isTomorrow, true);
  assert.equal(nextDay.durationMs, 23 * 3600_000);

  // Pomodoro cycles: work (25m) -> break (5m) -> cycle 2 work (25m)
  let pomo = createTimerState('p1', 'Deep Work', 25 * 60_000, {
    mode: 'pomodoro',
    pomodoro: {
      phase: 'work',
      workMs: 25 * 60_000,
      breakMs: 5 * 60_000,
      cycle: 1,
      autoAdvance: true,
    },
  });
  pomo = startOrResumeTimer(pomo, utc14);
  pomo = advancePomodoroPhase(pomo, utc14 + 25 * 60_000, true);
  assert.equal(pomo.pomodoro?.phase, 'break');
  assert.equal(pomo.pomodoro?.cycle, 1);
  assert.equal(pomo.durationMs, 5 * 60_000);
  assert.equal(pomo.status, 'running');

  pomo = advancePomodoroPhase(pomo, utc14 + 30 * 60_000, true);
  assert.equal(pomo.pomodoro?.phase, 'work');
  assert.equal(pomo.pomodoro?.cycle, 2);
  assert.equal(pomo.durationMs, 25 * 60_000);
});

test('preserves and toggles continuous alarmLoop flag across timer lifecycle', () => {
  const t0 = 1_700_000_000_000;
  let timer = createTimerState('loop-1', 'Alarme continue', 10_000, { alarmLoop: true });
  assert.equal(timer.alarmLoop, true);

  timer = startOrResumeTimer(timer, t0);
  assert.equal(timer.alarmLoop, true);

  timer = pauseTimer(timer, t0 + 4_000);
  assert.equal(timer.alarmLoop, true);

  timer = startOrResumeTimer(timer, t0 + 5_000);
  timer = markTimerFinished(timer, t0 + 11_000);
  assert.equal(timer.alarmLoop, true);
  assert.equal(timer.status, 'finished');

  timer = resetTimer(timer);
  assert.equal(timer.alarmLoop, true);

  timer = setTimerAlarmLoop(timer, false);
  assert.equal(timer.alarmLoop, false);
});
