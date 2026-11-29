import { useState, useEffect, useMemo } from 'react';
import { TopBar, AppView } from './components/TopBar.tsx';
import { ClockHero } from './components/ClockHero.tsx';
import { WorldClocksGrid } from './components/WorldClocksGrid.tsx';
import { TimezoneComparator } from './components/TimezoneComparator.tsx';
import { ApiExplorer, ExplorerPreset, ApiEndpointId } from './components/ApiExplorer.tsx';
import { ApiDocumentation } from './components/ApiDocumentation.tsx';
import { DEFAULT_PINNED_SLUGS } from './lib/cities.ts';
import {
  getTimeSnapshot,
  findNextDstTransition,
  isValidIanaTimezone,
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

  const [activeTimezone, setActiveTimezone] = useState<string>(() => {
    const saved = readStored<string>('apitime:tz', 'Europe/Paris');
    return isValidIanaTimezone(saved) ? saved : 'Europe/Paris';
  });

  const [pinnedSlugs, setPinnedSlugs] = useState<string[]>(() => {
    const saved = readStored<string[]>('apitime:pinned:v2', DEFAULT_PINNED_SLUGS);
    return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_PINNED_SLUGS;
  });

  const [use24h, setUse24h] = useState<boolean>(() =>
    readStored<boolean>('apitime:24h', true)
  );

  const [isDark, setIsDark] = useState<boolean>(() =>
    readStored<boolean>('apitime:dark', false)
  );

  const [explorerPreset, setExplorerPreset] = useState<ExplorerPreset | null>(null);

  const { now, sync, calibrate } = useServerClock();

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
      window.localStorage.setItem('apitime:tz', JSON.stringify(activeTimezone));
    } catch {
      // ignore
    }
  }, [activeTimezone]);

  useEffect(() => {
    try {
      window.localStorage.setItem('apitime:pinned:v2', JSON.stringify(pinnedSlugs));
    } catch {
      // ignore
    }
  }, [pinnedSlugs]);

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

  const handleAddCity = (slug: string) => {
    setPinnedSlugs((prev) => (prev.includes(slug) ? prev : [...prev, slug]));
  };

  const handleRemoveCity = (slug: string) => {
    setPinnedSlugs((prev) => prev.filter((s) => s !== slug));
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

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0E17] dark:text-slate-100">
      <TopBar activeView={activeView} onNavigate={setActiveView} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {activeView === 'clock' && (
          <div className="space-y-10">
            <ClockHero
              snapshot={mainSnapshot}
              now={now}
              sync={sync}
              use24h={use24h}
              isDark={isDark}
              onToggle24h={() => setUse24h((v) => !v)}
              onToggleDark={() => setIsDark((v) => !v)}
              onCalibrate={calibrate}
              onSelectTimezone={setActiveTimezone}
              onOpenApiForZone={openExplorerWithZone}
            />

            <WorldClocksGrid
              now={now}
              activeTimezone={mainSnapshot.timezone}
              activeOffsetSeconds={mainSnapshot.utcOffsetSeconds}
              activeDate={mainSnapshot.date}
              pinnedSlugs={pinnedSlugs}
              use24h={use24h}
              onSelectTimezone={setActiveTimezone}
              onAddCity={handleAddCity}
              onRemoveCity={handleRemoveCity}
            />
          </div>
        )}

        {activeView === 'compare' && (
          <TimezoneComparator
            pinnedSlugs={pinnedSlugs}
            defaultBaseTimezone={activeTimezone}
            onOpenApiConvert={openExplorerWithConvert}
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
          <div className="flex items-center gap-4">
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
