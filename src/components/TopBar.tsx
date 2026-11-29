import React from 'react';
import { Sun, Moon } from 'lucide-react';

export type AppView = 'clock' | 'compare' | 'calendar' | 'explorer' | 'docs';

interface TopBarProps {
  activeView: AppView;
  isDark: boolean;
  onToggleDark: () => void;
  onNavigate: (view: AppView) => void;
}

const NAV_ITEMS: { id: AppView; label: string; mobileLabel: string }[] = [
  { id: 'clock', label: 'Horloge', mobileLabel: 'Horloge' },
  { id: 'compare', label: 'Comparateur', mobileLabel: 'Comparateur' },
  { id: 'calendar', label: 'Calendrier', mobileLabel: 'Calendrier' },
  { id: 'explorer', label: 'Explorateur', mobileLabel: 'Explorateur' },
  { id: 'docs', label: 'Documentation', mobileLabel: 'Docs' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  isDark,
  onToggleDark,
  onNavigate,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0B0E17]/95">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:gap-8 sm:px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('clock')}
          className="text-left text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100"
        >
          APITime
        </button>

        {/* Zone 2: 4 single-line nav links */}
        <nav
          aria-label="Navigation principale"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'text-blue-600 dark:text-sky-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-blue-600 dark:bg-sky-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme toggle + primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {isDark ? (
              <>
                <Sun aria-hidden="true" className="h-3.5 w-3.5" />
                Clair
              </>
            ) : (
              <>
                <Moon aria-hidden="true" className="h-3.5 w-3.5" />
                Sombre
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('explorer')}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            Tester l’API
          </button>
        </div>
      </div>

      {/* Mobile compact single-line nav */}
      <nav
        aria-label="Navigation mobile"
        className="flex md:hidden items-center justify-between gap-1 border-t border-slate-100 px-2 py-2 text-[11px] font-medium dark:border-slate-800/80"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`px-2 py-1 rounded whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-700 dark:bg-sky-950/60 dark:text-sky-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.mobileLabel}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
