import { isValidIanaTimezone } from './timeEngine.ts';
import { HolidayCountry, parseHolidayCountry } from './calendarEngine.ts';
import { PersonalCalendarNote } from './calendarNotes.ts';
import { CountdownTimerState, StopwatchState } from './timerEngine.ts';

export const BACKUP_SCHEMA_VERSION = 'apitime-backup/v1' as const;

export interface ApiTimeBackupPreferences {
  tzMode: 'auto' | 'manual';
  manualTimezone: string;
  use24h: boolean;
  isDark: boolean;
  pinnedSlugs: string[];
  comparatorTargets: string[];
  holidayCountry: HolidayCountry;
  soundEnabled: boolean;
}

export interface ApiTimeBackupPayload {
  schema: typeof BACKUP_SCHEMA_VERSION;
  exportedAtUtc: string;
  preferences: ApiTimeBackupPreferences;
  calendarNotes: PersonalCalendarNote[];
  timers: CountdownTimerState[];
  stopwatches: StopwatchState[];
}

export interface BackupSummary {
  pinnedCount: number;
  comparatorCount: number;
  notesCount: number;
  timersCount: number;
  stopwatchesCount: number;
  holidayCountry: HolidayCountry;
}

export type ParseBackupResult =
  | {
      ok: true;
      payload: ApiTimeBackupPayload;
      summary: BackupSummary;
    }
  | {
      ok: false;
      error: string;
    };

export function buildBackupPayload(input: {
  tzMode: 'auto' | 'manual';
  manualTimezone: string;
  use24h: boolean;
  isDark: boolean;
  pinnedSlugs: string[];
  comparatorTargets: string[];
  holidayCountry: HolidayCountry;
  soundEnabled: boolean;
  calendarNotes: PersonalCalendarNote[];
  timers: CountdownTimerState[];
  stopwatches: StopwatchState[];
  now?: Date;
}): ApiTimeBackupPayload {
  const safeManualTz = isValidIanaTimezone(input.manualTimezone)
    ? input.manualTimezone
    : 'UTC';

  return {
    schema: BACKUP_SCHEMA_VERSION,
    exportedAtUtc: (input.now ?? new Date()).toISOString(),
    preferences: {
      tzMode: input.tzMode === 'manual' ? 'manual' : 'auto',
      manualTimezone: safeManualTz,
      use24h: Boolean(input.use24h),
      isDark: Boolean(input.isDark),
      pinnedSlugs: [...input.pinnedSlugs],
      comparatorTargets: [...input.comparatorTargets],
      holidayCountry: parseHolidayCountry(input.holidayCountry),
      soundEnabled: Boolean(input.soundEnabled),
    },
    calendarNotes: input.calendarNotes.map((n) => ({ ...n })),
    timers: input.timers.map((t) => ({ ...t })),
    stopwatches: input.stopwatches.map((sw) => ({
      ...sw,
      laps: sw.laps.map((lap) => ({ ...lap })),
    })),
  };
}

function sanitizeStringList(raw: unknown, maxItems = 100): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed && trimmed.length <= 80 && !seen.has(trimmed)) {
        seen.add(trimmed);
        out.push(trimmed);
        if (out.length >= maxItems) break;
      }
    }
  }
  return out;
}

function sanitizeCalendarNotes(raw: unknown): PersonalCalendarNote[] {
  if (!Array.isArray(raw)) return [];
  const out: PersonalCalendarNote[] = [];
  for (let i = 0; i < raw.length && out.length < 500; i++) {
    const item = raw[i] as Partial<PersonalCalendarNote> | null;
    if (!item || typeof item !== 'object') continue;
    if (typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
    if (typeof item.title !== 'string' || !item.title.trim()) continue;
    const cleanTime =
      typeof item.time === 'string' && /^\d{2}:\d{2}$/.test(item.time.trim())
        ? item.time.trim()
        : undefined;
    out.push({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 80)
          : `note-imp-${i + 1}`,
      date: item.date,
      time: cleanTime,
      title: item.title.trim().slice(0, 200),
      notifiedAtMs: typeof item.notifiedAtMs === 'number' ? item.notifiedAtMs : null,
    });
  }
  return out;
}

function sanitizeTimers(raw: unknown): CountdownTimerState[] {
  if (!Array.isArray(raw)) return [];
  const out: CountdownTimerState[] = [];
  for (let i = 0; i < raw.length && out.length < 100; i++) {
    const item = raw[i] as Partial<CountdownTimerState> | null;
    if (!item || typeof item !== 'object') continue;
    if (
      typeof item.durationMs !== 'number' ||
      !Number.isFinite(item.durationMs) ||
      item.durationMs <= 0
    ) {
      continue;
    }
    const status =
      item.status === 'running' ||
      item.status === 'paused' ||
      item.status === 'finished' ||
      item.status === 'idle'
        ? item.status
        : 'idle';
    const mode =
      item.mode === 'target_time' || item.mode === 'pomodoro' || item.mode === 'duration'
        ? item.mode
        : 'duration';
    const cleanDuration = Math.round(item.durationMs);
    out.push({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 80)
          : `timer-imp-${i + 1}`,
      label:
        typeof item.label === 'string' && item.label.trim()
          ? item.label.trim().slice(0, 80)
          : `Minuteur ${i + 1}`,
      durationMs: cleanDuration,
      status,
      endTimeMs: typeof item.endTimeMs === 'number' ? item.endTimeMs : null,
      remainingMsWhenPaused:
        typeof item.remainingMsWhenPaused === 'number' &&
        Number.isFinite(item.remainingMsWhenPaused)
          ? Math.max(0, Math.round(item.remainingMsWhenPaused))
          : cleanDuration,
      finishedAtMs: typeof item.finishedAtMs === 'number' ? item.finishedAtMs : null,
      notified: Boolean(item.notified),
      mode,
      alarmLoop: Boolean(item.alarmLoop),
      targetClockTime:
        typeof item.targetClockTime === 'string' ? item.targetClockTime : undefined,
      pomodoro: item.pomodoro,
    });
  }
  return out;
}

function sanitizeStopwatches(raw: unknown): StopwatchState[] {
  if (!Array.isArray(raw)) return [];
  const out: StopwatchState[] = [];
  for (let i = 0; i < raw.length && out.length < 50; i++) {
    const item = raw[i] as Partial<StopwatchState> | null;
    if (!item || typeof item !== 'object') continue;
    if (typeof item.accumulatedMs !== 'number' || !Number.isFinite(item.accumulatedMs)) continue;
    const status =
      item.status === 'running' || item.status === 'paused' || item.status === 'idle'
        ? item.status
        : 'idle';
    const laps = Array.isArray(item.laps)
      ? item.laps.filter(
          (l) =>
            l &&
            typeof l === 'object' &&
            typeof l.id === 'number' &&
            typeof l.totalMs === 'number' &&
            typeof l.splitMs === 'number' &&
            typeof l.recordedAtMs === 'number'
        )
      : [];
    out.push({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 80)
          : `sw-imp-${i + 1}`,
      label:
        typeof item.label === 'string' && item.label.trim()
          ? item.label.trim().slice(0, 80)
          : `Chronomètre ${i + 1}`,
      status,
      firstStartedAtMs: typeof item.firstStartedAtMs === 'number' ? item.firstStartedAtMs : null,
      segmentStartedAtMs:
        typeof item.segmentStartedAtMs === 'number' ? item.segmentStartedAtMs : null,
      accumulatedMs: Math.max(0, Math.round(item.accumulatedMs)),
      laps,
    });
  }
  return out;
}

export function parseAndValidateBackupJson(rawJson: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: 'Le fichier sélectionné ne contient pas un JSON valide.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Format de sauvegarde APITime invalide.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schema !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Schéma non pris en charge (attendu : "${BACKUP_SCHEMA_VERSION}").`,
    };
  }

  const rawPrefs = obj.preferences;
  if (!rawPrefs || typeof rawPrefs !== 'object' || Array.isArray(rawPrefs)) {
    return {
      ok: false,
      error: 'Section "preferences" manquante dans le fichier de sauvegarde.',
    };
  }

  const p = rawPrefs as Record<string, unknown>;
  const manualTzRaw = typeof p.manualTimezone === 'string' ? p.manualTimezone.trim() : 'UTC';
  const manualTimezone = isValidIanaTimezone(manualTzRaw) ? manualTzRaw : 'UTC';
  const tzMode: 'auto' | 'manual' = p.tzMode === 'manual' ? 'manual' : 'auto';
  const holidayCountry = parseHolidayCountry(
    typeof p.holidayCountry === 'string' ? p.holidayCountry : undefined
  );

  const pinnedSlugs = sanitizeStringList(p.pinnedSlugs);
  const comparatorTargets = sanitizeStringList(p.comparatorTargets);
  const calendarNotes = sanitizeCalendarNotes(obj.calendarNotes);
  const timers = sanitizeTimers(obj.timers);
  const stopwatches = sanitizeStopwatches(obj.stopwatches);

  const payload: ApiTimeBackupPayload = {
    schema: BACKUP_SCHEMA_VERSION,
    exportedAtUtc:
      typeof obj.exportedAtUtc === 'string' ? obj.exportedAtUtc : new Date().toISOString(),
    preferences: {
      tzMode,
      manualTimezone,
      use24h: typeof p.use24h === 'boolean' ? p.use24h : true,
      isDark: typeof p.isDark === 'boolean' ? p.isDark : false,
      pinnedSlugs,
      comparatorTargets,
      holidayCountry,
      soundEnabled: typeof p.soundEnabled === 'boolean' ? p.soundEnabled : true,
    },
    calendarNotes,
    timers,
    stopwatches,
  };

  return {
    ok: true,
    payload,
    summary: {
      pinnedCount: pinnedSlugs.length,
      comparatorCount: comparatorTargets.length,
      notesCount: calendarNotes.length,
      timersCount: timers.length,
      stopwatchesCount: stopwatches.length,
      holidayCountry,
    },
  };
}
