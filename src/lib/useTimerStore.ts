import { useState, useEffect, useCallback } from 'react';
import {
  CountdownTimerState,
  StopwatchState,
  CreateTimerOptions,
  createTimerState,
  startOrResumeTimer,
  pauseTimer,
  resetTimer,
  markTimerFinished,
  computeTimerRemaining,
  advancePomodoroPhase,
  createInitialStopwatchState,
  startStopwatch,
  pauseStopwatch,
  recordStopwatchLap,
  resetStopwatch,
  renameStopwatch,
  addTimeToTimer,
  setTimerAlarmLoop,
} from './timerEngine.ts';

const TIMERS_STORAGE_KEY = 'apitime:timers:v1';
const STOPWATCHES_STORAGE_KEY = 'apitime:stopwatches:v1';
const LEGACY_STOPWATCH_STORAGE_KEY = 'apitime:stopwatch:v1';
const SOUND_STORAGE_KEY = 'apitime:timer_sound:v1';

const DEFAULT_TIMERS: CountdownTimerState[] = [
  createTimerState('timer-default', 'Minuteur principal', 5 * 60 * 1000),
];

const DEFAULT_STOPWATCHES: StopwatchState[] = [
  createInitialStopwatchState('stopwatch-default', 'Chronomètre principal'),
];

function normalizeStopwatchItem(item: Partial<StopwatchState>, index: number): StopwatchState | null {
  if (!item || typeof item.accumulatedMs !== 'number') return null;
  const fallbackId = index === 0 ? 'stopwatch-default' : `stopwatch-${index + 1}`;
  const fallbackLabel = index === 0 ? 'Chronomètre principal' : `Chronomètre ${index + 1}`;
  return {
    id: typeof item.id === 'string' && item.id.trim() ? item.id : fallbackId,
    label: typeof item.label === 'string' && item.label.trim() ? item.label : fallbackLabel,
    status: item.status === 'running' || item.status === 'paused' ? item.status : 'idle',
    firstStartedAtMs: typeof item.firstStartedAtMs === 'number' ? item.firstStartedAtMs : null,
    segmentStartedAtMs: typeof item.segmentStartedAtMs === 'number' ? item.segmentStartedAtMs : null,
    accumulatedMs: Math.max(0, item.accumulatedMs),
    laps: Array.isArray(item.laps) ? item.laps : [],
  };
}

function readTimersFromStorage(): CountdownTimerState[] {
  try {
    const raw = window.localStorage.getItem(TIMERS_STORAGE_KEY);
    if (!raw) return DEFAULT_TIMERS;
    const parsed = JSON.parse(raw) as CountdownTimerState[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_TIMERS;
    return parsed;
  } catch {
    return DEFAULT_TIMERS;
  }
}

function readStopwatchesFromStorage(): StopwatchState[] {
  try {
    const rawList = window.localStorage.getItem(STOPWATCHES_STORAGE_KEY);
    if (rawList) {
      const parsed = JSON.parse(rawList) as Partial<StopwatchState>[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const normalized = parsed
          .map((item, idx) => normalizeStopwatchItem(item, idx))
          .filter((item): item is StopwatchState => item !== null);
        if (normalized.length > 0) return normalized;
      }
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_STOPWATCH_STORAGE_KEY);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw) as Partial<StopwatchState>;
      const migrated = normalizeStopwatchItem(legacyParsed, 0);
      if (migrated) return [migrated];
    }
    return DEFAULT_STOPWATCHES;
  } catch {
    return DEFAULT_STOPWATCHES;
  }
}

function readSoundFromStorage(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw === null) return true;
    return JSON.parse(raw) !== false;
  } catch {
    return true;
  }
}

export function playTimerChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 1046.5, 1318.5]; // A5, C6, E6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const startTime = ctx.currentTime + idx * 0.16;
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.16, startTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.36);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 1200);
  } catch {
    // ignore Web Audio failures on restricted environments
  }
}

export function triggerBrowserNotification(title: string, body: string, tag?: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    new Notification(title, {
      body,
      tag: tag || 'apitime-timer',
    });
    return true;
  } catch {
    return false;
  }
}

export function useTimerStore() {
  const [timers, setTimers] = useState<CountdownTimerState[]>(() => readTimersFromStorage());
  const [stopwatches, setStopwatches] = useState<StopwatchState[]>(() =>
    readStopwatchesFromStorage()
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readSoundFromStorage());
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [ringingTimerIds, setRingingTimerIds] = useState<string[]>([]);

  const clearRingingId = useCallback((id: string) => {
    setRingingTimerIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev));
  }, []);

  const hasRunningTimer = timers.some((t) => t.status === 'running');
  const hasRunningStopwatch = stopwatches.some((sw) => sw.status === 'running');

  // Sync localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(TIMERS_STORAGE_KEY, JSON.stringify(timers));
    } catch {
      // ignore
    }
  }, [timers]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STOPWATCHES_STORAGE_KEY, JSON.stringify(stopwatches));
    } catch {
      // ignore
    }
  }, [stopwatches]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(soundEnabled));
    } catch {
      // ignore
    }
  }, [soundEnabled]);

  // High-frequency tick while stopwatch is running (50ms), 250ms while timer runs, 1000ms otherwise
  useEffect(() => {
    const intervalMs = hasRunningStopwatch ? 50 : hasRunningTimer ? 250 : 1000;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [hasRunningStopwatch, hasRunningTimer]);

  // Detect timer completions anywhere in the app and fire browser notification + sound once
  useEffect(() => {
    const completed = timers.filter(
      (t) => t.status === 'running' && computeTimerRemaining(t, nowMs).isComplete
    );
    if (completed.length === 0) return;

    const newlyRinging: string[] = [];
    completed.forEach((t) => {
      if (t.mode === 'pomodoro' && t.pomodoro) {
        const nextLabel =
          t.pomodoro.phase === 'work'
            ? `Phase Travail #${t.pomodoro.cycle} terminée — Place à la pause !`
            : `Pause terminée — Reprise Travail #${t.pomodoro.cycle + 1}`;
        triggerBrowserNotification(
          `APITime — Pomodoro (${t.label})`,
          nextLabel,
          `${t.id}-${t.pomodoro.phase}-${t.pomodoro.cycle}`
        );
      } else {
        triggerBrowserNotification(
          'APITime — Minuteur terminé',
          `« ${t.label} » est arrivé à échéance.`,
          t.id
        );
      }
      if (soundEnabled) {
        playTimerChime();
      }
      if (t.alarmLoop && !(t.mode === 'pomodoro' && t.pomodoro?.autoAdvance)) {
        newlyRinging.push(t.id);
      }
    });

    if (newlyRinging.length > 0) {
      setRingingTimerIds((prev) => {
        const merged = new Set(prev);
        newlyRinging.forEach((id) => merged.add(id));
        return Array.from(merged);
      });
    }

    setTimers((prev) =>
      prev.map((t) => {
        if (t.status === 'running' && computeTimerRemaining(t, nowMs).isComplete) {
          if (t.mode === 'pomodoro' && t.pomodoro?.autoAdvance) {
            return advancePomodoroPhase(t, nowMs, true);
          }
          return markTimerFinished(t, t.endTimeMs ?? nowMs);
        }
        return t;
      })
    );
  }, [timers, nowMs, soundEnabled]);

  // Repeat alarm chime continuously while any continuous-alarm timer is ringing
  useEffect(() => {
    if (ringingTimerIds.length === 0 || !soundEnabled) return;
    const intervalId = window.setInterval(() => {
      playTimerChime();
    }, 1500);
    return () => window.clearInterval(intervalId);
  }, [ringingTimerIds.length, soundEnabled]);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return 'unsupported' as const;
    }
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
      return result;
    } catch {
      return Notification.permission;
    }
  }, []);

  const handleAddTimer = useCallback(
    (
      label: string,
      durationMs: number,
      autoStart = false,
      options?: CreateTimerOptions
    ) => {
      const now = Date.now();
      const id = `timer-${now}-${Math.random().toString(36).slice(2, 6)}`;
      let created = createTimerState(id, label, durationMs, options);
      if (autoStart) {
        created = startOrResumeTimer(created, now);
      }
      setTimers((prev) => [created, ...prev]);
      setNowMs(now);
    },
    []
  );

  const handleUpdateTimerConfig = useCallback(
    (id: string, label: string, durationMs: number) => {
      const safeDuration = Math.max(1000, Math.min(durationMs, 99 * 3600000 + 59 * 60000 + 59000));
      clearRingingId(id);
      setTimers((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          return {
            ...t,
            label: label.trim() || 'Minuteur',
            durationMs: safeDuration,
            status: 'idle',
            endTimeMs: null,
            remainingMsWhenPaused: safeDuration,
            finishedAtMs: null,
            notified: false,
          };
        })
      );
    },
    [clearRingingId]
  );

  const handleStartTimer = useCallback(
    (id: string) => {
      const now = Date.now();
      setNowMs(now);
      clearRingingId(id);
      setTimers((prev) => prev.map((t) => (t.id === id ? startOrResumeTimer(t, now) : t)));
    },
    [clearRingingId]
  );

  const handlePauseTimer = useCallback((id: string) => {
    const now = Date.now();
    setNowMs(now);
    setTimers((prev) => prev.map((t) => (t.id === id ? pauseTimer(t, now) : t)));
  }, []);

  const handleResetTimer = useCallback(
    (id: string) => {
      clearRingingId(id);
      setTimers((prev) => prev.map((t) => (t.id === id ? resetTimer(t) : t)));
    },
    [clearRingingId]
  );

  const handleExtendTimer = useCallback(
    (id: string, addMs: number) => {
      const now = Date.now();
      setNowMs(now);
      clearRingingId(id);
      setTimers((prev) => prev.map((t) => (t.id === id ? addTimeToTimer(t, addMs, now) : t)));
    },
    [clearRingingId]
  );

  const handleAdvancePomodoroPhase = useCallback(
    (id: string, autoStart = true) => {
      const now = Date.now();
      setNowMs(now);
      clearRingingId(id);
      setTimers((prev) =>
        prev.map((t) => (t.id === id ? advancePomodoroPhase(t, now, autoStart) : t))
      );
    },
    [clearRingingId]
  );

  const handleDeleteTimer = useCallback(
    (id: string) => {
      clearRingingId(id);
      setTimers((prev) => {
        const next = prev.filter((t) => t.id !== id);
        return next.length > 0 ? next : DEFAULT_TIMERS;
      });
    },
    [clearRingingId]
  );

  const stopTimerAlarm = useCallback(
    (id: string) => {
      clearRingingId(id);
    },
    [clearRingingId]
  );

  const stopAllAlarms = useCallback(() => {
    setRingingTimerIds([]);
  }, []);

  const handleToggleTimerAlarmLoop = useCallback(
    (id: string) => {
      setTimers((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          const nextVal = !t.alarmLoop;
          if (!nextVal) clearRingingId(id);
          return setTimerAlarmLoop(t, nextVal);
        })
      );
    },
    [clearRingingId]
  );

  const handleAddStopwatch = useCallback((label: string, autoStart = false) => {
    const now = Date.now();
    const id = `stopwatch-${now}-${Math.random().toString(36).slice(2, 6)}`;
    let created = createInitialStopwatchState(id, label.trim() || 'Chronomètre');
    if (autoStart) {
      created = startStopwatch(created, now);
    }
    setStopwatches((prev) => [created, ...prev]);
    setNowMs(now);
  }, []);

  const handleRenameStopwatch = useCallback((id: string, label: string) => {
    setStopwatches((prev) => prev.map((sw) => (sw.id === id ? renameStopwatch(sw, label) : sw)));
  }, []);

  const handleStartStopwatch = useCallback((id: string) => {
    const now = Date.now();
    setNowMs(now);
    setStopwatches((prev) => prev.map((sw) => (sw.id === id ? startStopwatch(sw, now) : sw)));
  }, []);

  const handlePauseStopwatch = useCallback((id: string) => {
    const now = Date.now();
    setNowMs(now);
    setStopwatches((prev) => prev.map((sw) => (sw.id === id ? pauseStopwatch(sw, now) : sw)));
  }, []);

  const handleLapStopwatch = useCallback((id: string) => {
    const now = Date.now();
    setNowMs(now);
    setStopwatches((prev) => prev.map((sw) => (sw.id === id ? recordStopwatchLap(sw, now) : sw)));
  }, []);

  const handleResetStopwatch = useCallback((id: string) => {
    setStopwatches((prev) => prev.map((sw) => (sw.id === id ? resetStopwatch(sw) : sw)));
  }, []);

  const handleDeleteStopwatch = useCallback((id: string) => {
    setStopwatches((prev) => {
      const next = prev.filter((sw) => sw.id !== id);
      return next.length > 0 ? next : DEFAULT_STOPWATCHES;
    });
  }, []);

  const handleStartAllStopwatches = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setStopwatches((prev) => prev.map((sw) => startStopwatch(sw, now)));
  }, []);

  const handlePauseAllStopwatches = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setStopwatches((prev) => prev.map((sw) => pauseStopwatch(sw, now)));
  }, []);

  const replaceStoreData = useCallback(
    (
      nextTimers: CountdownTimerState[],
      nextStopwatches: StopwatchState[],
      nextSoundEnabled: boolean
    ) => {
      setRingingTimerIds([]);
      setTimers(nextTimers.length > 0 ? nextTimers : DEFAULT_TIMERS);
      setStopwatches(nextStopwatches.length > 0 ? nextStopwatches : DEFAULT_STOPWATCHES);
      setSoundEnabled(nextSoundEnabled);
    },
    []
  );

  return {
    timers,
    stopwatches,
    soundEnabled,
    setSoundEnabled,
    notificationPermission,
    requestNotificationPermission,
    nowMs,
    ringingTimerIds,
    stopTimerAlarm,
    stopAllAlarms,
    handleToggleTimerAlarmLoop,
    handleAddTimer,
    handleUpdateTimerConfig,
    handleStartTimer,
    handlePauseTimer,
    handleResetTimer,
    handleExtendTimer,
    handleAdvancePomodoroPhase,
    handleDeleteTimer,
    handleAddStopwatch,
    handleRenameStopwatch,
    handleStartStopwatch,
    handlePauseStopwatch,
    handleLapStopwatch,
    handleResetStopwatch,
    handleDeleteStopwatch,
    handleStartAllStopwatches,
    handlePauseAllStopwatches,
    replaceStoreData,
  };
}
