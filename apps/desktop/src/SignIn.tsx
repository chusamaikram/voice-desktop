import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isValidCode, isValidEmail, normalizeCode } from './lib/auth';

/** Email one-time code sign-in. No passwords, no browser redirect. */
export function SignIn({ supabase }: { supabase: SupabaseClient }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = async () => {
    if (!isValidEmail(email)) return setError('Enter a valid email address.');
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (err) return setError(err.message || 'Couldn’t send the code. Try again.');
    setStep('code');
  };

  const verify = async () => {
    if (!isValidCode(code)) return setError('Enter the code from the email.');
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code,
      type: 'email',
    });
    setBusy(false);
    if (err) setError('That code didn’t work. Check it or send a new one.');
    // On success useAuth sees the new session and the app opens.
  };

  return (
    <div className="flex h-full flex-col justify-center gap-5 p-8">
      <div>
        <h1 className="text-xl font-semibold">Sign in to Voice</h1>
        <p className="mt-1 text-sm text-white/50">
          {step === 'email'
            ? 'We’ll email you a one-time code.'
            : `Enter the code we sent to ${email.trim()}.`}
        </p>
      </div>

      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void (step === 'email' ? sendCode() : verify());
        }}
      >
        {step === 'email' ? (
          <input
            type="email"
            autoFocus
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="rounded-lg bg-black/30 px-3 py-2.5 text-sm"
          />
        ) : (
          <input
            inputMode="numeric"
            autoFocus
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            placeholder="123456"
            className="rounded-lg bg-black/30 px-3 py-2.5 text-center text-lg tracking-[0.4em] tabular-nums"
          />
        )}
        {error && <p className="text-xs text-red-400">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-indigo-600 py-2.5 text-sm font-medium hover:bg-indigo-500 disabled:opacity-50"
        >
          {busy ? 'Please wait…' : step === 'email' ? 'Send code' : 'Sign in'}
        </button>
        {step === 'code' && (
          <button
            type="button"
            onClick={() => {
              setStep('email');
              setCode('');
              setError(null);
            }}
            className="text-xs text-white/50 hover:text-white/80"
          >
            Use a different email or resend
          </button>
        )}
      </form>
    </div>
  );
}
