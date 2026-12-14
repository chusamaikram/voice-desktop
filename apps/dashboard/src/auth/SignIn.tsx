import { useState } from 'react';
import { supabase } from '../lib/supabase';

/** Email one-time code. Signing in doesn't make you an admin: the server decides. */
export function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    if (step === 'email') {
      const { error: err } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        // Admins are existing users; don't create accounts from the dashboard.
        options: { shouldCreateUser: false },
      });
      if (err) setError('Couldn’t send a code to that address.');
      else setStep('code');
    } else {
      const { error: err } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code.replace(/\D/g, ''),
        type: 'email',
      });
      if (err) setError('That code didn’t work.');
    }
    setBusy(false);
  };

  return (
    <div className="grid min-h-screen place-items-center p-6">
      <form
        className="grid w-full max-w-sm gap-3 rounded-2xl bg-white/[0.04] p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h1 className="text-lg font-semibold">Voice Admin</h1>
        <p className="text-sm text-white/50">
          {step === 'email' ? 'Sign in with your admin email.' : `Code sent to ${email.trim()}.`}
        </p>
        {step === 'email' ? (
          <input
            type="email"
            required
            autoFocus
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@example.com"
            className="rounded-lg bg-black/40 px-3 py-2.5 text-sm"
          />
        ) : (
          <input
            required
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="123456"
            className="rounded-lg bg-black/40 px-3 py-2.5 text-center tracking-[0.4em] tabular-nums"
          />
        )}
        {error && <p className="text-xs text-red-400">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-blue-600 py-2.5 text-sm font-medium hover:bg-blue-500 disabled:opacity-50"
        >
          {busy ? 'Please wait…' : step === 'email' ? 'Send code' : 'Sign in'}
        </button>
        {step === 'code' && (
          <button
            type="button"
            className="text-xs text-white/50 hover:text-white/80"
            onClick={() => setStep('email')}
          >
            Use a different email
          </button>
        )}
      </form>
    </div>
  );
}
