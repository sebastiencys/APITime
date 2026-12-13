import { useState, useEffect, useCallback } from 'react';
import {
  PersonalCalendarNote,
  getDueCalendarNotes,
} from './calendarNotes.ts';
import { playTimerChime, triggerBrowserNotification } from './useTimerStore.ts';

const NOTES_STORAGE_KEY = 'apitime:calendar_notes:v1';

function readStoredNotes(): PersonalCalendarNote[] {
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PersonalCalendarNote[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function useCalendarNotes(activeTimezone: string, soundEnabled: boolean) {
  const [notes, setNotes] = useState<PersonalCalendarNote[]>(() => readStoredNotes());

  useEffect(() => {
    try {
      window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // ignore
    }
  }, [notes]);

  useEffect(() => {
    const checkDueNotes = () => {
      const nowMs = Date.now();
      const due = getDueCalendarNotes(notes, nowMs, activeTimezone);
      if (due.length === 0) return;

      due.forEach((note) => {
        triggerBrowserNotification(
          'APITime — Rappel calendrier',
          note.time ? `${note.time} — ${note.title}` : note.title,
          `note-${note.id}`
        );
      });
      if (soundEnabled) {
        playTimerChime();
      }

      const dueIds = new Set(due.map((n) => n.id));
      setNotes((prev) =>
        prev.map((n) => (dueIds.has(n.id) ? { ...n, notifiedAtMs: nowMs } : n))
      );
    };

    checkDueNotes();
    const id = window.setInterval(checkDueNotes, 5000);
    return () => window.clearInterval(id);
  }, [notes, activeTimezone, soundEnabled]);

  const addNote = useCallback((date: string, title: string, time?: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const item: PersonalCalendarNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date,
      time: time?.trim() || undefined,
      title: trimmed,
      notifiedAtMs: null,
    };
    setNotes((prev) => [item, ...prev]);
  }, []);

  const deleteNote = useCallback((id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const replaceNotes = useCallback((nextNotes: PersonalCalendarNote[]) => {
    setNotes(nextNotes);
  }, []);

  return {
    notes,
    addNote,
    deleteNote,
    replaceNotes,
  };
}
