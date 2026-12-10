import { Trash2, WifiOff } from 'lucide-react';
import { useState } from 'react';
import {
  deleteCommuteHistory,
  deleteUserAccount,
} from '../../core/api/unimoveApi';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import { useAppState } from '../../core/state/AppStateContext';
import { clearOfflineCache } from '../../core/storage/offlineCache';
import { useTheme } from '../../core/theme/ThemeContext';

export function SettingsPage() {
  const { theme, toggleTheme } = useTheme();
  const {
    preferences,
    updateUserPreferences,
    offlineMode,
    setOfflineMode,
    lastCacheUpdate,
    token,
    setToken,
    refreshProfileAndPrefs,
    markCacheSynced,
  } = useAppState();
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleDeleteHistory = async () => {
    await deleteCommuteHistory(token);
    clearOfflineCache();
    markCacheSynced();
    setFeedback('Commute history and local cache deleted.');
  };

  const handleDeleteAccount = async () => {
    if (!token) {
      setFeedback('Currently in guest mode — no account exists to delete.');
      return;
    }
    await deleteUserAccount(token);
    setToken(null);
    clearOfflineCache();
    await refreshProfileAndPrefs();
    setFeedback('Account and associated data permanently deleted.');
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Settings &amp; Privacy</h1>

      <UnimoveCard className="space-y-3">
        <label className="flex items-center justify-between text-sm font-medium">
          <span>Dark Theme ({theme === 'dark' ? 'On' : 'Off'})</span>
          <input
            type="checkbox"
            checked={theme === 'dark'}
            onChange={toggleTheme}
            className="h-4 w-4 accent-[#2563EB]"
          />
        </label>

        <label className="flex items-center justify-between text-sm font-medium">
          <span>Location Consent (Ephemeral GPS)</span>
          <input
            type="checkbox"
            checked={preferences.location_consent}
            onChange={(e) =>
              updateUserPreferences({
                ...preferences,
                location_consent: e.target.checked,
              })
            }
            className="h-4 w-4 accent-[#2563EB]"
          />
        </label>

        <label className="flex items-center justify-between text-sm font-medium">
          <span className="flex items-center gap-1.5">
            <WifiOff className="h-4 w-4 text-[#F59E0B]" />
            Simulate Offline Mode
          </span>
          <input
            type="checkbox"
            checked={offlineMode}
            onChange={(e) => setOfflineMode(e.target.checked)}
            className="h-4 w-4 accent-[#2563EB]"
          />
        </label>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Cached data last updated:{' '}
          <strong>
            {lastCacheUpdate
              ? new Date(lastCacheUpdate).toLocaleString()
              : 'Not cached yet'}
          </strong>
        </p>
      </UnimoveCard>

      <UnimoveCard className="space-y-2.5 border-red-500/30">
        <h2 className="text-sm font-bold text-[#EF4444]">Data Controls</h2>
        <button
          type="button"
          onClick={handleDeleteHistory}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/40 py-2.5 text-xs font-semibold text-[#EF4444]"
        >
          <Trash2 className="h-4 w-4" />
          Delete Commute History &amp; Cache
        </button>
        <button
          type="button"
          onClick={handleDeleteAccount}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#EF4444] py-2.5 text-xs font-semibold text-white"
        >
          <Trash2 className="h-4 w-4" />
          Delete Account
        </button>
      </UnimoveCard>

      {feedback && (
        <p className="text-xs font-semibold text-[#10B981]">{feedback}</p>
      )}
    </div>
  );
}
