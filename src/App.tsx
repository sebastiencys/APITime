import { useState, useEffect, useMemo } from 'react';
import { TopBar, AppView } from './components/TopBar.tsx';
import { ClockHero } from './components/ClockHero.tsx';
import { WorldClocksGrid } from './components/WorldClocksGrid.tsx';
import { TimezoneComparator } from './components/TimezoneComparator.tsx';
import { CalendarView } from './components/CalendarView.tsx';
import { ApiExplorer, ExplorerPreset, ApiEndpointId } from './components/ApiExplorer.tsx';
import { ApiDocumentation } from './components/ApiDocumentation.tsx';
import { DEFAULT_PINNED_SLUGS } from './lib/cities.ts';
import {
  getTimeSnapshot,
  findNextDstTransition,
  isValidIanaTimezone,
  detectDeviceTimezone,
} from './lib/timeEngine.ts';
import { useServerClock } from './lib/useServerClock.ts';

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('clock');

  const [deviceTimezone, setDeviceTimezone] = useState<string>(() =>
    detectDeviceTimezone()
  );

  const [tzMode, setTzMode] = useState<'auto' | 'manual'>(() => {
    const mode = readStored<string>('apitime:tz_mode', 'auto');
    return mode === 'manual' ? 'manual' : 'auto';
  });

  const [manualTimezone, setManualTimezone] = useState<string>(() => {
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

  const [explorerPreset, setExplorerPreset] = useState<ExplorerPreset | null>(null);

  const { now, sync, calibrate } = useServerClock();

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
    setActiveView('explorer');
  };

  const openExplorerWithConvert = (from: string, to: string, dt: string) => {
    setExplorerPreset({
      endpoint: 'convert',
      from,
      to,
      dt,
      nonce: Date.now(),
    });
    setActiveView('explorer');
  };

  const openExplorerEndpoint = (endpoint: ApiEndpointId) => {
    setExplorerPreset({
      endpoint,
      nonce: Date.now(),
    });
    setActiveView('explorer');
  };

  const openExplorerPreset = (preset: Omit<ExplorerPreset, 'nonce'>) => {
    setExplorerPreset({
      ...preset,
      nonce: Date.now(),
    });
    setActiveView('explorer');
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-slate-50 text-slate-900 dark:bg-[#0B0E17] dark:text-slate-100">
      <TopBar
        activeView={activeView}
        isDark={isDark}
        onToggleDark={() => setIsDark((v) => !v)}
        onNavigate={setActiveView}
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
            onAddTarget={handleAddComparatorTarget}
            onRemoveTarget={handleRemoveComparatorTarget}
            onOpenApiConvert={openExplorerWithConvert}
          />
        )}

        {activeView === 'calendar' && (
          <CalendarView
            now={now}
            activeTimezone={activeTimezone}
            onOpenApiPreset={openExplorerPreset}
          />
        )}

        {activeView === 'explorer' && <ApiExplorer preset={explorerPreset} />}

        {activeView === 'docs' && (
          <ApiDocumentation onTryEndpoint={openExplorerEndpoint} />
        )}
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
              Comparateur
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
              onClick={() => setActiveView('explorer')}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Explorateur API
            </button>
            <button
              type="button"
              onClick={() => setActiveView('docs')}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Documentation
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
