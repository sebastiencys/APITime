import { getTimeSnapshot, isValidIanaTimezone } from './timeEngine.ts';

export type CalendarEventCategory = 'holiday_fr' | 'astronomy' | 'dst_eu' | 'civic';

export type HolidayCountry = 'FR' | 'BE' | 'CH' | 'CA' | 'US' | 'GB';

export const HOLIDAY_COUNTRY_LABELS: Record<HolidayCountry, { name: string; rule: string }> = {
  FR: { name: 'France', rule: 'france-l3133-1' },
  BE: { name: 'Belgique', rule: 'belgium-legal' },
  CH: { name: 'Suisse', rule: 'switzerland-federal' },
  CA: { name: 'Canada', rule: 'canada-federal' },
  US: { name: 'États-Unis', rule: 'us-federal' },
  GB: { name: 'Royaume-Uni', rule: 'uk-england-wales' },
};

export function parseHolidayCountry(raw?: string | null): HolidayCountry {
  const upper = (raw ?? '').trim().toUpperCase();
  if (upper === 'BE' || upper === 'CH' || upper === 'CA' || upper === 'US' || upper === 'GB') {
    return upper;
  }
  return 'FR';
}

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
  country: HolidayCountry;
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
  isPublicHoliday: boolean;
  isFrenchHoliday: boolean;
  events: CalendarEvent[];
  upcomingEvents: CalendarEvent[];
}

export interface DateDiffResult {
  from: string;
  to: string;
  country: HolidayCountry;
  hasTime: boolean;
  inclusive: boolean;
  direction: 'future' | 'past' | 'same';
  signedDays: number;
  signedSeconds: number;
  totalDays: number;
  exactTotalDays: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalHours: number;
  exactTotalHours: number;
  totalMinutes: number;
  exactTotalMinutes: number;
  totalSeconds: number;
  weeks: number;
  remainingDays: number;
  formattedDuration: string;
  breakdown: {
    years: number;
    months: number;
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
  };
  weekdays: number;
  weekendDays: number;
  businessDays: number;
  frenchBusinessDays: number;
  holidaysInRange: CalendarEvent[];
}

export interface DateAddResult {
  sourceDate: string;
  resultDate: string;
  country: HolidayCountry;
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

export interface ParsedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  hasTime: boolean;
}

export function parseIsoDateTimeString(input: string): ParsedDateTimeParts | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hasTime = match[4] !== undefined;
  const hour = hasTime ? Number(match[4]) : 0;
  const minute = hasTime ? Number(match[5]) : 0;
  const second = match[6] !== undefined ? Number(match[6]) : 0;

  if (year < 1900 || year > 2100 || month < 1 || month > 12) return null;
  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    return null;
  }

  return { year, month, day, hour, minute, second, hasTime };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatIsoDateTime(parts: ParsedDateTimeParts): string {
  const datePart = formatIsoDate(parts.year, parts.month, parts.day);
  if (!parts.hasTime) return datePart;
  return `${datePart}T${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}:${String(parts.second).padStart(2, '0')}`;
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

function nthWeekdayOfMonth(year: number, month: number, isoWeekday: number, nth: number): string {
  const firstDow = getIsoDayOfWeek(year, month, 1);
  const delta = (isoWeekday - firstDow + 7) % 7;
  const day = 1 + delta + (nth - 1) * 7;
  return formatIsoDate(year, month, day);
}

function lastWeekdayOfMonth(year: number, month: number, isoWeekday: number): string {
  const lastDay = getDaysInMonth(year, month);
  const lastDow = getIsoDayOfWeek(year, month, lastDay);
  const delta = (lastDow - isoWeekday + 7) % 7;
  return formatIsoDate(year, month, lastDay - delta);
}

function observeUsFederalHoliday(year: number, month: number, day: number): string {
  const dow = getIsoDayOfWeek(year, month, day);
  if (dow === 6) {
    const prev = addDaysUtc(year, month, day, -1);
    return formatIsoDate(prev.year, prev.month, prev.day);
  }
  if (dow === 7) {
    const next = addDaysUtc(year, month, day, 1);
    return formatIsoDate(next.year, next.month, next.day);
  }
  return formatIsoDate(year, month, day);
}

function substituteUkHoliday(year: number, month: number, day: number, extraOffset = 0): string {
  let d = { year, month, day };
  const dow = getIsoDayOfWeek(d.year, d.month, d.day);
  if (dow === 6) d = addDaysUtc(d.year, d.month, d.day, 2 + extraOffset);
  else if (dow === 7) d = addDaysUtc(d.year, d.month, d.day, 1 + extraOffset);
  else if (extraOffset > 0) d = addDaysUtc(d.year, d.month, d.day, extraOffset);
  return formatIsoDate(d.year, d.month, d.day);
}

function getCountryPublicHolidays(year: number, country: HolidayCountry): CalendarEvent[] {
  const easter = computeEasterSunday(year);
  const goodFriday = addDaysUtc(easter.year, easter.month, easter.day, -2);
  const easterMonday = addDaysUtc(easter.year, easter.month, easter.day, 1);
  const ascension = addDaysUtc(easter.year, easter.month, easter.day, 39);
  const pentecostMonday = addDaysUtc(easter.year, easter.month, easter.day, 50);
  const countryName = HOLIDAY_COUNTRY_LABELS[country].name;
  const label = `Jour férié (${countryName})`;

  const make = (date: string, title: string, isPublicHoliday = true, catLabel = label): CalendarEvent => ({
    date,
    title,
    category: 'holiday_fr',
    categoryLabel: catLabel,
    isPublicHoliday,
  });

  if (country === 'BE') {
    return [
      make(formatIsoDate(year, 1, 1), 'Jour de l’an'),
      make(formatIsoDate(easter.year, easter.month, easter.day), 'Dimanche de Pâques', false, 'Fête calendaire'),
      make(formatIsoDate(easterMonday.year, easterMonday.month, easterMonday.day), 'Lundi de Pâques'),
      make(formatIsoDate(year, 5, 1), 'Fête du Travail'),
      make(formatIsoDate(ascension.year, ascension.month, ascension.day), 'Jeudi de l’Ascension'),
      make(formatIsoDate(pentecostMonday.year, pentecostMonday.month, pentecostMonday.day), 'Lundi de Pentecôte'),
      make(formatIsoDate(year, 7, 21), 'Fête nationale belge'),
      make(formatIsoDate(year, 8, 15), 'Assomption'),
      make(formatIsoDate(year, 11, 1), 'Toussaint'),
      make(formatIsoDate(year, 11, 11), 'Armistice 1918'),
      make(formatIsoDate(year, 12, 25), 'Noël'),
    ];
  }

  if (country === 'CH') {
    return [
      make(formatIsoDate(year, 1, 1), 'Nouvel An'),
      make(formatIsoDate(goodFriday.year, goodFriday.month, goodFriday.day), 'Vendredi saint'),
      make(formatIsoDate(easter.year, easter.month, easter.day), 'Dimanche de Pâques', false, 'Fête calendaire'),
      make(formatIsoDate(easterMonday.year, easterMonday.month, easterMonday.day), 'Lundi de Pâques'),
      make(formatIsoDate(ascension.year, ascension.month, ascension.day), 'Ascension'),
      make(formatIsoDate(pentecostMonday.year, pentecostMonday.month, pentecostMonday.day), 'Lundi de Pentecôte'),
      make(formatIsoDate(year, 8, 1), 'Fête nationale suisse'),
      make(formatIsoDate(year, 12, 25), 'Noël'),
      make(formatIsoDate(year, 12, 26), 'Saint-Étienne'),
    ];
  }

  if (country === 'CA') {
    const may25Dow = getIsoDayOfWeek(year, 5, 25);
    const victoriaDelta = may25Dow === 1 ? -7 : -(may25Dow - 1);
    const victoriaDay = addDaysUtc(year, 5, 25, victoriaDelta);
    const canadaDayDow = getIsoDayOfWeek(year, 7, 1);
    const canadaDay = canadaDayDow === 7 ? formatIsoDate(year, 7, 2) : formatIsoDate(year, 7, 1);

    const list: CalendarEvent[] = [
      make(formatIsoDate(year, 1, 1), 'Jour de l’an'),
      make(formatIsoDate(goodFriday.year, goodFriday.month, goodFriday.day), 'Vendredi saint'),
      make(formatIsoDate(victoriaDay.year, victoriaDay.month, victoriaDay.day), 'Fête de la Reine / Journée des patriotes'),
      make(canadaDay, 'Fête du Canada'),
      make(nthWeekdayOfMonth(year, 9, 1, 1), 'Fête du Travail'),
      make(nthWeekdayOfMonth(year, 10, 1, 2), 'Action de grâce'),
      make(formatIsoDate(year, 11, 11), 'Jour du Souvenir'),
      make(formatIsoDate(year, 12, 25), 'Noël'),
      make(formatIsoDate(year, 12, 26), 'Lendemain de Noël'),
    ];
    if (year >= 2021) {
      list.push(make(formatIsoDate(year, 9, 30), 'Journée nationale de la vérité et de la réconciliation'));
    }
    return list;
  }

  if (country === 'US') {
    const list: CalendarEvent[] = [
      make(observeUsFederalHoliday(year, 1, 1), 'New Year’s Day'),
      make(nthWeekdayOfMonth(year, 1, 1, 3), 'Martin Luther King Jr. Day'),
      make(nthWeekdayOfMonth(year, 2, 1, 3), 'Presidents’ Day'),
      make(lastWeekdayOfMonth(year, 5, 1), 'Memorial Day'),
      make(observeUsFederalHoliday(year, 7, 4), 'Independence Day'),
      make(nthWeekdayOfMonth(year, 9, 1, 1), 'Labor Day'),
      make(nthWeekdayOfMonth(year, 10, 1, 2), 'Columbus Day'),
      make(observeUsFederalHoliday(year, 11, 11), 'Veterans Day'),
      make(nthWeekdayOfMonth(year, 11, 4, 4), 'Thanksgiving Day'),
      make(observeUsFederalHoliday(year, 12, 25), 'Christmas Day'),
    ];
    if (year >= 2021) {
      list.push(make(observeUsFederalHoliday(year, 6, 19), 'Juneteenth National Independence Day'));
    }
    return list;
  }

  if (country === 'GB') {
    const xmasDow = getIsoDayOfWeek(year, 12, 25);
    const xmasObserved = substituteUkHoliday(year, 12, 25, 0);
    // If Dec 25 is Sat (sub Mon 27), Dec 26 Sun shifts to Tue 28; if Dec 25 is Fri, Dec 26 Sat shifts to Mon 28; if Dec 25 is Sun (sub Mon 26), Dec 26 Mon shifts to Tue 27
    const boxingExtra = xmasDow === 5 || xmasDow === 6 || xmasDow === 7 ? 1 : 0;
    const boxingObserved =
      xmasDow === 7
        ? formatIsoDate(year, 12, 27)
        : xmasDow === 6
          ? formatIsoDate(year, 12, 28)
          : substituteUkHoliday(year, 12, 26, boxingExtra === 1 && getIsoDayOfWeek(year, 12, 26) === 1 ? 1 : 0);

    return [
      make(substituteUkHoliday(year, 1, 1), 'New Year’s Day'),
      make(formatIsoDate(goodFriday.year, goodFriday.month, goodFriday.day), 'Good Friday'),
      make(formatIsoDate(easterMonday.year, easterMonday.month, easterMonday.day), 'Easter Monday'),
      make(nthWeekdayOfMonth(year, 5, 1, 1), 'Early May Bank Holiday'),
      make(lastWeekdayOfMonth(year, 5, 1), 'Spring Bank Holiday'),
      make(lastWeekdayOfMonth(year, 8, 1), 'Summer Bank Holiday'),
      make(xmasObserved, 'Christmas Day'),
      make(boxingObserved, 'Boxing Day'),
    ];
  }

  // FR (Code du travail L3133-1)
  return [
    make(formatIsoDate(year, 1, 1), 'Jour de l’an'),
    make(formatIsoDate(easter.year, easter.month, easter.day), 'Dimanche de Pâques', false, 'Fête calendaire'),
    make(formatIsoDate(easterMonday.year, easterMonday.month, easterMonday.day), 'Lundi de Pâques'),
    make(formatIsoDate(year, 5, 1), 'Fête du Travail'),
    make(formatIsoDate(year, 5, 8), 'Victoire 1945'),
    make(formatIsoDate(ascension.year, ascension.month, ascension.day), 'Jeudi de l’Ascension'),
    make(formatIsoDate(pentecostMonday.year, pentecostMonday.month, pentecostMonday.day), 'Lundi de Pentecôte'),
    make(formatIsoDate(year, 7, 14), 'Fête nationale française'),
    make(formatIsoDate(year, 8, 15), 'Assomption'),
    make(formatIsoDate(year, 11, 1), 'Toussaint'),
    make(formatIsoDate(year, 11, 11), 'Armistice 1918'),
    make(formatIsoDate(year, 12, 25), 'Noël'),
  ];
}

export function getYearEvents(year: number, country: HolidayCountry = 'FR'): CalendarEvent[] {
  const events: CalendarEvent[] = [
    ...getCountryPublicHolidays(year, country),

    // Saisons astronomiques (Meeus)
    { date: computeSeasonDate(year, 'vernal'), title: 'Équinoxe de printemps', category: 'astronomy', categoryLabel: 'Astronomie', isPublicHoliday: false },
    { date: computeSeasonDate(year, 'summer'), title: 'Solstice d’été', category: 'astronomy', categoryLabel: 'Astronomie', isPublicHoliday: false },
    { date: computeSeasonDate(year, 'autumn'), title: 'Équinoxe d’automne', category: 'astronomy', categoryLabel: 'Astronomie', isPublicHoliday: false },
    { date: computeSeasonDate(year, 'winter'), title: 'Solstice d’hiver', category: 'astronomy', categoryLabel: 'Astronomie', isPublicHoliday: false },

    // Changements d'heure légaux en Europe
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

export function getCalendarInfo(
  dateInput?: string,
  tzInput = 'UTC',
  now = new Date(),
  country: HolidayCountry = 'FR'
): CalendarInfo | null {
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

  const currentYearEvents = getYearEvents(year, country);
  const nextYearEvents = getYearEvents(year + 1, country);
  const dayEvents = currentYearEvents.filter((ev) => ev.date === isoDate);
  const isPublicHoliday = dayEvents.some((ev) => ev.isPublicHoliday);

  const upcomingEvents = [...currentYearEvents, ...nextYearEvents]
    .filter((ev) => ev.date > isoDate)
    .slice(0, 6);

  return {
    date: isoDate,
    timezone: validTz,
    country,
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
    isPublicHoliday,
    isFrenchHoliday: isPublicHoliday,
    events: dayEvents,
    upcomingEvents,
  };
}

function formatFrenchDuration(days: number, hours: number, minutes: number, seconds: number, hasTime: boolean): string {
  if (!hasTime) {
    return `${days} ${days > 1 ? 'jours' : 'jour'}`;
  }
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ${days > 1 ? 'jours' : 'jour'}`);
  if (hours > 0 || (days > 0 && (minutes > 0 || seconds > 0))) parts.push(`${hours} h`);
  if (minutes > 0 || ((days > 0 || hours > 0) && seconds > 0)) parts.push(`${minutes} min`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds} s`);
  return parts.join(' ');
}

export function computeDateDiff(
  fromInput: string,
  toInput: string,
  inclusive = false,
  country: HolidayCountry = 'FR'
): DateDiffResult | null {
  const fromParsed = parseIsoDateTimeString(fromInput);
  const toParsed = parseIsoDateTimeString(toInput);
  if (!fromParsed || !toParsed) return null;

  const hasTime = fromParsed.hasTime || toParsed.hasTime;
  const inclusiveApplied = inclusive && !hasTime;

  const fromStr = formatIsoDateTime({ ...fromParsed, hasTime });
  const toStr = formatIsoDateTime({ ...toParsed, hasTime });

  const fromMs = Date.UTC(
    fromParsed.year,
    fromParsed.month - 1,
    fromParsed.day,
    fromParsed.hour,
    fromParsed.minute,
    fromParsed.second
  );
  const toMs = Date.UTC(
    toParsed.year,
    toParsed.month - 1,
    toParsed.day,
    toParsed.hour,
    toParsed.minute,
    toParsed.second
  );

  const rawSignedSeconds = Math.round((toMs - fromMs) / 1000);
  const direction: DateDiffResult['direction'] =
    rawSignedSeconds > 0 ? 'future' : rawSignedSeconds < 0 ? 'past' : 'same';

  const signedSeconds = inclusiveApplied
    ? rawSignedSeconds >= 0
      ? rawSignedSeconds + 86400
      : rawSignedSeconds - 86400
    : rawSignedSeconds;

  const totalSeconds = Math.abs(signedSeconds);
  const totalDays = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const signedDays =
    signedSeconds >= 0
      ? Math.floor(signedSeconds / 86400)
      : -Math.floor(Math.abs(signedSeconds) / 86400);

  const exactTotalDays = Math.round((totalSeconds / 86400) * 1000) / 1000;
  const totalHours = Math.floor(totalSeconds / 3600);
  const exactTotalHours = Math.round((totalSeconds / 3600) * 100) / 100;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const exactTotalMinutes = Math.round((totalSeconds / 60) * 100) / 100;

  const weeks = Math.floor(totalDays / 7);
  const remainingDays = totalDays % 7;

  // Ordered bounds for breakdown & business-day counting
  const start = rawSignedSeconds >= 0 ? fromParsed : toParsed;
  const end = rawSignedSeconds >= 0 ? toParsed : fromParsed;
  const endDayAdjusted = inclusiveApplied
    ? { ...addDaysUtc(end.year, end.month, end.day, 1), hour: end.hour, minute: end.minute, second: end.second }
    : end;

  // Exact calendar breakdown (years, months, days, hours, minutes, seconds)
  let years = endDayAdjusted.year - start.year;
  let months = endDayAdjusted.month - start.month;
  let days = endDayAdjusted.day - start.day;
  let bdHours = endDayAdjusted.hour - start.hour;
  let bdMinutes = endDayAdjusted.minute - start.minute;
  let bdSeconds = endDayAdjusted.second - start.second;

  if (bdSeconds < 0) {
    bdSeconds += 60;
    bdMinutes -= 1;
  }
  if (bdMinutes < 0) {
    bdMinutes += 60;
    bdHours -= 1;
  }
  if (bdHours < 0) {
    bdHours += 24;
    days -= 1;
  }
  if (days < 0) {
    months -= 1;
    const prevMonthYear = endDayAdjusted.month === 1 ? endDayAdjusted.year - 1 : endDayAdjusted.year;
    const prevMonth = endDayAdjusted.month === 1 ? 12 : endDayAdjusted.month - 1;
    days += getDaysInMonth(prevMonthYear, prevMonth);
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  // Count weekdays, weekend days, and French business days across calendar date span
  const startDayMs = Date.UTC(start.year, start.month - 1, start.day);
  const endDayMs = Date.UTC(end.year, end.month - 1, end.day);
  const dateSpanDays = Math.round((endDayMs - startDayMs) / 86400000) + (inclusiveApplied ? 1 : 0);

  const holidaySet = new Set<string>();
  const holidaysInRange: CalendarEvent[] = [];
  for (let y = start.year; y <= end.year; y++) {
    for (const ev of getYearEvents(y, country)) {
      if (ev.isPublicHoliday) {
        holidaySet.add(ev.date);
        const inRange = inclusiveApplied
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

  if (dateSpanDays > 0 && dateSpanDays <= 40000) {
    for (let i = 0; i < dateSpanDays; i++) {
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
  } else if (dateSpanDays > 40000) {
    const fullWeeks = Math.floor(dateSpanDays / 7);
    weekdays = fullWeeks * 5;
    weekendDays = fullWeeks * 2;
    for (let i = fullWeeks * 7; i < dateSpanDays; i++) {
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
    country,
    hasTime,
    inclusive: inclusiveApplied,
    direction,
    signedDays,
    signedSeconds,
    totalDays,
    exactTotalDays,
    hours,
    minutes,
    seconds,
    totalHours,
    exactTotalHours,
    totalMinutes,
    exactTotalMinutes,
    totalSeconds,
    weeks,
    remainingDays,
    formattedDuration: formatFrenchDuration(totalDays, hours, minutes, seconds, hasTime),
    breakdown: {
      years,
      months,
      days,
      hours: bdHours,
      minutes: bdMinutes,
      seconds: bdSeconds,
    },
    weekdays,
    weekendDays,
    businessDays: frenchBusinessDays,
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
  },
  country: HolidayCountry = 'FR'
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
          new Set(getYearEvents(y, country).filter((e) => e.isPublicHoliday).map((e) => e.date))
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
  const calendar = getCalendarInfo(resultDate, 'UTC', new Date(), country);
  if (!calendar) return null;

  return {
    sourceDate: formatIsoDate(parsed.year, parsed.month, parsed.day),
    resultDate,
    country,
    applied: { years, months, weeks, days, businessDays },
    calendar,
  };
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function buildIcsEvent(input: {
  uid: string;
  summary: string;
  description?: string;
  date: string;
  time?: string; // HH:mm or HH:mm:ss
  durationMinutes?: number;
  now?: Date;
}): string | null {
  const parsed = parseIsoDateString(input.date);
  if (!parsed) return null;

  const stampDate = input.now ?? new Date();
  const dtStamp = stampDate
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
  const yyyymmdd = `${String(parsed.year).padStart(4, '0')}${String(parsed.month).padStart(2, '0')}${String(parsed.day).padStart(2, '0')}`;

  const cleanTime = input.time?.trim();
  let dtStartLine = `DTSTART;VALUE=DATE:${yyyymmdd}`;
  let dtEndLine: string;

  if (cleanTime && /^\d{2}:\d{2}(?::\d{2})?$/.test(cleanTime)) {
    const [hh, mm, ss = '00'] = cleanTime.split(':');
    dtStartLine = `DTSTART:${yyyymmdd}T${hh}${mm}${ss}`;
    const durationMin = Math.max(5, Math.min(1440, Math.trunc(input.durationMinutes ?? 60)));
    const startUtcMs = Date.UTC(
      parsed.year,
      parsed.month - 1,
      parsed.day,
      Number(hh),
      Number(mm),
      Number(ss)
    );
    const endDate = new Date(startUtcMs + durationMin * 60_000);
    const endYmd = `${String(endDate.getUTCFullYear()).padStart(4, '0')}${String(endDate.getUTCMonth() + 1).padStart(2, '0')}${String(endDate.getUTCDate()).padStart(2, '0')}`;
    const endHms = `${String(endDate.getUTCHours()).padStart(2, '0')}${String(endDate.getUTCMinutes()).padStart(2, '0')}${String(endDate.getUTCSeconds()).padStart(2, '0')}`;
    dtEndLine = `DTEND:${endYmd}T${endHms}`;
  } else {
    const next = addDaysUtc(parsed.year, parsed.month, parsed.day, 1);
    const nextYmd = `${String(next.year).padStart(4, '0')}${String(next.month).padStart(2, '0')}${String(next.day).padStart(2, '0')}`;
    dtEndLine = `DTEND;VALUE=DATE:${nextYmd}`;
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//APITime//Calendar//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(input.uid)}@apitime`,
    `DTSTAMP:${dtStamp}`,
    dtStartLine,
    dtEndLine,
    `SUMMARY:${escapeIcsText(input.summary.trim() || 'Événement APITime')}`,
  ];

  if (input.description?.trim()) {
    lines.push(`DESCRIPTION:${escapeIcsText(input.description.trim())}`);
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}
