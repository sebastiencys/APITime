import React from 'react';
import { X } from 'lucide-react';
import { TimelineGrid } from '../lib/timeEngine.ts';

interface TimelineGridViewProps {
  title: string;
  subtitle?: string;
  grid: TimelineGrid;
  windowHours: 12 | 24;
  use24h?: boolean;
  onChangeWindow: (hours: 12 | 24) => void;
  onSelectInstant: (instantIso: string) => void;
  onRemoveRow?: (rowId: string) => void;
}

const MONTH_SHORT_FR = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

function formatShortDay(isoDate: string, compact: boolean): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const day = Number(parts[2]);
  if (compact) {
    return `${String(day).padStart(2, '0')}/${parts[1]}`;
  }
  const monthIdx = Number(parts[1]) - 1;
  return `${day} ${MONTH_SHORT_FR[monthIdx] ?? parts[1]}`;
}

export const TimelineGridView: React.FC<TimelineGridViewProps> = ({
  title,
  subtitle,
  grid,
  windowHours,
  use24h = true,
  onChangeWindow,
  onSelectInstant,
  onRemoveRow,
}) => {
  if (grid.rows.length === 0) return null;

  const is12h = windowHours === 12;

  return (
    <div className="space-y-3">
      {/* Header + 24h / 12h segmented control */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          {subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-3.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 rounded-xs border border-slate-300 bg-white dark:border-slate-500 dark:bg-slate-700"
              />
              Jour
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 rounded-xs border border-amber-300 bg-amber-100 dark:border-amber-700 dark:bg-amber-900/50"
              />
              Aube / Soir
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 rounded-xs border border-slate-700 bg-slate-800 dark:border-slate-800 dark:bg-[#060912]"
              />
              Nuit
            </span>
          </div>

          <div
            role="group"
            aria-label="Amplitude de la timeline"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <button
              type="button"
              onClick={() => onChangeWindow(24)}
              aria-pressed={windowHours === 24}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                windowHours === 24
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              24 heures
            </button>
            <button
              type="button"
              onClick={() => onChangeWindow(12)}
              aria-pressed={windowHours === 12}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                windowHours === 12
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              12 heures
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Timeline Grid */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <div className={is12h ? 'min-w-[760px]' : 'min-w-[920px]'}>
          {grid.rows.map((row, rowIdx) => {
            const isLastRow = rowIdx === grid.rows.length - 1;
            return (
              <div
                key={`${row.id}-${rowIdx}`}
                className={`flex items-stretch ${
                  !isLastRow ? 'border-b border-slate-200 dark:border-slate-800' : ''
                } ${row.isReference ? 'bg-slate-50/70 dark:bg-slate-900/90' : 'bg-white dark:bg-slate-950/30'}`}
              >
                {/* Sticky left city label column */}
                <div className="sticky left-0 z-10 flex w-48 shrink-0 items-center justify-between gap-2 border-r border-slate-200 bg-inherit px-3 py-2.5 sm:w-56 dark:border-slate-800">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {row.label}
                      </span>
                      <span
                        className={`font-mono text-[11px] tabular-nums shrink-0 ${
                          row.isReference
                            ? 'font-semibold text-blue-600 dark:text-sky-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {row.deltaFormatted}
                      </span>
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                      {row.timezone} · UTC{row.utcOffset}
                    </div>
                  </div>
                  {onRemoveRow && !row.isReference && (
                    <button
                      type="button"
                      onClick={() => onRemoveRow(row.id)}
                      aria-label={`Retirer ${row.label} des fuseaux horaires`}
                      className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 shrink-0 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Hour slots track */}
                <div
                  className="grid flex-1 divide-x divide-slate-400/25 dark:divide-slate-700/60"
                  style={{
                    gridTemplateColumns: `repeat(${windowHours}, minmax(0, 1fr))`,
                  }}
                >
                  {row.cells.map((cell, colIdx) => {
                    const isSelected = colIdx === grid.selectedIndex;
                    const hasNonZeroMinutes = cell.minutes !== '00';
                    const rawHour = Number(cell.hours);
                    const hour12 = rawHour % 12 === 0 ? 12 : rawHour % 12;
                    const meridiem = rawHour >= 12 ? 'p' : 'a';
                    const timeText = use24h
                      ? is12h || hasNonZeroMinutes
                        ? `${cell.hours}:${cell.minutes}`
                        : cell.hours
                      : is12h
                        ? `${hour12}:${cell.minutes}${meridiem}`
                        : hasNonZeroMinutes
                          ? `${hour12}:${cell.minutes}${meridiem}`
                          : `${hour12}${meridiem}`;

                    let phaseClass =
                      'bg-white text-slate-950 hover:bg-slate-100 dark:bg-slate-800/80 dark:text-slate-50 dark:hover:bg-slate-700';
                    if (cell.phase === 'night') {
                      phaseClass =
                        'bg-slate-800 text-slate-200 hover:bg-slate-700 dark:bg-[#060912] dark:text-slate-400 dark:hover:bg-slate-900';
                    } else if (cell.phase === 'twilight') {
                      phaseClass =
                        'bg-amber-100 text-amber-950 hover:bg-amber-200/80 dark:bg-amber-900/35 dark:text-amber-200 dark:hover:bg-amber-900/55';
                    }

                    const selectedClass =
                      'bg-blue-600 text-white hover:bg-blue-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 ring-1 ring-inset ring-blue-700 dark:ring-sky-300 font-bold';

                    const dayMarker = cell.isNewDay
                      ? formatShortDay(cell.date, !is12h)
                      : cell.dayShift !== 0 && colIdx === 0
                        ? cell.dayShift > 0
                          ? '+1j'
                          : '-1j'
                        : null;

                    const dayMarkerClass = isSelected
                      ? 'text-blue-100 dark:text-slate-900'
                      : cell.phase === 'night'
                        ? 'text-sky-300 dark:text-sky-400'
                        : 'text-blue-600 dark:text-sky-400';

                    return (
                      <button
                        key={cell.instantIso}
                        type="button"
                        onClick={() => onSelectInstant(cell.instantIso)}
                        aria-pressed={isSelected}
                        aria-label={`${cell.hours}:${cell.minutes} le ${cell.date} à ${row.label} — sélectionner cet horaire`}
                        className={`relative flex min-h-[48px] flex-col items-center justify-center px-0.5 py-1.5 font-mono transition-colors focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                          isSelected ? selectedClass : phaseClass
                        }`}
                      >
                        {dayMarker && (
                          <span
                            className={`mb-0.5 whitespace-nowrap text-[9px] leading-none font-sans font-medium ${dayMarkerClass}`}
                          >
                            {dayMarker}
                          </span>
                        )}
                        <span
                          className={`tabular-nums leading-none ${
                            is12h
                              ? 'text-xs font-semibold'
                              : hasNonZeroMinutes
                                ? 'text-[10px] font-medium'
                                : 'text-xs font-medium'
                          }`}
                        >
                          {timeText}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
