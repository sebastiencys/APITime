import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search } from 'lucide-react';
import { searchTimezones, ZoneSearchResult } from '../lib/timeEngine.ts';

interface TimezoneAutocompleteProps {
  id: string;
  value: string;
  onChange: (timezone: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  inputClassName?: string;
  now?: Date;
  commitOnBlur?: boolean;
}

export const TimezoneAutocomplete: React.FC<TimezoneAutocompleteProps> = ({
  id,
  value,
  onChange,
  placeholder = 'Ville ou fuseau IANA (ex: Paris, Europe/Paris)…',
  ariaLabel,
  inputClassName = '',
  now,
  commitOnBlur = false,
}) => {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Keep local text synced when parent updates value (e.g. swap button, presets)
  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        if (commitOnBlur && query.trim() && query.trim() !== value) {
          onChange(query.trim());
        } else {
          setQuery(value);
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [value, commitOnBlur, query, onChange]);

  const refNow = useMemo(() => now ?? new Date(), [now]);

  const results = useMemo<ZoneSearchResult[]>(() => {
    const searchTerm = open && query === value ? '' : query;
    return searchTimezones(searchTerm, refNow, 12);
  }, [open, query, value, refNow]);

  useEffect(() => {
    setActiveIndex(0);
  }, [results]);

  const commitSelection = (item: ZoneSearchResult) => {
    onChange(item.timezone);
    setQuery(item.timezone);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length > 0 ? (prev - 1 + results.length) % results.length : 0
      );
    } else if (e.key === 'Enter') {
      if (results[activeIndex]) {
        e.preventDefault();
        commitSelection(results[activeIndex]);
      } else if (query.trim()) {
        onChange(query.trim());
        setOpen(false);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery(value);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
      />
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={`${id}-listbox`}
        aria-label={ariaLabel}
        value={query}
        placeholder={placeholder}
        onFocus={(e) => {
          setOpen(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const val = e.target.value;
          setQuery(val);
          if (commitOnBlur) {
            onChange(val);
          }
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        className={`w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 ${inputClassName}`}
      />

      {open && results.length > 0 && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          {results.map((item, idx) => {
            const highlighted = idx === activeIndex;
            return (
              <li key={`${item.timezone}-${item.slug ?? idx}`} role="option" aria-selected={highlighted}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => commitSelection(item)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                    highlighted
                      ? 'bg-blue-50 text-blue-900 dark:bg-sky-950/60 dark:text-sky-100'
                      : 'text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {item.city ?? item.timezone}
                      {item.country ? (
                        <span className="ml-1.5 font-normal text-slate-400">· {item.country}</span>
                      ) : null}
                    </div>
                    <div className="truncate font-mono text-[11px] text-slate-400">
                      {item.timezone} · UTC{item.utcOffset} ({item.abbreviation})
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 shrink-0 dark:text-slate-200">
                    {(() => {
                      try {
                        return new Intl.DateTimeFormat('fr-FR', {
                          timeZone: item.timezone,
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        }).format(refNow);
                      } catch {
                        return `UTC${item.utcOffset}`;
                      }
                    })()}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
