import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, X } from 'lucide-react';
import { WORLD_CITIES, CityEntry } from '../lib/cities.ts';
import { getTimeSnapshot, formatDeltaSeconds } from '../lib/timeEngine.ts';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

interface WorldClocksGridProps {
  now: Date;
  activeTimezone: string;
  activeOffsetSeconds: number;
  activeDate: string;
  pinnedSlugs: string[];
  use24h: boolean;
  onSelectTimezone: (tz: string) => void;
  onAddCity: (slug: string) => void;
  onRemoveCity: (slug: string) => void;
}

export const WorldClocksGrid: React.FC<WorldClocksGridProps> = ({
  now,
  activeTimezone,
  activeOffsetSeconds,
  activeDate,
  pinnedSlugs,
  use24h,
  onSelectTimezone,
  onAddCity,
  onRemoveCity,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const pinnedCities = useMemo(() => {
    return pinnedSlugs
      .map((slug) => WORLD_CITIES.find((c) => c.slug === slug))
      .filter((c): c is CityEntry => Boolean(c));
  }, [pinnedSlugs]);

  const availableToAdd = useMemo(() => {
    return WORLD_CITIES.filter((c) => !pinnedSlugs.includes(c.slug));
  }, [pinnedSlugs]);

  const filteredAvailable = useMemo(() => {
    const norm = normalizeSearch(searchQuery);
    const matched = availableToAdd.filter((city) => {
      if (!norm) return true;
      return (
        normalizeSearch(city.name).includes(norm) ||
        normalizeSearch(city.country).includes(norm) ||
        normalizeSearch(city.timezone).includes(norm) ||
        normalizeSearch(city.region).includes(norm) ||
        (city.aliases?.some((a) => normalizeSearch(a).includes(norm)) ?? false)
      );
    });

    if (norm) {
      matched.sort((a, b) => {
        const aName = normalizeSearch(a.name);
        const bName = normalizeSearch(b.name);
        const aExact = aName === norm ? 0 : aName.startsWith(norm) ? 1 : 2;
        const bExact = bName === norm ? 0 : bName.startsWith(norm) ? 1 : 2;
        return aExact - bExact;
      });
    }

    return matched.slice(0, 12);
  }, [availableToAdd, searchQuery]);

  const handleSelectCityToAdd = (slug: string) => {
    onAddCity(slug);
    setSearchQuery('');
    setDropdownOpen(false);
  };

  return (
    <section aria-label="Horloges mondiales" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Horloges mondiales épinglées
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Cliquez sur une ville pour l’afficher en grand format et obtenir son endpoint API.
          </p>
        </div>

        {availableToAdd.length > 0 && (
          <div ref={searchBoxRef} className="relative w-full sm:w-80">
            <label htmlFor="add-pinned-city" className="sr-only">
              Rechercher une ville à ajouter aux horloges mondiales
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              id="add-pinned-city"
              type="text"
              value={searchQuery}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filteredAvailable.length > 0) {
                  e.preventDefault();
                  handleSelectCityToAdd(filteredAvailable[0].slug);
                } else if (e.key === 'Escape') {
                  setDropdownOpen(false);
                }
              }}
              placeholder="Ajouter une ville (ex: Londres, Montréal)…"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400"
            />

            {dropdownOpen && (
              <div
                role="listbox"
                aria-label="Villes disponibles à ajouter"
                className="absolute left-0 right-0 z-20 mt-1.5 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                {filteredAvailable.length === 0 ? (
                  <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                    Aucune ville trouvée pour « {searchQuery} ».
                  </div>
                ) : (
                  filteredAvailable.map((city) => {
                    const snap = getTimeSnapshot(city.timezone, now, city, false);
                    return (
                      <button
                        key={city.slug}
                        type="button"
                        role="option"
                        aria-selected={false}
                        onClick={() => handleSelectCityToAdd(city.slug)}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <div className="min-w-0 pr-4">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {city.name}
                          </span>
                          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                            {city.country}
                          </span>
                          <div className="truncate font-mono text-xs text-slate-400 dark:text-slate-500">
                            {city.timezone}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-medium text-slate-600 tabular-nums shrink-0 dark:text-slate-300">
                          UTC{snap.utcOffset}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {pinnedCities.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
          Aucune ville épinglée. Utilisez le champ de recherche ci-dessus pour ajouter vos fuseaux favoris.
        </div>
      ) : (
        <div
          className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${
            pinnedCities.length <= 4
              ? 'lg:grid-cols-4'
              : pinnedCities.length === 5
                ? 'lg:grid-cols-5'
                : 'lg:grid-cols-6'
          }`}
        >
          {pinnedCities.map((city) => {
            const snap = getTimeSnapshot(city.timezone, now, city, false);
            const isSelected = snap.timezone === activeTimezone;
            const deltaStr = formatDeltaSeconds(snap.utcOffsetSeconds - activeOffsetSeconds);

            const rawH = Number(snap.hours);
            const hour12 = String(rawH % 12 === 0 ? 12 : rawH % 12).padStart(2, '0');
            const amPm = rawH >= 12 ? 'PM' : 'AM';
            const displayTime = use24h
              ? `${snap.hours}:${snap.minutes}`
              : `${hour12}:${snap.minutes} ${amPm}`;

            let dayShiftLabel = 'Aujourd’hui';
            if (snap.date > activeDate) dayShiftLabel = 'Demain';
            else if (snap.date < activeDate) dayShiftLabel = 'Hier';

            return (
              <div
                key={city.slug}
                className={`group relative rounded-xl border transition-colors ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/40 dark:border-sky-400 dark:bg-sky-950/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTimezone(city.timezone)}
                  className="flex w-full flex-col items-start p-3.5 pr-8 text-left"
                >
                  <div className="w-full truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {city.name}
                  </div>
                  <div className="mt-0.5 w-full truncate text-xs text-slate-500 dark:text-slate-400">
                    {city.country}
                  </div>
                  <div className="mt-2.5 font-mono text-xl font-bold tracking-tight text-slate-950 tabular-nums sm:text-2xl dark:text-white">
                    {displayTime}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    <span>{dayShiftLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{deltaStr === '0h' ? 'Même heure' : deltaStr}</span>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                    UTC{snap.utcOffset}
                  </div>
                </button>

                {pinnedCities.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveCity(city.slug)}
                    aria-label={`Retirer ${city.name} des horloges épinglées`}
                    className="absolute right-2.5 top-2.5 rounded-md p-1.5 text-slate-400 opacity-70 transition-colors hover:bg-slate-100 hover:text-slate-700 group-hover:opacity-100 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
