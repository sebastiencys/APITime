import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_CITIES } from './cities.ts';
import {
  isValidIanaTimezone,
  resolveLocationQuery,
  getOffsetMinutesAt,
  formatUtcOffset,
  getTimeSnapshot,
  findNextDstTransition,
  convertTimezone,
  computeSolarTimes,
  searchTimezones,
  detectDeviceTimezone,
  buildTimelineGrid,
  findCommonMeetingWindows,
  convertInstantFormat,
} from './timeEngine.ts';

test('validates every city entry in WORLD_CITIES catalog', () => {
  const seenSlugs = new Set<string>();
  for (const city of WORLD_CITIES) {
    assert.equal(isValidIanaTimezone(city.timezone), true, `Invalid timezone for ${city.name}: ${city.timezone}`);
    assert.ok(city.lat >= -90 && city.lat <= 90, `Invalid lat for ${city.name}`);
    assert.ok(city.lon >= -180 && city.lon <= 180, `Invalid lon for ${city.name}`);
    assert.equal(seenSlugs.has(city.slug), false, `Duplicate slug: ${city.slug}`);
    seenSlugs.add(city.slug);
  }
});

test('validates IANA timezones accurately', () => {
  assert.equal(isValidIanaTimezone('Europe/Paris'), true);
  assert.equal(isValidIanaTimezone('America/New_York'), true);
  assert.equal(isValidIanaTimezone('UTC'), true);
  assert.equal(isValidIanaTimezone('Mars/Olympus_Mons'), false);
  assert.equal(isValidIanaTimezone(''), false);
});

test('detects a valid device IANA timezone with safe fallback', () => {
  const detected = detectDeviceTimezone();
  assert.equal(isValidIanaTimezone(detected), true);
});

test('resolves city names, aliases, and IANA strings', () => {
  const paris = resolveLocationQuery({ city: 'paris' });
  assert.ok(paris);
  assert.equal(paris.timezone, 'Europe/Paris');
  assert.equal(paris.cityEntry?.name, 'Paris');

  const nyc = resolveLocationQuery({ tz: 'nyc' });
  assert.ok(nyc);
  assert.equal(nyc.timezone, 'America/New_York');

  const reunion = resolveLocationQuery({ tz: 'Indian/Reunion' });
  assert.ok(reunion);
  assert.equal(reunion.timezone, 'Indian/Reunion');
  assert.equal(reunion.cityEntry?.name, 'Saint-Denis');
  assert.equal(reunion.cityEntry?.country, 'La Réunion');

  const invalid = resolveLocationQuery({ tz: 'Invalid/Zone_XYZ' });
  assert.equal(invalid, null);
});

test('computes UTC offsets and DST status correctly across seasons', () => {
  // Winter in Paris (CET = UTC+01:00)
  const winter = new Date('2026-01-15T12:00:00Z');
  assert.equal(getOffsetMinutesAt(winter, 'Europe/Paris'), 60);
  const winterSnap = getTimeSnapshot('Europe/Paris', winter);
  assert.equal(winterSnap.utcOffset, '+01:00');
  assert.equal(winterSnap.isDst, false);
  assert.equal(winterSnap.time, '13:00:00');

  // Summer in Paris (CEST = UTC+02:00)
  const summer = new Date('2026-07-15T12:00:00Z');
  assert.equal(getOffsetMinutesAt(summer, 'Europe/Paris'), 120);
  const summerSnap = getTimeSnapshot('Europe/Paris', summer);
  assert.equal(summerSnap.utcOffset, '+02:00');
  assert.equal(summerSnap.isDst, true);
  assert.equal(summerSnap.time, '14:00:00');

  // Tokyo never uses DST (JST = UTC+09:00)
  const tokyoSummer = getTimeSnapshot('Asia/Tokyo', summer);
  assert.equal(tokyoSummer.utcOffset, '+09:00');
  assert.equal(tokyoSummer.isDst, false);
  assert.equal(formatUtcOffset(570), '+09:30');
  assert.equal(formatUtcOffset(-300), '-05:00');
});

test('finds next DST transition accurately for Europe/Paris and null for Asia/Tokyo', () => {
  const jan = new Date('2026-01-15T12:00:00Z');
  const parisNext = findNextDstTransition(jan, 'Europe/Paris');
  assert.ok(parisNext);
  assert.equal(parisNext.direction, 'spring_forward');
  assert.equal(parisNext.fromOffsetMinutes, 60);
  assert.equal(parisNext.toOffsetMinutes, 120);
  // Last Sunday of March 2026 is 2026-03-29 at 01:00 UTC
  assert.equal(parisNext.atIso.slice(0, 10), '2026-03-29');

  const tokyoNext = findNextDstTransition(jan, 'Asia/Tokyo');
  assert.equal(tokyoNext, null);
});

test('converts wall-clock date/time accurately between timezones', () => {
  // 2026-12-01 15:00 in Paris (UTC+01:00) => 09:00 in New York (UTC-05:00)
  const result = convertTimezone('Europe/Paris', 'America/New_York', '2026-12-01T15:00:00');
  assert.ok(result);
  assert.equal(result.from.time, '15:00:00');
  assert.equal(result.to.time, '09:00:00');
  assert.equal(result.offsetDeltaSeconds, -21600);
  assert.equal(result.offsetDeltaFormatted, '-6h');
});

test('computes realistic solar sunrise/sunset for Paris equinox', () => {
  const solar = computeSolarTimes(2026, 3, 21, 48.8566, 2.3522, 60);
  assert.equal(solar.polarStatus, 'normal');
  assert.ok(solar.sunrise && solar.sunset && solar.solarNoon);
  assert.ok(solar.dayLengthMinutes && solar.dayLengthMinutes > 700 && solar.dayLengthMinutes < 745);
});

test('searches cities and IANA timezones cleanly', () => {
  const results = searchTimezones('tokyo');
  assert.ok(results.length >= 1);
  assert.equal(results[0].timezone, 'Asia/Tokyo');
});

test('builds 24h and 12h timeline grids with accurate day shifts and half-hour offsets', () => {
  // 14:00 in Paris (UTC+01:00) = 13:00Z on 2026-12-01
  const anchor = new Date('2026-12-01T13:00:00Z');
  const grid24 = buildTimelineGrid(
    'Europe/Paris',
    [
      { timezone: 'Europe/Paris', isReference: true },
      { timezone: 'Asia/Tokyo' },
      { timezone: 'Asia/Kolkata' },
    ],
    anchor,
    24
  );

  assert.equal(grid24.windowHours, 24);
  assert.equal(grid24.selectedIndex, 14);
  assert.equal(grid24.rows.length, 3);
  assert.equal(grid24.rows[0].cells.length, 24);

  // At 14:00 Paris: Tokyo is 22:00 same day; at 16:00 Paris (index 16), Tokyo is 00:00 next day
  assert.equal(grid24.rows[1].cells[14].hours, '22');
  assert.equal(grid24.rows[1].cells[14].dayShift, 0);
  assert.equal(grid24.rows[1].cells[16].hours, '00');
  assert.equal(grid24.rows[1].cells[16].dayShift, 1);
  assert.equal(grid24.rows[1].cells[16].isNewDay, true);

  // Half-hour offset in India (+05:30 => +04:30 from Paris): 14:00 Paris = 18:30 Kolkata
  assert.equal(grid24.rows[2].cells[14].hours, '18');
  assert.equal(grid24.rows[2].cells[14].minutes, '30');

  // 12h centered mode puts anchor at index 5
  const grid12 = buildTimelineGrid(
    'Europe/Paris',
    [{ timezone: 'Europe/Paris', isReference: true }],
    anchor,
    12
  );
  assert.equal(grid12.windowHours, 12);
  assert.equal(grid12.selectedIndex, 5);
  assert.equal(grid12.rows[0].cells[5].hours, '14');
  assert.equal(grid12.rows[0].cells[0].hours, '09');
  assert.equal(grid12.rows[0].cells[11].hours, '20');
});

test('finds common office-hour meeting slots across Europe/Paris and America/New_York', () => {
  const res = findCommonMeetingWindows(['Europe/Paris', 'America/New_York'], '2026-12-07', 9, 18);
  assert.ok(res);
  assert.equal(res.zonesCount, 2);
  // 15:00, 16:00, 17:00 Paris correspond to 09:00, 10:00, 11:00 NY (3 matching hourly slots in [9,18))
  assert.equal(res.matchingSlotsCount, 3);
  assert.equal(res.matchingSlots[0].zones[0].localTime, '15:00');
  assert.equal(res.matchingSlots[0].zones[1].localTime, '09:00');
});

test('converts Unix timestamps, ISO 8601, local datetimes, and RFC 2822 formats accurately', () => {
  const refNow = new Date('2023-11-14T22:13:20.000Z'); // Unix 1700000000

  // Unix seconds -> ISO 8601 + Paris local offset (+01:00 in November)
  const fromUnixSec = convertInstantFormat('1700000000', { tz: 'Europe/Paris' }, refNow);
  assert.ok(fromUnixSec);
  assert.equal(fromUnixSec.input.detectedFormat, 'unix_seconds');
  assert.equal(fromUnixSec.unixSeconds, 1700000000);
  assert.equal(fromUnixSec.unixMillis, 1700000000000);
  assert.equal(fromUnixSec.utcIso, '2023-11-14T22:13:20.000Z');
  assert.equal(fromUnixSec.iso8601, '2023-11-14T23:13:20+01:00');
  assert.equal(fromUnixSec.sqlLocal, '2023-11-14 23:13:20');
  assert.equal(fromUnixSec.relativeFormatted, 'À l’instant');

  // Auto-detected Unix milliseconds with fractional ms
  const fromUnixMs = convertInstantFormat('1700000000123', { tz: 'UTC' }, refNow);
  assert.ok(fromUnixMs);
  assert.equal(fromUnixMs.input.detectedFormat, 'unix_millis');
  assert.equal(fromUnixMs.utcIso, '2023-11-14T22:13:20.123Z');
  assert.equal(fromUnixMs.iso8601, '2023-11-14T22:13:20.123+00:00');

  // Explicit unit override ('millis' for small number)
  const smallMs = convertInstantFormat('500', { tz: 'UTC', unit: 'millis' }, refNow);
  assert.ok(smallMs);
  assert.equal(smallMs.input.detectedFormat, 'unix_millis');
  assert.equal(smallMs.unixMillis, 500);
  assert.equal(smallMs.utcIso, '1970-01-01T00:00:00.500Z');

  // ISO 8601 -> Unix
  const fromIso = convertInstantFormat('2023-11-14T22:13:20Z', { tz: 'America/New_York' }, refNow);
  assert.ok(fromIso);
  assert.equal(fromIso.input.detectedFormat, 'iso8601');
  assert.equal(fromIso.unixSeconds, 1700000000);
  assert.equal(fromIso.iso8601, '2023-11-14T17:13:20-05:00');

  // Local datetime string in target timezone -> Unix & UTC
  const fromLocal = convertInstantFormat('2026-07-15 14:00:00', { tz: 'Europe/Paris' }, refNow);
  assert.ok(fromLocal);
  assert.equal(fromLocal.input.detectedFormat, 'local_datetime');
  assert.equal(fromLocal.utcIso, '2026-07-15T12:00:00.000Z');

  // Negative Unix timestamp (before 1970)
  const preEpoch = convertInstantFormat('-86400', { tz: 'UTC' }, refNow);
  assert.ok(preEpoch);
  assert.equal(preEpoch.utcIso, '1969-12-31T00:00:00.000Z');

  // Invalid inputs & invalid timezone
  assert.equal(convertInstantFormat('not-a-date', { tz: 'UTC' }, refNow), null);
  assert.equal(convertInstantFormat('1700000000', { tz: 'Mars/Invalid' }, refNow), null);
});
