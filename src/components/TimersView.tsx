import React, { useState, useEffect, useMemo } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Flag,
  Pencil,
  Play,
  Pause,
  Plus,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
  Check,
  X,
  Download,
  SkipForward,
  Square,
} from 'lucide-react';
import {
  computeAggregateStopwatchesStats,
  computeDurationUntilTargetTime,
  computeStopwatchStats,
  computeTimerRemaining,
  CountdownTimerState,
  exportAllStopwatchesCsv,
  exportAllStopwatchesJson,
  exportStopwatchJson,
  exportStopwatchLapsCsv,
  formatDurationHms,
  TimerMode,
} from '../lib/timerEngine.ts';
import {
  playTimerChime,
  triggerBrowserNotification,
  useTimerStore,
} from '../lib/useTimerStore.ts';

interface TimersViewProps {
  store: ReturnType<typeof useTimerStore>;
  activeTimezone: string;
}

const QUICK_PRESETS: { label: string; seconds: number }[] = [
  { label: '1 min', seconds: 60 },
  { label: '5 min', seconds: 300 },
  { label: '10 min', seconds: 600 },
  { label: '25 min', seconds: 1500 },
  { label: '45 min', seconds: 2700 },
  { label: '1 h', seconds: 3600 },
];

function formatClockInZone(ms: number, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleTimeString('fr-FR', { hour12: false });
  }
}

function formatDateTimeInZone(ms: number, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: timezone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString('fr-FR', { hour12: false });
  }
}

function formatStopwatchShort(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSec = Math.floor(safeMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const cs = Math.floor((safeMs % 1000) / 10);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export const TimersView: React.FC<TimersViewProps> = ({ store, activeTimezone }) => {
  const {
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
    handleExtendTimer,
    handleResetTimer,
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
  } = store;

  const downloadFile = (filename: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // New timer form state
  const [timerMode, setTimerMode] = useState<TimerMode>('duration');
  const [newLabel, setNewLabel] = useState('');
  const [newHours, setNewHours] = useState('0');
  const [newMinutes, setNewMinutes] = useState('5');
  const [newSeconds, setNewSeconds] = useState('0');
  const [targetTime, setTargetTime] = useState('18:00');
  const [pomoWorkMin, setPomoWorkMin] = useState('25');
  const [pomoBreakMin, setPomoBreakMin] = useState('5');
  const [pomoAutoAdvance, setPomoAutoAdvance] = useState(true);
  const [newAlarmLoop, setNewAlarmLoop] = useState(false);
  const [testAlertStatus, setTestAlertStatus] = useState<string | null>(null);

  // Inline timer edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editHours, setEditHours] = useState('0');
  const [editMinutes, setEditMinutes] = useState('0');
  const [editSeconds, setEditSeconds] = useState('0');

  // New & inline-rename stopwatch state
  const [newSwLabel, setNewSwLabel] = useState('');
  const [editingSwId, setEditingSwId] = useState<string | null>(null);
  const [editSwLabel, setEditSwLabel] = useState('');

  // Global Space shortcut to toggle play/pause when not typing in an input/button
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.tagName === 'A' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      const runningTimer = timers.find((t) => t.status === 'running');
      if (runningTimer) {
        handlePauseTimer(runningTimer.id);
        return;
      }
      const runningSw = stopwatches.find((sw) => sw.status === 'running');
      if (runningSw) {
        handlePauseStopwatch(runningSw.id);
        return;
      }
      const pausedTimer = timers.find((t) => t.status === 'paused');
      if (pausedTimer) {
        handleStartTimer(pausedTimer.id);
        return;
      }
      const pausedSw = stopwatches.find((sw) => sw.status === 'paused');
      if (pausedSw) {
        handleStartStopwatch(pausedSw.id);
        return;
      }
      if (timers.length > 0) {
        handleStartTimer(timers[0].id);
      } else if (stopwatches.length > 0) {
        handleStartStopwatch(stopwatches[0].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    timers,
    stopwatches,
    handlePauseTimer,
    handlePauseStopwatch,
    handleStartTimer,
    handleStartStopwatch,
  ]);

  const aggregateSw = useMemo(
    () => computeAggregateStopwatchesStats(stopwatches, nowMs),
    [stopwatches, nowMs]
  );

  const handleCreateStopwatch = (autoStart: boolean) => {
    const fallbackLabel = `Chronomètre ${stopwatches.length + 1}`;
    handleAddStopwatch(newSwLabel.trim() || fallbackLabel, autoStart);
    setNewSwLabel('');
  };

  const slugifyLabel = (label: string) => {
    const clean = label
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return clean || 'chronometre';
  };

  const parsedNewDurationMs = (() => {
    const h = Math.max(0, Math.min(99, Number.parseInt(newHours || '0', 10) || 0));
    const m = Math.max(0, Math.min(59, Number.parseInt(newMinutes || '0', 10) || 0));
    const s = Math.max(0, Math.min(59, Number.parseInt(newSeconds || '0', 10) || 0));
    return (h * 3600 + m * 60 + s) * 1000;
  })();

  const targetPreview = useMemo(
    () => computeDurationUntilTargetTime(targetTime, nowMs, activeTimezone),
    [targetTime, nowMs, activeTimezone]
  );

  const canCreateTimer =
    timerMode === 'duration'
      ? parsedNewDurationMs > 0
      : timerMode === 'target_time'
        ? Boolean(targetPreview)
        : true;

  const handleCreateTimer = (autoStart: boolean) => {
    if (timerMode === 'target_time') {
      const target = computeDurationUntilTargetTime(targetTime, Date.now(), activeTimezone);
      if (!target) return;
      handleAddTimer(newLabel.trim() || `Échéance ${targetTime}`, target.durationMs, autoStart, {
        mode: 'target_time',
        targetClockTime: targetTime,
        alarmLoop: newAlarmLoop,
      });
      setNewLabel('');
      return;
    }

    if (timerMode === 'pomodoro') {
      const workMin = Math.max(1, Math.min(180, Number.parseInt(pomoWorkMin || '25', 10) || 25));
      const breakMin = Math.max(1, Math.min(60, Number.parseInt(pomoBreakMin || '5', 10) || 5));
      const workMs = workMin * 60_000;
      const breakMs = breakMin * 60_000;
      handleAddTimer(newLabel.trim() || `Pomodoro ${workMin}/${breakMin}`, workMs, autoStart, {
        mode: 'pomodoro',
        pomodoro: {
          phase: 'work',
          workMs,
          breakMs,
          cycle: 1,
          autoAdvance: pomoAutoAdvance,
        },
        alarmLoop: newAlarmLoop,
      });
      setNewLabel('');
      return;
    }

    const duration = parsedNewDurationMs > 0 ? parsedNewDurationMs : 60_000;
    handleAddTimer(newLabel.trim() || 'Minuteur', duration, autoStart, {
      alarmLoop: newAlarmLoop,
    });
    setNewLabel('');
  };

  const applyPreset = (totalSeconds: number) => {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    setNewHours(String(h));
    setNewMinutes(String(m));
    setNewSeconds(String(s));
  };

  const beginEditTimer = (timer: CountdownTimerState) => {
    const totalSec = Math.round(timer.durationMs / 1000);
    setEditingId(timer.id);
    setEditLabel(timer.label);
    setEditHours(String(Math.floor(totalSec / 3600)));
    setEditMinutes(String(Math.floor((totalSec % 3600) / 60)));
    setEditSeconds(String(totalSec % 60));
  };

  const saveEditTimer = (id: string) => {
    const h = Math.max(0, Math.min(99, Number.parseInt(editHours || '0', 10) || 0));
    const m = Math.max(0, Math.min(59, Number.parseInt(editMinutes || '0', 10) || 0));
    const s = Math.max(0, Math.min(59, Number.parseInt(editSeconds || '0', 10) || 0));
    const ms = Math.max(1000, (h * 3600 + m * 60 + s) * 1000);
    handleUpdateTimerConfig(id, editLabel, ms);
    setEditingId(null);
  };

  const handleTestAlert = async () => {
    let perm = notificationPermission;
    if (perm === 'default') {
      perm = await requestNotificationPermission();
    }
    if (soundEnabled) {
      playTimerChime();
    }
    const sent = triggerBrowserNotification(
      'APITime — Test de notification',
      'Les alertes de fin de minuteur sont opérationnelles.',
      'apitime-test'
    );
    if (sent) {
      setTestAlertStatus('Notification envoyée.');
    } else if (perm === 'denied') {
      setTestAlertStatus('Notifications bloquées par le navigateur.');
    } else if (perm === 'unsupported') {
      setTestAlertStatus('API Notification indisponible dans cet environnement.');
    } else {
      setTestAlertStatus('Autorisation en attente.');
    }
    window.setTimeout(() => setTestAlertStatus(null), 3500);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
            Minuteur &amp; Chronomètre
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Persistés automatiquement dans le navigateur ({`localStorage`}) : vos décomptes continuent même après rechargement ou changement d’onglet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {soundEnabled ? (
              <>
                <Volume2 aria-hidden="true" className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                Son activé
              </>
            ) : (
              <>
                <VolumeX aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
                Son coupé
              </>
            )}
          </button>

          {notificationPermission === 'default' && (
            <button
              type="button"
              onClick={requestNotificationPermission}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <Bell aria-hidden="true" className="h-3.5 w-3.5" />
              Activer les notifications
            </button>
          )}

          <button
            type="button"
            onClick={handleTestAlert}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
            Tester l’alerte
          </button>
        </div>
      </header>

      {/* Notification status strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <div className="flex items-center gap-2">
          {notificationPermission === 'granted' ? (
            <>
              <Bell aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Notifications navigateur autorisées : une alerte s’affichera à la fin de chaque minuteur.</span>
            </>
          ) : notificationPermission === 'denied' ? (
            <>
              <BellOff aria-hidden="true" className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>Notifications bloquées dans les paramètres du navigateur (le signal sonore et l’alerte visuelle restent actifs).</span>
            </>
          ) : notificationPermission === 'unsupported' ? (
            <>
              <BellOff aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
              <span>Notifications navigateur non prises en charge dans cet onglet.</span>
            </>
          ) : (
            <>
              <Bell aria-hidden="true" className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
              <span>Autorisez les notifications navigateur pour être prévenu en arrière-plan à la fin d’un minuteur.</span>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {testAlertStatus && (
            <span className="font-medium text-blue-600 dark:text-sky-400">{testAlertStatus}</span>
          )}
          <span className="hidden sm:inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            Raccourci :{' '}
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              Espace
            </kbd>{' '}
            lecture / pause
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: MINUTEUR */}
        <section
          aria-labelledby="timers-section-title"
          className="min-w-0 space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="min-w-0">
              <h2
                id="timers-section-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Minuteur
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Décompte avec échéance persistée et notification de fin
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums whitespace-nowrap shrink-0 text-slate-500 dark:text-slate-400">
              {timers.length} {timers.length > 1 ? 'minuteurs' : 'minuteur'}
            </span>
          </div>

          {ringingTimerIds.length > 0 && (
            <div
              role="alert"
              data-testid="timers-ringing-banner"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-100"
            >
              <div className="flex items-center gap-2 text-xs font-medium">
                <BellRing aria-hidden="true" className="h-4 w-4 shrink-0 text-rose-600 animate-pulse dark:text-rose-400" />
                <span>
                  {ringingTimerIds.length > 1
                    ? `${ringingTimerIds.length} minuteurs sonnent en continu.`
                    : `Sonnerie en cours : ${timers.find((t) => t.id === ringingTimerIds[0])?.label ?? 'Minuteur'}.`}
                </span>
              </div>
              <button
                type="button"
                data-testid="stop-all-alarms-btn"
                onClick={stopAllAlarms}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400"
              >
                <Square aria-hidden="true" className="h-3 w-3 fill-current" />
                Arrêter la sonnerie
              </button>
            </div>
          )}

          {/* Add new timer form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleCreateTimer(true);
            }}
            className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
          >
            {/* Mode selector */}
            <div
              role="tablist"
              aria-label="Mode de minuteur"
              className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900"
            >
              {(
                [
                  { id: 'duration', label: 'Durée' },
                  { id: 'target_time', label: 'Heure cible' },
                  { id: 'pomodoro', label: 'Pomodoro' },
                ] as { id: TimerMode; label: string }[]
              ).map((tab) => {
                const active = timerMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`timer-mode-${tab.id}`}
                    onClick={() => setTimerMode(tab.id)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label
                  htmlFor="new-timer-label"
                  className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Libellé
                </label>
                <input
                  id="new-timer-label"
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder={
                    timerMode === 'target_time'
                      ? 'Ex. Départ réunion, Fin journée…'
                      : timerMode === 'pomodoro'
                        ? 'Ex. Deep Work, Rédaction…'
                        : 'Ex. Pause café, Cuisson…'
                  }
                  maxLength={48}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              {timerMode === 'duration' && (
                <div className="grid grid-cols-3 gap-2 sm:col-span-7">
                  <div>
                    <label
                      htmlFor="new-timer-hours"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Heures
                    </label>
                    <input
                      id="new-timer-hours"
                      type="number"
                      min={0}
                      max={99}
                      value={newHours}
                      onChange={(e) => setNewHours(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-timer-minutes"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Min
                    </label>
                    <input
                      id="new-timer-minutes"
                      type="number"
                      min={0}
                      max={59}
                      value={newMinutes}
                      onChange={(e) => setNewMinutes(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-timer-seconds"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Sec
                    </label>
                    <input
                      id="new-timer-seconds"
                      type="number"
                      min={0}
                      max={59}
                      value={newSeconds}
                      onChange={(e) => setNewSeconds(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {timerMode === 'target_time' && (
                <div className="sm:col-span-7">
                  <label
                    htmlFor="new-timer-target-time"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Heure cible ({activeTimezone})
                  </label>
                  <input
                    id="new-timer-target-time"
                    type="time"
                    value={targetTime}
                    onChange={(e) => setTargetTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 dark:[color-scheme:dark] focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  {targetPreview && (
                    <p
                      data-testid="target-time-preview"
                      className="mt-1 font-mono text-[11px] text-blue-600 dark:text-sky-400"
                    >
                      Dans {formatDurationHms(targetPreview.durationMs)} ·{' '}
                      {targetPreview.isTomorrow ? 'demain' : 'aujourd’hui'}
                    </p>
                  )}
                </div>
              )}

              {timerMode === 'pomodoro' && (
                <div className="grid grid-cols-2 gap-2 sm:col-span-7">
                  <div>
                    <label
                      htmlFor="new-pomo-work"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Travail (min)
                    </label>
                    <input
                      id="new-pomo-work"
                      type="number"
                      min={1}
                      max={180}
                      value={pomoWorkMin}
                      onChange={(e) => setPomoWorkMin(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-pomo-break"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Pause (min)
                    </label>
                    <input
                      id="new-pomo-break"
                      type="number"
                      min={1}
                      max={60}
                      value={pomoBreakMin}
                      onChange={(e) => setPomoBreakMin(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {timerMode === 'duration' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {QUICK_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyPreset(preset.seconds)}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] tabular-nums text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-500 dark:hover:text-sky-300"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}

              {timerMode === 'target_time' && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Si l’heure est dépassée, l’échéance bascule automatiquement à demain.
                </p>
              )}

              {timerMode === 'pomodoro' && (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPomoWorkMin('25');
                        setPomoBreakMin('5');
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-600 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      25 / 5
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPomoWorkMin('50');
                        setPomoBreakMin('10');
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-600 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      50 / 10
                    </button>
                  </div>
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      id="new-pomo-auto"
                      type="checkbox"
                      checked={pomoAutoAdvance}
                      onChange={(e) => setPomoAutoAdvance(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    Enchaînement auto
                  </label>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCreateTimer(false)}
                  disabled={!canCreateTimer}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  Ajouter
                </button>
                <button
                  type="submit"
                  disabled={!canCreateTimer}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-40 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  <Play aria-hidden="true" className="h-3.5 w-3.5" />
                  Démarrer
                </button>
              </div>
            </div>

            <div className="border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  id="new-timer-alarm-loop"
                  data-testid="new-timer-alarm-loop"
                  type="checkbox"
                  checked={newAlarmLoop}
                  onChange={(e) => setNewAlarmLoop(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600 dark:accent-sky-400"
                />
                <BellRing aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
                <span>Sonnerie continue jusqu’à arrêt manuel</span>
              </label>
            </div>
          </form>

          {/* Timer list */}
          <div className="space-y-3">
            {timers.map((timer) => {
              const snap = computeTimerRemaining(timer, nowMs);
              const isFinished = timer.status === 'finished' || snap.isComplete;
              const isRunning = timer.status === 'running' && !snap.isComplete;
              const isPaused = timer.status === 'paused';
              const isEditing = editingId === timer.id;
              const isRinging = ringingTimerIds.includes(timer.id);

              return (
                <article
                  key={timer.id}
                  data-testid={`timer-card-${timer.id}`}
                  className={`rounded-xl border p-4 transition-colors ${
                    isRinging
                      ? 'border-rose-400 bg-rose-50/70 dark:border-rose-700 dark:bg-rose-950/30'
                      : isFinished
                        ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/40'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid gap-2 sm:grid-cols-12">
                        <input
                          type="text"
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          aria-label="Nom du minuteur"
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 sm:col-span-5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <div className="grid grid-cols-3 gap-2 sm:col-span-7">
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={editHours}
                            onChange={(e) => setEditHours(e.target.value)}
                            aria-label="Heures"
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                          />
                          <input
                            type="number"
                            min={0}
                            max={59}
                            value={editMinutes}
                            onChange={(e) => setEditMinutes(e.target.value)}
                            aria-label="Minutes"
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                          />
                          <input
                            type="number"
                            min={0}
                            max={59}
                            value={editSeconds}
                            onChange={(e) => setEditSeconds(e.target.value)}
                            aria-label="Secondes"
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          <X aria-hidden="true" className="h-3.5 w-3.5" />
                          Annuler
                        </button>
                        <button
                          type="button"
                          onClick={() => saveEditTimer(timer.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white dark:bg-sky-500 dark:text-slate-950"
                        >
                          <Check aria-hidden="true" className="h-3.5 w-3.5" />
                          Enregistrer
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {timer.label}
                            </h3>
                            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              · {formatDurationHms(timer.durationMs)}
                            </span>
                            {timer.mode === 'target_time' && timer.targetClockTime && (
                              <span className="font-mono text-[11px] font-medium text-blue-600 dark:text-sky-400">
                                · Cible {timer.targetClockTime}
                              </span>
                            )}
                            {timer.mode === 'pomodoro' && timer.pomodoro && (
                              <span
                                data-testid={`pomodoro-phase-${timer.id}`}
                                className={`text-[11px] font-semibold ${
                                  timer.pomodoro.phase === 'work'
                                    ? 'text-blue-600 dark:text-sky-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                · {timer.pomodoro.phase === 'work' ? 'Travail' : 'Pause'} #{timer.pomodoro.cycle}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {isRinging
                              ? `Sonnerie en cours · +${formatDurationHms(snap.overtimeMs)} écoulées`
                              : isFinished
                                ? `Terminé · +${formatDurationHms(snap.overtimeMs)} écoulées`
                                : isRunning && timer.endTimeMs
                                  ? `Fin prévue à ${formatClockInZone(timer.endTimeMs, activeTimezone)}`
                                  : isPaused
                                    ? 'En pause'
                                    : 'Prêt à démarrer'}
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            data-testid={`toggle-alarm-loop-${timer.id}`}
                            aria-pressed={Boolean(timer.alarmLoop)}
                            onClick={() => handleToggleTimerAlarmLoop(timer.id)}
                            title={
                              timer.alarmLoop
                                ? 'Sonnerie continue activée (cliquer pour revenir à une sonnerie simple)'
                                : 'Activer la sonnerie continue jusqu’à arrêt'
                            }
                            aria-label={
                              timer.alarmLoop
                                ? `Désactiver la sonnerie continue pour ${timer.label}`
                                : `Activer la sonnerie continue pour ${timer.label}`
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                              timer.alarmLoop
                                ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300'
                                : 'border-transparent text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                            }`}
                          >
                            <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">
                              {timer.alarmLoop ? 'Continue' : 'Simple'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => beginEditTimer(timer)}
                            aria-label={`Modifier ${timer.label}`}
                            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                          {timers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTimer(timer.id)}
                              aria-label={`Supprimer ${timer.label}`}
                              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                            >
                              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                        <div
                          className={`font-mono text-3xl font-bold tracking-tight tabular-nums sm:text-4xl ${
                            isRinging
                              ? 'text-rose-700 dark:text-rose-300'
                              : isFinished
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : isRunning
                                  ? 'text-blue-600 dark:text-sky-400'
                                  : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {snap.formattedHms}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {isRinging && (
                            <button
                              type="button"
                              data-testid={`stop-alarm-${timer.id}`}
                              onClick={() => stopTimerAlarm(timer.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400"
                            >
                              <Square aria-hidden="true" className="h-3 w-3 fill-current" />
                              Arrêter la sonnerie
                            </button>
                          )}
                          {isRunning ? (
                            <button
                              type="button"
                              onClick={() => handlePauseTimer(timer.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Pause aria-hidden="true" className="h-3.5 w-3.5" />
                              Pause
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartTimer(timer.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                            >
                              <Play aria-hidden="true" className="h-3.5 w-3.5" />
                              {isPaused ? 'Reprendre' : isFinished ? 'Relancer' : 'Démarrer'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleExtendTimer(timer.id, 60_000)}
                            aria-label={`Ajouter 1 minute à ${timer.label}`}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            +1m
                          </button>

                          <button
                            type="button"
                            onClick={() => handleExtendTimer(timer.id, 300_000)}
                            aria-label={`Ajouter 5 minutes à ${timer.label}`}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            +5m
                          </button>

                          <button
                            type="button"
                            onClick={() => handleResetTimer(timer.id)}
                            disabled={timer.status === 'idle'}
                            aria-label={`Réinitialiser ${timer.label}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                            RAZ
                          </button>

                          {timer.mode === 'pomodoro' && timer.pomodoro && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAdvancePomodoroPhase(timer.id, isRunning || isFinished)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
                            >
                              <SkipForward aria-hidden="true" className="h-3.5 w-3.5" />
                              Phase suivante
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div
                        aria-hidden="true"
                        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                      >
                        <div
                          className={`h-full transition-[width] duration-200 ${
                            isFinished
                              ? 'bg-emerald-500'
                              : isRunning
                                ? 'bg-blue-600 dark:bg-sky-400'
                                : 'bg-slate-400 dark:bg-slate-600'
                          }`}
                          style={{ width: `${snap.progressPercent}%` }}
                        />
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        {/* RIGHT COLUMN: CHRONOMÈTRES */}
        <section
          aria-labelledby="stopwatch-section-title"
          className="min-w-0 space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="min-w-0">
              <h2
                id="stopwatch-section-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Chronomètre
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Plusieurs chronos simultanés avec horodatage de départ et calcul h / min / s
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums whitespace-nowrap shrink-0 text-slate-500 dark:text-slate-400">
              {stopwatches.length} {stopwatches.length > 1 ? 'chronomètres' : 'chronomètre'}
            </span>
          </div>

          {/* Add new stopwatch form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleCreateStopwatch(true);
            }}
            className="flex flex-wrap items-end gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
          >
            <div className="min-w-[180px] flex-1">
              <label
                htmlFor="new-stopwatch-label"
                className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Nouveau chronomètre
              </label>
              <input
                id="new-stopwatch-label"
                type="text"
                value={newSwLabel}
                onChange={(e) => setNewSwLabel(e.target.value)}
                placeholder="Ex. Tâche client, Sprint, Cuisson…"
                maxLength={48}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleCreateStopwatch(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                Ajouter
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
              >
                <Play aria-hidden="true" className="h-3.5 w-3.5" />
                Démarrer
              </button>
            </div>
          </form>

          {/* Multi-stopwatch cumulative summary & bulk actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Total cumulé ({aggregateSw.runningCount} actif{aggregateSw.runningCount > 1 ? 's' : ''})
              </div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                <span
                  data-testid="stopwatches-aggregate-total"
                  className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100"
                >
                  {aggregateSw.formattedClock}
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  ({aggregateSw.totalHours.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} h ·{' '}
                  {aggregateSw.totalMinutes.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} min)
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleStartAllStopwatches}
                disabled={aggregateSw.runningCount === stopwatches.length}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Play aria-hidden="true" className="h-3 w-3" />
                Tout démarrer
              </button>
              <button
                type="button"
                onClick={handlePauseAllStopwatches}
                disabled={aggregateSw.runningCount === 0}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Pause aria-hidden="true" className="h-3 w-3" />
                Tout mettre en pause
              </button>
              <button
                type="button"
                disabled={aggregateSw.totalElapsedMs === 0}
                onClick={() =>
                  downloadFile(
                    'apitime-chronometres-tous.csv',
                    exportAllStopwatchesCsv(stopwatches, nowMs),
                    'text/csv;charset=utf-8'
                  )
                }
                aria-label="Exporter tous les chronomètres en CSV"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download aria-hidden="true" className="h-3 w-3" />
                CSV
              </button>
              <button
                type="button"
                disabled={aggregateSw.totalElapsedMs === 0}
                onClick={() =>
                  downloadFile(
                    'apitime-chronometres-tous.json',
                    exportAllStopwatchesJson(stopwatches, nowMs),
                    'application/json;charset=utf-8'
                  )
                }
                aria-label="Exporter tous les chronomètres en JSON"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download aria-hidden="true" className="h-3 w-3" />
                JSON
              </button>
            </div>
          </div>

          {/* Stopwatches list */}
          <div className="space-y-4">
            {stopwatches.map((sw, idx) => {
              const swStats = computeStopwatchStats(sw, nowMs);
              const isSwRunning = sw.status === 'running';
              const isSwPaused = sw.status === 'paused';
              const isEditingSw = editingSwId === sw.id;
              const exportSlug =
                stopwatches.length === 1 && sw.id === 'stopwatch-default'
                  ? 'chronometre'
                  : slugifyLabel(sw.label);

              return (
                <article
                  key={sw.id}
                  data-testid={`stopwatch-card-${sw.id}`}
                  className={`space-y-4 rounded-xl border p-4 sm:p-5 transition-colors ${
                    isSwRunning
                      ? 'border-blue-200 bg-blue-50/20 dark:border-sky-800/70 dark:bg-sky-950/15'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/40'
                  }`}
                >
                  {/* Card header: label, status, rename/delete */}
                  <div className="flex items-start justify-between gap-3">
                    {isEditingSw ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleRenameStopwatch(sw.id, editSwLabel);
                          setEditingSwId(null);
                        }}
                        className="flex flex-1 items-center gap-2"
                      >
                        <input
                          type="text"
                          value={editSwLabel}
                          onChange={(e) => setEditSwLabel(e.target.value)}
                          aria-label="Nom du chronomètre"
                          maxLength={48}
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => setEditingSwId(null)}
                          aria-label="Annuler"
                          className="rounded-lg border border-slate-200 p-1 text-slate-500 dark:border-slate-700 dark:text-slate-300"
                        >
                          <X aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="submit"
                          aria-label="Enregistrer"
                          className="rounded-lg bg-blue-600 p-1 text-white dark:bg-sky-500 dark:text-slate-950"
                        >
                          <Check aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {sw.label}
                          </h3>
                          <span
                            className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                              isSwRunning
                                ? 'text-blue-600 dark:text-sky-400'
                                : isSwPaused
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            · {isSwRunning ? 'En cours' : isSwPaused ? 'En pause' : 'Prêt'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {sw.firstStartedAtMs ? (
                            <span>
                              Début enregistré :{' '}
                              <strong className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-200">
                                {formatDateTimeInZone(sw.firstStartedAtMs, activeTimezone)}
                              </strong>
                            </span>
                          ) : (
                            <span>Aucun démarrage enregistré en mémoire locale</span>
                          )}
                        </p>
                      </div>
                    )}

                    {!isEditingSw && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSwId(sw.id);
                            setEditSwLabel(sw.label);
                          }}
                          aria-label={`Renommer ${sw.label}`}
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                        {stopwatches.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteStopwatch(sw.id)}
                            aria-label={`Supprimer ${sw.label}`}
                            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                          >
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Clock readout & action buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/70">
                    <div
                      data-testid={idx === 0 ? 'stopwatch-display' : undefined}
                      className={`font-mono text-3xl font-bold tracking-tight tabular-nums sm:text-4xl ${
                        isSwRunning
                          ? 'text-blue-600 dark:text-sky-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {swStats.formattedClock}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isSwRunning ? (
                        <button
                          type="button"
                          onClick={() => handlePauseStopwatch(sw.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pause aria-hidden="true" className="h-3.5 w-3.5" />
                          Pause
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStartStopwatch(sw.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                        >
                          <Play aria-hidden="true" className="h-3.5 w-3.5" />
                          {isSwPaused ? 'Reprendre' : 'Démarrer'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleLapStopwatch(sw.id)}
                        disabled={sw.status === 'idle'}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Flag aria-hidden="true" className="h-3.5 w-3.5" />
                        Tour
                      </button>

                      <button
                        type="button"
                        onClick={() => handleResetStopwatch(sw.id)}
                        disabled={sw.status === 'idle' && swStats.elapsedMs === 0 && !sw.firstStartedAtMs}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                        RAZ
                      </button>
                    </div>
                  </div>

                  {/* Calculated totals breakdown */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Temps total écoulé
                      </span>
                      <span className="font-mono tabular-nums">
                        {swStats.days} j · {swStats.hours} h · {swStats.minutes} min ·{' '}
                        {swStats.seconds} s
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Heures</div>
                        <div
                          data-testid={idx === 0 ? 'stopwatch-total-hours' : undefined}
                          className="mt-0.5 font-mono text-sm font-semibold whitespace-nowrap tabular-nums text-slate-900 dark:text-slate-100"
                        >
                          {swStats.totalHours.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} h
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Minutes</div>
                        <div
                          data-testid={idx === 0 ? 'stopwatch-total-minutes' : undefined}
                          className="mt-0.5 font-mono text-sm font-semibold whitespace-nowrap tabular-nums text-slate-900 dark:text-slate-100"
                        >
                          {swStats.totalMinutes.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} min
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Secondes</div>
                        <div
                          data-testid={idx === 0 ? 'stopwatch-total-seconds' : undefined}
                          className="mt-0.5 font-mono text-sm font-semibold whitespace-nowrap tabular-nums text-slate-900 dark:text-slate-100"
                        >
                          {swStats.totalSeconds.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Jours</div>
                        <div
                          data-testid={idx === 0 ? 'stopwatch-total-days' : undefined}
                          className="mt-0.5 font-mono text-sm font-semibold whitespace-nowrap tabular-nums text-slate-900 dark:text-slate-100"
                        >
                          {swStats.totalDays.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} j
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Laps list & export */}
                  <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <h4 className="font-medium text-slate-700 dark:text-slate-300">
                          Tours enregistrés
                        </h4>
                        <span className="font-mono tabular-nums text-slate-400">
                          {sw.laps.length}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={sw.laps.length === 0 && swStats.elapsedMs === 0}
                          onClick={() =>
                            downloadFile(
                              `apitime-${exportSlug}.csv`,
                              exportStopwatchLapsCsv(sw, nowMs),
                              'text/csv;charset=utf-8'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Download aria-hidden="true" className="h-3 w-3" />
                          CSV
                        </button>
                        <button
                          type="button"
                          disabled={sw.laps.length === 0 && swStats.elapsedMs === 0}
                          onClick={() =>
                            downloadFile(
                              `apitime-${exportSlug}.json`,
                              exportStopwatchJson(sw, nowMs),
                              'application/json;charset=utf-8'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Download aria-hidden="true" className="h-3 w-3" />
                          JSON
                        </button>
                      </div>
                    </div>

                    {sw.laps.length === 0 ? (
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        Cliquez sur « Tour » pendant le chronométrage pour enregistrer un temps intermédiaire.
                      </p>
                    ) : (
                      <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                            <tr>
                              <th className="px-3 py-2 font-medium">Tour</th>
                              <th className="px-3 py-2 font-medium">Intermédiaire</th>
                              <th className="px-3 py-2 font-medium">Cumulé</th>
                              <th className="px-3 py-2 font-medium text-right">Heure</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {sw.laps.map((lap) => (
                              <tr key={lap.id} className="bg-white dark:bg-slate-900">
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  #{lap.id}
                                </td>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                                  +{formatStopwatchShort(lap.splitMs)}
                                </td>
                                <td className="px-3 py-2 font-mono font-medium tabular-nums text-blue-600 dark:text-sky-400">
                                  {formatStopwatchShort(lap.totalMs)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {formatClockInZone(lap.recordedAtMs, activeTimezone)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
