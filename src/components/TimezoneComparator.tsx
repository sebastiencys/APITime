import React, { useState, useMemo } from 'react';
import { ArrowRightLeft, Copy, Check } from 'lucide-react';
import { WORLD_CITIES, CityEntry } from '../lib/cities.ts';
import {
  parseDateInTimezone,
  getTimeSnapshot,
  formatDeltaSeconds,
  ConversionResult,
} from '../lib/timeEngine.ts';

interface TimezoneComparatorProps {
  pinnedSlugs: string[];
  defaultBaseTimezone: string;
  onOpenApiConvert: (from: string, to: string, dt: string) => void;
}

export const TimezoneComparator: React.FC<TimezoneComparatorProps> = ({
  pinnedSlugs,
  defaultBaseTimezone,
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
  const [dtInput, setDtInput] = useState<string>(() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}T14:30:00`;
  });
  const [apiResult, setApiResult] = useState<ConversionResult | null>(null);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const sliderTimeFormatted = useMemo(() => {
    const hh = String(Math.floor(minutesOfDay / 60)).padStart(2, '0');
    const mm = String(minutesOfDay % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }, [minutesOfDay]);

  const simulatedInstant = useMemo(() => {
    return (
      parseDateInTimezone(`${selectedDate}T${sliderTimeFormatted}:00`, baseTimezone) ??
      new Date()
    );
  }, [selectedDate, sliderTimeFormatted, baseTimezone]);

  const baseSnapshot = useMemo(
    () => getTimeSnapshot(baseTimezone, simulatedInstant, null, false),
    [baseTimezone, simulatedInstant]
  );

  const comparedRows = useMemo(() => {
    const cities = pinnedSlugs
      .map((s) => WORLD_CITIES.find((c) => c.slug === s))
      .filter((c): c is CityEntry => Boolean(c));

    return cities.map((city) => {
      const snap = getTimeSnapshot(city.timezone, simulatedInstant, city, false);
      const localMinutes = Number(snap.hours) * 60 + Number(snap.minutes);
      const isBusinessHours = localMinutes >= 9 * 60 && localMinutes < 18 * 60;
      const isEvening = localMinutes >= 18 * 60 && localMinutes < 22 * 60;
      const periodLabel = isBusinessHours
        ? 'Heures ouvrées'
        : isEvening
          ? 'Soirée'
          : 'Nuit';

      let dayLabel = 'Même jour';
      if (snap.date > baseSnapshot.date) dayLabel = '+1 jour';
      else if (snap.date < baseSnapshot.date) dayLabel = '-1 jour';

      return {
        city,
        snap,
        delta: formatDeltaSeconds(snap.utcOffsetSeconds - baseSnapshot.utcOffsetSeconds),
        periodLabel,
        isBusinessHours,
        dayLabel,
      };
    });
  }, [pinnedSlugs, simulatedInstant, baseSnapshot]);

  const runApiConversion = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiLoading(true);
    setApiError(null);
    try {
      const url = `/api/v1/convert?from=${encodeURIComponent(fromTz)}&to=${encodeURIComponent(toTz)}&dt=${encodeURIComponent(dtInput)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) {
        setApiError(data.message || 'Erreur lors de la conversion');
        setApiResult(null);
      } else {
        setApiResult(data as ConversionResult);
      }
    } catch {
      setApiError('Impossible de joindre l’API de conversion.');
    } finally {
      setApiLoading(false);
    }
  };

  const convertUrlPath = `/api/v1/convert?from=${encodeURIComponent(fromTz)}&to=${encodeURIComponent(toTz)}&dt=${encodeURIComponent(dtInput)}`;

  return (
    <div className="space-y-8">
      {/* Section 1: 24h Interactive Meeting & Timeline Scrubber */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Comparateur de fuseaux horaires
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
            <select
              id="comparator-base-tz"
              value={baseTimezone}
              onChange={(e) => setBaseTimezone(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {WORLD_CITIES.map((city) => (
                <option key={city.slug} value={city.timezone}>
                  {city.name} ({city.timezone})
                </option>
              ))}
            </select>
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

        {/* Comparison Table */}
        <div className="mt-6 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-3 pr-4">Ville &amp; fuseau</th>
                <th className="px-4 py-3">Heure locale</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Décalage</th>
                <th className="pl-4 py-3 text-right">Disponibilité</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {comparedRows.map(({ city, snap, delta, periodLabel, isBusinessHours, dayLabel }) => (
                <tr
                  key={city.slug}
                  className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <td className="py-3.5 pr-4">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {city.name}
                    </div>
                    <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      {city.timezone} · UTC{snap.utcOffset}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-lg font-bold text-slate-950 tabular-nums dark:text-white">
                    {snap.hours}:{snap.minutes}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                    <div>{snap.date}</div>
                    <div className="text-slate-400">{dayLabel}</div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs font-medium text-slate-700 tabular-nums dark:text-slate-300">
                    {delta === '0h' ? 'Référence' : delta}
                  </td>
                  <td className="pl-4 py-3.5 text-right">
                    <span
                      className={`text-xs font-medium ${
                        isBusinessHours
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {periodLabel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Exact API Conversion Form (/api/v1/convert) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900/70">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Conversion exacte via l’API
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Convertissez une date précise entre deux fuseaux horaires en interrogeant directement <code className="font-mono text-xs">GET /api/v1/convert</code>.
        </p>

        <form onSubmit={runApiConversion} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-4">
          <div>
            <label
              htmlFor="convert-from"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Fuseau source (from)
            </label>
            <select
              id="convert-from"
              value={fromTz}
              onChange={(e) => setFromTz(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {WORLD_CITIES.map((city) => (
                <option key={`from-${city.slug}`} value={city.timezone}>
                  {city.name} ({city.timezone})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="convert-to"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Fuseau cible (to)
            </label>
            <select
              id="convert-to"
              value={toTz}
              onChange={(e) => setToTz(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {WORLD_CITIES.map((city) => (
                <option key={`to-${city.slug}`} value={city.timezone}>
                  {city.name} ({city.timezone})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="convert-dt"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Date &amp; heure source (ISO)
            </label>
            <input
              id="convert-dt"
              type="text"
              value={dtInput}
              onChange={(e) => setDtInput(e.target.value)}
              placeholder="2026-12-01T14:30:00"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              disabled={apiLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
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

        {apiResult && (
          <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3 dark:border-slate-800">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Source</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {apiResult.from.date} {apiResult.from.time}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {apiResult.from.timezone} · UTC{apiResult.from.utcOffset}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Cible convertie</div>
              <div className="mt-1 font-mono text-xl font-bold text-blue-600 tabular-nums dark:text-sky-400">
                {apiResult.to.date} {apiResult.to.time}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {apiResult.to.timezone} · UTC{apiResult.to.utcOffset}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Écart net</div>
                <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {apiResult.offsetDeltaFormatted}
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
                  onClick={() => onOpenApiConvert(fromTz, toTz, dtInput)}
                  className="text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                >
                  Voir dans l’explorateur
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
