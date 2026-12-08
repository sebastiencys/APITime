import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  RefreshCw,
  Copy,
  Check,
  ArrowUpRight,
  Sunrise,
  Clock,
  Globe,
  LocateFixed,
} from 'lucide-react';
import {
  TimeSnapshot,
  ZoneSearchResult,
  searchTimezones,
} from '../lib/timeEngine.ts';
import type { SyncMetrics } from '../lib/useServerClock.ts';

interface ClockHeroProps {
  snapshot: TimeSnapshot;
  now: Date;
  sync: SyncMetrics;
  use24h: boolean;
  isAutoTimezone: boolean;
  deviceTimezone: string;
  onToggle24h: () => void;
  onCalibrate: () => void;
  onSelectTimezone: (tz: string) => void;
  onUseDeviceTimezone: () => void;
  onOpenApiForZone: (tz: string) => void;
}

export const ClockHero: React.FC<ClockHeroProps> = ({
  snapshot,
  now,
  sync,
  use24h,
  isAutoTimezone,
  deviceTimezone,
  onToggle24h,
  onCalibrate,
  onSelectTimezone,
  onUseDeviceTimezone,
  onOpenApiForZone,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeSearchIndex, setActiveSearchIndex] = useState(0);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const searchResults = useMemo<ZoneSearchResult[]>(() => {
    return searchTimezones(searchQuery, now, 12);
  }, [searchQuery, now]);

  useEffect(() => {
    setActiveSearchIndex(0);
  }, [searchResults]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          searchInputRef.current?.focus();
          setDropdownOpen(true);
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleGlobalKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleGlobalKey);
    };
  }, []);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  // Format main clock display (24h or 12h)
  const rawHour = Number(snapshot.hours);
  const displayHour = use24h
    ? snapshot.hours
    : String(rawHour % 12 === 0 ? 12 : rawHour % 12).padStart(2, '0');
  const amPm = rawHour >= 12 ? 'PM' : 'AM';

  // Full readable French date
  const fullFrenchDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        timeZone: snapshot.timezone,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(now);
    } catch {
      return `${snapshot.dayOfWeekName} ${snapshot.date}`;
    }
  }, [now, snapshot.timezone, snapshot.dayOfWeekName, snapshot.date]);

  // Calibration status text (factual, unboxed)
  const calibrationSummary = useMemo(() => {
    if (sync.error) {
      return `Mode hors-ligne local (${sync.error})`;
    }
    if (sync.syncing && sync.lastSyncedAt === null) {
      return 'Calibrage sur l’horloge serveur en cours…';
    }
    const absMs = Math.abs(sync.offsetMs);
    if (absMs <= 150) {
      return `Votre horloge est exacte · écart ${sync.offsetMs >= 0 ? '+' : ''}${sync.offsetMs} ms · latence ${sync.latencyMs} ms`;
    }
    const secStr = (absMs / 1000).toFixed(3);
    const direction = sync.offsetMs > 0 ? 'retard' : 'avance';
    return `Votre horloge locale a ${secStr} s de ${direction} · latence ${sync.latencyMs} ms`;
  }, [sync]);

  // Next DST date formatted in French
  const nextDstLabel = useMemo(() => {
    if (!snapshot.nextDstTransition) {
      return 'Aucun changement d’heure prévu';
    }
    const d = new Date(snapshot.nextDstTransition.atIso);
    const formatted = new Intl.DateTimeFormat('fr-FR', {
      timeZone: snapshot.timezone,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(d);
    const dir =
      snapshot.nextDstTransition.direction === 'spring_forward' ? '+1h (été)' : '-1h (hiver)';
    return `${formatted} · ${dir}`;
  }, [snapshot.nextDstTransition, snapshot.timezone]);

  const apiEndpointPath = `/api/v1/time?tz=${encodeURIComponent(snapshot.timezone)}`;
  const fullApiUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${apiEndpointPath}` : apiEndpointPath;

  return (
    <section aria-label="Horloge atomique calibrée" className="space-y-8">
      {/* Workspace Utility Toolbar: Search + Format + Theme + Calibrate */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div ref={searchBoxRef} className="relative w-full sm:max-w-md">
          <label htmlFor="city-timezone-search" className="sr-only">
            Rechercher une ville ou un fuseau horaire IANA
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          />
          <input
            ref={searchInputRef}
            id="city-timezone-search"
            type="text"
            value={searchQuery}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setDropdownOpen(true);
            }}
            onKeyDown={(e) => {
              if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                setDropdownOpen(true);
                return;
              }
              if (e.key === 'ArrowDown' && searchResults.length > 0) {
                e.preventDefault();
                setActiveSearchIndex((prev) => (prev + 1) % searchResults.length);
              } else if (e.key === 'ArrowUp' && searchResults.length > 0) {
                e.preventDefault();
                setActiveSearchIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
              } else if (e.key === 'Enter' && searchResults.length > 0) {
                e.preventDefault();
                const chosen = searchResults[activeSearchIndex] ?? searchResults[0];
                onSelectTimezone(chosen.timezone);
                setSearchQuery('');
                setDropdownOpen(false);
              } else if (e.key === 'Escape') {
                setDropdownOpen(false);
              }
            }}
            placeholder="Rechercher une ville ou un fuseau (ex: Tokyo, Europe/Paris)…"
            className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400"
          />

          {dropdownOpen && (
            <div
              role="listbox"
              aria-label="Résultats de fuseaux horaires"
              className="absolute left-0 right-0 z-20 mt-1.5 max-h-80 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              {searchResults.length === 0 ? (
                <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                  Aucun fuseau trouvé pour « {searchQuery} ».
                </div>
              ) : (
                searchResults.map((item, idx) => {
                  const isHighlighted = idx === activeSearchIndex;
                  return (
                    <button
                      key={`${item.timezone}-${item.slug ?? 'iana'}`}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted || item.timezone === snapshot.timezone}
                      onMouseEnter={() => setActiveSearchIndex(idx)}
                      onClick={() => {
                        onSelectTimezone(item.timezone);
                        setSearchQuery('');
                        setDropdownOpen(false);
                      }}
                      className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-sm transition-colors ${
                        isHighlighted
                          ? 'bg-blue-50 dark:bg-sky-950/60'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="min-w-0 pr-4">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {item.city ?? item.timezone}
                        </span>
                        {item.country && (
                          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                            {item.country}
                          </span>
                        )}
                        <div className="truncate font-mono text-xs text-slate-400 dark:text-slate-500">
                          {item.timezone}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-medium text-slate-600 tabular-nums shrink-0 dark:text-slate-300">
                        UTC{item.utcOffset}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Format d'affichage horaire"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <button
              type="button"
              onClick={() => !use24h && onToggle24h()}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                use24h
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              24 heures
            </button>
            <button
              type="button"
              onClick={() => use24h && onToggle24h()}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                !use24h
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              12 heures
            </button>
          </div>

          <button
            type="button"
            onClick={onCalibrate}
            aria-label="Resynchroniser l'horloge avec le serveur"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 ${sync.syncing ? 'animate-spin' : ''}`} />
            Synchroniser
          </button>
        </div>
      </div>

      {/* Primary Hero Clock Stage (Single Dominant Focal Anchor) */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-10 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-baseline sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-50">
              {snapshot.city
                ? `Heure exacte à ${snapshot.city}${snapshot.country ? `, ${snapshot.country}` : ''}`
                : `Heure exacte — ${snapshot.timezone}`}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {calibrationSummary}
            </p>
          </div>
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <div className="font-mono text-sm font-medium text-slate-600 dark:text-slate-300">
              {snapshot.timezone}
              {isAutoTimezone && (
                <span className="font-sans text-xs font-normal text-slate-400 dark:text-slate-500">
                  {' '}· Fuseau de l’appareil
                </span>
              )}
            </div>
            {!isAutoTimezone && (
              <button
                type="button"
                onClick={onUseDeviceTimezone}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
              >
                <LocateFixed aria-hidden="true" className="h-3.5 w-3.5" />
                Revenir au fuseau local ({deviceTimezone})
              </button>
            )}
          </div>
        </div>

        {/* Giant Calibrated Time Readout */}
        <div className="my-8 flex flex-wrap items-baseline gap-x-4 gap-y-2">
          <div
            data-testid="main-clock-readout"
            className="font-mono text-[clamp(3.25rem,10vw,7.5rem)] leading-none font-bold tracking-tight text-slate-950 tabular-nums dark:text-white"
          >
            {displayHour}
            <span className="text-slate-400 dark:text-slate-600">:</span>
            {snapshot.minutes}
            <span className="text-slate-400 dark:text-slate-600">:</span>
            <span className="text-blue-600 dark:text-sky-400">{snapshot.seconds}</span>
          </div>
          {!use24h && (
            <span className="font-mono text-2xl font-semibold text-slate-500 dark:text-slate-400">
              {amPm}
            </span>
          )}
        </div>

        {/* Clean Unboxed Metadata Strip */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-5 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <span className="inline-block font-semibold first-letter:uppercase text-slate-900 dark:text-slate-100">
            {fullFrenchDate}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span className="font-mono tabular-nums">UTC{snapshot.utcOffset}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span>{snapshot.abbreviation}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span>Semaine {snapshot.weekNumber}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span>Jour {snapshot.dayOfYear} de l’année</span>
        </div>

        {/* Live API Quick Access Bar */}
        <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="font-mono font-semibold text-blue-600 shrink-0 dark:text-sky-400">
              GET
            </span>
            <code className="truncate font-mono text-slate-700 dark:text-slate-300">
              {apiEndpointPath}
            </code>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copyValue('endpoint', fullApiUrl)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copiedField === 'endpoint' ? (
                <>
                  <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
                  URL copiée
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                  Copier l’URL API
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onOpenApiForZone(snapshot.timezone)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              Voir le JSON
              <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Telemetry & Astronomy Detail Grid (Single-Elevation Hairline Grid, No Nested Cards) */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/70">
        {/* Cell 1: Solar Cycle */}
        <div className="p-5 sm:border-b sm:border-r lg:border-b-0 border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Sunrise aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Soleil &amp; durée du jour</span>
          </div>
          {snapshot.solar ? (
            snapshot.solar.polarStatus === 'normal' ? (
              <div className="mt-2.5 space-y-1">
                <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {snapshot.solar.sunrise} <span className="text-slate-400">→</span> {snapshot.solar.sunset}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>Durée : {snapshot.solar.dayLengthFormatted}</span>
                  <span aria-hidden="true">·</span>
                  <span>Midi : {snapshot.solar.solarNoon}</span>
                </div>
              </div>
            ) : (
              <div className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                {snapshot.solar.polarStatus === 'polar_day' ? 'Jour polaire (24h)' : 'Nuit polaire (0h)'}
              </div>
            )
          ) : (
            <div className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              Sélectionnez une ville référencée pour les éphémérides solaires.
            </div>
          )}
        </div>

        {/* Cell 2: DST & Transitions */}
        <div className="p-5 sm:border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Heure d’été (DST)</span>
          </div>
          <div className="mt-2.5 space-y-1">
            <div className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {snapshot.isDst ? 'Active (+1h)' : 'Heure standard (hiver)'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Prochaine : {nextDstLabel}
            </div>
          </div>
        </div>

        {/* Cell 3: Unix & Epoch */}
        <div className="p-5 sm:border-r border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Timestamp Unix</span>
            <button
              type="button"
              onClick={() => copyValue('unix', String(snapshot.unixSeconds))}
              className="text-blue-600 hover:underline dark:text-sky-400"
            >
              {copiedField === 'unix' ? 'Copié' : 'Copier'}
            </button>
          </div>
          <div className="mt-2.5 space-y-1">
            <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {snapshot.unixSeconds}
            </div>
            <div className="truncate font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              UTC : {snapshot.utcIso.slice(0, 19)}Z
            </div>
          </div>
        </div>

        {/* Cell 4: ISO 8601 & Coordinates */}
        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Globe aria-hidden="true" className="h-3.5 w-3.5" />
              ISO 8601 &amp; Repères
            </span>
            <button
              type="button"
              onClick={() => copyValue('iso', snapshot.datetimeIso)}
              className="text-blue-600 hover:underline dark:text-sky-400"
            >
              {copiedField === 'iso' ? 'Copié' : 'Copier'}
            </button>
          </div>
          <div className="mt-2.5 space-y-1">
            <div className="truncate font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {snapshot.date}T{snapshot.time}{snapshot.utcOffset}
            </div>
            <div className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {snapshot.coordinates
                ? `${snapshot.coordinates.lat.toFixed(2)}°, ${snapshot.coordinates.lon.toFixed(2)}°`
                : `Décalage ${snapshot.utcOffsetSeconds >= 0 ? '+' : ''}${snapshot.utcOffsetSeconds} s`}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
