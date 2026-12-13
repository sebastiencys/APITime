import React, { useEffect, useRef, useState } from 'react';
import {
  Sun,
  Moon,
  Timer,
  BellRing,
  ChevronDown,
  ArrowRightLeft,
  Code2,
  FileJson,
} from 'lucide-react';
import { PWAInstallButton } from './PWAStatusControls.tsx';

export type AppView = 'clock' | 'compare' | 'calendar' | 'timers' | 'convert' | 'api';

export interface ActiveTimerIndicator {
  text: string;
  ariaLabel: string;
  isFinished?: boolean;
  isRinging?: boolean;
}

interface TopBarProps {
  activeView: AppView;
  isDark: boolean;
  activeTimerIndicator?: ActiveTimerIndicator | null;
  onToggleDark: () => void;
  onNavigate: (view: AppView) => void;
  onStopAlarms?: () => void;
  onOpenBackup?: () => void;
}

const DIRECT_NAV_ITEMS: { id: AppView; label: string; mobileLabel: string }[] = [
  { id: 'clock', label: 'Horloge', mobileLabel: 'Horloge' },
  { id: 'compare', label: 'Fuseaux horaires', mobileLabel: 'Fuseaux' },
  { id: 'calendar', label: 'Calendrier', mobileLabel: 'Calendrier' },
  { id: 'timers', label: 'Minuteur', mobileLabel: 'Minuteur' },
];

const TOOLS_DROPDOWN_ITEMS: {
  id: Extract<AppView, 'convert' | 'api'>;
  label: string;
  description: string;
  icon: 'convert' | 'api';
}[] = [
  {
    id: 'convert',
    label: 'Convertisseur Unix ↔ ISO 8601',
    description: 'Timestamps Unix (s/ms), ISO 8601, RFC 2822, SQL',
    icon: 'convert',
  },
  {
    id: 'api',
    label: 'API & Documentation',
    description: 'Explorateur REST, OpenAPI 3.1, cURL & JSON',
    icon: 'api',
  },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  isDark,
  activeTimerIndicator,
  onToggleDark,
  onNavigate,
  onStopAlarms,
  onOpenBackup,
}) => {
  const showTimerChip = Boolean(activeTimerIndicator && activeView !== 'timers');
  const isToolsDropdownActive = activeView === 'convert' || activeView === 'api';

  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const desktopDropdownRef = useRef<HTMLDivElement>(null);
  const mobileDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        desktopDropdownRef.current &&
        !desktopDropdownRef.current.contains(e.target as Node)
      ) {
        setDesktopMenuOpen(false);
      }
      if (
        mobileDropdownRef.current &&
        !mobileDropdownRef.current.contains(e.target as Node)
      ) {
        setMobileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDesktopMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const navigateAndClose = (view: AppView) => {
    setDesktopMenuOpen(false);
    setMobileMenuOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0B0E17]/95">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:gap-6 sm:px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => navigateAndClose('clock')}
          className="text-left text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100"
        >
          APITime
        </button>

        {/* Zone 2: Single-line nav links + Tools dropdown */}
        <nav
          aria-label="Navigation principale"
          className="hidden md:flex items-center gap-4 lg:gap-6 text-[13px] lg:text-sm font-medium"
        >
          {DIRECT_NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateAndClose(item.id)}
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

          <div ref={desktopDropdownRef} className="relative">
            <button
              type="button"
              data-testid="nav-tools-dropdown"
              aria-haspopup="menu"
              aria-expanded={desktopMenuOpen}
              onClick={() => setDesktopMenuOpen((prev) => !prev)}
              className={`relative inline-flex items-center gap-1 py-1 whitespace-nowrap shrink-0 transition-colors ${
                isToolsDropdownActive
                  ? 'text-blue-600 dark:text-sky-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <span>{activeView === 'convert' ? 'Convertisseur & API' : 'Outils & API'}</span>
              <ChevronDown
                aria-hidden="true"
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  desktopMenuOpen ? 'rotate-180' : ''
                }`}
              />
              {isToolsDropdownActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-blue-600 dark:bg-sky-400"
                />
              )}
            </button>

            {desktopMenuOpen && (
              <div
                role="menu"
                aria-label="Outils de conversion et API"
                className="absolute left-0 top-full z-40 mt-3 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-800 dark:bg-slate-900"
              >
                {TOOLS_DROPDOWN_ITEMS.map((sub) => {
                  const isSubActive = activeView === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      role="menuitem"
                      data-testid={`nav-item-${sub.id}`}
                      aria-current={isSubActive ? 'page' : undefined}
                      onClick={() => navigateAndClose(sub.id)}
                      className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                        isSubActive
                          ? 'bg-blue-50 text-blue-700 dark:bg-sky-950/60 dark:text-sky-300'
                          : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 shrink-0 ${
                          isSubActive
                            ? 'text-blue-600 dark:text-sky-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {sub.icon === 'convert' ? (
                          <ArrowRightLeft className="h-4 w-4" />
                        ) : (
                          <Code2 className="h-4 w-4" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{sub.label}</span>
                        <span className="mt-0.5 block text-xs font-normal text-slate-500 dark:text-slate-400">
                          {sub.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
                {onOpenBackup && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="nav-item-backup"
                      onClick={() => {
                        setDesktopMenuOpen(false);
                        setMobileMenuOpen(false);
                        onOpenBackup();
                      }}
                      className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/80"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-slate-400 dark:text-slate-500"
                      >
                        <FileJson className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">
                          Sauvegarde &amp; Import JSON
                        </span>
                        <span className="mt-0.5 block text-xs font-normal text-slate-500 dark:text-slate-400">
                          Exporter ou restaurer horloges, notes et réglages
                        </span>
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Live timer link (when off-tab) + PWA Install + Theme toggle + primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          {showTimerChip && activeTimerIndicator && (
            <div className="hidden lg:inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="topbar-active-timer"
                onClick={() => navigateAndClose('timers')}
                aria-label={activeTimerIndicator.ariaLabel}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors ${
                  activeTimerIndicator.isRinging
                    ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                    : activeTimerIndicator.isFinished
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                }`}
              >
                {activeTimerIndicator.isRinging ? (
                  <BellRing aria-hidden="true" className="h-3.5 w-3.5 animate-pulse" />
                ) : (
                  <Timer aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                <span>{activeTimerIndicator.text}</span>
              </button>
              {activeTimerIndicator.isRinging && onStopAlarms && (
                <button
                  type="button"
                  data-testid="topbar-stop-alarm"
                  onClick={onStopAlarms}
                  className="rounded-lg bg-rose-600 px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700 whitespace-nowrap shrink-0 dark:bg-rose-500 dark:hover:bg-rose-400"
                >
                  Arrêter
                </button>
              )}
            </div>
          )}

          <PWAInstallButton />

          <button
            type="button"
            onClick={onToggleDark}
            aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 lg:px-3 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {isDark ? (
              <>
                <Sun aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Clair</span>
              </>
            ) : (
              <>
                <Moon aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Sombre</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigateAndClose('api')}
            className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 lg:px-4 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            Tester l’API
          </button>
        </div>
      </div>

      {/* Mobile compact single-line nav with dropdown */}
      <div ref={mobileDropdownRef} className="relative md:hidden">
        <nav
          aria-label="Navigation mobile"
          className="flex items-center justify-between gap-1 border-t border-slate-100 px-2 py-2 text-[11px] font-medium dark:border-slate-800/80"
        >
          {DIRECT_NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateAndClose(item.id)}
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

          <button
            type="button"
            data-testid="mobile-nav-tools-dropdown"
            aria-haspopup="menu"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`inline-flex items-center gap-0.5 px-2 py-1 rounded whitespace-nowrap shrink-0 transition-colors ${
              isToolsDropdownActive
                ? 'bg-blue-50 text-blue-700 dark:bg-sky-950/60 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <span>Outils</span>
            <ChevronDown
              aria-hidden="true"
              className={`h-3 w-3 transition-transform duration-150 ${
                mobileMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </nav>

        {mobileMenuOpen && (
          <div
            role="menu"
            aria-label="Menu outils et API"
            className="absolute inset-x-2 top-full z-40 mt-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-800 dark:bg-slate-900"
          >
            {TOOLS_DROPDOWN_ITEMS.map((sub) => {
              const isSubActive = activeView === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  role="menuitem"
                  data-testid={`mobile-nav-item-${sub.id}`}
                  aria-current={isSubActive ? 'page' : undefined}
                  onClick={() => navigateAndClose(sub.id)}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                    isSubActive
                      ? 'bg-blue-50 text-blue-700 dark:bg-sky-950/60 dark:text-sky-300'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={
                      isSubActive
                        ? 'text-blue-600 dark:text-sky-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }
                  >
                    {sub.icon === 'convert' ? (
                      <ArrowRightLeft className="h-4 w-4" />
                    ) : (
                      <Code2 className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold">{sub.label}</span>
                    <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      {sub.description}
                    </span>
                  </span>
                </button>
              );
            })}
            {onOpenBackup && (
              <>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <button
                  type="button"
                  role="menuitem"
                  data-testid="mobile-nav-item-backup"
                  onClick={() => {
                    setDesktopMenuOpen(false);
                    setMobileMenuOpen(false);
                    onOpenBackup();
                  }}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span
                    aria-hidden="true"
                    className="text-slate-400 dark:text-slate-500"
                  >
                    <FileJson className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold">
                      Sauvegarde &amp; Import JSON
                    </span>
                    <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      Exporter ou restaurer vos réglages et notes
                    </span>
                  </span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Tablet/Mobile live timer shortcut strip when active */}
      {showTimerChip && activeTimerIndicator && (
        <div className="flex lg:hidden items-center justify-between gap-2 border-t border-slate-100 px-4 py-1.5 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => navigateAndClose('timers')}
            aria-label={activeTimerIndicator.ariaLabel}
            className={`inline-flex min-w-0 flex-1 items-center justify-between rounded-md px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
              activeTimerIndicator.isRinging
                ? 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                : activeTimerIndicator.isFinished
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-blue-50/70 text-blue-700 dark:bg-sky-950/50 dark:text-sky-300'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate font-sans text-[11px] font-medium">
              {activeTimerIndicator.isRinging ? (
                <BellRing aria-hidden="true" className="h-3.5 w-3.5 shrink-0 animate-pulse" />
              ) : (
                <Timer aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              )}
              {activeTimerIndicator.isRinging ? 'Sonnerie en cours' : 'Minuteur / Chrono actif'}
            </span>
            <span className="ml-2 shrink-0">{activeTimerIndicator.text}</span>
          </button>
          {activeTimerIndicator.isRinging && onStopAlarms && (
            <button
              type="button"
              onClick={onStopAlarms}
              className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white shrink-0 dark:bg-rose-500"
            >
              Arrêter
            </button>
          )}
        </div>
      )}
    </header>
  );
};
