import {
  ArrowLeft,
  BarChart3,
  Bookmark,
  CalendarClock,
  Home,
  Moon,
  Navigation,
  Sun,
  WifiOff,
} from 'lucide-react';
import {
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { APP_CONFIG } from '../config/appConfig';
import { useAppState } from '../state/AppStateContext';
import { useTheme } from '../theme/ThemeContext';

const NAV_ITEMS = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/preferences', label: 'Plan Trip', icon: CalendarClock },
  { to: '/commutes', label: 'My Commutes', icon: Bookmark },
  { to: '/insights', label: 'Insights', icon: BarChart3 },
] as const;

const TOP_LEVEL_PATHS = new Set([
  '/home',
  '/preferences',
  '/commutes',
  '/insights',
]);

export function AppShell() {
  const { theme, toggleTheme } = useTheme();
  const { offlineMode, lastCacheUpdate, activeJourney } = useAppState();
  const location = useLocation();
  const navigate = useNavigate();

  const isTopTab = TOP_LEVEL_PATHS.has(location.pathname);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-[#090E1A] dark:text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-md flex-col border-x border-slate-200 bg-[#F8FAFC] shadow-xl dark:border-slate-800 dark:bg-[#0F172A]">
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            {!isTopTab && (
              <button
                type="button"
                aria-label="Back"
                onClick={() => navigate(-1)}
                className="rounded-xl border border-slate-200 p-1.5 dark:border-slate-700"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <div>
              <span className="text-base font-bold tracking-tight">
                {APP_CONFIG.appName}
              </span>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Make every journey count
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeJourney && location.pathname !== '/active' && (
              <button
                type="button"
                onClick={() => navigate('/active')}
                className="inline-flex items-center gap-1 rounded-xl bg-[#2563EB] px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                Live
              </button>
            )}
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {offlineMode && (
          <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/15 px-5 py-2 text-xs text-amber-800 dark:text-amber-300">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Offline mode — showing cached schedules (not live). Last updated:{' '}
              {lastCacheUpdate
                ? new Date(lastCacheUpdate).toLocaleTimeString()
                : 'never'}
            </span>
          </div>
        )}

        <main className="flex-1 overflow-y-auto px-5 py-4">
          <Outlet />
        </main>

        <nav
          aria-label="Primary navigation"
          className="grid grid-cols-4 border-t border-slate-200 bg-white py-2 dark:border-slate-800 dark:bg-[#0F172A]"
        >
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? 'text-[#2563EB]'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`
              }
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
