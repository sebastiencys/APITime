import { parseDateInTimezone } from './timeEngine.ts';

export interface PersonalCalendarNote {
  id: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  title: string;
  notifiedAtMs?: number | null;
}

const MAX_NOTIFICATION_WINDOW_MS = 10 * 60 * 1000;

export function computeNoteTriggerTimestamp(
  note: Pick<PersonalCalendarNote, 'date' | 'time'>,
  timezone: string
): number | null {
  if (!note.time || !/^\d{2}:\d{2}(?::\d{2})?$/.test(note.time.trim())) {
    return null;
  }
  const cleanTime = note.time.trim().length === 5 ? `${note.time.trim()}:00` : note.time.trim();
  const dt = parseDateInTimezone(`${note.date}T${cleanTime}`, timezone);
  return dt ? dt.getTime() : null;
}

export function getDueCalendarNotes(
  notes: PersonalCalendarNote[],
  nowMs: number,
  timezone: string
): PersonalCalendarNote[] {
  return notes.filter((note) => {
    if (note.notifiedAtMs) return false;
    const triggerMs = computeNoteTriggerTimestamp(note, timezone);
    if (triggerMs === null) return false;
    const delta = nowMs - triggerMs;
    return delta >= 0 && delta <= MAX_NOTIFICATION_WINDOW_MS;
  });
}

export function getUpcomingCalendarNotes(
  notes: PersonalCalendarNote[],
  fromDateIso: string
): PersonalCalendarNote[] {
  return [...notes]
    .filter((note) => note.date >= fromDateIso)
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return (a.time ?? '99:99').localeCompare(b.time ?? '99:99');
    });
}
