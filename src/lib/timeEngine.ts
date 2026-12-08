import { WORLD_CITIES, CityEntry } from './cities.ts';

export interface SolarInfo {
  sunrise: string | null;
  sunset: string | null;
  solarNoon: string | null;
  dayLengthMinutes: number | null;
  dayLengthFormatted: string | null;
  polarStatus: 'normal' | 'polar_day' | 'polar_night';
}

export interface DstTransition {
  atIso: string;
  atUnix: number;
  fromOffsetMinutes: number;
  toOffsetMinutes: number;
  deltaMinutes: number;
  direction: 'spring_forward' | 'fall_back';
}

export interface TimeSnapshot {
  timezone: string;
  city: string | null;
  country: string | null;
  coordinates: { lat: number; lon: number } | null;
  datetimeIso: string;
  utcIso: string;
  rfc2822: string;
  unixSeconds: number;
  unixMillis: number;
  date: string;
  time: string;
  hours: string;
  minutes: string;
  seconds: string;
  milliseconds: string;
  dayOfWeek: number;
  dayOfWeekName: string;
  dayOfYear: number;
  weekNumber: number;
  abbreviation: string;
  utcOffset: string;
  utcOffsetSeconds: number;
  isDst: boolean;
  dstOffsetSeconds: number;
  nextDstTransition: DstTransition | null;
  solar: SolarInfo | null;
}

export interface ConversionResult {
  from: TimeSnapshot;
  to: TimeSnapshot;
  offsetDeltaSeconds: number;
  offsetDeltaFormatted: string;
}

export interface ZoneSearchResult {
  timezone: string;
  city: string | null;
  country: string | null;
  region: string | null;
  slug: string | null;
  utcOffset: string;
  utcOffsetSeconds: number;
  abbreviation: string;
  isDst: boolean;
}

export interface TimelineCell {
  instantIso: string;
  date: string;
  hours: string;
  minutes: string;
  dayShift: number;
  isNewDay: boolean;
  phase: 'day' | 'twilight' | 'night';
}

export interface TimelineRow {
  id: string;
  timezone: string;
  label: string;
  sublabel: string;
  utcOffset: string;
  deltaFormatted: string;
  isReference: boolean;
  cells: TimelineCell[];
}

export interface TimelineGrid {
  windowHours: 12 | 24;
  selectedIndex: number;
  slotInstantsIso: string[];
  rows: TimelineRow[];
}

const FRENCH_DAYS = [
  'dimanche',
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
];

const RFC_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const RFC_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isValidIanaTimezone(tz: string): boolean {
  if (!tz || typeof tz !== 'string' || tz.length > 80) return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function detectDeviceTimezone(fallback = 'Europe/Paris'): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected && isValidIanaTimezone(detected)) {
      return new Intl.DateTimeFormat('en-US', { timeZone: detected }).resolvedOptions().timeZone;
    }
  } catch {
    // Fallback if Intl timezone detection is unavailable
  }
  return fallback;
}

export function getSupportedIanaTimezones(): string[] {
  try {
    const intlAny = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    if (typeof intlAny.supportedValuesOf === 'function') {
      return ['UTC', ...intlAny.supportedValuesOf('timeZone').filter((z) => z !== 'UTC')];
    }
  } catch {
    // Fallback below
  }
  return Array.from(new Set(WORLD_CITIES.map((c) => c.timezone)));
}

export function resolveLocationQuery(query: {
  tz?: string;
  city?: string;
}): { timezone: string; cityEntry: CityEntry | null } | null {
  if (query.city) {
    const norm = normalizeText(query.city);
    const bySlugOrName = WORLD_CITIES.find(
      (c) =>
        normalizeText(c.slug) === norm ||
        normalizeText(c.name) === norm ||
        (c.aliases && c.aliases.some((a) => normalizeText(a) === norm))
    );
    if (bySlugOrName) {
      return { timezone: bySlugOrName.timezone, cityEntry: bySlugOrName };
    }
    const partial = WORLD_CITIES.find(
      (c) =>
        normalizeText(c.name).includes(norm) ||
        normalizeText(c.timezone).includes(norm)
    );
    if (partial) {
      return { timezone: partial.timezone, cityEntry: partial };
    }
    if (isValidIanaTimezone(query.city)) {
      const matched = WORLD_CITIES.find((c) => normalizeText(c.timezone) === norm) ?? null;
      return { timezone: query.city, cityEntry: matched };
    }
    return null;
  }

  const rawTz = query.tz?.trim() || 'Europe/Paris';
  if (isValidIanaTimezone(rawTz)) {
    const canonical = new Intl.DateTimeFormat('en-US', { timeZone: rawTz }).resolvedOptions().timeZone;
    const matched =
      WORLD_CITIES.find((c) => c.timezone.toLowerCase() === canonical.toLowerCase()) ??
      WORLD_CITIES.find((c) => c.timezone.toLowerCase() === rawTz.toLowerCase()) ??
      null;
    return { timezone: canonical, cityEntry: matched };
  }

  const normTz = normalizeText(rawTz);
  const byCity = WORLD_CITIES.find(
    (c) =>
      normalizeText(c.slug) === normTz ||
      normalizeText(c.name) === normTz ||
      (c.aliases && c.aliases.some((a) => normalizeText(a) === normTz))
  );
  if (byCity) {
    return { timezone: byCity.timezone, cityEntry: byCity };
  }

  return null;
}

export function getOffsetMinutesAt(date: Date, timezone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const utcEquivalent = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    hour,
    map.minute,
    map.second
  );
  const flooredInput = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((utcEquivalent - flooredInput) / 60000);
}

export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

export function formatDeltaSeconds(deltaSeconds: number): string {
  if (deltaSeconds === 0) return '0h';
  const sign = deltaSeconds > 0 ? '+' : '-';
  const abs = Math.abs(deltaSeconds);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  if (m === 0) return `${sign}${h}h`;
  return `${sign}${h}h${String(m).padStart(2, '0')}`;
}

function getZoneParts(date: Date, timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = p.value;
    }
  }
  const hourNum = Number(map.hour) === 24 ? 0 : Number(map.hour);
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const minute = Number(map.minute);
  const second = Number(map.second);
  const ms = date.getUTCMilliseconds();

  const abbrFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    timeZoneName: 'short',
  });
  const abbrPart = abbrFormatter.formatToParts(date).find((p) => p.type === 'timeZoneName');
  const abbreviation = abbrPart?.value ?? 'UTC';

  const localUtcDate = new Date(Date.UTC(year, month - 1, day, hourNum, minute, second));
  const dayOfWeek = localUtcDate.getUTCDay();

  // Day of year
  const startOfYear = Date.UTC(year, 0, 1);
  const currentDayUtc = Date.UTC(year, month - 1, day);
  const dayOfYear = Math.floor((currentDayUtc - startOfYear) / 86400000) + 1;

  // ISO week number
  const isoDate = new Date(Date.UTC(year, month - 1, day));
  const isoDayNum = isoDate.getUTCDay() || 7;
  isoDate.setUTCDate(isoDate.getUTCDate() + 4 - isoDayNum);
  const isoYearStart = new Date(Date.UTC(isoDate.getUTCFullYear(), 0, 1));
  const weekNumber = Math.ceil(((isoDate.getTime() - isoYearStart.getTime()) / 86400000 + 1) / 7);

  return {
    year,
    month,
    day,
    hour: hourNum,
    minute,
    second,
    ms,
    dayOfWeek,
    dayOfYear,
    weekNumber,
    abbreviation,
  };
}

export function getDstMetrics(date: Date, timezone: string): {
  isDst: boolean;
  standardOffsetMinutes: number;
  dstOffsetMinutes: number;
} {
  const year = date.getUTCFullYear();
  const jan = getOffsetMinutesAt(new Date(Date.UTC(year, 0, 1, 12, 0, 0)), timezone);
  const jul = getOffsetMinutesAt(new Date(Date.UTC(year, 6, 1, 12, 0, 0)), timezone);
  const current = getOffsetMinutesAt(date, timezone);
  const standardOffsetMinutes = Math.min(jan, jul);
  const dstOffsetMinutes = current - standardOffsetMinutes;
  return {
    isDst: jan !== jul && current > standardOffsetMinutes,
    standardOffsetMinutes,
    dstOffsetMinutes,
  };
}

export function findNextDstTransition(fromDate: Date, timezone: string): DstTransition | null {
  const startMs = fromDate.getTime();
  const stepMs = 7 * 86400000; // check weekly across next 400 days
  let prevMs = startMs;
  let prevOffset = getOffsetMinutesAt(new Date(prevMs), timezone);

  for (let i = 1; i <= 58; i++) {
    const checkMs = startMs + i * stepMs;
    const checkOffset = getOffsetMinutesAt(new Date(checkMs), timezone);
    if (checkOffset !== prevOffset) {
      // Binary search down to 1-minute precision
      let lo = prevMs;
      let hi = checkMs;
      while (hi - lo > 60000) {
        const mid = Math.floor((lo + hi) / 2);
        const midOffset = getOffsetMinutesAt(new Date(mid), timezone);
        if (midOffset === prevOffset) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      const transitionMs = Math.ceil(hi / 60000) * 60000;
      const toOffset = getOffsetMinutesAt(new Date(transitionMs), timezone);
      const deltaMinutes = toOffset - prevOffset;
      return {
        atIso: new Date(transitionMs).toISOString(),
        atUnix: Math.floor(transitionMs / 1000),
        fromOffsetMinutes: prevOffset,
        toOffsetMinutes: toOffset,
        deltaMinutes,
        direction: deltaMinutes > 0 ? 'spring_forward' : 'fall_back',
      };
    }
    prevMs = checkMs;
    prevOffset = checkOffset;
  }
  return null;
}

export function computeSolarTimes(
  year: number,
  month: number,
  day: number,
  lat: number,
  lon: number,
  offsetMinutes: number
): SolarInfo {
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  const startOfYear = Date.UTC(year, 0, 0);
  const current = Date.UTC(year, month - 1, day);
  const dayOfYear = Math.floor((current - startOfYear) / 86400000);

  // Fractional year gamma in radians
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const zenith = 90.833 * rad;
  const latRad = lat * rad;
  const cosHa =
    Math.cos(zenith) / (Math.cos(latRad) * Math.cos(decl)) -
    Math.tan(latRad) * Math.tan(decl);

  const solarNoonMinutes = 720 - 4 * lon - eqTime + offsetMinutes;

  const formatMinutes = (mins: number): string => {
    const normalized = ((Math.round(mins) % 1440) + 1440) % 1440;
    const h = String(Math.floor(normalized / 60)).padStart(2, '0');
    const m = String(normalized % 60).padStart(2, '0');
    return `${h}:${m}`;
  };

  if (cosHa > 1) {
    return {
      sunrise: null,
      sunset: null,
      solarNoon: formatMinutes(solarNoonMinutes),
      dayLengthMinutes: 0,
      dayLengthFormatted: '0h 00m',
      polarStatus: 'polar_night',
    };
  }
  if (cosHa < -1) {
    return {
      sunrise: null,
      sunset: null,
      solarNoon: formatMinutes(solarNoonMinutes),
      dayLengthMinutes: 1440,
      dayLengthFormatted: '24h 00m',
      polarStatus: 'polar_day',
    };
  }

  const haDeg = Math.acos(cosHa) * deg;
  const sunriseMinutes = solarNoonMinutes - 4 * haDeg;
  const sunsetMinutes = solarNoonMinutes + 4 * haDeg;
  const dayLengthMinutes = Math.round(sunsetMinutes - sunriseMinutes);
  const dh = Math.floor(dayLengthMinutes / 60);
  const dm = dayLengthMinutes % 60;

  return {
    sunrise: formatMinutes(sunriseMinutes),
    sunset: formatMinutes(sunsetMinutes),
    solarNoon: formatMinutes(solarNoonMinutes),
    dayLengthMinutes,
    dayLengthFormatted: `${dh}h ${String(dm).padStart(2, '0')}m`,
    polarStatus: 'normal',
  };
}

export function getTimeSnapshot(
  timezone: string,
  now: Date = new Date(),
  cityEntry: CityEntry | null = null,
  includeNextTransition = true
): TimeSnapshot {
  const matchedCity =
    cityEntry ??
    WORLD_CITIES.find((c) => c.timezone.toLowerCase() === timezone.toLowerCase()) ??
    null;

  const parts = getZoneParts(now, timezone);
  const offsetMinutes = getOffsetMinutesAt(now, timezone);
  const utcOffset = formatUtcOffset(offsetMinutes);
  const dst = getDstMetrics(now, timezone);

  const yyyy = String(parts.year).padStart(4, '0');
  const mm = String(parts.month).padStart(2, '0');
  const dd = String(parts.day).padStart(2, '0');
  const hh = String(parts.hour).padStart(2, '0');
  const min = String(parts.minute).padStart(2, '0');
  const ss = String(parts.second).padStart(2, '0');
  const msStr = String(parts.ms).padStart(3, '0');

  const dateStr = `${yyyy}-${mm}-${dd}`;
  const timeStr = `${hh}:${min}:${ss}`;
  const offsetSign = offsetMinutes >= 0 ? '+' : '-';
  const absOff = Math.abs(offsetMinutes);
  const rfcOffset = `${offsetSign}${String(Math.floor(absOff / 60)).padStart(2, '0')}${String(absOff % 60).padStart(2, '0')}`;
  const rfc2822 = `${RFC_DAYS[parts.dayOfWeek]}, ${dd} ${RFC_MONTHS[parts.month - 1]} ${yyyy} ${timeStr} ${rfcOffset}`;

  const solar = matchedCity
    ? computeSolarTimes(
        parts.year,
        parts.month,
        parts.day,
        matchedCity.lat,
        matchedCity.lon,
        offsetMinutes
      )
    : null;

  return {
    timezone,
    city: matchedCity?.name ?? null,
    country: matchedCity?.country ?? null,
    coordinates: matchedCity ? { lat: matchedCity.lat, lon: matchedCity.lon } : null,
    datetimeIso: `${dateStr}T${timeStr}.${msStr}${utcOffset === '+00:00' ? 'Z' : utcOffset}`,
    utcIso: now.toISOString(),
    rfc2822,
    unixSeconds: Math.floor(now.getTime() / 1000),
    unixMillis: now.getTime(),
    date: dateStr,
    time: timeStr,
    hours: hh,
    minutes: min,
    seconds: ss,
    milliseconds: msStr,
    dayOfWeek: parts.dayOfWeek === 0 ? 7 : parts.dayOfWeek,
    dayOfWeekName: FRENCH_DAYS[parts.dayOfWeek],
    dayOfYear: parts.dayOfYear,
    weekNumber: parts.weekNumber,
    abbreviation: parts.abbreviation,
    utcOffset,
    utcOffsetSeconds: offsetMinutes * 60,
    isDst: dst.isDst,
    dstOffsetSeconds: dst.dstOffsetMinutes * 60,
    nextDstTransition: includeNextTransition ? findNextDstTransition(now, timezone) : null,
    solar,
  };
}

/**
 * Parse a local datetime string (e.g. "2026-12-01T14:30:00" or "2026-12-01 14:30")
 * as wall-clock time in `sourceTimezone`, or parse an ISO string with explicit offset/Z.
 */
export function parseDateInTimezone(dtInput: string, sourceTimezone: string): Date | null {
  const trimmed = dtInput.trim();
  if (!trimmed) return null;

  // Unix timestamp (seconds or ms)
  if (/^\d{10,13}$/.test(trimmed)) {
    const num = Number(trimmed);
    const ms = trimmed.length === 10 ? num * 1000 : num;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Has explicit offset or Z
  if (/([zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Wall-clock local date/time: YYYY-MM-DD[T ]HH:mm(:ss)?
  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4] ?? '0');
  const minute = Number(match[5] ?? '0');
  const second = Number(match[6] ?? '0');

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  // Two-pass fixed-point iteration to account for timezone & DST boundary
  const firstGuessOffset = getOffsetMinutesAt(new Date(naiveUtcMs), sourceTimezone);
  const firstPassMs = naiveUtcMs - firstGuessOffset * 60000;
  const secondGuessOffset = getOffsetMinutesAt(new Date(firstPassMs), sourceTimezone);
  const finalMs = naiveUtcMs - secondGuessOffset * 60000;
  return new Date(finalMs);
}

export function convertTimezone(
  fromQuery: string,
  toQuery: string,
  dtInput?: string,
  fallbackNow: Date = new Date()
): ConversionResult | null {
  const fromResolved = resolveLocationQuery({ tz: fromQuery });
  const toResolved = resolveLocationQuery({ tz: toQuery });
  if (!fromResolved || !toResolved) return null;

  const instant = dtInput ? parseDateInTimezone(dtInput, fromResolved.timezone) : fallbackNow;
  if (!instant) return null;

  const fromSnap = getTimeSnapshot(fromResolved.timezone, instant, fromResolved.cityEntry, false);
  const toSnap = getTimeSnapshot(toResolved.timezone, instant, toResolved.cityEntry, false);
  const offsetDeltaSeconds = toSnap.utcOffsetSeconds - fromSnap.utcOffsetSeconds;

  return {
    from: fromSnap,
    to: toSnap,
    offsetDeltaSeconds,
    offsetDeltaFormatted: formatDeltaSeconds(offsetDeltaSeconds),
  };
}

export type InstantUnitOption = 'auto' | 'seconds' | 'millis';
export type DetectedInstantFormat =
  | 'now'
  | 'unix_seconds'
  | 'unix_millis'
  | 'iso8601'
  | 'local_datetime'
  | 'rfc2822';

export interface InstantConversionResult {
  input: {
    raw: string;
    detectedFormat: DetectedInstantFormat;
    unitRequested: InstantUnitOption;
  };
  timezone: string;
  city: string | null;
  utcOffset: string;
  unixSeconds: number;
  unixMillis: number;
  utcIso: string;
  utcIsoCompact: string;
  iso8601: string;
  rfc2822: string;
  sqlUtc: string;
  sqlLocal: string;
  localDate: string;
  localTime: string;
  dayOfWeekName: string;
  dayOfYear: number;
  weekNumber: number;
  relativeSeconds: number;
  relativeFormatted: string;
}

function formatRelativeSecondsFr(deltaSec: number): string {
  const abs = Math.abs(deltaSec);
  if (abs === 0) return 'À l’instant';
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} j`);
  if (hours > 0) parts.push(`${hours} h`);
  if (mins > 0 && parts.length < 2) parts.push(`${mins} min`);
  if (secs > 0 && parts.length < 2 && days === 0) parts.push(`${secs} s`);
  const span = parts.join(' ') || `${abs} s`;
  return deltaSec > 0 ? `Dans ${span}` : `Il y a ${span}`;
}

export function convertInstantFormat(
  rawValue?: string,
  options?: { tz?: string; unit?: InstantUnitOption },
  fallbackNow: Date = new Date()
): InstantConversionResult | null {
  const tzInput = options?.tz?.trim() || 'UTC';
  const resolved = resolveLocationQuery({ tz: tzInput });
  if (!resolved) return null;

  const unitRequested: InstantUnitOption = options?.unit ?? 'auto';
  const trimmed = (rawValue ?? '').trim();

  let instant: Date | null = null;
  let detectedFormat: DetectedInstantFormat = 'now';

  if (!trimmed || trimmed.toLowerCase() === 'now' || trimmed.toLowerCase() === 'maintenant') {
    instant = new Date(fallbackNow.getTime());
    detectedFormat = 'now';
  } else if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return null;
    const isMillis =
      unitRequested === 'millis' ||
      (unitRequested === 'auto' && Math.abs(num) >= 1e11);
    const ms = isMillis ? Math.round(num) : Math.round(num * 1000);
    const candidate = new Date(ms);
    if (Number.isNaN(candidate.getTime())) return null;
    instant = candidate;
    detectedFormat = isMillis ? 'unix_millis' : 'unix_seconds';
  } else if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)?(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    const normalized = trimmed.includes(' ') ? trimmed.replace(' ', 'T') : trimmed;
    const candidate = new Date(normalized);
    if (Number.isNaN(candidate.getTime())) return null;
    instant = candidate;
    detectedFormat = 'iso8601';
  } else if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?$/.test(trimmed)) {
    const candidate = parseDateInTimezone(trimmed, resolved.timezone);
    if (!candidate) return null;
    instant = candidate;
    detectedFormat = 'local_datetime';
  } else if (/[a-zA-Z]{3}/.test(trimmed)) {
    const parsedMs = Date.parse(trimmed);
    if (Number.isNaN(parsedMs)) return null;
    instant = new Date(parsedMs);
    detectedFormat = 'rfc2822';
  } else {
    return null;
  }

  const ms = instant.getTime();
  const utcSnap = getTimeSnapshot('UTC', instant, null, false);
  const localSnap = getTimeSnapshot(resolved.timezone, instant, resolved.cityEntry, false);
  const fracPart = localSnap.milliseconds !== '000' ? `.${localSnap.milliseconds}` : '';
  const relativeSeconds = Math.round((ms - fallbackNow.getTime()) / 1000);

  return {
    input: {
      raw: trimmed || 'now',
      detectedFormat,
      unitRequested,
    },
    timezone: localSnap.timezone,
    city: localSnap.city,
    utcOffset: localSnap.utcOffset,
    unixSeconds: Math.floor(ms / 1000),
    unixMillis: ms,
    utcIso: instant.toISOString(),
    utcIsoCompact: `${utcSnap.date}T${utcSnap.time}Z`,
    iso8601: `${localSnap.date}T${localSnap.time}${fracPart}${localSnap.utcOffset}`,
    rfc2822: instant.toUTCString(),
    sqlUtc: `${utcSnap.date} ${utcSnap.time}`,
    sqlLocal: `${localSnap.date} ${localSnap.time}`,
    localDate: localSnap.date,
    localTime: localSnap.time,
    dayOfWeekName: localSnap.dayOfWeekName,
    dayOfYear: localSnap.dayOfYear,
    weekNumber: localSnap.weekNumber,
    relativeSeconds,
    relativeFormatted: formatRelativeSecondsFr(relativeSeconds),
  };
}

export interface TimelineTargetInput {
  id?: string;
  timezone: string;
  cityEntry?: CityEntry | null;
  label?: string;
  sublabel?: string;
  isReference?: boolean;
}

export function buildTimelineGrid(
  baseTimezone: string,
  targets: TimelineTargetInput[],
  anchorInstant: Date,
  windowHours: 12 | 24 = 24
): TimelineGrid {
  const validBase = isValidIanaTimezone(baseTimezone) ? baseTimezone : 'UTC';
  const anchorBaseSnap = getTimeSnapshot(validBase, anchorInstant, null, false);
  const anchorBaseHour = Number(anchorBaseSnap.hours);
  const anchorMs = anchorInstant.getTime();

  const startOffsetHours = windowHours === 24 ? -anchorBaseHour : -5;
  const selectedIndex = windowHours === 24 ? anchorBaseHour : 5;

  const slotDates: Date[] = [];
  const baseDatesAtSlot: string[] = [];
  for (let i = 0; i < windowHours; i++) {
    const slotDate = new Date(anchorMs + (startOffsetHours + i) * 3600000);
    slotDates.push(slotDate);
    baseDatesAtSlot.push(getTimeSnapshot(validBase, slotDate, null, false).date);
  }

  const slotInstantsIso = slotDates.map((d) => d.toISOString());

  const rows: TimelineRow[] = targets
    .filter((t) => isValidIanaTimezone(t.timezone))
    .map((target) => {
      const city =
        target.cityEntry ??
        WORLD_CITIES.find((c) => c.timezone.toLowerCase() === target.timezone.toLowerCase()) ??
        null;
      const anchorTargetSnap = getTimeSnapshot(target.timezone, anchorInstant, city, false);
      const deltaSeconds = anchorTargetSnap.utcOffsetSeconds - anchorBaseSnap.utcOffsetSeconds;

      let prevDate: string | null = null;
      const cells: TimelineCell[] = slotDates.map((slotDate, idx) => {
        const snap = getTimeSnapshot(target.timezone, slotDate, city, false);
        const h = Number(snap.hours);
        const phase: TimelineCell['phase'] =
          h >= 7 && h <= 18 ? 'day' : h === 6 || (h >= 19 && h <= 21) ? 'twilight' : 'night';

        let dayShift = 0;
        if (snap.date > baseDatesAtSlot[idx]) dayShift = 1;
        else if (snap.date < baseDatesAtSlot[idx]) dayShift = -1;

        const isNewDay = prevDate !== null && snap.date !== prevDate;
        prevDate = snap.date;

        return {
          instantIso: slotInstantsIso[idx],
          date: snap.date,
          hours: snap.hours,
          minutes: snap.minutes,
          dayShift,
          isNewDay,
          phase,
        };
      });

      return {
        id: target.id ?? city?.slug ?? anchorTargetSnap.timezone,
        timezone: anchorTargetSnap.timezone,
        label: target.label ?? city?.name ?? anchorTargetSnap.timezone,
        sublabel: target.sublabel ?? `${anchorTargetSnap.timezone} · UTC${anchorTargetSnap.utcOffset}`,
        utcOffset: anchorTargetSnap.utcOffset,
        deltaFormatted: deltaSeconds === 0 ? 'Référence' : formatDeltaSeconds(deltaSeconds),
        isReference: Boolean(target.isReference),
        cells,
      };
    });

  return {
    windowHours,
    selectedIndex,
    slotInstantsIso,
    rows,
  };
}

export function searchTimezones(
  query: string,
  now: Date = new Date(),
  limit = 40
): ZoneSearchResult[] {
  const norm = normalizeText(query);
  const results: ZoneSearchResult[] = [];
  const seenKeys = new Set<string>();

  for (const city of WORLD_CITIES) {
    const matches =
      !norm ||
      normalizeText(city.name).includes(norm) ||
      normalizeText(city.country).includes(norm) ||
      normalizeText(city.timezone).includes(norm) ||
      normalizeText(city.region).includes(norm) ||
      (city.aliases?.some((a) => normalizeText(a).includes(norm)) ?? false);

    if (matches) {
      const snap = getTimeSnapshot(city.timezone, now, city, false);
      seenKeys.add(`${city.timezone}|${city.slug}`);
      results.push({
        timezone: city.timezone,
        city: city.name,
        country: city.country,
        region: city.region,
        slug: city.slug,
        utcOffset: snap.utcOffset,
        utcOffsetSeconds: snap.utcOffsetSeconds,
        abbreviation: snap.abbreviation,
        isDst: snap.isDst,
      });
    }
    if (results.length >= limit) return results;
  }

  // Also include raw IANA timezones if query is specified or space remains
  const allIana = getSupportedIanaTimezones();
  for (const tz of allIana) {
    if (results.length >= limit) break;
    const alreadyCovered = WORLD_CITIES.some(
      (c) => c.timezone.toLowerCase() === tz.toLowerCase()
    );
    if (alreadyCovered) continue;

    if (!norm || normalizeText(tz).includes(norm)) {
      const snap = getTimeSnapshot(tz, now, null, false);
      results.push({
        timezone: tz,
        city: tz.split('/').pop()?.replace(/_/g, ' ') ?? tz,
        country: tz.split('/')[0] ?? null,
        region: null,
        slug: null,
        utcOffset: snap.utcOffset,
        utcOffsetSeconds: snap.utcOffsetSeconds,
        abbreviation: snap.abbreviation,
        isDst: snap.isDst,
      });
    }
  }

  return results;
}

export interface MeetingSlotZoneTime {
  query: string;
  timezone: string;
  city: string | null;
  localDate: string;
  localTime: string;
  utcOffset: string;
  inOfficeHours: boolean;
}

export interface MeetingSlot {
  utcIso: string;
  allInOfficeHours: boolean;
  inOfficeCount: number;
  zones: MeetingSlotZoneTime[];
}

export interface CommonMeetingWindowsResult {
  date: string;
  referenceTimezone: string;
  workHours: { startHour: number; endHour: number };
  zonesCount: number;
  matchingSlotsCount: number;
  matchingSlots: MeetingSlot[];
  allSlots: MeetingSlot[];
}

export function findCommonMeetingWindows(
  zoneQueries: string[],
  dateStr?: string,
  workStartHour = 9,
  workEndHour = 18,
  now: Date = new Date()
): CommonMeetingWindowsResult | null {
  const resolvedList = zoneQueries
    .map((q) => {
      const clean = q.trim();
      if (!clean) return null;
      const res = resolveLocationQuery({ tz: clean });
      return res ? { query: clean, ...res } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  if (resolvedList.length === 0) return null;

  const startH = Math.max(0, Math.min(23, Math.trunc(workStartHour)));
  const endH = Math.max(startH + 1, Math.min(24, Math.trunc(workEndHour)));
  const refTz = resolvedList[0].timezone;
  const targetDate =
    dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
      ? dateStr.trim()
      : getTimeSnapshot(refTz, now, null, false).date;

  const midnightInstant = parseDateInTimezone(`${targetDate}T00:00:00`, refTz);
  if (!midnightInstant) return null;

  const allSlots: MeetingSlot[] = [];
  for (let h = 0; h < 24; h++) {
    const slotInstant = new Date(midnightInstant.getTime() + h * 3600_000);
    let inOfficeCount = 0;
    const zones: MeetingSlotZoneTime[] = resolvedList.map((item) => {
      const snap = getTimeSnapshot(item.timezone, slotInstant, item.cityEntry, false);
      const localHour = Number(snap.hours);
      const inOffice = localHour >= startH && localHour < endH;
      if (inOffice) inOfficeCount += 1;
      return {
        query: item.query,
        timezone: snap.timezone,
        city: snap.city,
        localDate: snap.date,
        localTime: `${snap.hours}:${snap.minutes}`,
        utcOffset: snap.utcOffset,
        inOfficeHours: inOffice,
      };
    });

    allSlots.push({
      utcIso: slotInstant.toISOString(),
      allInOfficeHours: inOfficeCount === resolvedList.length,
      inOfficeCount,
      zones,
    });
  }

  const matchingSlots = allSlots.filter((s) => s.allInOfficeHours);

  return {
    date: targetDate,
    referenceTimezone: refTz,
    workHours: { startHour: startH, endHour: endH },
    zonesCount: resolvedList.length,
    matchingSlotsCount: matchingSlots.length,
    matchingSlots,
    allSlots,
  };
}
