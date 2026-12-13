import { useEffect, useState, type ReactNode } from 'react';
import { adminApi, ApiError } from '../lib/api';
import { errorMessage } from '../lib/format';
import { supabase } from '../lib/supabase';
import { Button, Spinner } from '../components/ui';
import { IconShield, LogoMark } from '../components/ui/Icons';
import { useAuth } from './AuthProvider';

type GateState =
  { status: 'checking' } | { status: 'ok' } | { status: 'denied' | 'failed'; code: string };

/**
 * Signing in proves who you are; the server decides if you're an admin.
 * Ask it once per signed-in user before showing the dashboard.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [state, setState] = useState<GateState>({ status: 'checking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    setState({ status: 'checking' });
    adminApi
      .config()
      .then(() => live && setState({ status: 'ok' }))
      .catch((e: unknown) => {
        if (!live) return;
        const code = e instanceof ApiError ? e.code : 'error';
        const status = e instanceof ApiError ? e.status : 0;
        setState({ status: status === 403 || code === 'forbidden' ? 'denied' : 'failed', code });
      });
    return () => {
      live = false;
    };
  }, [userId, attempt]);

  if (state.status === 'ok') return <>{children}</>;
  if (state.status === 'checking') {
    return (
      <div className="grid min-h-screen place-items-center" role="status" aria-live="polite">
        <div className="flex items-center gap-3 text-sm text-fg-muted">
          <Spinner /> Checking access…
        </div>
      </div>
    );
  }
  const denied = state.status === 'denied';
  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="grid w-full max-w-sm justify-items-center gap-4 rounded-2xl border border-line bg-surface p-8 text-center shadow-pop">
        <LogoMark size={40} />
        <span className="grid size-12 place-items-center rounded-2xl bg-warning-soft text-warning">
          <IconShield size={22} />
        </span>
        <div>
          <h1 className="text-lg font-semibold text-fg">
            {denied ? 'This account isn’t an admin' : 'Couldn’t check your access'}
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            {denied ? (
              <>
                <span className="text-fg">{session?.user.email}</span> is signed in, but only admins
                can use this dashboard. Ask an existing admin for access.
              </>
            ) : (
              errorMessage(state.code)
            )}
          </p>
        </div>
        <div className="flex gap-2">
          {!denied && (
            <Button variant="primary" onClick={() => setAttempt((a) => a + 1)}>
              Try again
            </Button>
          )}
          <Button variant="secondary" onClick={() => void supabase.auth.signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
