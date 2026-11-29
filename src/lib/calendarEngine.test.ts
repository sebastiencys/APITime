import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLeapYear,
  getDaysInMonth,
  parseIsoDateString,
  computeEasterSunday,
  getIsoWeekData,
  getDayOfYear,
  getYearEvents,
  getCalendarInfo,
  computeDateDiff,
  addToCalendarDate,
} from './calendarEngine.ts';

test('computes leap years and month lengths accurately', () => {
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2026), false);
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(1900), false);
  assert.equal(getDaysInMonth(2024, 2), 29);
  assert.equal(getDaysInMonth(2026, 2), 28);
  assert.equal(parseIsoDateString('2026-02-29'), null);
  assert.deepEqual(parseIsoDateString('2024-02-29'), { year: 2024, month: 2, day: 29 });
});

test('computes ISO week number, day of year, and remaining days for 2026-11-29', () => {
  const info = getCalendarInfo('2026-11-29', 'Europe/Paris');
  assert.ok(info);
  assert.equal(info.dayOfWeek, 7);
  assert.equal(info.dayOfWeekName, 'dimanche');
  assert.equal(info.monthName, 'novembre');
  assert.equal(info.formattedDate, 'dimanche 29 novembre 2026');
  assert.equal(info.isoWeek, 48);
  assert.equal(info.isoWeeksInYear, 53);
  assert.equal(info.dayOfYear, 333);
  assert.equal(info.daysInYear, 365);
  assert.equal(info.daysRemainingInYear, 32);
  assert.equal(info.quarter, 4);
  assert.equal(info.isLeapYear, false);
  assert.equal(info.isWeekend, true);
  assert.equal(info.isFrenchHoliday, false);
  assert.equal(getDayOfYear(2024, 12, 31), 366);
  assert.deepEqual(getIsoWeekData(2026, 12, 28), {
    isoWeek: 53,
    isoWeekYear: 2026,
    isoWeeksInYear: 53,
  });
});

test('computes Easter Sunday, French public holidays, equinoxes, and solstices accurately', () => {
  assert.deepEqual(computeEasterSunday(2026), { year: 2026, month: 4, day: 5 });
  assert.deepEqual(computeEasterSunday(2027), { year: 2027, month: 3, day: 28 });

  const events2026 = getYearEvents(2026);
  const publicHolidays = events2026.filter((e) => e.isPublicHoliday);
  assert.equal(publicHolidays.length, 11);

  assert.ok(events2026.some((e) => e.date === '2026-04-06' && e.title === 'Lundi de Pâques'));
  assert.ok(events2026.some((e) => e.date === '2026-05-14' && e.title === 'Jeudi de l’Ascension'));
  assert.ok(events2026.some((e) => e.date === '2026-05-25' && e.title === 'Lundi de Pentecôte'));
  assert.ok(events2026.some((e) => e.date === '2026-07-14' && e.isPublicHoliday));
  assert.ok(events2026.some((e) => e.date === '2026-03-20' && e.title === 'Équinoxe de printemps'));
  assert.ok(events2026.some((e) => e.date === '2026-06-21' && e.title === 'Solstice d’été'));
  assert.ok(events2026.some((e) => e.date === '2026-03-29' && e.category === 'dst_eu'));
  assert.ok(events2026.some((e) => e.date === '2026-10-25' && e.category === 'dst_eu'));

  const may8 = getCalendarInfo('2026-05-08', 'Europe/Paris');
  assert.ok(may8);
  assert.equal(may8.isFrenchHoliday, true);
  assert.equal(may8.events[0].title, 'Victoire 1945');
});

test('computes date diff including calendar breakdown and French business days', () => {
  const diff = computeDateDiff('2026-11-29', '2026-12-25', false);
  assert.ok(diff);
  assert.equal(diff.direction, 'future');
  assert.equal(diff.signedDays, 26);
  assert.equal(diff.totalDays, 26);
  assert.equal(diff.weeks, 3);
  assert.equal(diff.remainingDays, 5);
  assert.deepEqual(diff.breakdown, { years: 0, months: 0, days: 26 });
  assert.equal(diff.weekendDays, 7);
  assert.equal(diff.weekdays, 19);
  assert.equal(diff.frenchBusinessDays, 19);
  assert.equal(diff.holidaysInRange.length, 0);

  const inclusiveDiff = computeDateDiff('2026-11-29', '2026-12-25', true);
  assert.ok(inclusiveDiff);
  assert.equal(inclusiveDiff.totalDays, 27);
  assert.equal(inclusiveDiff.holidaysInRange.length, 1);
  assert.equal(inclusiveDiff.holidaysInRange[0].title, 'Noël');
  // 20 weekdays minus 2026-12-25 (Friday) = 19 business days
  assert.equal(inclusiveDiff.frenchBusinessDays, 19);

  const reverseDiff = computeDateDiff('2026-12-25', '2026-11-29', false);
  assert.ok(reverseDiff);
  assert.equal(reverseDiff.direction, 'past');
  assert.equal(reverseDiff.signedDays, -26);
});

test('adds calendar durations with month-end clamping and French business day skipping', () => {
  const clamped = addToCalendarDate('2026-01-31', { months: 1 });
  assert.ok(clamped);
  assert.equal(clamped.resultDate, '2026-02-28');

  // 2026-12-24 + 1 business day skips 2026-12-25 (Noël, Friday) and weekend -> 2026-12-28 (Monday)
  const biz = addToCalendarDate('2026-12-24', { businessDays: 1 });
  assert.ok(biz);
  assert.equal(biz.resultDate, '2026-12-28');
  assert.equal(biz.calendar.dayOfWeekName, 'lundi');

  // Subtract 10 days from 2026-01-05 -> 2025-12-26
  const sub = addToCalendarDate('2026-01-05', { days: -10 });
  assert.ok(sub);
  assert.equal(sub.resultDate, '2025-12-26');
});
