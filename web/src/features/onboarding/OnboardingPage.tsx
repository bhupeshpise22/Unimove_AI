import { Bell, Compass, MapPin, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import { APP_CONFIG } from '../../core/config/appConfig';
import { useAppState } from '../../core/state/AppStateContext';

export function OnboardingPage() {
  const navigate = useNavigate();
  const { preferences, updateUserPreferences, setOnboardingDone } = useAppState();
  const [locationConsent, setLocationConsent] = useState(
    preferences.location_consent,
  );
  const [notifConsent, setNotifConsent] = useState(
    preferences.notifications_enabled,
  );

  const finishOnboarding = async (target: string) => {
    await updateUserPreferences({
      ...preferences,
      location_consent: locationConsent,
      notifications_enabled: notifConsent,
    });
    setOnboardingDone(true);
    navigate(target);
  };

  return (
    <div className="space-y-5 py-2">
      <UnimoveCard variant="primary">
        <div className="flex items-center gap-2 text-blue-100">
          <Compass className="h-5 w-5" aria-hidden="true" />
          <span className="text-xs font-semibold uppercase tracking-wider">
            Pune Pilot • Public-First Mobility
          </span>
        </div>
        <h1 className="mt-2 text-2xl font-bold">{APP_CONFIG.tagline}</h1>
        <p className="mt-2 text-sm text-blue-100">
          Combine PMPML, Pune Metro, Suburban Rail, and verified last-mile
          handoffs with deadline buffers and live transfer recovery.
        </p>
      </UnimoveCard>

      <UnimoveCard className="space-y-4">
        <h2 className="text-base font-bold">Privacy &amp; Consent</h2>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={locationConsent}
            onChange={(e) => setLocationConsent(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#2563EB]"
          />
          <span className="text-sm">
            <strong className="flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              Ephemeral GPS for nearby stops
            </strong>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Used only when requested; precise location history is never stored
              by default. Manual stop selection always works.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={notifConsent}
            onChange={(e) => setNotifConsent(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#2563EB]"
          />
          <span className="text-sm">
            <strong className="flex items-center gap-1.5">
              <Bell className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
              Departure &amp; transfer risk alerts
            </strong>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Get reminded before your recommended departure time.
            </span>
          </span>
        </label>

        <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>No account required for one-time journey planning.</span>
        </div>
      </UnimoveCard>

      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => finishOnboarding('/home')}
          className="w-full rounded-xl bg-[#2563EB] py-3 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
        >
          Continue as Guest
        </button>
        <button
          type="button"
          onClick={() => finishOnboarding('/auth')}
          className="w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Sign in or Create Optional Account
        </button>
      </div>
    </div>
  );
}
