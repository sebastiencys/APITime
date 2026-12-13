import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ArrowRightLeft,
  Copy,
  Check,
  Calendar as CalendarIcon,
  Download,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  getCalendarInfo,
  computeDateDiff,
  addToCalendarDate,
  getYearEvents,
  getDaysInMonth,
  getIsoDayOfWeek,
  getIsoWeekData,
  addDaysUtc,
  formatIsoDate,
  parseIsoDateString,
  buildIcsEvent,
  parseHolidayCountry,
  HOLIDAY_COUNTRY_LABELS,
  HolidayCountry,
  CalendarEvent,
} from '../lib/calendarEngine.ts';
import { getTimeSnapshot } from '../lib/timeEngine.ts';
import {
  PersonalCalendarNote,
  getUpcomingCalendarNotes,
} from '../lib/calendarNotes.ts';
import { ExplorerPreset, CalendarAddUnit } from './ApiExplorer.tsx';

const COUNTRY_STORAGE_KEY = 'apitime:calendar_country:v1';

function readStoredCountry(): HolidayCountry {
  try {
    return parseHolidayCountry(window.localStorage.getItem(COUNTRY_STORAGE_KEY));
  } catch {
    return 'FR';
  }
}

function downloadIcsFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface CalendarViewProps {
  now: Date;
  activeTimezone: string;
  notes: PersonalCalendarNote[];
  holidayCountry?: HolidayCountry;
  onChangeHolidayCountry?: (country: HolidayCountry) => void;
  onAddNote: (date: string, title: string, time?: string) => void;
  onDeleteNote: (id: string) => void;
  onOpenApiPreset: (preset: Omit<ExplorerPreset, 'nonce'>) => void;
}

const MONTH_NAMES_TITLE = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

interface MonthCell {
  isoDate: string;
  day: number;
  inCurrentMonth: boolean;
  isWeekend: boolean;
  events: CalendarEvent[];
  hasPublicHoliday: boolean;
}

interface MonthRow {
  isoWeek: number;
  cells: MonthCell[];
}

function buildMonthRows(year: number, month: number, eventsByDate: Map<string, CalendarEvent[]>): MonthRow[] {
  const daysInCurrent = getDaysInMonth(year, month);
  const firstDow = getIsoDayOfWeek(year, month, 1); // 1 = Mon .. 7 = Sun
  const leadingCount = firstDow - 1;

  const totalCellsNeeded = leadingCount + daysInCurrent;
  const numRows = Math.ceil(totalCellsNeeded / 7);
  const totalCells = numRows * 7;

  const allCells: MonthCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const offset = i - leadingCount;
    const d = addDaysUtc(year, month, 1, offset);
    const isoDate = formatIsoDate(d.year, d.month, d.day);
    const dow = getIsoDayOfWeek(d.year, d.month, d.day);
    const evs = eventsByDate.get(isoDate) ?? [];
    allCells.push({
      isoDate,
      day: d.day,
      inCurrentMonth: d.year === year && d.month === month,
      isWeekend: dow >= 6,
      events: evs,
      hasPublicHoliday: evs.some((e) => e.isPublicHoliday),
    });
  }

  const rows: MonthRow[] = [];
  for (let r = 0; r < numRows; r++) {
    const slice = allCells.slice(r * 7, r * 7 + 7);
    const firstParsed = parseIsoDateString(slice[0].isoDate)!;
    const { isoWeek } = getIsoWeekData(firstParsed.year, firstParsed.month, firstParsed.day);
    rows.push({ isoWeek, cells: slice });
  }
  return rows;
}

const CALENDAR_YEARS = Array.from({ length: 201 }, (_, i) => 1900 + i);

export const CalendarView: React.FC<CalendarViewProps> = ({
  now,
  activeTimezone,
  notes,
  holidayCountry: controlledCountry,
  onChangeHolidayCountry,
  onAddNote,
  onDeleteNote,
  onOpenApiPreset,
}) => {
  const [localHolidayCountry, setLocalHolidayCountry] = useState<HolidayCountry>(() =>
    readStoredCountry()
  );
  const holidayCountry = controlledCountry ?? localHolidayCountry;
  const setHolidayCountry = (next: HolidayCountry) => {
    if (onChangeHolidayCountry) {
      onChangeHolidayCountry(next);
    } else {
      setLocalHolidayCountry(next);
    }
  };
  const [noteTitle, setNoteTitle] = useState('');
  const [noteTime, setNoteTime] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(COUNTRY_STORAGE_KEY, holidayCountry);
    } catch {
      // ignore
    }
  }, [holidayCountry]);

  const todayInfo = useMemo(
    () => getCalendarInfo(undefined, activeTimezone, now, holidayCountry)!,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTimezone, holidayCountry, Math.floor(now.getTime() / 60000)]
  );

  const [selectedDate, setSelectedDate] = useState<string>(todayInfo.date);
  const [viewYear, setViewYear] = useState<number>(todayInfo.year);
  const [viewMonth, setViewMonth] = useState<number>(todayInfo.month);

  // Date diff calculator state
  const [diffFrom, setDiffFrom] = useState<string>(todayInfo.date);
  const [diffFromTime, setDiffFromTime] = useState<string>('00:00:00');
  const [diffTo, setDiffTo] = useState<string>(() => `${todayInfo.year}-12-25`);
  const [diffToTime, setDiffToTime] = useState<string>('00:00:00');
  const [diffInclusive, setDiffInclusive] = useState<boolean>(false);

  // Date arithmetic calculator state
  const [addDate, setAddDate] = useState<string>(todayInfo.date);
  const [addDirection, setAddDirection] = useState<1 | -1>(1);
  const [addAmount, setAddAmount] = useState<number>(10);
  const [addUnit, setAddUnit] = useState<CalendarAddUnit>('businessDays');

  // Yearly events browser state
  const [eventsYear, setEventsYear] = useState<number>(todayInfo.year);
  const [eventsFilter, setEventsFilter] = useState<'all' | 'holidays' | 'astronomy'>('all');

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedInfo = useMemo(() => {
    return getCalendarInfo(selectedDate, activeTimezone, now, holidayCountry) ?? todayInfo;
  }, [selectedDate, activeTimezone, now, holidayCountry, todayInfo]);

  const notesByDate = useMemo(() => {
    const map = new Map<string, PersonalCalendarNote[]>();
    for (const note of notes) {
      const list = map.get(note.date);
      if (list) list.push(note);
      else map.set(note.date, [note]);
    }
    return map;
  }, [notes]);

  const selectedDayNotes = useMemo(
    () => notesByDate.get(selectedInfo.date) ?? [],
    [notesByDate, selectedInfo.date]
  );

  const upcomingNotes = useMemo(
    () => getUpcomingCalendarNotes(notes, todayInfo.date),
    [notes, todayInfo.date]
  );

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteTitle.trim();
    if (!trimmed) return;
    onAddNote(selectedInfo.date, trimmed, noteTime.trim() || undefined);
    setNoteTitle('');
    setNoteTime('');
  };

  const handleDeleteNote = (id: string) => {
    onDeleteNote(id);
  };

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    const years = [viewYear - 1, viewYear, viewYear + 1];
    for (const y of years) {
      for (const ev of getYearEvents(y, holidayCountry)) {
        const list = map.get(ev.date);
        if (list) list.push(ev);
        else map.set(ev.date, [ev]);
      }
    }
    return map;
  }, [viewYear, holidayCountry]);

  const monthRows = useMemo(
    () => buildMonthRows(viewYear, viewMonth, eventsByDate),
    [viewYear, viewMonth, eventsByDate]
  );

  const normalizeTimeStr = (t: string): string => {
    if (!t) return '00:00:00';
    return t.length === 5 ? `${t}:00` : t;
  };

  const diffHasCustomTime =
    normalizeTimeStr(diffFromTime) !== '00:00:00' ||
    normalizeTimeStr(diffToTime) !== '00:00:00';

  const diffFromQuery = diffHasCustomTime
    ? `${diffFrom}T${normalizeTimeStr(diffFromTime)}`
    : diffFrom;
  const diffToQuery = diffHasCustomTime
    ? `${diffTo}T${normalizeTimeStr(diffToTime)}`
    : diffTo;

  const diffResult = useMemo(
    () => computeDateDiff(diffFromQuery, diffToQuery, diffInclusive, holidayCountry),
    [diffFromQuery, diffToQuery, diffInclusive, holidayCountry]
  );

  const signedAmount = addDirection * Math.max(0, Math.min(addAmount || 0, 3650));
  const addResult = useMemo(() => {
    return addToCalendarDate(addDate, { [addUnit]: signedAmount }, holidayCountry);
  }, [addDate, addUnit, signedAmount, holidayCountry]);

  const yearEvents = useMemo(() => {
    const all = getYearEvents(eventsYear, holidayCountry);
    if (eventsFilter === 'holidays') return all.filter((e) => e.isPublicHoliday);
    if (eventsFilter === 'astronomy') {
      return all.filter((e) => e.category === 'astronomy' || e.category === 'dst_eu');
    }
    return all;
  }, [eventsYear, holidayCountry, eventsFilter]);

  const yearPublicHolidaysCount = useMemo(
    () => getYearEvents(eventsYear, holidayCountry).filter((e) => e.isPublicHoliday).length,
    [eventsYear, holidayCountry]
  );

  const selectAndFocusDate = (iso: string) => {
    const parsed = parseIsoDateString(iso);
    if (!parsed) return;
    setSelectedDate(iso);
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
  };

  const shiftMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    if (y >= 1900 && y <= 2100) {
      setViewYear(y);
      setViewMonth(m);
    }
  };

  const copyApiUrl = async (id: string, path: string) => {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      await navigator.clipboard.writeText(`${origin}${path}`);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const countrySuffix = holidayCountry !== 'FR' ? `&country=${holidayCountry}` : '';
  const calendarApiPath = `/api/v1/calendar?date=${selectedInfo.date}&tz=${encodeURIComponent(activeTimezone)}${countrySuffix}`;
  const diffApiPath = `/api/v1/calendar/diff?from=${encodeURIComponent(diffFromQuery)}&to=${encodeURIComponent(diffToQuery)}${diffInclusive && !diffHasCustomTime ? '&inclusive=true' : ''}${countrySuffix}`;
  const addApiPath = `/api/v1/calendar/add?date=${encodeURIComponent(addDate)}&${addUnit}=${signedAmount}${countrySuffix}`;
  const holidaysApiPath = `/api/v1/calendar/holidays?year=${eventsYear}${countrySuffix}`;

  const exportSelectedDateIcs = () => {
    const primaryTitle =
      selectedDayNotes[0]?.title ??
      selectedInfo.events[0]?.title ??
      `Repère du ${selectedInfo.formattedDate}`;
    const descParts = [
      ...selectedInfo.events.map((e) => `${e.title} (${e.categoryLabel})`),
      ...selectedDayNotes.map((n) => (n.time ? `${n.time} — ${n.title}` : n.title)),
    ];
    const ics = buildIcsEvent({
      uid: `date-${selectedInfo.date}`,
      summary: primaryTitle,
      description: descParts.join('\n') || `Semaine ${selectedInfo.isoWeek}, Jour ${selectedInfo.dayOfYear}`,
      date: selectedInfo.date,
      time: selectedDayNotes[0]?.time,
    });
    if (ics) downloadIcsFile(`apitime-${selectedInfo.date}.ics`, ics);
  };

  return (
    <div className="space-y-8 min-w-0">
      {/* SECTION 1: Daily Calendar Info & Interactive Monthly Grid */}
      <section
        aria-label="Calendrier du jour et grille mensuelle"
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-slate-900/70"
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Calendrier &amp; Repères annuels
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Semaine ISO, jour de l’année, jours fériés ({HOLIDAY_COUNTRY_LABELS[holidayCountry].name}) et repères astronomiques pour{' '}
              <span className="font-mono text-slate-700 dark:text-slate-300">{activeTimezone}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label htmlFor="calendar-country-select" className="sr-only">
              Pays des jours fériés
            </label>
            <select
              id="calendar-country-select"
              aria-label="Pays des jours fériés"
              value={holidayCountry}
              onChange={(e) => setHolidayCountry(parseHolidayCountry(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {(Object.keys(HOLIDAY_COUNTRY_LABELS) as HolidayCountry[]).map((code) => (
                <option key={code} value={code}>
                  {code} · {HOLIDAY_COUNTRY_LABELS[code].name}
                </option>
              ))}
            </select>
            {selectedInfo.date !== todayInfo.date && (
              <button
                type="button"
                onClick={() => selectAndFocusDate(todayInfo.date)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Revenir à aujourd’hui
              </button>
            )}
            <button
              type="button"
              onClick={() => copyApiUrl('calendar', calendarApiPath)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copiedId === 'calendar' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedId === 'calendar' ? 'URL copiée' : 'Copier URL API'}
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenApiPreset({
                  endpoint: 'calendar',
                  date: selectedInfo.date,
                  tz: activeTimezone,
                  country: holidayCountry,
                })
              }
              className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              Voir le JSON
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Selected Date Telemetry & Day Events */}
          <div className="space-y-6 lg:col-span-5 min-w-0">
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {selectedInfo.date === todayInfo.date ? 'Date du jour' : 'Date sélectionnée'}
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {selectedInfo.date}
                </span>
              </div>
              <div
                data-testid="calendar-selected-date-title"
                className="mt-1 text-2xl font-bold capitalize tracking-tight text-slate-900 dark:text-slate-50"
              >
                {selectedInfo.formattedDate}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{selectedInfo.isWeekend ? 'Week-end' : 'Jour ouvré potentiel'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {selectedInfo.isPublicHoliday
                    ? `Jour férié (${HOLIDAY_COUNTRY_LABELS[holidayCountry].name})`
                    : `Jour non férié (${holidayCountry})`}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Trimestre T{selectedInfo.quarter}</span>
              </div>
            </div>

            {/* 4 Key Calendar Metrics */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="text-xs text-slate-500 dark:text-slate-400">Semaine ISO</div>
                <div
                  data-testid="calendar-iso-week"
                  className="mt-1 font-mono text-xl sm:text-2xl font-bold whitespace-nowrap text-slate-900 tabular-nums dark:text-slate-50"
                >
                  Semaine {selectedInfo.isoWeek}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {selectedInfo.isoWeek} / {selectedInfo.isoWeeksInYear} semaines
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="text-xs text-slate-500 dark:text-slate-400">Jour de l’année</div>
                <div
                  data-testid="calendar-day-of-year"
                  className="mt-1 font-mono text-xl sm:text-2xl font-bold whitespace-nowrap text-slate-900 tabular-nums dark:text-slate-50"
                >
                  Jour {selectedInfo.dayOfYear}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  sur {selectedInfo.daysInYear} · {selectedInfo.daysRemainingInYear} j restants
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="text-xs text-slate-500 dark:text-slate-400">Progression {selectedInfo.year}</div>
                <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50">
                  {selectedInfo.yearProgressPercent.toFixed(1).replace('.', ',')} %
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-blue-600 dark:bg-sky-400"
                    style={{ width: `${Math.min(100, selectedInfo.yearProgressPercent)}%` }}
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="text-xs text-slate-500 dark:text-slate-400">Type d’année</div>
                <div className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-50">
                  {selectedInfo.isLeapYear ? 'Bissextile' : 'Commune'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {selectedInfo.daysInMonth} jours en {selectedInfo.monthName}
                </div>
              </div>
            </div>

            {/* Day Event(s) & Personal Reminders */}
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Événement &amp; rappels du jour
                </h2>
                <button
                  type="button"
                  onClick={exportSelectedDateIcs}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                >
                  <Download aria-hidden="true" className="h-3.5 w-3.5" />
                  Exporter .ics
                </button>
              </div>
              {selectedInfo.events.length > 0 ? (
                <ul data-testid="calendar-day-events" className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedInfo.events.map((ev) => (
                    <li key={`${ev.date}-${ev.title}`} className="py-2 first:pt-0 last:pb-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ev.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {ev.categoryLabel}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p
                  data-testid="calendar-day-events-empty"
                  className="mt-2 text-sm text-slate-500 dark:text-slate-400"
                >
                  Aucun jour férié ou repère officiel répertorié pour cette date.
                </p>
              )}

              {/* Personal localStorage notes for selected date */}
              <div className="mt-4 space-y-2.5">
                {selectedDayNotes.length > 0 && (
                  <ul
                    data-testid="calendar-personal-notes"
                    className="divide-y divide-slate-100 rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 dark:divide-slate-800 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                  >
                    {selectedDayNotes.map((note) => (
                      <li key={note.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {note.title}
                          </span>
                          {note.time && (
                            <span className="ml-2 font-mono text-emerald-700 dark:text-emerald-300">
                              {note.time}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Exporter ${note.title} en .ics`}
                            onClick={() => {
                              const ics = buildIcsEvent({
                                uid: note.id,
                                summary: note.title,
                                date: note.date,
                                time: note.time,
                              });
                              if (ics) downloadIcsFile(`apitime-${note.date}.ics`, ics);
                            }}
                            className="rounded p-1 text-slate-500 hover:bg-white hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                          >
                            <Download aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Supprimer ${note.title}`}
                            onClick={() => handleDeleteNote(note.id)}
                            className="rounded p-1 text-slate-500 hover:bg-white hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                          >
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <form onSubmit={handleAddNote} className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="personal-note-title" className="sr-only">
                      Ajouter une note ou un rappel personnel
                    </label>
                    <input
                      id="personal-note-title"
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="Ajouter un rappel personnel…"
                      maxLength={64}
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <label htmlFor="personal-note-time" className="sr-only">
                      Heure optionnelle du rappel
                    </label>
                    <input
                      id="personal-note-time"
                      type="time"
                      value={noteTime}
                      onChange={(e) => setNoteTime(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={!noteTitle.trim()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                      Ajouter
                    </button>
                  </div>
                  {noteTime && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                      Alerte navigateur + carillon déclenchés à {noteTime} ({activeTimezone}), même depuis un autre onglet.
                    </p>
                  )}
                </form>
              </div>
            </div>

            {/* Upcoming Events */}
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Prochains repères &amp; jours fériés
              </h2>
              <div className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800">
                {selectedInfo.upcomingEvents.slice(0, 4).map((ev) => (
                  <button
                    key={`${ev.date}-${ev.title}`}
                    type="button"
                    onClick={() => selectAndFocusDate(ev.date)}
                    className="flex w-full items-center justify-between gap-3 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded px-1 -mx-1"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                        {ev.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {ev.categoryLabel}
                      </div>
                    </div>
                    <span className="font-mono text-xs text-blue-600 tabular-nums shrink-0 dark:text-sky-400">
                      {ev.date}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Global Upcoming Personal Reminders */}
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Prochains rappels personnels
                </h2>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {upcomingNotes.length}
                </span>
              </div>
              {upcomingNotes.length > 0 ? (
                <div
                  data-testid="calendar-upcoming-notes"
                  className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800"
                >
                  {upcomingNotes.slice(0, 5).map((note) => (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => selectAndFocusDate(note.date)}
                      className="flex w-full items-center justify-between gap-3 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded px-1 -mx-1"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                          {note.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {note.time ? `Rappel à ${note.time}` : 'Note de journée'}
                        </div>
                      </div>
                      <span className="font-mono text-xs text-emerald-700 tabular-nums shrink-0 dark:text-emerald-300">
                        {note.date}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                  Aucun rappel personnel à venir.
                </p>
              )}
            </div>
          </div>

          {/* Right: Interactive Monthly Grid */}
          <div className="lg:col-span-7 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Mois précédent"
                  className="rounded-lg border border-slate-200 p-2 text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div
                  data-testid="calendar-month-title"
                  className="flex items-center gap-1.5"
                >
                  <label htmlFor="calendar-grid-month-select" className="sr-only">
                    Mois affiché
                  </label>
                  <select
                    id="calendar-grid-month-select"
                    aria-label="Mois affiché"
                    value={viewMonth}
                    onChange={(e) => setViewMonth(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {MONTH_NAMES_TITLE.map((name, idx) => (
                      <option key={name} value={idx + 1}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <label htmlFor="calendar-grid-year-select" className="sr-only">
                    Année affichée
                  </label>
                  <select
                    id="calendar-grid-year-select"
                    aria-label="Année affichée"
                    value={viewYear}
                    onChange={(e) => setViewYear(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm font-semibold tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {CALENDAR_YEARS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Mois suivant"
                  className="rounded-lg border border-slate-200 p-2 text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => selectAndFocusDate(todayInfo.date)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Aujourd’hui
                </button>
                <label className="sr-only" htmlFor="calendar-jump-date">
                  Aller à une date
                </label>
                <input
                  id="calendar-jump-date"
                  type="date"
                  min="1900-01-01"
                  max="2100-12-31"
                  value={selectedInfo.date}
                  onChange={(e) => selectAndFocusDate(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Monthly Grid Table */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-center" role="grid" aria-label="Grille mensuelle">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    <th scope="col" className="w-10 py-2 text-left font-mono">
                      Sem.
                    </th>
                    {WEEKDAY_HEADERS.map((wd) => (
                      <th key={wd} scope="col" className="py-2">
                        {wd}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {monthRows.map((row) => (
                    <tr key={`${row.isoWeek}-${row.cells[0].isoDate}`}>
                      <th
                        scope="row"
                        className="py-1.5 text-left font-mono text-[11px] font-medium text-slate-400 tabular-nums dark:text-slate-500"
                      >
                        S{row.isoWeek}
                      </th>
                      {row.cells.map((cell) => {
                        const isSelected = cell.isoDate === selectedInfo.date;
                        const isToday = cell.isoDate === todayInfo.date;
                        const dayNotes = notesByDate.get(cell.isoDate) ?? [];
                        const hasEvents = cell.events.length > 0 || dayNotes.length > 0;
                        const eventTooltip = [
                          ...cell.events.map((e) => e.title),
                          ...dayNotes.map((n) => n.title),
                        ].join(' · ');
                        return (
                          <td key={cell.isoDate} className="p-0.5 sm:p-1">
                            <button
                              type="button"
                              onClick={() => selectAndFocusDate(cell.isoDate)}
                              title={eventTooltip || cell.isoDate}
                              aria-label={`${cell.isoDate}${eventTooltip ? `, ${eventTooltip}` : ''}`}
                              aria-pressed={isSelected}
                              className={`relative flex h-10 sm:h-11 w-full flex-col items-center justify-center rounded-lg font-mono text-xs sm:text-sm tabular-nums transition-colors ${
                                isSelected
                                  ? 'bg-blue-600 font-bold text-white dark:bg-sky-500 dark:text-slate-950'
                                  : isToday
                                    ? 'border-2 border-blue-600 bg-blue-50/70 font-bold text-blue-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                                    : !cell.inCurrentMonth
                                      ? 'text-slate-300 hover:bg-slate-50 dark:text-slate-600 dark:hover:bg-slate-800/50'
                                      : cell.hasPublicHoliday
                                        ? 'bg-amber-50 font-semibold text-amber-900 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70'
                                        : cell.isWeekend
                                          ? 'bg-slate-50/80 text-slate-500 hover:bg-slate-100 dark:bg-slate-800/40 dark:text-slate-400 dark:hover:bg-slate-800'
                                          : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span>{cell.day}</span>
                              {hasEvents && (
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 h-1 w-3 rounded-full ${
                                    isSelected
                                      ? 'bg-white dark:bg-slate-950'
                                      : dayNotes.length > 0
                                        ? 'bg-emerald-500 dark:bg-emerald-400'
                                        : cell.hasPublicHoliday
                                          ? 'bg-amber-600 dark:bg-amber-400'
                                          : 'bg-blue-600 dark:bg-sky-400'
                                  }`}
                                />
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Aujourd’hui : bordure bleue</span>
              <span aria-hidden="true">·</span>
              <span>Férié ({holidayCountry}) : teinte ambre</span>
              <span aria-hidden="true">·</span>
              <span>Astronomie / repère : trait bleu</span>
              <span aria-hidden="true">·</span>
              <span>Note personnelle : trait vert</span>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Date Delay Calculator (Source -> Target) */}
      <section
        aria-label="Calculateur de délai entre deux dates"
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-slate-900/70"
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Calculateur de délai entre deux dates
            </h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              Calculez la durée exacte à la seconde près (jours, heures, minutes, secondes, mois/années et jours ouvrés {holidayCountry}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copyApiUrl('diff', diffApiPath)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copiedId === 'diff' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedId === 'diff' ? 'URL copiée' : 'Copier URL API'}
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenApiPreset({
                  endpoint: 'calendar_diff',
                  from: diffFromQuery,
                  to: diffToQuery,
                  inclusive: diffInclusive && !diffHasCustomTime,
                  country: holidayCountry,
                })
              }
              className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              Voir le JSON
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-4 lg:col-span-5 min-w-0">
            {/* Source Date + Time */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="diff-from-date"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Date &amp; heure source
                </label>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      const snap = getTimeSnapshot(activeTimezone, new Date(), null, false);
                      setDiffFrom(snap.date);
                      setDiffFromTime(snap.time);
                    }}
                    className="font-medium text-blue-600 hover:underline dark:text-sky-400"
                  >
                    Maintenant
                  </button>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={() => setDiffFromTime('00:00:00')}
                    className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    00:00:00
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_132px]">
                <input
                  id="diff-from-date"
                  type="date"
                  min="1900-01-01"
                  max="2100-12-31"
                  value={diffFrom}
                  onChange={(e) => setDiffFrom(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <input
                  id="diff-from-time"
                  aria-label="Heure source (heures, minutes, secondes)"
                  type="time"
                  step="1"
                  value={diffFromTime}
                  onChange={(e) => setDiffFromTime(e.target.value || '00:00:00')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-center">
              <button
                type="button"
                aria-label="Inverser la date source et la date cible"
                onClick={() => {
                  setDiffFrom(diffTo);
                  setDiffTo(diffFrom);
                  setDiffFromTime(diffToTime);
                  setDiffToTime(diffFromTime);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                Inverser source / cible
              </button>
            </div>

            {/* Target Date + Time */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="diff-to-date"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Date &amp; heure cible
                </label>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDiffToTime('00:00:00')}
                    className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    00:00:00
                  </button>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={() => setDiffToTime('23:59:59')}
                    className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    23:59:59
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_132px]">
                <input
                  id="diff-to-date"
                  type="date"
                  min="1900-01-01"
                  max="2100-12-31"
                  value={diffTo}
                  onChange={(e) => setDiffTo(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <input
                  id="diff-to-time"
                  aria-label="Heure cible (heures, minutes, secondes)"
                  type="time"
                  step="1"
                  value={diffToTime}
                  onChange={(e) => setDiffToTime(e.target.value || '00:00:00')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <label
              className={`flex items-center gap-2 text-xs font-medium ${
                diffHasCustomTime
                  ? 'text-slate-400 dark:text-slate-500'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={diffInclusive && !diffHasCustomTime}
                disabled={diffHasCustomTime}
                onChange={(e) => setDiffInclusive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 disabled:opacity-50"
              />
              Inclure la date de fin (+1 jour, hors heure personnalisée)
            </label>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'Noël', target: `${todayInfo.year}-12-25` },
                { label: 'Fin d’année', target: `${todayInfo.year}-12-31` },
                {
                  label: '+30 jours',
                  target: addToCalendarDate(diffFrom, { days: 30 })?.resultDate ?? diffTo,
                },
                {
                  label: '+90 jours',
                  target: addToCalendarDate(diffFrom, { days: 90 })?.resultDate ?? diffTo,
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setDiffTo(preset.target)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Results */}
          <div className="lg:col-span-7 min-w-0">
            {diffResult ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {diffResult.direction === 'future'
                        ? 'Délai à venir'
                        : diffResult.direction === 'past'
                          ? 'Écart dans le passé'
                          : 'Dates et heures identiques'}
                    </div>
                    <div
                      data-testid="diff-total-days"
                      className="mt-1 font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums dark:text-slate-50"
                    >
                      {diffResult.formattedDuration}
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                    <div>
                      {diffResult.weeks} sem. et {diffResult.remainingDays} j
                    </div>
                    <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                      {diffResult.breakdown.years} an · {diffResult.breakdown.months} mois · {diffResult.breakdown.days} j
                      {diffResult.hasTime
                        ? ` · ${diffResult.breakdown.hours} h · ${diffResult.breakdown.minutes} min · ${diffResult.breakdown.seconds} s`
                        : ''}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Total heures</div>
                    <div
                      data-testid="diff-total-hours"
                      className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100"
                    >
                      {diffResult.exactTotalHours.toLocaleString('fr-FR')} h
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Total minutes</div>
                    <div
                      data-testid="diff-total-minutes"
                      className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100"
                    >
                      {diffResult.exactTotalMinutes.toLocaleString('fr-FR')} min
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Total secondes</div>
                    <div
                      data-testid="diff-total-seconds"
                      className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100"
                    >
                      {diffResult.totalSeconds.toLocaleString('fr-FR')} s
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Jours ouvrés ({holidayCountry})
                    </div>
                    <div
                      data-testid="diff-business-days"
                      className="mt-1 font-mono text-lg font-bold text-blue-600 tabular-nums dark:text-sky-400"
                    >
                      {diffResult.businessDays}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Lun – Ven</div>
                    <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">
                      {diffResult.weekdays}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Week-ends</div>
                    <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">
                      {diffResult.weekendDays}
                    </div>
                  </div>
                </div>

                {diffResult.holidaysInRange.length > 0 && (
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Jours fériés ({holidayCountry}) dans l’intervalle :{' '}
                    </span>
                    {diffResult.holidaysInRange
                      .map((h) => `${h.date} (${h.title})`)
                      .join(' · ')}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-rose-600 dark:text-rose-400">
                Veuillez saisir deux dates et heures valides comprises entre 1900 et 2100.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 3: Date Arithmetic (+ / - duration) & Yearly Holidays/Events */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Add / Subtract Duration */}
        <section
          aria-label="Calcul d’échéance"
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-6 min-w-0 dark:border-slate-800 dark:bg-slate-900/70"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Calcul d’échéance (+ / -)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Ajoutez ou retranchez des jours calendaires, semaines, mois, années ou jours ouvrés ({holidayCountry}).
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenApiPreset({
                  endpoint: 'calendar_add',
                  date: addDate,
                  addUnit,
                  addAmount: String(signedAmount),
                  country: holidayCountry,
                })
              }
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              Voir le JSON
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="add-base-date"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Date de départ
                </label>
                <input
                  id="add-base-date"
                  type="date"
                  min="1900-01-01"
                  max="2100-12-31"
                  value={addDate}
                  onChange={(e) => setAddDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:[color-scheme:dark] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Opération
                </span>
                <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setAddDirection(1)}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                      addDirection === 1
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Ajouter (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddDirection(-1)}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                      addDirection === -1
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Soustraire (-)
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="add-amount"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Quantité
                </label>
                <input
                  id="add-amount"
                  type="number"
                  min={0}
                  max={3650}
                  value={addAmount}
                  onChange={(e) => setAddAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="add-unit"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Unité
                </label>
                <select
                  id="add-unit"
                  value={addUnit}
                  onChange={(e) => setAddUnit(e.target.value as CalendarAddUnit)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="businessDays">Jours ouvrés ({holidayCountry})</option>
                  <option value="days">Jours calendaires</option>
                  <option value="weeks">Semaines</option>
                  <option value="months">Mois</option>
                  <option value="years">Années</option>
                </select>
              </div>
            </div>

            {addResult ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Date d’échéance</span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {addResult.resultDate}
                  </span>
                </div>
                <div
                  data-testid="add-result-date"
                  className="mt-1 text-lg font-bold capitalize text-slate-900 dark:text-slate-50"
                >
                  {addResult.calendar.formattedDate}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="tabular-nums">
                    Semaine {addResult.calendar.isoWeek} · Jour {addResult.calendar.dayOfYear} / {addResult.calendar.daysInYear}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const ics = buildIcsEvent({
                          uid: `echeance-${addResult.resultDate}`,
                          summary: `Échéance (${addDirection > 0 ? '+' : ''}${signedAmount} ${addUnit})`,
                          description: `Calculée depuis le ${addResult.sourceDate}`,
                          date: addResult.resultDate,
                        });
                        if (ics) downloadIcsFile(`echeance-${addResult.resultDate}.ics`, ics);
                      }}
                      className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-sky-400"
                    >
                      <Download aria-hidden="true" className="h-3 w-3" />
                      .ics
                    </button>
                    <button
                      type="button"
                      onClick={() => selectAndFocusDate(addResult.resultDate)}
                      className="font-medium text-blue-600 hover:underline dark:text-sky-400"
                    >
                      Afficher sur le calendrier
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                Décalage hors limites ou date source invalide.
              </p>
            )}

            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <code className="truncate font-mono">{addApiPath}</code>
              <button
                type="button"
                onClick={() => copyApiUrl('add', addApiPath)}
                className="shrink-0 font-medium text-blue-600 hover:underline dark:text-sky-400"
              >
                {copiedId === 'add' ? 'Copié' : 'Copier URL'}
              </button>
            </div>
          </div>
        </section>

        {/* Right: Annual Holidays, Seasons & DST Transitions */}
        <section
          aria-label="Jours fériés et repères de l'année"
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-6 min-w-0 dark:border-slate-800 dark:bg-slate-900/70"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Jours fériés &amp; repères {eventsYear}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Cliquez sur une ligne pour consulter la date correspondante dans le calendrier.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  aria-label="Année précédente"
                  onClick={() => setEventsYear((y) => Math.max(1900, y - 1))}
                  className="px-2 py-1 text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <label htmlFor="events-year-select" className="sr-only">
                  Choisir l’année
                </label>
                <select
                  id="events-year-select"
                  aria-label="Choisir l’année"
                  value={eventsYear}
                  onChange={(e) => setEventsYear(Number(e.target.value))}
                  className="bg-transparent px-1.5 py-1 font-mono text-xs font-semibold tabular-nums text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-slate-100"
                >
                  {Array.from({ length: 201 }, (_, idx) => 1900 + idx).map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="Année suivante"
                  onClick={() => setEventsYear((y) => Math.min(2100, y + 1))}
                  className="px-2 py-1 text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenApiPreset({
                    endpoint: 'calendar_holidays',
                    year: String(eventsYear),
                    country: holidayCountry,
                  })
                }
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
              >
                Voir le JSON
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {[
                { id: 'all' as const, label: 'Tous' },
                { id: 'holidays' as const, label: `Fériés ${holidayCountry} (${yearPublicHolidaysCount})` },
                { id: 'astronomy' as const, label: 'Saisons & heure' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEventsFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    eventsFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => copyApiUrl('holidays', holidaysApiPath)}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              {copiedId === 'holidays' ? 'URL copiée' : 'Copier URL'}
            </button>
          </div>

          <div className="mt-3 max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {yearEvents.map((ev) => {
              const isPast = ev.date < todayInfo.date;
              return (
                <button
                  key={`${ev.date}-${ev.title}`}
                  type="button"
                  onClick={() => selectAndFocusDate(ev.date)}
                  className={`flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 px-1 -mx-1 rounded ${
                    isPast ? 'opacity-65' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {ev.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {ev.categoryLabel}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-medium text-slate-700 tabular-nums shrink-0 dark:text-slate-300">
                    {ev.date}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
