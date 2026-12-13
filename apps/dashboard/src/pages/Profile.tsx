import { useState, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { SignOutDialog } from '../auth/SignOutDialog';
import { Avatar } from '../components/Layout';
import { Badge, Button, Card, IconButton, PageHeader, Section, useToast } from '../components/ui';
import { IconCopy, IconLogout, IconShield } from '../components/ui/Icons';
import { formatDateTime } from '../lib/format';

/** The signed-in admin's own account and session. Nothing here is secret. */
export function Profile() {
  const { session } = useAuth();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const user = session?.user;
  const email = user?.email ?? null;

  const copy = (text: string, what: string) =>
    void navigator.clipboard
      .writeText(text)
      .then(() => toast.info(`${what} copied`))
      .catch(() => toast.error('Couldn’t copy'));

  return (
    <div className="max-w-3xl">
      <PageHeader title="Profile" description="Your admin account and current session." />

      <Card className="mb-4 flex flex-wrap items-center gap-5 p-6">
        <Avatar email={email} size={64} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-semibold tracking-tight text-fg">
            {email ?? 'Signed in'}
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <Badge tone="accent">
              <IconShield size={12} /> Admin
            </Badge>
          </div>
        </div>
        <Button
          variant="secondary"
          icon={<IconLogout size={16} />}
          onClick={() => setConfirm(true)}
        >
          Sign out
        </Button>
      </Card>

      <div className="grid gap-4">
        <Section title="Account">
          <dl className="grid gap-4 sm:grid-cols-2">
            <Item label="Email">{email ?? '—'}</Item>
            <Item label="Role">Admin</Item>
            <Item label="User ID">
              <span className="flex items-center gap-1">
                <code className="truncate font-mono text-xs">{user?.id ?? '—'}</code>
                {user?.id && (
                  <IconButton
                    label="Copy user ID"
                    className="size-7"
                    onClick={() => copy(user.id, 'User ID')}
                  >
                    <IconCopy size={14} />
                  </IconButton>
                )}
              </span>
            </Item>
            <Item label="Account created">{formatDateTime(user?.created_at)}</Item>
          </dl>
        </Section>

        <Section
          title="Session"
          description="Sessions refresh automatically while this tab is open."
        >
          <dl className="grid gap-4 sm:grid-cols-2">
            <Item label="Signed in">{formatDateTime(user?.last_sign_in_at)}</Item>
            <Item label="Sign-in method">Email code</Item>
            <Item label="Access token expires">
              {session?.expires_at ? formatDateTime(session.expires_at * 1000) : '—'}
            </Item>
            <Item label="Browser">
              {navigator.userAgent.includes('Edg/') ? 'Microsoft Edge' : browserName()}
            </Item>
          </dl>
        </Section>
      </div>

      <SignOutDialog open={confirm} onClose={() => setConfirm(false)} />
    </div>
  );
}

function browserName(): string {
  const ua = navigator.userAgent;
  if (ua.includes('Firefox/')) return 'Firefox';
  if (ua.includes('Chrome/')) return 'Chrome';
  if (ua.includes('Safari/')) return 'Safari';
  return 'Unknown';
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="mt-0.5 truncate text-sm text-fg">{children}</dd>
    </div>
  );
}
