import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { ConfirmDialog, useToast } from '../components/ui';

/** "Sign out?" confirmation. Signing out drops the session; the app returns to sign-in. */
export function SignOutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title="Sign out?"
      description="You’ll need a new email code to sign back in."
      confirmLabel="Sign out"
      variant="danger"
      busy={busy}
      onConfirm={() => {
        setBusy(true);
        void supabase.auth.signOut().then(({ error }) => {
          setBusy(false);
          if (error) toast.error('Couldn’t sign out', 'Try again in a moment.');
          else onClose();
        });
      }}
    />
  );
}
