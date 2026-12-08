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
  buildIcsEvent,
} from './calendarEngine.ts';
import {
  computeNoteTriggerTimestamp,
  getDueCalendarNotes,
  getUpcomingCalendarNotes,
  PersonalCalendarNote,
} from './calendarNotes.ts';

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
  assert.deepEqual(diff.breakdown, {
    years: 0,
    months: 0,
    days: 26,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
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

test('computes precise date-time diff with hours, minutes, and seconds borrowing', () => {
  // 2026-11-29 14:30:40 -> 2026-12-01 10:15:20 = 1d 19h 44m 40s
  const dtDiff = computeDateDiff('2026-11-29T14:30:40', '2026-12-01T10:15:20', false);
  assert.ok(dtDiff);
  assert.equal(dtDiff.hasTime, true);
  assert.equal(dtDiff.direction, 'future');
  assert.equal(dtDiff.totalDays, 1);
  assert.equal(dtDiff.hours, 19);
  assert.equal(dtDiff.minutes, 44);
  assert.equal(dtDiff.seconds, 40);
  assert.equal(dtDiff.totalSeconds, 1 * 86400 + 19 * 3600 + 44 * 60 + 40);
  assert.deepEqual(dtDiff.breakdown, {
    years: 0,
    months: 0,
    days: 1,
    hours: 19,
    minutes: 44,
    seconds: 40,
  });

  // Same-day sub-hour diff
  const subDay = computeDateDiff('2026-12-07T10:00:00', '2026-12-07T12:30:15', false);
  assert.ok(subDay);
  assert.equal(subDay.totalDays, 0);
  assert.equal(subDay.hours, 2);
  assert.equal(subDay.minutes, 30);
  assert.equal(subDay.seconds, 15);
  assert.equal(subDay.totalHours, 2);
  assert.equal(subDay.exactTotalHours, 2.5);
  assert.equal(subDay.totalMinutes, 150);
  assert.equal(subDay.totalSeconds, 9015);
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

test('supports multi-country holidays (US, BE, CH, CA, GB) and RFC 5545 .ics generation', () => {
  // July 4, 2026 is Saturday -> US observed Friday July 3, 2026
  const usEvents = getYearEvents(2026, 'US');
  assert.ok(usEvents.some((e) => e.date === '2026-07-03' && e.title === 'Independence Day' && e.isPublicHoliday));
  assert.ok(usEvents.some((e) => e.date === '2026-11-26' && e.title === 'Thanksgiving Day' && e.isPublicHoliday));

  const beInfo = getCalendarInfo('2026-07-21', 'Europe/Brussels', new Date(), 'BE');
  assert.ok(beInfo);
  assert.equal(beInfo.isPublicHoliday, true);
  assert.equal(beInfo.events[0].title, 'Fête nationale belge');

  // GB: Dec 26 2026 is Saturday -> Boxing Day observed Monday Dec 28
  const gbEvents = getYearEvents(2026, 'GB');
  assert.ok(gbEvents.some((e) => e.date === '2026-12-28' && e.title === 'Boxing Day'));

  const chInfo = getCalendarInfo('2026-08-01', 'Europe/Zurich', new Date(), 'CH');
  assert.ok(chInfo?.isPublicHoliday);

  const caInfo = getCalendarInfo('2026-07-01', 'America/Toronto', new Date(), 'CA');
  assert.ok(caInfo?.isPublicHoliday);

  const icsAllDay = buildIcsEvent({
    uid: 'evt-1',
    summary: 'Réunion, test',
    date: '2026-12-10',
    description: 'Ligne 1\nLigne 2',
    now: new Date('2026-12-07T10:00:00Z'),
  });
  assert.ok(icsAllDay);
  assert.match(icsAllDay, /DTSTART;VALUE=DATE:20261210/);
  assert.match(icsAllDay, /DTEND;VALUE=DATE:20261211/);
  assert.match(icsAllDay, /SUMMARY:Réunion\\, test/);

  const icsTimed = buildIcsEvent({
    uid: 'evt-2',
    summary: 'Point équipe',
    date: '2026-12-10',
    time: '14:30:00',
    durationMinutes: 90,
    now: new Date('2026-12-07T10:00:00Z'),
  });
  assert.ok(icsTimed);
  assert.match(icsTimed, /DTSTART:20261210T143000/);
  assert.match(icsTimed, /DTEND:20261210T160000/);
});

test('schedules and filters due personal calendar reminder notes accurately', () => {
  const notes: PersonalCalendarNote[] = [
    { id: 'n1', date: '2026-12-07', time: '14:00', title: 'Appel client', notifiedAtMs: null },
    { id: 'n2', date: '2026-12-07', time: '16:00', title: 'Point équipe', notifiedAtMs: null },
    { id: 'n3', date: '2026-12-09', title: 'Démo produit', notifiedAtMs: null },
  ];

  // In UTC at 14:02 on 2026-12-07 -> n1 is due, n2 is future, n3 has no time
  const now1402Utc = Date.UTC(2026, 11, 7, 14, 2, 0);
  assert.equal(computeNoteTriggerTimestamp(notes[0], 'UTC'), Date.UTC(2026, 11, 7, 14, 0, 0));
  const due = getDueCalendarNotes(notes, now1402Utc, 'UTC');
  assert.equal(due.length, 1);
  assert.equal(due[0].id, 'n1');

  const upcoming = getUpcomingCalendarNotes(notes, '2026-12-07');
  assert.deepEqual(
    upcoming.map((n) => n.id),
    ['n1', 'n2', 'n3']
  );
});
