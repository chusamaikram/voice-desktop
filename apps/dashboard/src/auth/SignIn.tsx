import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { codeProblem, cooldownLeft, emailProblem, normalizeCode } from '../lib/validation';
import { Button, Callout, Input, useToast } from '../components/ui';
import { IconChevronLeft, IconMail, LogoMark } from '../components/ui/Icons';

const RESEND_SECONDS = 60;

/** Map Supabase auth failures to safe text that doesn't reveal which emails exist. */
function sendError(status: number | undefined): string {
  if (status === 429) return 'Too many codes requested. Wait a minute and try again.';
  return 'Couldn’t send a code. Check the address belongs to an admin account.';
}
function verifyError(status: number | undefined): string {
  if (status === 429) return 'Too many attempts. Wait a minute and try again.';
  return 'That code didn’t work. Check it, or request a new one.';
}

/** Email one-time code. Signing in doesn't make you an admin: the server decides. */
export function SignIn() {
  const toast = useToast();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState<'send' | 'verify' | 'resend' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const codeRef = useRef<HTMLInputElement>(null);

  const left = cooldownLeft(sentAt, now, RESEND_SECONDS);
  useEffect(() => {
    if (sentAt === null) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [sentAt]);

  const emailErr = touched && step === 'email' ? emailProblem(email) : null;
  const codeErr = touched && step === 'code' ? codeProblem(code) : null;

  const send = async (mode: 'send' | 'resend') => {
    setBusy(mode);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      // Admins are existing users; don't create accounts from the dashboard.
      options: { shouldCreateUser: false },
    });
    setBusy(null);
    if (err) {
      setError(sendError(err.status));
      if (mode === 'resend') toast.error('Couldn’t resend the code', sendError(err.status));
      return;
    }
    setSentAt(Date.now());
    setNow(Date.now());
    setTouched(false);
    if (mode === 'send') {
      setStep('code');
      setCode('');
    } else {
      toast.success('New code sent', `Check ${email.trim()}.`);
      codeRef.current?.focus();
    }
  };

  const verify = async () => {
    setBusy('verify');
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: normalizeCode(code),
      type: 'email',
    });
    setBusy(null);
    if (err) {
      setError(verifyError(err.status));
      codeRef.current?.select();
    }
    // On success AuthProvider receives the session and the app takes over.
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (step === 'email') {
      if (emailProblem(email)) return;
      void send('send');
    } else {
      if (codeProblem(code)) return;
      void verify();
    }
  };

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden p-6">
      {/* Soft accent glow behind the card. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[-20%] left-1/2 h-[560px] w-[760px] -translate-x-1/2 rounded-full opacity-40 blur-3xl"
        style={{
          background:
            'radial-gradient(closest-side, rgb(91 84 232 / 0.55), rgb(124 58 237 / 0.25), transparent)',
        }}
      />
      <div className="relative w-full max-w-[400px]">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <LogoMark size={44} />
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-fg">Voice Admin</h1>
            <p className="mt-1 text-sm text-fg-muted">Manage users, usage and app settings.</p>
          </div>
        </div>

        <form
          noValidate
          onSubmit={submit}
          className="grid gap-5 rounded-2xl border border-line-strong bg-surface/90 p-7 shadow-pop backdrop-blur"
          aria-busy={busy !== null}
        >
          {step === 'email' ? (
            <>
              <div>
                <h2 className="text-base font-semibold text-fg">Sign in</h2>
                <p className="mt-1 text-sm text-fg-muted">
                  We’ll email you a one-time code. No password needed.
                </p>
              </div>
              <Input
                key="email"
                label="Admin email"
                type="email"
                autoFocus
                autoComplete="email"
                inputMode="email"
                maxLength={254}
                placeholder="you@company.com"
                leading={<IconMail size={16} />}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                onBlur={() => email && setTouched(true)}
                error={emailErr}
              />
            </>
          ) : (
            <>
              <div>
                <h2 className="text-base font-semibold text-fg">Check your email</h2>
                <p className="mt-1 text-sm text-fg-muted">
                  We sent a code to <span className="font-medium text-fg">{email.trim()}</span>. It
                  expires soon.
                </p>
              </div>
              <Input
                key="code"
                ref={codeRef}
                label="Sign-in code"
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                value={code}
                onChange={(e) => {
                  setCode(normalizeCode(e.target.value));
                  setError(null);
                }}
                hint="6 to 10 digits, from the email."
                error={codeErr}
                className="[&_input]:h-12 [&_input]:text-center [&_input]:text-lg [&_input]:tracking-[0.35em] [&_input]:tabular-nums"
              />
            </>
          )}

          {error && <Callout tone="danger">{error}</Callout>}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={busy === 'send' || busy === 'verify'}
            disabled={busy !== null}
          >
            {step === 'email' ? 'Send code' : 'Sign in'}
          </Button>

          {step === 'code' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setError(null);
                  setTouched(false);
                  setCode('');
                }}
                className="inline-flex items-center gap-1 rounded-md text-fg-muted hover:text-fg"
              >
                <IconChevronLeft size={14} />
                Use a different email
              </button>
              <Button
                variant="ghost"
                size="sm"
                disabled={left > 0 || busy !== null}
                loading={busy === 'resend'}
                onClick={() => void send('resend')}
                aria-live="polite"
              >
                {left > 0 ? `Resend code in ${left}s` : 'Resend code'}
              </Button>
            </div>
          )}
        </form>
        <p className="mt-6 text-center text-xs text-fg-subtle">
          Only existing admin accounts can sign in.
        </p>
      </div>
    </main>
  );
}
