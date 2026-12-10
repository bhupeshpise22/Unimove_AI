import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { loginAccount, registerAccount } from '../../core/api/unimoveApi';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import { useAppState } from '../../core/state/AppStateContext';

export function AuthPage() {
  const navigate = useNavigate();
  const { setToken, refreshProfileAndPrefs } = useAppState();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await loginAccount({ email, password })
          : await registerAccount({ email, password, display_name: displayName });
      setToken(res.access_token);
      await refreshProfileAndPrefs();
      navigate('/home');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">
          {mode === 'login' ? 'Sign in to UniMove AI' : 'Create Optional Account'}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Sync saved commutes and monthly analytics, or skip and plan as guest.
        </p>
      </div>

      <UnimoveCard>
        <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`rounded-lg py-2 text-xs font-semibold ${
              mode === 'login'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`rounded-lg py-2 text-xs font-semibold ${
              mode === 'register'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'register' && (
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Display Name
              </label>
              <input
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Sachin"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sachin@example.com"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs font-medium text-[#EF4444]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#2563EB] py-3 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign in'
                : 'Create Account'}
          </button>
        </form>
      </UnimoveCard>

      <button
        type="button"
        onClick={() => navigate('/home')}
        className="w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold dark:border-slate-700"
      >
        Continue without account (Guest)
      </button>
    </div>
  );
}
