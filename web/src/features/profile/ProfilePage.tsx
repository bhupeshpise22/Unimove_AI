import {
  ExternalLink,
  Flag,
  LogIn,
  Settings,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import { useAppState } from '../../core/state/AppStateContext';

export function ProfilePage() {
  const navigate = useNavigate();
  const { profile, preferences, token, setToken, refreshProfileAndPrefs } =
    useAppState();

  return (
    <div className="space-y-4">
      <UnimoveCard className="flex items-center gap-3.5">
        <UserCircle2 className="h-12 w-12 text-[#2563EB]" aria-hidden="true" />
        <div className="flex-1">
          <h1 className="text-lg font-bold">{profile.display_name}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {profile.mode === 'authenticated'
              ? profile.email
              : 'Guest mode (no account required)'}
          </p>
        </div>
      </UnimoveCard>

      <UnimoveCard className="space-y-1.5 text-xs">
        <div className="flex justify-between">
          <span className="text-slate-500 dark:text-slate-400">
            Default priority
          </span>
          <span className="font-semibold capitalize">{preferences.priority}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500 dark:text-slate-400">
            Budget cap
          </span>
          <span className="font-semibold">₹{preferences.max_budget_inr}</span>
        </div>
        <div className="flex items-center gap-1.5 pt-1 text-[#10B981]">
          <ShieldCheck className="h-4 w-4" />
          <span>Precise GPS trail is not retained by default.</span>
        </div>
      </UnimoveCard>

      <div className="space-y-2">
        <UnimoveCard
          onClick={() => navigate('/settings')}
          className="flex items-center justify-between py-3.5"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Settings className="h-4 w-4 text-[#2563EB]" />
            Settings, Offline Cache &amp; Privacy
          </span>
        </UnimoveCard>

        <UnimoveCard
          onClick={() => navigate('/report')}
          className="flex items-center justify-between py-3.5"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Flag className="h-4 w-4 text-[#F59E0B]" />
            Report Transit Delay or Issue
          </span>
        </UnimoveCard>

        <UnimoveCard
          onClick={() => navigate('/why-unimove')}
          className="flex items-center justify-between py-3.5"
        >
          <span className="text-sm font-semibold">
            How UniMove Differs from Standard Maps
          </span>
        </UnimoveCard>

        <UnimoveCard
          onClick={() => navigate('/onboarding')}
          className="flex items-center justify-between py-3.5"
        >
          <span className="text-sm font-semibold">Review Onboarding &amp; Consents</span>
        </UnimoveCard>

        <a
          href="/admin"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-sm font-semibold dark:border-slate-800 dark:bg-[#1E293B]"
        >
          <span>Open Admin Dataset &amp; Replay Portal</span>
          <ExternalLink className="h-4 w-4 text-[#2563EB]" />
        </a>
      </div>

      {token ? (
        <button
          type="button"
          onClick={async () => {
            setToken(null);
            await refreshProfileAndPrefs();
          }}
          className="w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold dark:border-slate-700"
        >
          Sign out (Switch to Guest)
        </button>
      ) : (
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-sm font-semibold text-white"
        >
          <LogIn className="h-4 w-4" />
          Sign in or Create Account
        </button>
      )}
    </div>
  );
}
