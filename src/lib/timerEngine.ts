export type TimerStatus = 'idle' | 'running' | 'paused' | 'finished';
export type TimerMode = 'duration' | 'target_time' | 'pomodoro';
export type PomodoroPhase = 'work' | 'break';

export interface PomodoroConfig {
  phase: PomodoroPhase;
  workMs: number;
  breakMs: number;
  cycle: number;
  autoAdvance: boolean;
}

export interface CountdownTimerState {
  id: string;
  label: string;
  durationMs: number;
  status: TimerStatus;
  endTimeMs: number | null;
  remainingMsWhenPaused: number;
  finishedAtMs: number | null;
  notified: boolean;
  mode?: TimerMode;
  targetClockTime?: string;
  pomodoro?: PomodoroConfig;
  alarmLoop?: boolean;
}

export interface ComputedTimerSnapshot {
  remainingMs: number;
  overtimeMs: number;
  progressPercent: number;
  isComplete: boolean;
  hours: number;
  minutes: number;
  seconds: number;
  formattedHms: string;
}

export type StopwatchStatus = 'idle' | 'running' | 'paused';

export interface StopwatchLap {
  id: number;
  totalMs: number;
  splitMs: number;
  recordedAtMs: number;
}

export interface StopwatchState {
  id: string;
  label: string;
  status: StopwatchStatus;
  firstStartedAtMs: number | null;
  segmentStartedAtMs: number | null;
  accumulatedMs: number;
  laps: StopwatchLap[];
}

export interface ComputedStopwatchStats {
  elapsedMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  centiseconds: number;
  formattedClock: string;
  formattedHms: string;
  totalDays: number;
  totalHours: number;
  totalMinutes: number;
  totalSeconds: number;
}

export interface AggregateStopwatchesStats {
  count: number;
  runningCount: number;
  pausedCount: number;
  totalElapsedMs: number;
  formattedClock: string;
  formattedHms: string;
  totalHours: number;
  totalMinutes: number;
  totalSeconds: number;
}

export interface CreateTimerOptions {
  mode?: TimerMode;
  targetClockTime?: string;
  pomodoro?: PomodoroConfig;
  alarmLoop?: boolean;
}

export function createTimerState(
  id: string,
  label: string,
  durationMs: number,
  options?: CreateTimerOptions
): CountdownTimerState {
  const safeDuration = Math.max(1000, Math.min(durationMs, 99 * 3600000 + 59 * 60000 + 59000));
  return {
    id,
    label: label.trim() || 'Minuteur',
    durationMs: safeDuration,
    status: 'idle',
    endTimeMs: null,
    remainingMsWhenPaused: safeDuration,
    finishedAtMs: null,
    notified: false,
    ...(options?.mode ? { mode: options.mode } : {}),
    ...(options?.targetClockTime ? { targetClockTime: options.targetClockTime } : {}),
    ...(options?.pomodoro ? { pomodoro: options.pomodoro } : {}),
    ...(options?.alarmLoop ? { alarmLoop: true } : {}),
  };
}

export function setTimerAlarmLoop(
  timer: CountdownTimerState,
  alarmLoop: boolean
): CountdownTimerState {
  return {
    ...timer,
    alarmLoop,
  };
}

export function computeDurationUntilTargetTime(
  hhmm: string,
  nowMs: number,
  timezone?: string
): { durationMs: number; targetTimestampMs: number; isTomorrow: boolean } | null {
  const match = hhmm.trim().match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const targetH = Number(match[1]);
  const targetM = Number(match[2]);
  const targetS = match[3] !== undefined ? Number(match[3]) : 0;
  if (targetH < 0 || targetH > 23 || targetM < 0 || targetM > 59 || targetS < 0 || targetS > 59) {
    return null;
  }

  // Determine current wall-clock HH:MM:SS in active timezone (or local runtime)
  let curH = 0;
  let curM = 0;
  let curS = 0;
  if (timezone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).formatToParts(new Date(nowMs));
      const map: Record<string, number> = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = Number(p.value);
      }
      curH = map.hour === 24 ? 0 : map.hour;
      curM = map.minute;
      curS = map.second;
    } catch {
      const d = new Date(nowMs);
      curH = d.getHours();
      curM = d.getMinutes();
      curS = d.getSeconds();
    }
  } else {
    const d = new Date(nowMs);
    curH = d.getHours();
    curM = d.getMinutes();
    curS = d.getSeconds();
  }

  const curSecOfDay = curH * 3600 + curM * 60 + curS;
  const targetSecOfDay = targetH * 3600 + targetM * 60 + targetS;
  let deltaSec = targetSecOfDay - curSecOfDay;
  let isTomorrow = false;
  if (deltaSec <= 0) {
    deltaSec += 86400;
    isTomorrow = true;
  }

  const durationMs = Math.max(1000, deltaSec * 1000);
  return {
    durationMs,
    targetTimestampMs: nowMs + durationMs,
    isTomorrow,
  };
}

export function advancePomodoroPhase(
  timer: CountdownTimerState,
  nowMs: number,
  autoStart = true
): CountdownTimerState {
  if (!timer.pomodoro) return timer;
  const nextPhase: PomodoroPhase = timer.pomodoro.phase === 'work' ? 'break' : 'work';
  const nextCycle = nextPhase === 'work' ? timer.pomodoro.cycle + 1 : timer.pomodoro.cycle;
  const nextDuration =
    nextPhase === 'work' ? timer.pomodoro.workMs : timer.pomodoro.breakMs;
  const safeDuration = Math.max(1000, Math.min(nextDuration, 99 * 3600000));

  return {
    ...timer,
    durationMs: safeDuration,
    status: autoStart ? 'running' : 'idle',
    endTimeMs: autoStart ? nowMs + safeDuration : null,
    remainingMsWhenPaused: safeDuration,
    finishedAtMs: null,
    notified: false,
    pomodoro: {
      ...timer.pomodoro,
      phase: nextPhase,
      cycle: nextCycle,
    },
  };
}

export function startOrResumeTimer(
  timer: CountdownTimerState,
  nowMs: number
): CountdownTimerState {
  const baseRemaining =
    timer.status === 'paused'
      ? Math.max(1000, timer.remainingMsWhenPaused)
      : timer.durationMs;

  return {
    ...timer,
    status: 'running',
    endTimeMs: nowMs + baseRemaining,
    remainingMsWhenPaused: baseRemaining,
    finishedAtMs: null,
    notified: false,
  };
}

export function pauseTimer(
  timer: CountdownTimerState,
  nowMs: number
): CountdownTimerState {
  if (timer.status !== 'running' || timer.endTimeMs === null) return timer;
  const remaining = Math.max(0, timer.endTimeMs - nowMs);
  if (remaining === 0) {
    return markTimerFinished(timer, timer.endTimeMs);
  }
  return {
    ...timer,
    status: 'paused',
    endTimeMs: null,
    remainingMsWhenPaused: remaining,
  };
}

export function resetTimer(timer: CountdownTimerState): CountdownTimerState {
  return {
    ...timer,
    status: 'idle',
    endTimeMs: null,
    remainingMsWhenPaused: timer.durationMs,
    finishedAtMs: null,
    notified: false,
  };
}

export function markTimerFinished(
  timer: CountdownTimerState,
  finishedAtMs: number
): CountdownTimerState {
  return {
    ...timer,
    status: 'finished',
    endTimeMs: null,
    remainingMsWhenPaused: 0,
    finishedAtMs: timer.finishedAtMs ?? finishedAtMs,
    notified: true,
  };
}

export function formatDurationHms(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function computeTimerRemaining(
  timer: CountdownTimerState,
  nowMs: number
): ComputedTimerSnapshot {
  let remainingMs = timer.durationMs;
  let overtimeMs = 0;
  let isComplete = false;

  if (timer.status === 'running' && timer.endTimeMs !== null) {
    const delta = timer.endTimeMs - nowMs;
    if (delta <= 0) {
      remainingMs = 0;
      overtimeMs = Math.abs(delta);
      isComplete = true;
    } else {
      remainingMs = delta;
    }
  } else if (timer.status === 'paused') {
    remainingMs = Math.max(0, timer.remainingMsWhenPaused);
  } else if (timer.status === 'finished') {
    remainingMs = 0;
    isComplete = true;
    overtimeMs = timer.finishedAtMs ? Math.max(0, nowMs - timer.finishedAtMs) : 0;
  }

  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  const progressPercent =
    timer.durationMs > 0
      ? Math.min(100, Math.max(0, Math.round(((timer.durationMs - remainingMs) / timer.durationMs) * 1000) / 10))
      : 100;

  return {
    remainingMs,
    overtimeMs,
    progressPercent,
    isComplete,
    hours,
    minutes,
    seconds,
    formattedHms: formatDurationHms(remainingMs),
  };
}

export function createInitialStopwatchState(
  id = 'stopwatch-default',
  label = 'Chronomètre principal'
): StopwatchState {
  return {
    id,
    label: label.trim() || 'Chronomètre',
    status: 'idle',
    firstStartedAtMs: null,
    segmentStartedAtMs: null,
    accumulatedMs: 0,
    laps: [],
  };
}

export function renameStopwatch(state: StopwatchState, label: string): StopwatchState {
  return {
    ...state,
    label: label.trim() || 'Chronomètre',
  };
}

export function startStopwatch(state: StopwatchState, nowMs: number): StopwatchState {
  if (state.status === 'running') return state;
  return {
    ...state,
    status: 'running',
    firstStartedAtMs: state.firstStartedAtMs ?? nowMs,
    segmentStartedAtMs: nowMs,
  };
}

export function pauseStopwatch(state: StopwatchState, nowMs: number): StopwatchState {
  if (state.status !== 'running' || state.segmentStartedAtMs === null) return state;
  const elapsedSegment = Math.max(0, nowMs - state.segmentStartedAtMs);
  return {
    ...state,
    status: 'paused',
    segmentStartedAtMs: null,
    accumulatedMs: state.accumulatedMs + elapsedSegment,
  };
}

export function resetStopwatch(state?: StopwatchState): StopwatchState {
  return createInitialStopwatchState(state?.id, state?.label);
}

export function recordStopwatchLap(state: StopwatchState, nowMs: number): StopwatchState {
  if (state.status === 'idle') return state;
  const stats = computeStopwatchStats(state, nowMs);
  const previousTotal = state.laps.length > 0 ? state.laps[0].totalMs : 0;
  const splitMs = Math.max(0, stats.elapsedMs - previousTotal);
  const nextLap: StopwatchLap = {
    id: state.laps.length + 1,
    totalMs: stats.elapsedMs,
    splitMs,
    recordedAtMs: nowMs,
  };
  return {
    ...state,
    laps: [nextLap, ...state.laps],
  };
}

export function computeStopwatchStats(
  state: StopwatchState,
  nowMs: number
): ComputedStopwatchStats {
  let elapsedMs = state.accumulatedMs;
  if (state.status === 'running' && state.segmentStartedAtMs !== null) {
    elapsedMs += Math.max(0, nowMs - state.segmentStartedAtMs);
  }
  elapsedMs = Math.max(0, elapsedMs);

  const totalSecInt = Math.floor(elapsedMs / 1000);
  const days = Math.floor(totalSecInt / 86400);
  const hours = Math.floor((totalSecInt % 86400) / 3600);
  const minutes = Math.floor((totalSecInt % 3600) / 60);
  const seconds = totalSecInt % 60;
  const centiseconds = Math.floor((elapsedMs % 1000) / 10);

  const totalHoursClock = Math.floor(totalSecInt / 3600);
  const formattedHms = `${String(totalHoursClock).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const formattedClock = `${formattedHms}.${String(centiseconds).padStart(2, '0')}`;

  return {
    elapsedMs,
    days,
    hours,
    minutes,
    seconds,
    centiseconds,
    formattedClock,
    formattedHms,
    totalDays: Math.round((elapsedMs / 86400000) * 1000) / 1000,
    totalHours: Math.round((elapsedMs / 3600000) * 100) / 100,
    totalMinutes: Math.round((elapsedMs / 60000) * 100) / 100,
    totalSeconds: Math.round((elapsedMs / 1000) * 10) / 10,
  };
}

const MAX_TIMER_MS = 99 * 3600000 + 59 * 60000 + 59000;

export function addTimeToTimer(
  timer: CountdownTimerState,
  addMs: number,
  nowMs: number
): CountdownTimerState {
  if (addMs <= 0) return timer;
  const nextDuration = Math.min(MAX_TIMER_MS, timer.durationMs + addMs);

  if (timer.status === 'running' && timer.endTimeMs !== null) {
    const remaining = Math.max(0, timer.endTimeMs - nowMs);
    const nextRemaining = Math.min(MAX_TIMER_MS, remaining + addMs);
    return {
      ...timer,
      durationMs: nextDuration,
      endTimeMs: nowMs + nextRemaining,
      remainingMsWhenPaused: nextRemaining,
      finishedAtMs: null,
      notified: false,
    };
  }

  if (timer.status === 'finished') {
    const startMs = Math.min(MAX_TIMER_MS, addMs);
    return {
      ...timer,
      status: 'running',
      durationMs: nextDuration,
      endTimeMs: nowMs + startMs,
      remainingMsWhenPaused: startMs,
      finishedAtMs: null,
      notified: false,
    };
  }

  const nextRemaining = Math.min(MAX_TIMER_MS, timer.remainingMsWhenPaused + addMs);
  return {
    ...timer,
    durationMs: nextDuration,
    remainingMsWhenPaused: nextRemaining,
  };
}

function formatCsvClock(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSec = Math.floor(safeMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const cs = Math.floor((safeMs % 1000) / 10);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function exportStopwatchLapsCsv(state: StopwatchState, nowMs: number): string {
  const stats = computeStopwatchStats(state, nowMs);
  const orderedLaps = [...state.laps].reverse();
  const lines = [
    'Tour,Intermediaire_ms,Intermediaire,Cumule_ms,Cumule,Horodatage_ISO',
    ...orderedLaps.map((lap) =>
      [
        lap.id,
        lap.splitMs,
        formatCsvClock(lap.splitMs),
        lap.totalMs,
        formatCsvClock(lap.totalMs),
        new Date(lap.recordedAtMs).toISOString(),
      ].join(',')
    ),
  ];
  if (orderedLaps.length === 0) {
    lines.push(
      `Total,${stats.elapsedMs},${stats.formattedClock},${stats.elapsedMs},${stats.formattedClock},${new Date(nowMs).toISOString()}`
    );
  }
  return lines.join('\n');
}

export function exportStopwatchJson(state: StopwatchState, nowMs: number): string {
  const stats = computeStopwatchStats(state, nowMs);
  return JSON.stringify(
    {
      id: state.id,
      label: state.label,
      status: state.status,
      firstStartedAtIso: state.firstStartedAtMs
        ? new Date(state.firstStartedAtMs).toISOString()
        : null,
      exportedAtIso: new Date(nowMs).toISOString(),
      totals: {
        elapsedMs: stats.elapsedMs,
        formattedClock: stats.formattedClock,
        days: stats.totalDays,
        hours: stats.totalHours,
        minutes: stats.totalMinutes,
        seconds: stats.totalSeconds,
      },
      laps: [...state.laps].reverse().map((lap) => ({
        lapNumber: lap.id,
        splitMs: lap.splitMs,
        splitFormatted: formatCsvClock(lap.splitMs),
        totalMs: lap.totalMs,
        totalFormatted: formatCsvClock(lap.totalMs),
        recordedAtIso: new Date(lap.recordedAtMs).toISOString(),
      })),
    },
    null,
    2
  );
}

export function pickPriorityRunningStopwatch(stopwatches: StopwatchState[]): StopwatchState | null {
  const running = stopwatches.filter((sw) => sw.status === 'running');
  if (running.length === 0) return null;
  return [...running].sort((a, b) => {
    const aStart = a.firstStartedAtMs ?? a.segmentStartedAtMs ?? Number.MAX_SAFE_INTEGER;
    const bStart = b.firstStartedAtMs ?? b.segmentStartedAtMs ?? Number.MAX_SAFE_INTEGER;
    return aStart - bStart;
  })[0];
}

export function computeAggregateStopwatchesStats(
  stopwatches: StopwatchState[],
  nowMs: number
): AggregateStopwatchesStats {
  let totalElapsedMs = 0;
  let runningCount = 0;
  let pausedCount = 0;

  for (const sw of stopwatches) {
    if (sw.status === 'running') runningCount += 1;
    else if (sw.status === 'paused') pausedCount += 1;
    totalElapsedMs += computeStopwatchStats(sw, nowMs).elapsedMs;
  }

  const totalSecInt = Math.floor(totalElapsedMs / 1000);
  const totalHoursClock = Math.floor(totalSecInt / 3600);
  const minutes = Math.floor((totalSecInt % 3600) / 60);
  const seconds = totalSecInt % 60;
  const centiseconds = Math.floor((totalElapsedMs % 1000) / 10);
  const formattedHms = `${String(totalHoursClock).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const formattedClock = `${formattedHms}.${String(centiseconds).padStart(2, '0')}`;

  return {
    count: stopwatches.length,
    runningCount,
    pausedCount,
    totalElapsedMs,
    formattedClock,
    formattedHms,
    totalHours: Math.round((totalElapsedMs / 3600000) * 100) / 100,
    totalMinutes: Math.round((totalElapsedMs / 60000) * 100) / 100,
    totalSeconds: Math.round((totalElapsedMs / 1000) * 10) / 10,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportAllStopwatchesCsv(stopwatches: StopwatchState[], nowMs: number): string {
  const aggregate = computeAggregateStopwatchesStats(stopwatches, nowMs);
  const lines = [
    'Chronometre,Statut,Debut_ISO,Duree_ms,Duree,Heures,Minutes,Tours',
    ...stopwatches.map((sw) => {
      const stats = computeStopwatchStats(sw, nowMs);
      return [
        escapeCsvCell(sw.label),
        sw.status,
        sw.firstStartedAtMs ? new Date(sw.firstStartedAtMs).toISOString() : '',
        stats.elapsedMs,
        stats.formattedClock,
        stats.totalHours,
        stats.totalMinutes,
        sw.laps.length,
      ].join(',');
    }),
    `Total_Cumule,,${new Date(nowMs).toISOString()},${aggregate.totalElapsedMs},${aggregate.formattedClock},${aggregate.totalHours},${aggregate.totalMinutes},`,
  ];
  return lines.join('\n');
}

export function exportAllStopwatchesJson(stopwatches: StopwatchState[], nowMs: number): string {
  const aggregate = computeAggregateStopwatchesStats(stopwatches, nowMs);
  return JSON.stringify(
    {
      exportedAtIso: new Date(nowMs).toISOString(),
      aggregate: {
        count: aggregate.count,
        runningCount: aggregate.runningCount,
        pausedCount: aggregate.pausedCount,
        totalElapsedMs: aggregate.totalElapsedMs,
        formattedClock: aggregate.formattedClock,
        hours: aggregate.totalHours,
        minutes: aggregate.totalMinutes,
        seconds: aggregate.totalSeconds,
      },
      stopwatches: stopwatches.map((sw) => JSON.parse(exportStopwatchJson(sw, nowMs))),
    },
    null,
    2
  );
}
