import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { ChartFrame } from '../components/charts/ChartFrame';
import { ColumnChart, type ColumnPoint } from '../components/charts/ColumnChart';
import { Avatar } from '../components/Layout';
import { PageError } from '../components/PageError';
import { StatTile } from '../components/StatTile';
import {
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  IconButton,
  Select,
  Skeleton,
  useToast,
} from '../components/ui';
import { IconChevronLeft, IconCopy } from '../components/ui/Icons';
import { adminApi, apiErrorText, type Plan, type Profile } from '../lib/api';
import { fillDays, formatCount, formatDay, formatMinutes, formatPercent } from '../lib/format';
import { useApi } from '../lib/useApi';

const DAYS = 30;
const PLAN_LABEL: Record<Plan, string> = { free: 'Free', pro: 'Pro' };

type Pending = { kind: 'plan'; plan: Plan } | { kind: 'disabled'; disabled: boolean } | null;

export function UserDetail() {
  const { id = '' } = useParams();
  const { session } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi(
    useCallback(() => adminApi.user(id), [id]),
  );
  const [pending, setPending] = useState<Pending>(null);
  const [saving, setSaving] = useState(false);

  if (error && !data) return <PageError text={error} onRetry={reload} />;

  const back = (
    <Link
      to="/users"
      className="mb-4 inline-flex items-center gap-1 rounded-md text-sm text-fg-muted hover:text-fg"
    >
      <IconChevronLeft size={14} /> All users
    </Link>
  );

  if (!data || (loading && data.profile.id !== id)) {
    return (
      <div aria-busy="true">
        {back}
        <Card className="flex items-center gap-4 p-6">
          <Skeleton className="size-14 rounded-full" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-5 w-64" />
            <Skeleton className="h-3.5 w-40" />
          </div>
        </Card>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <StatTile key={i} label=" " value="" loading />
          ))}
        </div>
        <Skeleton className="mt-4 h-72 w-full rounded-2xl" />
      </div>
    );
  }

  const { profile, usage } = data;
  const isSelf = session?.user.id === profile.id;
  const name = profile.email ?? 'this user';

  const apply = async (patch: { plan?: Plan; disabled?: boolean }) => {
    setSaving(true);
    try {
      const next: Profile = await adminApi.updateUser(profile.id, patch);
      setData({ ...data, profile: next });
      setPending(null);
      if (patch.plan) toast.success(`Plan changed to ${PLAN_LABEL[patch.plan]}`, name);
      else if (patch.disabled !== undefined)
        toast.success(patch.disabled ? 'Account disabled' : 'Account enabled', name);
      // Limits depend on plan; refresh usage numbers.
      if (patch.plan) reload();
    } catch (e) {
      toast.error('Couldn’t update the user', apiErrorText(e));
      setPending(null);
    } finally {
      setSaving(false);
    }
  };

  const days = fillDays(usage.days, DAYS, (day) => ({
    day,
    audioMs: 0,
    sessions: 0,
    outputChars: 0,
  }));
  const points: ColumnPoint[] = days.map((d) => ({
    key: d.day,
    label: formatDay(d.day),
    value: d.audioMs / 60_000,
    lines: [formatMinutes(d.audioMs), `${formatCount(d.sessions)} dictations`],
  }));
  const totalMs = days.reduce((n, d) => n + d.audioMs, 0);
  const totalSessions = days.reduce((n, d) => n + d.sessions, 0);

  return (
    <div>
      {back}
      <Card className="flex flex-wrap items-center gap-5 p-6">
        <Avatar email={profile.email} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold tracking-tight text-fg">
              {profile.email ?? '(no email)'}
            </h1>
            <Badge tone={profile.plan === 'pro' ? 'accent' : 'neutral'}>
              {PLAN_LABEL[profile.plan]}
            </Badge>
            {profile.disabled ? (
              <Badge tone="danger" dot>
                Disabled
              </Badge>
            ) : (
              <Badge tone="success" dot>
                Active
              </Badge>
            )}
            {isSelf && <Badge tone="info">You</Badge>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-fg-muted">
            Joined{' '}
            {new Date(profile.createdAt).toLocaleDateString('en-US', { dateStyle: 'medium' })}
            <span aria-hidden="true">·</span>
            <code className="font-mono">{profile.id}</code>
            <IconButton
              label="Copy user ID"
              className="size-6"
              onClick={() =>
                void navigator.clipboard
                  .writeText(profile.id)
                  .then(() => toast.info('User ID copied'))
                  .catch(() => toast.error('Couldn’t copy'))
              }
            >
              <IconCopy size={13} />
            </IconButton>
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label="Plan"
            className="w-32"
            value={profile.plan}
            disabled={saving}
            onChange={(e) => setPending({ kind: 'plan', plan: e.target.value as Plan })}
            options={[
              { value: 'free', label: 'Free' },
              { value: 'pro', label: 'Pro' },
            ]}
          />
          <Button
            variant={profile.disabled ? 'secondary' : 'danger'}
            disabled={saving || (isSelf && !profile.disabled)}
            title={isSelf && !profile.disabled ? 'You can’t disable your own account' : undefined}
            onClick={() => setPending({ kind: 'disabled', disabled: !profile.disabled })}
            className="h-10"
          >
            {profile.disabled ? 'Enable account' : 'Disable account'}
          </Button>
        </div>
      </Card>

      {profile.disabled && (
        <Callout tone="danger" className="mt-4" title="This account is disabled">
          The user can’t dictate or use the app until you enable it again.
        </Callout>
      )}
      {isSelf && !profile.disabled && (
        <p className="mt-3 text-xs text-fg-muted">
          This is your account, so it can’t be disabled here.
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile
          label="Used today"
          value={formatMinutes(usage.todayMs)}
          hint={`${formatPercent(usage.todayMs, usage.dailyLimitMs)} of ${formatMinutes(usage.dailyLimitMs)} daily limit`}
        />
        <StatTile label={`Minutes, ${DAYS} days`} value={formatMinutes(totalMs)} />
        <StatTile label={`Dictations, ${DAYS} days`} value={formatCount(totalSessions)} />
      </div>

      <div className="mt-4">
        <ChartFrame
          title="Dictation minutes per day"
          subtitle={`Last ${DAYS} days (UTC)`}
          table={{
            columns: ['Day (UTC)', 'Minutes', 'Dictations'],
            rows: days.map((d) => ({
              key: d.day,
              cells: [formatDay(d.day), formatMinutes(d.audioMs), formatCount(d.sessions)],
            })),
          }}
        >
          <ColumnChart points={points} label="Dictation minutes per day" />
        </ChartFrame>
      </div>

      <ConfirmDialog
        open={pending?.kind === 'plan'}
        onClose={() => setPending(null)}
        busy={saving}
        title={pending?.kind === 'plan' ? `Move to ${PLAN_LABEL[pending.plan]}?` : ''}
        description={
          pending?.kind === 'plan' ? (
            <>
              <span className="text-fg">{name}</span> gets the {PLAN_LABEL[pending.plan]} daily
              limit right away.
            </>
          ) : undefined
        }
        confirmLabel="Change plan"
        onConfirm={() => pending?.kind === 'plan' && void apply({ plan: pending.plan })}
      />
      <ConfirmDialog
        open={pending?.kind === 'disabled'}
        onClose={() => setPending(null)}
        busy={saving}
        variant={pending?.kind === 'disabled' && pending.disabled ? 'danger' : 'primary'}
        title={
          pending?.kind === 'disabled' && pending.disabled
            ? 'Disable this account?'
            : 'Enable this account?'
        }
        description={
          pending?.kind === 'disabled' && pending.disabled ? (
            <>
              <span className="text-fg">{name}</span> will be blocked from dictating and using the
              app. You can enable them again at any time.
            </>
          ) : (
            <>
              <span className="text-fg">{name}</span> will be able to use the app again.
            </>
          )
        }
        confirmLabel={
          pending?.kind === 'disabled' && pending.disabled ? 'Disable account' : 'Enable account'
        }
        onConfirm={() => pending?.kind === 'disabled' && void apply({ disabled: pending.disabled })}
      />
    </div>
  );
}
