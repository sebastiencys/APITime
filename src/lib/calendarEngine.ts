import { getTimeSnapshot, isValidIanaTimezone } from './timeEngine.ts';

export type CalendarEventCategory = 'holiday_fr' | 'astronomy' | 'dst_eu' | 'civic';

export interface CalendarEvent {
  date: string;
  title: string;
  category: CalendarEventCategory;
  categoryLabel: string;
  isPublicHoliday: boolean;
}

export interface CalendarInfo {
  date: string;
  timezone: string;
  year: number;
  month: number;
  day: number;
  dayOfWeek: number; // 1 = lundi .. 7 = dimanche
  dayOfWeekName: string;
  monthName: string;
  formattedDate: string;
  dayOfYear: number;
  daysInYear: number;
  daysRemainingInYear: number;
  yearProgressPercent: number;
  daysInMonth: number;
  isoWeek: number;
  isoWeekYear: number;
  isoWeeksInYear: number;
  quarter: number;
  isLeapYear: boolean;
  isWeekend: boolean;
  isFrenchHoliday: boolean;
  events: CalendarEvent[];
  upcomingEvents: CalendarEvent[];
}

export interface DateDiffResult {
  from: string;
  to: string;
  inclusive: boolean;
  direction: 'future' | 'past' | 'same';
  signedDays: number;
  totalDays: number;
  totalHours: number;
  totalMinutes: number;
  totalSeconds: number;
  weeks: number;
  remainingDays: number;
  breakdown: {
    years: number;
    months: number;
    days: number;
  };
  weekdays: number;
  weekendDays: number;
  frenchBusinessDays: number;
  holidaysInRange: CalendarEvent[];
}

export interface DateAddResult {
  sourceDate: string;
  resultDate: string;
  applied: {
    years: number;
    months: number;
    weeks: number;
    days: number;
    businessDays: number;
  };
  calendar: CalendarInfo;
}

const FRENCH_MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const FRENCH_WEEKDAYS_ISO = [
  '',
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
  'dimanche',
];

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parseIsoDateString(input: string): { year: number; month: number; day: number } | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12) return null;

  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;

  return { year, month, day };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function addDaysUtc(year: number, month: number, day: number, deltaDays: number): {
  year: number;
  month: number;
  day: number;
} {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

/**
 * Anonymous Gregorian Easter algorithm (Meeus/Jones/Butcher)
 * Exact for all Gregorian years 1583–4099.
 */
export function computeEasterSunday(year: number): { year: number; month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { year, month, day };
}

/**
 * Meeus Astronomical Algorithms (Ch. 27): approximate Julian Ephemeris Day for equinoxes/solstices
 * accurate to within a few minutes for 1900-2100.
 */
function computeSeasonDate(year: number, season: 'vernal' | 'summer' | 'autumn' | 'winter'): string {
  const y = (year - 2000) / 1000;
  let jde0 = 0;
  if (season === 'vernal') {
    jde0 = 2451623.80984 + 365242.37404 * y + 0.05169 * y * y - 0.00411 * y ** 3 - 0.00057 * y ** 4;
  } else if (season === 'summer') {
    jde0 = 2451716.56767 + 365241.62603 * y + 0.00325 * y * y + 0.00888 * y ** 3 - 0.0003 * y ** 4;
  } else if (season === 'autumn') {
    jde0 = 2451810.21715 + 365242.01767 * y - 0.11575 * y * y + 0.00337 * y ** 3 + 0.00078 * y ** 4;
  } else {
    jde0 = 2451900.05952 + 365242.74049 * y - 0.06223 * y * y - 0.00823 * y ** 3 + 0.00032 * y ** 4;
  }
  const unixMs = (jde0 - 2440587.5) * 86400000;
  const d = new Date(unixMs);
  return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

function lastSundayOfMonth(year: number, month: number): string {
  const lastDay = getDaysInMonth(year, month);
  const dow = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay(); // 0 = Sun
  return formatIsoDate(year, month, lastDay - dow);
}

export function getIsoWeekData(year: number, month: number, day: number): {
  isoWeek: number;
  isoWeekYear: number;
  isoWeeksInYear: number;
} {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const isoWeekYear = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoWeekYear, 0, 1));
  const isoWeek = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  // Dec 28 is always in the final ISO week of its year
  const dec28 = new Date(Date.UTC(year, 11, 28));
  const dec28DayNum = dec28.getUTCDay() || 7;
  dec28.setUTCDate(dec28.getUTCDate() + 4 - dec28DayNum);
  const dec28YearStart = new Date(Date.UTC(dec28.getUTCFullYear(), 0, 1));
  const isoWeeksInYear = Math.ceil(((dec28.getTime() - dec28YearStart.getTime()) / 86400000 + 1) / 7);

  return { isoWeek, isoWeekYear, isoWeeksInYear };
}

export function getDayOfYear(year: number, month: number, day: number): number {
  const start = Date.UTC(year, 0, 0);
  const cur = Date.UTC(year, month - 1, day);
  return Math.floor((cur - start) / 86400000);
}

export function getIsoDayOfWeek(year: number, month: number, day: number): number {
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

export function getYearEvents(year: number): CalendarEvent[] {
  const easter = computeEasterSunday(year);
  const easterMonday = addDaysUtc(easter.year, easter.month, easter.day, 1);
  const ascension = addDaysUtc(easter.year, easter.month, easter.day, 39);
  const pentecostMonday = addDaysUtc(easter.year, easter.month, easter.day, 50);

  const events: CalendarEvent[] = [
    // Jours fériés officiels en France (Code du travail L3133-1)
    { date: formatIsoDate(year, 1, 1), title: 'Jour de l’an', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(easter.year, easter.month, easter.day), title: 'Dimanche de Pâques', category: 'holiday_fr', categoryLabel: 'Fête calendaire', isPublicHoliday: false },
    { date: formatIsoDate(easterMonday.year, easterMonday.month, easterMonday.day), title: 'Lundi de Pâques', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(year, 5, 1), title: 'Fête du Travail', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(year, 5, 8), title: 'Victoire 1945', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(ascension.year, ascension.month, ascension.day), title: 'Jeudi de l’Ascension', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(pentecostMonday.year, pentecostMonday.month, pentecostMonday.day), title: 'Lundi de Pentecôte', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(year, 7, 14), title: 'Fête nationale française', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(year, 8, 15), title: 'Assomption', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(year, 11, 1), title: 'Toussaint', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(year, 11, 11), title: 'Armistice 1918', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },
    { date: formatIsoDate(year, 12, 25), title: 'Noël', category: 'holiday_fr', categoryLabel: 'Jour férié (France)', isPublicHoliday: true },

    // Saisons astronomiques (Meeus)
    { date: computeSeasonDate(year, 'vernal'), title: 'Équinoxe de printemps', category: 'astronomy', categoryLabel: 'Astronomie', isPublicHoliday: false },
    { date: computeSeasonDate(year, 'summer'), title: 'Solstice d’été', category: 'astronomy', categoryLabel: 'Astronomie', isPublicHoliday: false },
    { date: computeSeasonDate(year, 'autumn'), title: 'Équinoxe d’automne', category: 'astronomy', categoryLabel: 'Astronomie', isPublicHoliday: false },
    { date: computeSeasonDate(year, 'winter'), title: 'Solstice d’hiver', category: 'astronomy', categoryLabel: 'Astronomie', isPublicHoliday: false },

    // Changements d'heure légaux en Europe / France
    { date: lastSundayOfMonth(year, 3), title: 'Passage à l’heure d’été (UE · +1h)', category: 'dst_eu', categoryLabel: 'Changement d’heure', isPublicHoliday: false },
    { date: lastSundayOfMonth(year, 10), title: 'Passage à l’heure d’hiver (UE · -1h)', category: 'dst_eu', categoryLabel: 'Changement d’heure', isPublicHoliday: false },

    // Repères civils & internationaux établis
    { date: formatIsoDate(year, 3, 8), title: 'Journée internationale des droits des femmes', category: 'civic', categoryLabel: 'Repère international', isPublicHoliday: false },
    { date: formatIsoDate(year, 4, 22), title: 'Jour de la Terre', category: 'civic', categoryLabel: 'Repère international', isPublicHoliday: false },
    { date: formatIsoDate(year, 5, 9), title: 'Journée de l’Europe', category: 'civic', categoryLabel: 'Repère européen', isPublicHoliday: false },
    { date: formatIsoDate(year, 6, 21), title: 'Fête de la musique', category: 'civic', categoryLabel: 'Repère culturel', isPublicHoliday: false },
    { date: formatIsoDate(year, 12, 10), title: 'Journée des droits humains', category: 'civic', categoryLabel: 'Repère international', isPublicHoliday: false },
    { date: formatIsoDate(year, 12, 31), title: 'Réveillon de la Saint-Sylvestre', category: 'civic', categoryLabel: 'Fin d’année civile', isPublicHoliday: false },
  ];

  return events.sort((a, b) => a.date.localeCompare(b.date));
}

export function getCalendarInfo(dateInput?: string, tzInput = 'UTC', now = new Date()): CalendarInfo | null {
  const validTz = isValidIanaTimezone(tzInput) ? tzInput : 'UTC';
  let resolvedDateStr = dateInput?.trim();
  if (!resolvedDateStr) {
    resolvedDateStr = getTimeSnapshot(validTz, now, null, false).date;
  }

  const parsed = parseIsoDateString(resolvedDateStr);
  if (!parsed) return null;

  const { year, month, day } = parsed;
  const isoDate = formatIsoDate(year, month, day);
  const dayOfWeek = getIsoDayOfWeek(year, month, day);
  const dayOfWeekName = FRENCH_WEEKDAYS_ISO[dayOfWeek];
  const monthName = FRENCH_MONTHS[month - 1];
  const leap = isLeapYear(year);
  const daysInYear = leap ? 366 : 365;
  const dayOfYear = getDayOfYear(year, month, day);
  const daysRemainingInYear = daysInYear - dayOfYear;
  const yearProgressPercent = Math.round((dayOfYear / daysInYear) * 1000) / 10;
  const daysInMonth = getDaysInMonth(year, month);
  const { isoWeek, isoWeekYear, isoWeeksInYear } = getIsoWeekData(year, month, day);
  const quarter = Math.ceil(month / 3);
  const isWeekend = dayOfWeek === 6 || dayOfWeek === 7;

  const currentYearEvents = getYearEvents(year);
  const nextYearEvents = getYearEvents(year + 1);
  const dayEvents = currentYearEvents.filter((ev) => ev.date === isoDate);
  const isFrenchHoliday = dayEvents.some((ev) => ev.isPublicHoliday);

  const upcomingEvents = [...currentYearEvents, ...nextYearEvents]
    .filter((ev) => ev.date > isoDate)
    .slice(0, 6);

  return {
    date: isoDate,
    timezone: validTz,
    year,
    month,
    day,
    dayOfWeek,
    dayOfWeekName,
    monthName,
    formattedDate: `${dayOfWeekName} ${day} ${monthName} ${year}`,
    dayOfYear,
    daysInYear,
    daysRemainingInYear,
    yearProgressPercent,
    daysInMonth,
    isoWeek,
    isoWeekYear,
    isoWeeksInYear,
    quarter,
    isLeapYear: leap,
    isWeekend,
    isFrenchHoliday,
    events: dayEvents,
    upcomingEvents,
  };
}

export function computeDateDiff(
  fromInput: string,
  toInput: string,
  inclusive = false
): DateDiffResult | null {
  const fromParsed = parseIsoDateString(fromInput);
  const toParsed = parseIsoDateString(toInput);
  if (!fromParsed || !toParsed) return null;

  const fromStr = formatIsoDate(fromParsed.year, fromParsed.month, fromParsed.day);
  const toStr = formatIsoDate(toParsed.year, toParsed.month, toParsed.day);

  const fromMs = Date.UTC(fromParsed.year, fromParsed.month - 1, fromParsed.day);
  const toMs = Date.UTC(toParsed.year, toParsed.month - 1, toParsed.day);

  const rawSignedDays = Math.round((toMs - fromMs) / 86400000);
  const direction: DateDiffResult['direction'] =
    rawSignedDays > 0 ? 'future' : rawSignedDays < 0 ? 'past' : 'same';

  const signedDays = inclusive
    ? rawSignedDays >= 0
      ? rawSignedDays + 1
      : rawSignedDays - 1
    : rawSignedDays;

  const totalDays = Math.abs(signedDays);
  const weeks = Math.floor(totalDays / 7);
  const remainingDays = totalDays % 7;

  // Ordered bounds for breakdown & business-day counting
  const start = rawSignedDays >= 0 ? fromParsed : toParsed;
  const end = rawSignedDays >= 0 ? toParsed : fromParsed;
  const endAdjusted = inclusive ? addDaysUtc(end.year, end.month, end.day, 1) : end;

  // Exact calendar breakdown (years, months, days)
  let years = endAdjusted.year - start.year;
  let months = endAdjusted.month - start.month;
  let days = endAdjusted.day - start.day;

  if (days < 0) {
    months -= 1;
    const prevMonthYear = endAdjusted.month === 1 ? endAdjusted.year - 1 : endAdjusted.year;
    const prevMonth = endAdjusted.month === 1 ? 12 : endAdjusted.month - 1;
    days += getDaysInMonth(prevMonthYear, prevMonth);
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  // Count weekdays, weekend days, and French business days across range
  const holidaySet = new Set<string>();
  const holidaysInRange: CalendarEvent[] = [];
  for (let y = start.year; y <= end.year; y++) {
    for (const ev of getYearEvents(y)) {
      if (ev.isPublicHoliday) {
        holidaySet.add(ev.date);
        const inRange = inclusive
          ? ev.date >= formatIsoDate(start.year, start.month, start.day) &&
            ev.date <= formatIsoDate(end.year, end.month, end.day)
          : ev.date >= formatIsoDate(start.year, start.month, start.day) &&
            ev.date < formatIsoDate(end.year, end.month, end.day);
        if (inRange) {
          holidaysInRange.push(ev);
        }
      }
    }
  }

  let weekdays = 0;
  let weekendDays = 0;
  let frenchBusinessDays = 0;

  if (totalDays > 0 && totalDays <= 40000) {
    for (let i = 0; i < totalDays; i++) {
      const cur = addDaysUtc(start.year, start.month, start.day, i);
      const iso = formatIsoDate(cur.year, cur.month, cur.day);
      const dow = getIsoDayOfWeek(cur.year, cur.month, cur.day);
      if (dow >= 6) {
        weekendDays += 1;
      } else {
        weekdays += 1;
        if (!holidaySet.has(iso)) {
          frenchBusinessDays += 1;
        }
      }
    }
  } else if (totalDays > 40000) {
    // Fast exact week approximation for multi-century ranges >100 years
    const fullWeeks = Math.floor(totalDays / 7);
    weekdays = fullWeeks * 5;
    weekendDays = fullWeeks * 2;
    for (let i = fullWeeks * 7; i < totalDays; i++) {
      const cur = addDaysUtc(start.year, start.month, start.day, i);
      const dow = getIsoDayOfWeek(cur.year, cur.month, cur.day);
      if (dow >= 6) weekendDays += 1;
      else weekdays += 1;
    }
    frenchBusinessDays = Math.max(0, weekdays - holidaysInRange.filter((h) => {
      const p = parseIsoDateString(h.date)!;
      return getIsoDayOfWeek(p.year, p.month, p.day) <= 5;
    }).length);
  }

  return {
    from: fromStr,
    to: toStr,
    inclusive,
    direction,
    signedDays,
    totalDays,
    totalHours: totalDays * 24,
    totalMinutes: totalDays * 1440,
    totalSeconds: totalDays * 86400,
    weeks,
    remainingDays,
    breakdown: { years, months, days },
    weekdays,
    weekendDays,
    frenchBusinessDays,
    holidaysInRange,
  };
}

export function addToCalendarDate(
  dateInput: string,
  options: {
    years?: number;
    months?: number;
    weeks?: number;
    days?: number;
    businessDays?: number;
  }
): DateAddResult | null {
  const parsed = parseIsoDateString(dateInput);
  if (!parsed) return null;

  const years = Math.trunc(options.years ?? 0);
  const months = Math.trunc(options.months ?? 0);
  const weeks = Math.trunc(options.weeks ?? 0);
  const days = Math.trunc(options.days ?? 0);
  const businessDays = Math.trunc(options.businessDays ?? 0);

  if (
    Math.abs(years) > 100 ||
    Math.abs(months) > 1200 ||
    Math.abs(weeks) > 5200 ||
    Math.abs(days) > 36600 ||
    Math.abs(businessDays) > 5000
  ) {
    return null;
  }

  // Step 1: apply years & months (clamping day to month's max days, e.g. Jan 31 + 1m -> Feb 28/29)
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + years * 12 + months;
  let curYear = Math.floor(totalMonths / 12);
  let curMonth = (totalMonths % 12) + 1;
  if (curMonth <= 0) {
    curMonth += 12;
    curYear -= 1;
  }
  const clampedDay = Math.min(parsed.day, getDaysInMonth(curYear, curMonth));

  // Step 2: apply weeks + calendar days
  let cur = addDaysUtc(curYear, curMonth, clampedDay, weeks * 7 + days);

  // Step 3: apply French business days (skipping weekends and official French public holidays)
  if (businessDays !== 0) {
    const step = businessDays > 0 ? 1 : -1;
    let remaining = Math.abs(businessDays);
    const holidayCache = new Map<number, Set<string>>();
    const isHoliday = (y: number, iso: string): boolean => {
      if (!holidayCache.has(y)) {
        holidayCache.set(
          y,
          new Set(getYearEvents(y).filter((e) => e.isPublicHoliday).map((e) => e.date))
        );
      }
      return holidayCache.get(y)!.has(iso);
    };

    while (remaining > 0) {
      cur = addDaysUtc(cur.year, cur.month, cur.day, step);
      const dow = getIsoDayOfWeek(cur.year, cur.month, cur.day);
      const iso = formatIsoDate(cur.year, cur.month, cur.day);
      if (dow <= 5 && !isHoliday(cur.year, iso)) {
        remaining -= 1;
      }
    }
  }

  const resultDate = formatIsoDate(cur.year, cur.month, cur.day);
  const calendar = getCalendarInfo(resultDate, 'UTC');
  if (!calendar) return null;

  return {
    sourceDate: formatIsoDate(parsed.year, parsed.month, parsed.day),
    resultDate,
    applied: { years, months, weeks, days, businessDays },
    calendar,
  };
}
