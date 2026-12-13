import { useState, useEffect, useMemo } from 'react';
import { TopBar, AppView, ActiveTimerIndicator } from './components/TopBar.tsx';
import { ClockHero } from './components/ClockHero.tsx';
import { WorldClocksGrid } from './components/WorldClocksGrid.tsx';
import { TimezoneComparator } from './components/TimezoneComparator.tsx';
import { CalendarView } from './components/CalendarView.tsx';
import { TimersView } from './components/TimersView.tsx';
import { FormatConverterView } from './components/FormatConverterView.tsx';
import { ApiExplorer, ExplorerPreset } from './components/ApiExplorer.tsx';
import { BackupModal } from './components/BackupModal.tsx';
import { DEFAULT_PINNED_SLUGS } from './lib/cities.ts';
import {
  getTimeSnapshot,
  findNextDstTransition,
  isValidIanaTimezone,
  detectDeviceTimezone,
  resolveLocationQuery,
  InstantUnitOption,
} from './lib/timeEngine.ts';
import { HolidayCountry, parseHolidayCountry } from './lib/calendarEngine.ts';
import { ApiTimeBackupPayload, buildBackupPayload } from './lib/backupConfig.ts';
import {
  computeStopwatchStats,
  computeTimerRemaining,
  pickPriorityRunningStopwatch,
} from './lib/timerEngine.ts';
import { useServerClock } from './lib/useServerClock.ts';
import { useTimerStore } from './lib/useTimerStore.ts';
import { useCalendarNotes } from './lib/useCalendarNotes.ts';
import { OfflineIndicator } from './components/PWAStatusControls.tsx';

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const VALID_VIEWS: AppView[] = ['clock', 'compare', 'calendar', 'timers', 'convert', 'api'];

function parseViewParam(raw: string | null): AppView | null {
  if (!raw) return null;
  return VALID_VIEWS.includes(raw as AppView) ? (raw as AppView) : null;
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    return parseViewParam(params.get('view')) ?? 'clock';
  });

  const [deviceTimezone, setDeviceTimezone] = useState<string>(() =>
    detectDeviceTimezone()
  );

  const [tzMode, setTzMode] = useState<'auto' | 'manual'>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlTz = params.get('tz');
    if (urlTz && resolveLocationQuery({ tz: urlTz })) {
      return 'manual';
    }
    const mode = readStored<string>('apitime:tz_mode', 'auto');
    return mode === 'manual' ? 'manual' : 'auto';
  });

  const [manualTimezone, setManualTimezone] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlTz = params.get('tz');
    const resolvedUrl = urlTz ? resolveLocationQuery({ tz: urlTz }) : null;
    if (resolvedUrl) {
      return resolvedUrl.timezone;
    }
    const saved = readStored<string>('apitime:tz', '');
    return isValidIanaTimezone(saved) ? saved : detectDeviceTimezone();
  });

  const activeTimezone = tzMode === 'manual' ? manualTimezone : deviceTimezone;

  const [pinnedSlugs, setPinnedSlugs] = useState<string[]>(() => {
    const saved = readStored<string[]>('apitime:pinned:v2', DEFAULT_PINNED_SLUGS);
    return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_PINNED_SLUGS;
  });

  const [comparatorTargets, setComparatorTargets] = useState<string[]>(() => {
    const saved = readStored<string[]>('apitime:comparator_targets', DEFAULT_PINNED_SLUGS);
    return Array.isArray(saved) ? saved : DEFAULT_PINNED_SLUGS;
  });

  const [use24h, setUse24h] = useState<boolean>(() =>
    readStored<boolean>('apitime:24h', true)
  );

  const [isDark, setIsDark] = useState<boolean>(() =>
    readStored<boolean>('apitime:dark', false)
  );

  const [holidayCountry, setHolidayCountry] = useState<HolidayCountry>(() => {
    try {
      return parseHolidayCountry(window.localStorage.getItem('apitime:calendar_country:v1'));
    } catch {
      return 'FR';
    }
  });

  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [explorerPreset, setExplorerPreset] = useState<ExplorerPreset | null>(null);

  const { now, sync, calibrate } = useServerClock();
  const timerStore = useTimerStore();
  const calendarNotes = useCalendarNotes(activeTimezone, timerStore.soundEnabled);

  useEffect(() => {
    const runningTimer = timerStore.timers.find((t) => t.status === 'running');
    if (runningTimer) {
      const snap = computeTimerRemaining(runningTimer, timerStore.nowMs);
      document.title = `${snap.formattedHms} · ${runningTimer.label} — APITime`;
      return;
    }
    const prioritySw = pickPriorityRunningStopwatch(timerStore.stopwatches);
    if (prioritySw) {
      const swStats = computeStopwatchStats(prioritySw, timerStore.nowMs);
      document.title = `${swStats.formattedHms} · ${prioritySw.label} — APITime`;
      return;
    }
    document.title = 'APITime — Time-tracking tool with JSON API';
  }, [timerStore.timers, timerStore.stopwatches, timerStore.nowMs]);

  // Re-detect OS/device timezone when window regains focus or visibility
  useEffect(() => {
    const syncDeviceTz = () => {
      const latest = detectDeviceTimezone();
      setDeviceTimezone((prev) => (prev === latest ? prev : latest));
    };
    window.addEventListener('focus', syncDeviceTz);
    document.addEventListener('visibilitychange', syncDeviceTz);
    return () => {
      window.removeEventListener('focus', syncDeviceTz);
      document.removeEventListener('visibilitychange', syncDeviceTz);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('apitime:dark', JSON.stringify(isDark));
    } catch {
      // ignore
    }
  }, [isDark]);

  useEffect(() => {
    try {
      window.localStorage.setItem('apitime:tz_mode', JSON.stringify(tzMode));
      if (tzMode === 'manual') {
        window.localStorage.setItem('apitime:tz', JSON.stringify(manualTimezone));
      }
    } catch {
      // ignore
    }
  }, [tzMode, manualTimezone]);

  // Sync URL query params (?view=...&tz=...) for shareable links without breaking direct routes
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (activeView === 'clock') {
        url.searchParams.delete('view');
      } else {
        url.searchParams.set('view', activeView);
      }
      if (tzMode === 'manual' && manualTimezone) {
        url.searchParams.set('tz', manualTimezone);
      } else {
        url.searchParams.delete('tz');
      }
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextUrl !== currentUrl) {
        window.history.replaceState(null, '', nextUrl);
      }
    } catch {
      // ignore
    }
  }, [activeView, tzMode, manualTimezone]);

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      setActiveView(parseViewParam(params.get('view')) ?? 'clock');
      const urlTz = params.get('tz');
      const resolved = urlTz ? resolveLocationQuery({ tz: urlTz }) : null;
      if (resolved) {
        setManualTimezone(resolved.timezone);
        setTzMode('manual');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('apitime:pinned:v2', JSON.stringify(pinnedSlugs));
    } catch {
      // ignore
    }
  }, [pinnedSlugs]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'apitime:comparator_targets',
        JSON.stringify(comparatorTargets)
      );
    } catch {
      // ignore
    }
  }, [comparatorTargets]);

  useEffect(() => {
    try {
      window.localStorage.setItem('apitime:24h', JSON.stringify(use24h));
    } catch {
      // ignore
    }
  }, [use24h]);

  const baseSnapshot = useMemo(
    () => getTimeSnapshot(activeTimezone, now, null, false),
    [activeTimezone, now]
  );

  // Memoize next DST transition by timezone + date so we never recompute it every tick
  const nextDstTransition = useMemo(
    () => findNextDstTransition(now, activeTimezone),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTimezone, baseSnapshot.date]
  );

  const mainSnapshot = useMemo(
    () => ({
      ...baseSnapshot,
      nextDstTransition,
    }),
    [baseSnapshot, nextDstTransition]
  );

  const handleSelectTimezone = (tz: string) => {
    const currentDevice = detectDeviceTimezone();
    setDeviceTimezone(currentDevice);
    if (tz === currentDevice) {
      setTzMode('auto');
    } else {
      setManualTimezone(tz);
      setTzMode('manual');
    }
  };

  const handleUseDeviceTimezone = () => {
    setDeviceTimezone(detectDeviceTimezone());
    setTzMode('auto');
  };

  const handleAddCity = (slug: string) => {
    setPinnedSlugs((prev) => (prev.includes(slug) ? prev : [...prev, slug]));
  };

  const handleRemoveCity = (slug: string) => {
    setPinnedSlugs((prev) => prev.filter((s) => s !== slug));
  };

  const handleAddComparatorTarget = (targetId: string) => {
    setComparatorTargets((prev) => (prev.includes(targetId) ? prev : [...prev, targetId]));
  };

  const handleRemoveComparatorTarget = (targetId: string) => {
    setComparatorTargets((prev) => prev.filter((id) => id !== targetId));
  };

  const openExplorerWithZone = (tz: string) => {
    setExplorerPreset({
      endpoint: 'time',
      tz,
      nonce: Date.now(),
    });
    setActiveView('api');
  };

  const openExplorerWithConvert = (from: string, to: string, dt: string) => {
    setExplorerPreset({
      endpoint: 'converttz',
      from,
      to,
      dt,
      nonce: Date.now(),
    });
    setActiveView('api');
  };

  const openExplorerWithInstantConvert = (
    value: string,
    tz: string,
    unit: InstantUnitOption
  ) => {
    setExplorerPreset({
      endpoint: 'convert',
      value,
      tz,
      unit,
      nonce: Date.now(),
    });
    setActiveView('api');
  };

  const openExplorerPreset = (preset: Omit<ExplorerPreset, 'nonce'>) => {
    setExplorerPreset({
      ...preset,
      nonce: Date.now(),
    });
    setActiveView('api');
  };

  const currentBackupPayload = useMemo(
    () =>
      buildBackupPayload({
        tzMode,
        manualTimezone,
        use24h,
        isDark,
        pinnedSlugs,
        comparatorTargets,
        holidayCountry,
        soundEnabled: timerStore.soundEnabled,
        calendarNotes: calendarNotes.notes,
        timers: timerStore.timers,
        stopwatches: timerStore.stopwatches,
      }),
    [
      tzMode,
      manualTimezone,
      use24h,
      isDark,
      pinnedSlugs,
      comparatorTargets,
      holidayCountry,
      timerStore.soundEnabled,
      timerStore.timers,
      timerStore.stopwatches,
      calendarNotes.notes,
    ]
  );

  const handleApplyBackupImport = (
    payload: ApiTimeBackupPayload,
    options: { includeTimers: boolean }
  ) => {
    setTzMode(payload.preferences.tzMode);
    setManualTimezone(payload.preferences.manualTimezone);
    setUse24h(payload.preferences.use24h);
    setIsDark(payload.preferences.isDark);
    if (payload.preferences.pinnedSlugs.length > 0) {
      setPinnedSlugs(payload.preferences.pinnedSlugs);
    }
    setComparatorTargets(payload.preferences.comparatorTargets);
    setHolidayCountry(payload.preferences.holidayCountry);
    calendarNotes.replaceNotes(payload.calendarNotes);
    if (options.includeTimers) {
      timerStore.replaceStoreData(
        payload.timers,
        payload.stopwatches,
        payload.preferences.soundEnabled
      );
    } else {
      timerStore.setSoundEnabled(payload.preferences.soundEnabled);
    }
  };

  const activeTimerIndicator = useMemo<ActiveTimerIndicator | null>(() => {
    if (timerStore.ringingTimerIds.length > 0) {
      const ringingTimer =
        timerStore.timers.find((t) => timerStore.ringingTimerIds.includes(t.id)) ??
        timerStore.timers[0];
      return {
        text: `Sonnerie · ${ringingTimer ? ringingTimer.label : 'Minuteur'}`,
        ariaLabel: `Sonnerie en cours (${ringingTimer ? ringingTimer.label : 'Minuteur'}) — ouvrir l’onglet Minuteur`,
        isFinished: true,
        isRinging: true,
      };
    }
    const finishedTimer = timerStore.timers.find((t) => t.status === 'finished');
    if (finishedTimer) {
      return {
        text: `Terminé · ${finishedTimer.label}`,
        ariaLabel: `Minuteur terminé (${finishedTimer.label}) — ouvrir l’onglet Minuteur`,
        isFinished: true,
      };
    }
    const runningTimer = timerStore.timers.find((t) => t.status === 'running');
    const runningStopwatches = timerStore.stopwatches.filter((sw) => sw.status === 'running');
    const prioritySw = pickPriorityRunningStopwatch(timerStore.stopwatches);

    if (runningTimer) {
      const snap = computeTimerRemaining(runningTimer, timerStore.nowMs);
      if (runningStopwatches.length > 0 && prioritySw) {
        return {
          text: `${snap.formattedHms} · +${runningStopwatches.length} chrono${runningStopwatches.length > 1 ? 's' : ''}`,
          ariaLabel: `Minuteur (${runningTimer.label} : ${snap.formattedHms}) et ${runningStopwatches.length} chronomètre(s) en cours — ouvrir l’onglet Minuteur`,
        };
      }
      return {
        text: snap.formattedHms,
        ariaLabel: `Minuteur en cours (${runningTimer.label} : ${snap.formattedHms}) — ouvrir l’onglet Minuteur`,
      };
    }
    if (prioritySw) {
      const firstStats = computeStopwatchStats(prioritySw, timerStore.nowMs);
      const countPrefix =
        runningStopwatches.length > 1 ? `${runningStopwatches.length} chronos ·` : 'Chrono';
      return {
        text: `${countPrefix} ${firstStats.formattedHms}`,
        ariaLabel:
          runningStopwatches.length > 1
            ? `${runningStopwatches.length} chronomètres en cours (prioritaire : ${prioritySw.label} à ${firstStats.formattedHms}) — ouvrir l’onglet Minuteur`
            : `Chronomètre en cours (${prioritySw.label} : ${firstStats.formattedHms}) — ouvrir l’onglet Minuteur`,
      };
    }
    return null;
  }, [timerStore.timers, timerStore.stopwatches, timerStore.nowMs, timerStore.ringingTimerIds]);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-slate-50 text-slate-900 dark:bg-[#0B0E17] dark:text-slate-100">
      <TopBar
        activeView={activeView}
        isDark={isDark}
        activeTimerIndicator={activeTimerIndicator}
        onToggleDark={() => setIsDark((v) => !v)}
        onNavigate={setActiveView}
        onStopAlarms={timerStore.stopAllAlarms}
        onOpenBackup={() => setBackupModalOpen(true)}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {activeView === 'clock' && (
          <div className="space-y-10">
            <ClockHero
              snapshot={mainSnapshot}
              now={now}
              sync={sync}
              use24h={use24h}
              isAutoTimezone={tzMode === 'auto'}
              deviceTimezone={deviceTimezone}
              onToggle24h={() => setUse24h((v) => !v)}
              onCalibrate={calibrate}
              onSelectTimezone={handleSelectTimezone}
              onUseDeviceTimezone={handleUseDeviceTimezone}
              onOpenApiForZone={openExplorerWithZone}
            />

            <WorldClocksGrid
              now={now}
              activeTimezone={mainSnapshot.timezone}
              activeOffsetSeconds={mainSnapshot.utcOffsetSeconds}
              activeDate={mainSnapshot.date}
              pinnedSlugs={pinnedSlugs}
              use24h={use24h}
              onSelectTimezone={handleSelectTimezone}
              onAddCity={handleAddCity}
              onRemoveCity={handleRemoveCity}
            />
          </div>
        )}

        {activeView === 'compare' && (
          <TimezoneComparator
            targetIds={comparatorTargets}
            defaultBaseTimezone={activeTimezone}
            use24h={use24h}
            onAddTarget={handleAddComparatorTarget}
            onRemoveTarget={handleRemoveComparatorTarget}
            onOpenApiConvert={openExplorerWithConvert}
          />
        )}

        {activeView === 'calendar' && (
          <CalendarView
            now={now}
            activeTimezone={activeTimezone}
            notes={calendarNotes.notes}
            holidayCountry={holidayCountry}
            onChangeHolidayCountry={setHolidayCountry}
            onAddNote={calendarNotes.addNote}
            onDeleteNote={calendarNotes.deleteNote}
            onOpenApiPreset={openExplorerPreset}
          />
        )}

        {activeView === 'timers' && (
          <TimersView store={timerStore} activeTimezone={activeTimezone} />
        )}

        {activeView === 'convert' && (
          <FormatConverterView
            defaultTimezone={activeTimezone}
            onOpenApiInstantConvert={openExplorerWithInstantConvert}
          />
        )}

        {activeView === 'api' && <ApiExplorer preset={explorerPreset} />}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0B0E17] dark:text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            apitime · Données horaires officielles IANA · Éphémérides solaires NOAA
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveView('clock')}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Horloge
            </button>
            <button
              type="button"
              onClick={() => setActiveView('compare')}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Fuseaux horaires
            </button>
            <button
              type="button"
              onClick={() => setActiveView('calendar')}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Calendrier
            </button>
            <button
              type="button"
              onClick={() => setActiveView('timers')}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Minuteur &amp; Chrono
            </button>
            <button
              type="button"
              onClick={() => setActiveView('convert')}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Unix &harr; ISO 8601
            </button>
            <button
              type="button"
              onClick={() => setActiveView('api')}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              API &amp; Documentation
            </button>
            <button
              type="button"
              onClick={() => setBackupModalOpen(true)}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Sauvegarde JSON
            </button>
          </div>
        </div>
      </footer>
      <BackupModal
        isOpen={backupModalOpen}
        currentBackup={currentBackupPayload}
        onClose={() => setBackupModalOpen(false)}
        onApplyImport={handleApplyBackupImport}
      />
      <OfflineIndicator />
    </div>
  );
}
