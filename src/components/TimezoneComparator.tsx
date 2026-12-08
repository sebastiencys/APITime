import React, { useState, useMemo, useRef, useEffect } from 'react';
import { ArrowRightLeft, Copy, Check, Search, X } from 'lucide-react';
import { WORLD_CITIES, CityEntry } from '../lib/cities.ts';
import {
  parseDateInTimezone,
  getTimeSnapshot,
  formatDeltaSeconds,
  resolveLocationQuery,
  buildTimelineGrid,
  searchTimezones,
  ConversionResult,
  TimelineTargetInput,
} from '../lib/timeEngine.ts';
import { TimelineGridView } from './TimelineGridView.tsx';
import { TimezoneAutocomplete } from './TimezoneAutocomplete.tsx';

interface TimezoneComparatorProps {
  targetIds: string[];
  defaultBaseTimezone: string;
  use24h: boolean;
  onAddTarget: (targetId: string) => void;
  onRemoveTarget: (targetId: string) => void;
  onOpenApiConvert: (from: string, to: string, dt: string) => void;
}

function formatHourMinute(hoursStr: string, minutesStr: string, use24h: boolean, secondsStr?: string): string {
  const secPart = secondsStr !== undefined ? `:${secondsStr}` : '';
  if (use24h) return `${hoursStr}:${minutesStr}${secPart}`;
  const raw = Number(hoursStr);
  const h12 = raw % 12 === 0 ? 12 : raw % 12;
  const suffix = raw >= 12 ? 'PM' : 'AM';
  return `${String(h12).padStart(2, '0')}:${minutesStr}${secPart} ${suffix}`;
}

export const TimezoneComparator: React.FC<TimezoneComparatorProps> = ({
  targetIds,
  defaultBaseTimezone,
  use24h,
  onAddTarget,
  onRemoveTarget,
  onOpenApiConvert,
}) => {
  const [baseTimezone, setBaseTimezone] = useState<string>(defaultBaseTimezone);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  });
  const [minutesOfDay, setMinutesOfDay] = useState<number>(14 * 60); // 14:00 default

  // Direct API Converter state
  const [fromTz, setFromTz] = useState<string>('Europe/Paris');
  const [toTz, setToTz] = useState<string>('America/New_York');
  const [dtSide, setDtSide] = useState<'source' | 'target'>('source');
  const [dtInput, setDtInput] = useState<string>(() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}T14:30:00`;
  });
  const [apiResult, setApiResult] = useState<{
    data: ConversionResult;
    side: 'source' | 'target';
  } | null>(null);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [comparatorWindow, setComparatorWindow] = useState<12 | 24>(24);
  const [converterWindow, setConverterWindow] = useState<12 | 24>(12);
  const [targetQuery, setTargetQuery] = useState('');
  const [targetDropdownOpen, setTargetDropdownOpen] = useState(false);
  const [targetActiveIndex, setTargetActiveIndex] = useState(0);
  const targetSearchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (targetSearchRef.current && !targetSearchRef.current.contains(e.target as Node)) {
        setTargetDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const sliderTime24h = useMemo(() => {
    const hh = String(Math.floor(minutesOfDay / 60)).padStart(2, '0');
    const mm = String(minutesOfDay % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }, [minutesOfDay]);

  const sliderTimeFormatted = useMemo(() => {
    const [hh, mm] = sliderTime24h.split(':');
    return formatHourMinute(hh, mm, use24h);
  }, [sliderTime24h, use24h]);

  const simulatedInstant = useMemo(() => {
    return (
      parseDateInTimezone(`${selectedDate}T${sliderTime24h}:00`, baseTimezone) ??
      new Date()
    );
  }, [selectedDate, sliderTime24h, baseTimezone]);

  const baseSnapshot = useMemo(
    () => getTimeSnapshot(baseTimezone, simulatedInstant, null, false),
    [baseTimezone, simulatedInstant]
  );

  const resolvedTargets = useMemo(() => {
    return targetIds
      .map((id) => {
        const city = WORLD_CITIES.find((c) => c.slug === id);
        if (city) {
          return {
            id: city.slug,
            timezone: city.timezone,
            label: city.name,
            country: city.country,
            cityEntry: city as CityEntry | null,
          };
        }
        const resolved = resolveLocationQuery({ tz: id });
        if (!resolved) return null;
        return {
          id,
          timezone: resolved.timezone,
          label:
            resolved.cityEntry?.name ??
            resolved.timezone.split('/').pop()?.replace(/_/g, ' ') ??
            resolved.timezone,
          country: resolved.cityEntry?.country ?? resolved.timezone.split('/')[0] ?? null,
          cityEntry: resolved.cityEntry,
        };
      })
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
  }, [targetIds]);

  const availableTargetResults = useMemo(() => {
    const existingSet = new Set(targetIds);
    return searchTimezones(targetQuery, simulatedInstant, 24)
      .filter((item) => {
        const candidateId = item.slug ?? item.timezone;
        return !existingSet.has(candidateId);
      })
      .slice(0, 12);
  }, [targetQuery, simulatedInstant, targetIds]);

  useEffect(() => {
    setTargetActiveIndex(0);
  }, [availableTargetResults]);

  const comparedRows = useMemo(() => {
    return resolvedTargets.map((target) => {
      const snap = getTimeSnapshot(target.timezone, simulatedInstant, target.cityEntry, false);

      let dayLabel = 'Même jour';
      if (snap.date > baseSnapshot.date) dayLabel = '+1 jour';
      else if (snap.date < baseSnapshot.date) dayLabel = '-1 jour';

      return {
        target,
        snap,
        delta: formatDeltaSeconds(snap.utcOffsetSeconds - baseSnapshot.utcOffsetSeconds),
        dayLabel,
      };
    });
  }, [resolvedTargets, simulatedInstant, baseSnapshot]);

  const comparatorTimeline = useMemo(() => {
    const baseResolved = resolveLocationQuery({ tz: baseTimezone });
    const baseTzCanonical = baseResolved?.timezone ?? baseTimezone;

    const targets: TimelineTargetInput[] = [
      {
        id: '__reference__',
        timezone: baseTzCanonical,
        cityEntry: baseResolved?.cityEntry ?? null,
        label: baseResolved?.cityEntry?.name ?? baseTimezone,
        isReference: true,
      },
      ...resolvedTargets
        .filter((t) => t.timezone.toLowerCase() !== baseTzCanonical.toLowerCase())
        .map((target) => ({
          id: target.id,
          timezone: target.timezone,
          cityEntry: target.cityEntry,
          label: target.label,
          isReference: false,
        })),
    ];

    return buildTimelineGrid(
      baseTzCanonical,
      targets,
      simulatedInstant,
      comparatorWindow
    );
  }, [baseTimezone, resolvedTargets, simulatedInstant, comparatorWindow]);

  const converterTimeline = useMemo(() => {
    const fromResolved = resolveLocationQuery({ tz: fromTz });
    const toResolved = resolveLocationQuery({ tz: toTz });
    if (!fromResolved || !toResolved) return null;

    const anchorTz = dtSide === 'source' ? fromResolved.timezone : toResolved.timezone;
    const instant = parseDateInTimezone(dtInput, anchorTz);
    if (!instant) return null;

    const targets: TimelineTargetInput[] = [
      {
        timezone: fromResolved.timezone,
        cityEntry: fromResolved.cityEntry,
        label: fromResolved.cityEntry?.name ?? fromResolved.timezone,
        isReference: dtSide === 'source',
      },
    ];
    if (toResolved.timezone.toLowerCase() !== fromResolved.timezone.toLowerCase()) {
      targets.push({
        timezone: toResolved.timezone,
        cityEntry: toResolved.cityEntry,
        label: toResolved.cityEntry?.name ?? toResolved.timezone,
        isReference: dtSide === 'target',
      });
    }

    return buildTimelineGrid(fromResolved.timezone, targets, instant, converterWindow);
  }, [fromTz, toTz, dtInput, dtSide, converterWindow]);

  const effectiveApiFrom = dtSide === 'source' ? fromTz : toTz;
  const effectiveApiTo = dtSide === 'source' ? toTz : fromTz;

  const runApiConversion = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiLoading(true);
    setApiError(null);
    try {
      const url = `/api/v1/converttz?from=${encodeURIComponent(effectiveApiFrom)}&to=${encodeURIComponent(effectiveApiTo)}&dt=${encodeURIComponent(dtInput)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) {
        setApiError(data.message || 'Erreur lors de la conversion');
        setApiResult(null);
      } else {
        setApiResult({ data: data as ConversionResult, side: dtSide });
      }
    } catch {
      setApiError('Impossible de joindre l’API de conversion.');
    } finally {
      setApiLoading(false);
    }
  };

  const convertUrlPath = `/api/v1/converttz?from=${encodeURIComponent(effectiveApiFrom)}&to=${encodeURIComponent(effectiveApiTo)}&dt=${encodeURIComponent(dtInput)}`;

  return (
    <div className="space-y-8">
      {/* Section 1: 24h Interactive Meeting & Timeline Scrubber */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Fuseaux horaires &amp; Conversion
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Faites glisser le curseur horaire pour planifier une réunion ou visualiser les décalages sur 24 heures.
            </p>
          </div>
          <div className="font-mono text-2xl font-bold text-blue-600 tabular-nums dark:text-sky-400">
            {sliderTimeFormatted}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="comparator-base-tz"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Fuseau de référence
            </label>
            <div className="mt-1.5">
              <TimezoneAutocomplete
                id="comparator-base-tz"
                value={baseTimezone}
                onChange={setBaseTimezone}
                now={simulatedInstant}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="comparator-date"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Date de référence
            </label>
            <input
              id="comparator-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="comparator-time-slider"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Heure locale de référence ({sliderTimeFormatted})
            </label>
            <input
              id="comparator-time-slider"
              type="range"
              min={0}
              max={23 * 60 + 45}
              step={15}
              value={minutesOfDay}
              onChange={(e) => setMinutesOfDay(Number(e.target.value))}
              className="mt-3.5 w-full accent-blue-600 dark:accent-sky-400"
            />
          </div>
        </div>

        {/* Target timezones search bar (independent of pinned world clocks) */}
        <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Fuseaux cibles comparés ({resolvedTargets.length})
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Liste indépendante des horloges mondiales épinglées.
            </p>
          </div>

          <div ref={targetSearchRef} className="relative w-full sm:w-80">
            <label htmlFor="add-comparator-target" className="sr-only">
              Ajouter un fuseau horaire cible aux fuseaux comparés
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              id="add-comparator-target"
              type="text"
              value={targetQuery}
              onFocus={() => setTargetDropdownOpen(true)}
              onChange={(e) => {
                setTargetQuery(e.target.value);
                setTargetDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (!targetDropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                  setTargetDropdownOpen(true);
                  return;
                }
                if (e.key === 'ArrowDown' && availableTargetResults.length > 0) {
                  e.preventDefault();
                  setTargetActiveIndex((prev) => (prev + 1) % availableTargetResults.length);
                } else if (e.key === 'ArrowUp' && availableTargetResults.length > 0) {
                  e.preventDefault();
                  setTargetActiveIndex(
                    (prev) => (prev - 1 + availableTargetResults.length) % availableTargetResults.length
                  );
                } else if (e.key === 'Enter' && availableTargetResults.length > 0) {
                  e.preventDefault();
                  const chosen = availableTargetResults[targetActiveIndex] ?? availableTargetResults[0];
                  onAddTarget(chosen.slug ?? chosen.timezone);
                  setTargetQuery('');
                  setTargetDropdownOpen(false);
                  setTargetActiveIndex(0);
                } else if (e.key === 'Escape') {
                  setTargetDropdownOpen(false);
                }
              }}
              placeholder="Ajouter une ville ou un fuseau cible…"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400"
            />

            {targetDropdownOpen && (
              <div
                role="listbox"
                aria-label="Fuseaux cibles disponibles"
                className="absolute left-0 right-0 z-20 mt-1.5 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                {availableTargetResults.length === 0 ? (
                  <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                    Aucun fuseau trouvé pour « {targetQuery} ».
                  </div>
                ) : (
                  availableTargetResults.map((item, idx) => {
                    const isHighlighted = idx === targetActiveIndex;
                    return (
                      <button
                        key={`${item.timezone}-${item.slug ?? 'iana'}`}
                        type="button"
                        role="option"
                        aria-selected={isHighlighted}
                        onMouseEnter={() => setTargetActiveIndex(idx)}
                        onClick={() => {
                          onAddTarget(item.slug ?? item.timezone);
                          setTargetQuery('');
                          setTargetDropdownOpen(false);
                          setTargetActiveIndex(0);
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
        </div>

        {/* Interactive 24h / 12h Timeline */}
        <div className="mt-6 border-t border-slate-100 pt-6 dark:border-slate-800">
          <TimelineGridView
            title="Timeline de conversion horaire"
            subtitle="Cliquez sur n’importe quel créneau pour aligner tous les fuseaux horaires."
            grid={comparatorTimeline}
            windowHours={comparatorWindow}
            use24h={use24h}
            onChangeWindow={setComparatorWindow}
            onRemoveRow={onRemoveTarget}
            onSelectInstant={(instantIso) => {
              const snap = getTimeSnapshot(baseTimezone, new Date(instantIso), null, false);
              setSelectedDate(snap.date);
              setMinutesOfDay(Number(snap.hours) * 60 + Number(snap.minutes));
            }}
          />
        </div>

        {/* Comparison Table */}
        {comparedRows.length === 0 ? (
          <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50/50 p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
            Aucun fuseau cible sélectionné. Utilisez le champ de recherche ci-dessus pour en ajouter.
          </div>
        ) : (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-3 pr-2 sm:pr-4">Ville &amp; fuseau</th>
                  <th className="px-2 py-3 sm:px-4">Heure locale</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Date</th>
                  <th className="px-2 py-3 text-right sm:px-4">Décalage</th>
                  <th className="pl-1 py-3 text-right sm:pl-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {comparedRows.map(({ target, snap, delta, dayLabel }) => (
                  <tr
                    key={target.id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-3.5 pr-2 sm:pr-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {target.label}
                        {target.country && (
                          <span className="ml-1.5 hidden text-xs font-normal text-slate-400 sm:inline dark:text-slate-500">
                            {target.country}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                        {snap.timezone} · UTC{snap.utcOffset}
                      </div>
                    </td>
                    <td className="px-2 py-3.5 sm:px-4">
                      <div className="font-mono text-base font-bold text-slate-950 tabular-nums sm:text-lg dark:text-white">
                        {formatHourMinute(snap.hours, snap.minutes, use24h)}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums sm:hidden dark:text-slate-400">
                        {snap.date} · {dayLabel}
                      </div>
                    </td>
                    <td className="hidden px-4 py-3.5 text-xs text-slate-600 tabular-nums sm:table-cell dark:text-slate-300">
                      <div>{snap.date}</div>
                      <div className="text-slate-400">{dayLabel}</div>
                    </td>
                    <td className="px-2 py-3.5 text-right font-mono text-xs font-medium text-slate-700 tabular-nums sm:px-4 dark:text-slate-300">
                      {delta === '0h' ? 'Référence' : delta}
                    </td>
                    <td className="pl-1 py-3.5 text-right sm:pl-2">
                      <button
                        type="button"
                        onClick={() => onRemoveTarget(target.id)}
                        aria-label={`Retirer ${target.label} des fuseaux horaires`}
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <X aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 2: Exact API Conversion Form (/api/v1/converttz) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900/70">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Conversion exacte via l’API
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Convertissez une date précise entre deux fuseaux horaires en interrogeant directement <code className="font-mono text-xs">GET /api/v1/converttz</code>.
        </p>

        <form
          onSubmit={runApiConversion}
          className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-[1fr_1fr_1.3fr_auto] md:items-end"
        >
          <div className="flex flex-col">
            <div className="flex min-h-7 items-center">
              <label
                htmlFor="convert-from"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Fuseau source (from)
              </label>
            </div>
            <div className="mt-1.5">
              <TimezoneAutocomplete
                id="convert-from"
                value={fromTz}
                onChange={setFromTz}
              />
            </div>
          </div>

          <div className="flex flex-col">
            <div className="flex min-h-7 items-center">
              <label
                htmlFor="convert-to"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Fuseau cible (to)
              </label>
            </div>
            <div className="mt-1.5">
              <TimezoneAutocomplete
                id="convert-to"
                value={toTz}
                onChange={setToTz}
              />
            </div>
          </div>

          <div className="flex flex-col">
            <div className="flex min-h-7 items-center justify-between gap-2">
              <label
                htmlFor="convert-dt"
                className="whitespace-nowrap text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Date &amp; heure (ISO)
              </label>
              <div
                role="group"
                aria-label="Choisir si la date saisie est source ou cible"
                className="inline-flex shrink-0 rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-800"
              >
                <button
                  type="button"
                  data-testid="convert-side-source"
                  aria-pressed={dtSide === 'source'}
                  onClick={() => setDtSide('source')}
                  className={`rounded px-2 py-0.5 transition-colors ${
                    dtSide === 'source'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Source
                </button>
                <button
                  type="button"
                  data-testid="convert-side-target"
                  aria-pressed={dtSide === 'target'}
                  onClick={() => setDtSide('target')}
                  className={`rounded px-2 py-0.5 transition-colors ${
                    dtSide === 'target'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Cible
                </button>
              </div>
            </div>
            <input
              id="convert-dt"
              type="text"
              aria-label={`Date et heure ${dtSide === 'source' ? 'source' : 'cible'} (ISO)`}
              value={dtInput}
              onChange={(e) => setDtInput(e.target.value)}
              placeholder="2026-12-01T14:30:00"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={apiLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-transparent bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 md:w-auto dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <ArrowRightLeft aria-hidden="true" className="h-4 w-4" />
              {apiLoading ? 'Conversion…' : 'Convertir'}
            </button>
          </div>
        </form>

        {apiError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
          >
            {apiError}
          </div>
        )}

        {apiResult && (() => {
          const sourceSnap =
            apiResult.side === 'source' ? apiResult.data.from : apiResult.data.to;
          const targetSnap =
            apiResult.side === 'source' ? apiResult.data.to : apiResult.data.from;
          const deltaFormatted = formatDeltaSeconds(
            targetSnap.utcOffsetSeconds - sourceSnap.utcOffsetSeconds
          );
          return (
            <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Source · {apiResult.side === 'source' ? 'heure saisie' : 'heure calculée'}
                </div>
                <div
                  data-testid="convert-result-source"
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    apiResult.side === 'target'
                      ? 'text-blue-600 dark:text-sky-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {sourceSnap.date}{' '}
                  {formatHourMinute(sourceSnap.hours, sourceSnap.minutes, use24h, sourceSnap.seconds)}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {sourceSnap.timezone} · UTC{sourceSnap.utcOffset}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Cible · {apiResult.side === 'target' ? 'heure saisie' : 'heure calculée'}
                </div>
                <div
                  data-testid="convert-result-target"
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    apiResult.side === 'source'
                      ? 'text-blue-600 dark:text-sky-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {targetSnap.date}{' '}
                  {formatHourMinute(targetSnap.hours, targetSnap.minutes, use24h, targetSnap.seconds)}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {targetSnap.timezone} · UTC{targetSnap.utcOffset}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Écart net</div>
                  <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    {deltaFormatted}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(`${window.location.origin}${convertUrlPath}`);
                        setCopiedUrl(true);
                        window.setTimeout(() => setCopiedUrl(false), 1800);
                      } catch {
                        // ignore
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedUrl ? 'Copié' : 'Copier l’URL'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenApiConvert(effectiveApiFrom, effectiveApiTo, dtInput)}
                    className="text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                  >
                    Voir dans l’explorateur
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {converterTimeline && (
          <div className="mt-6 border-t border-slate-100 pt-6 dark:border-slate-800">
            <TimelineGridView
              title="Timeline de conversion Source → Cible"
              subtitle={`Visualisez la correspondance heure par heure et cliquez sur un créneau pour mettre à jour l’heure ${dtSide === 'source' ? 'source' : 'cible'}.`}
              grid={converterTimeline}
              windowHours={converterWindow}
              use24h={use24h}
              onChangeWindow={setConverterWindow}
              onSelectInstant={(instantIso) => {
                const snap = getTimeSnapshot(
                  dtSide === 'source' ? fromTz : toTz,
                  new Date(instantIso),
                  null,
                  false
                );
                setDtInput(`${snap.date}T${snap.hours}:${snap.minutes}:00`);
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
};
