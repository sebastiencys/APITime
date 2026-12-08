import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Copy, Check } from 'lucide-react';
import {
  convertInstantFormat,
  InstantConversionResult,
  InstantUnitOption,
} from '../lib/timeEngine.ts';
import { TimezoneAutocomplete } from './TimezoneAutocomplete.tsx';

interface FormatConverterViewProps {
  defaultTimezone: string;
  onOpenApiInstantConvert: (value: string, tz: string, unit: InstantUnitOption) => void;
}

const FORMAT_EXAMPLES: {
  label: string;
  example: string;
  unit: InstantUnitOption;
  description: string;
}[] = [
  {
    label: 'Unix (secondes)',
    example: '1700000000',
    unit: 'seconds',
    description: 'Entier 10 chiffres (ex. logs serveur, JWT exp/iat)',
  },
  {
    label: 'Unix (millisecondes)',
    example: '1700000000000',
    unit: 'millis',
    description: 'Entier 13 chiffres (JavaScript Date.now(), APIs)',
  },
  {
    label: 'ISO 8601 UTC',
    example: '2026-12-01T14:30:00Z',
    unit: 'auto',
    description: 'Standard web avec suffixe Z ou décalage (+01:00)',
  },
  {
    label: 'Format SQL / Local',
    example: '2026-12-01 14:30:00',
    unit: 'auto',
    description: 'Horodatage interprété dans le fuseau sélectionné',
  },
  {
    label: 'RFC 2822 / HTTP',
    example: 'Tue, 01 Dec 2026 14:30:00 GMT',
    unit: 'auto',
    description: 'En-têtes HTTP Date, emails et flux RSS',
  },
  {
    label: 'Mot-clé relatif',
    example: 'now',
    unit: 'auto',
    description: 'Instant courant serveur / navigateur à la milliseconde près',
  },
];

export const FormatConverterView: React.FC<FormatConverterViewProps> = ({
  defaultTimezone,
  onOpenApiInstantConvert,
}) => {
  const initialTz = defaultTimezone || 'Europe/Paris';
  const [formatValue, setFormatValue] = useState<string>('1700000000');
  const [formatTz, setFormatTz] = useState<string>(initialTz);
  const [formatUnit, setFormatUnit] = useState<InstantUnitOption>('auto');
  const [formatApiResult, setFormatApiResult] = useState<InstantConversionResult | null>(() =>
    convertInstantFormat('1700000000', { tz: initialTz, unit: 'auto' })
  );
  const [formatLoading, setFormatLoading] = useState(false);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [copiedFormatKey, setCopiedFormatKey] = useState<string | null>(null);

  const formatConvertUrlPath = useMemo(() => {
    const params = new URLSearchParams();
    if (formatValue.trim()) params.set('value', formatValue.trim());
    if (formatTz.trim() && formatTz.trim() !== 'UTC') params.set('tz', formatTz.trim());
    if (formatUnit !== 'auto') params.set('unit', formatUnit);
    const qs = params.toString();
    return qs ? `/api/v1/convert?${qs}` : '/api/v1/convert';
  }, [formatValue, formatTz, formatUnit]);

  const executeFormatConversion = async (
    nextVal = formatValue,
    nextTz = formatTz,
    nextUnit = formatUnit
  ) => {
    setFormatLoading(true);
    setFormatError(null);
    try {
      const params = new URLSearchParams();
      if (nextVal.trim()) params.set('value', nextVal.trim());
      if (nextTz.trim() && nextTz.trim() !== 'UTC') params.set('tz', nextTz.trim());
      if (nextUnit !== 'auto') params.set('unit', nextUnit);
      const qs = params.toString();
      const url = qs ? `/api/v1/convert?${qs}` : '/api/v1/convert';
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) {
        setFormatError(data.message || 'Format invalide ou non reconnu.');
        setFormatApiResult(null);
      } else {
        setFormatApiResult(data as InstantConversionResult);
      }
    } catch {
      setFormatError('Impossible de joindre /api/v1/convert.');
    } finally {
      setFormatLoading(false);
    }
  };

  const copyFormatField = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedFormatKey(key);
      window.setTimeout(() => setCopiedFormatKey(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-8">
      <section
        aria-labelledby="format-converter-title"
        data-testid="format-converter-section"
        className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900/70"
      >
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
          <div>
            <h1
              id="format-converter-title"
              className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50"
            >
              Convertisseur Unix &harr; ISO 8601
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Convertissez instantanément un timestamp Unix (s / ms), une date ISO 8601, RFC 2822 ou SQL via{' '}
              <code className="font-mono text-xs">GET /api/v1/convert</code>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
            {[
              {
                label: 'Maintenant',
                getVal: () => String(Math.floor(Date.now() / 1000)),
                unit: 'auto' as InstantUnitOption,
              },
              {
                label: '1700000000',
                getVal: () => '1700000000',
                unit: 'seconds' as InstantUnitOption,
              },
              {
                label: 'ISO 8601 UTC',
                getVal: () => new Date().toISOString().slice(0, 19) + 'Z',
                unit: 'auto' as InstantUnitOption,
              },
              {
                label: 'Epoch 0',
                getVal: () => '0',
                unit: 'seconds' as InstantUnitOption,
              },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  const nextV = preset.getVal();
                  setFormatValue(nextV);
                  setFormatUnit(preset.unit);
                  executeFormatConversion(nextV, formatTz, preset.unit);
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-sky-500 dark:hover:text-sky-300"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeFormatConversion();
          }}
          className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-[1.4fr_0.8fr_1fr_auto] md:items-end"
        >
          <div className="flex flex-col">
            <div className="flex min-h-7 items-center">
              <label
                htmlFor="format-convert-value"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Timestamp Unix ou date (ISO 8601, SQL, RFC 2822)
              </label>
            </div>
            <input
              id="format-convert-value"
              type="text"
              value={formatValue}
              onChange={(e) => setFormatValue(e.target.value)}
              placeholder="1700000000, 2026-12-01T14:30:00Z, now…"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-col">
            <div className="flex min-h-7 items-center">
              <label
                htmlFor="format-convert-unit"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Unité (si numérique)
              </label>
            </div>
            <select
              id="format-convert-unit"
              value={formatUnit}
              onChange={(e) => setFormatUnit(e.target.value as InstantUnitOption)}
              className="mt-1.5 h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="auto">Auto (s / ms)</option>
              <option value="seconds">Secondes (s)</option>
              <option value="millis">Millisecondes (ms)</option>
            </select>
          </div>

          <div className="flex flex-col">
            <div className="flex min-h-7 items-center">
              <label
                htmlFor="format-convert-tz"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Fuseau de sortie (tz)
              </label>
            </div>
            <div className="mt-1.5">
              <TimezoneAutocomplete
                id="format-convert-tz"
                value={formatTz}
                onChange={setFormatTz}
                commitOnBlur
              />
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              data-testid="format-convert-submit"
              disabled={formatLoading}
              className="inline-flex h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-transparent bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 md:w-auto dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <ArrowRightLeft aria-hidden="true" className="h-4 w-4" />
              {formatLoading ? 'Conversion…' : 'Convertir'}
            </button>
          </div>
        </form>

        {formatError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
          >
            {formatError}
          </div>
        )}

        {formatApiResult && (
          <div className="mt-6 space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Format détecté :{' '}
                <strong className="font-mono text-slate-800 dark:text-slate-200">
                  {formatApiResult.input.detectedFormat}
                </strong>{' '}
                · {formatApiResult.dayOfWeekName} (semaine S{formatApiResult.weekNumber}, jour{' '}
                {formatApiResult.dayOfYear}) ·{' '}
                <span className="text-blue-600 dark:text-sky-400">
                  {formatApiResult.relativeFormatted}
                </span>
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    copyFormatField(
                      'url',
                      `${window.location.origin}${formatConvertUrlPath}`
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {copiedFormatKey === 'url' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedFormatKey === 'url' ? 'Copié' : 'Copier l’URL'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenApiInstantConvert(formatValue, formatTz, formatUnit)}
                  className="text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                >
                  Voir dans l’explorateur
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  key: 'utcIso',
                  label: 'ISO 8601 (UTC)',
                  value: formatApiResult.utcIso,
                  testId: 'format-res-utcIso',
                },
                {
                  key: 'iso8601',
                  label: `ISO 8601 (${formatApiResult.timezone} · UTC${formatApiResult.utcOffset})`,
                  value: formatApiResult.iso8601,
                  testId: 'format-res-iso8601',
                },
                {
                  key: 'unixSeconds',
                  label: 'Timestamp Unix (secondes)',
                  value: String(formatApiResult.unixSeconds),
                  testId: 'format-res-unixSeconds',
                },
                {
                  key: 'unixMillis',
                  label: 'Timestamp Unix (millisecondes)',
                  value: String(formatApiResult.unixMillis),
                  testId: 'format-res-unixMillis',
                },
                {
                  key: 'rfc2822',
                  label: 'RFC 2822 / HTTP Date',
                  value: formatApiResult.rfc2822,
                  testId: 'format-res-rfc2822',
                },
                {
                  key: 'sqlLocal',
                  label: `SQL local (${formatApiResult.timezone})`,
                  value: formatApiResult.sqlLocal,
                  testId: 'format-res-sqlLocal',
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {item.label}
                    </div>
                    <div
                      data-testid={item.testId}
                      className="mt-1 break-all font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100"
                    >
                      {item.value}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyFormatField(item.key, item.value)}
                    aria-label={`Copier ${item.label}`}
                    className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 shrink-0 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    {copiedFormatKey === item.key ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Reference formats card: click any example to populate & convert */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Formats reconnus automatiquement
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Cliquez sur un exemple pour l’essayer immédiatement
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FORMAT_EXAMPLES.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setFormatValue(item.example);
                setFormatUnit(item.unit);
                executeFormatConversion(item.example, formatTz, item.unit);
              }}
              className="group rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-sky-600 dark:hover:bg-sky-950/30"
            >
              <div className="text-xs font-semibold text-slate-800 group-hover:text-blue-700 dark:text-slate-200 dark:group-hover:text-sky-300">
                {item.label}
              </div>
              <div className="mt-1 truncate font-mono text-xs text-blue-600 dark:text-sky-400">
                {item.example}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {item.description}
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
