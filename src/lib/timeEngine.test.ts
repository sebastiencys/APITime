import test from 'node:test';
import assert from 'node:assert/strict';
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
} from './timeEngine.ts';

test('validates IANA timezones accurately', () => {
  assert.equal(isValidIanaTimezone('Europe/Paris'), true);
  assert.equal(isValidIanaTimezone('America/New_York'), true);
  assert.equal(isValidIanaTimezone('UTC'), true);
  assert.equal(isValidIanaTimezone('Mars/Olympus_Mons'), false);
  assert.equal(isValidIanaTimezone(''), false);
});

test('resolves city names, aliases, and IANA strings', () => {
  const paris = resolveLocationQuery({ city: 'paris' });
  assert.ok(paris);
  assert.equal(paris.timezone, 'Europe/Paris');
  assert.equal(paris.cityEntry?.name, 'Paris');

  const nyc = resolveLocationQuery({ tz: 'nyc' });
  assert.ok(nyc);
  assert.equal(nyc.timezone, 'America/New_York');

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
