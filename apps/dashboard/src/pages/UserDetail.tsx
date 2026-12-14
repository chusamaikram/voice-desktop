import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { ErrorNote } from '../components/Layout';
import { StatTile } from '../components/StatTile';
import { UsageChart } from '../components/UsageChart';
import { adminApi, ApiError, type Plan } from '../lib/api';
import { errorMessage, fillDays, formatCount, formatMinutes } from '../lib/format';
import { useApi } from '../lib/useApi';

export function UserDetail() {
  const { id = '' } = useParams();
  const { session } = useAuth();
  const { data, error, reload } = useApi(useCallback(() => adminApi.user(id), [id]));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (error) return <ErrorNote text={error} />;
  if (!data) return <p className="text-sm text-white/50">Loading…</p>;
  const { profile, usage } = data;
  const isSelf = session?.user.id === profile.id;

  const update = async (patch: { plan?: Plan; disabled?: boolean }) => {
    setSaving(true);
    setSaveError(null);
    try {
      await adminApi.updateUser(profile.id, patch);
      reload();
    } catch (e) {
      setSaveError(errorMessage(e instanceof ApiError ? e.code : 'error'));
    } finally {
      setSaving(false);
    }
  };

  const days = fillDays(usage.days, 30, (day) => ({
    day,
    audioMs: 0,
    sessions: 0,
    outputChars: 0,
  }));

  return (
    <div className="grid gap-4">
      <Link to="/users" className="text-sm text-white/50 hover:text-white">
        ← Users
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">{profile.email ?? '(no email)'}</h1>
          <p className="text-xs text-white/40">
            Joined {new Date(profile.createdAt).toLocaleDateString('en-US')} · {profile.id}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm text-white/60" htmlFor="plan">
            Plan
          </label>
          <select
            id="plan"
            value={profile.plan}
            disabled={saving}
            onChange={(e) => void update({ plan: e.target.value as Plan })}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-sm"
          >
            <option value="free">Free</option>
            <option value="pro">Pro</option>
          </select>
          <button
            type="button"
            disabled={saving || (isSelf && !profile.disabled)}
            title={isSelf ? 'You can’t disable your own account' : undefined}
            onClick={() => {
              const disable = !profile.disabled;
              if (disable && !window.confirm(`Disable ${profile.email ?? 'this user'}?`)) return;
              void update({ disabled: disable });
            }}
            className={`rounded-lg px-3 py-1.5 text-sm disabled:opacity-40 ${
              profile.disabled ? 'bg-white/10 hover:bg-white/15' : 'bg-red-600/80 hover:bg-red-600'
            }`}
          >
            {profile.disabled ? 'Enable account' : 'Disable account'}
          </button>
        </div>
      </div>
      {saveError && <ErrorNote text={saveError} />}
      {profile.disabled && (
        <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">
          ● Disabled: this user can’t dictate or use the app.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatTile
          label="Used today"
          value={formatMinutes(usage.todayMs)}
          hint={`of ${formatMinutes(usage.dailyLimitMs)} daily limit`}
        />
        <StatTile
          label="Dictation, 30 days"
          value={formatMinutes(days.reduce((n, d) => n + d.audioMs, 0))}
        />
        <StatTile
          label="Dictations, 30 days"
          value={formatCount(days.reduce((n, d) => n + d.sessions, 0))}
        />
      </div>
      <UsageChart
        title="Dictation minutes, last 30 days"
        format={formatMinutes}
        points={days.map((d) => ({
          day: d.day,
          value: d.audioMs,
          detail: `${formatCount(d.sessions)} dictations`,
        }))}
      />
    </div>
  );
}
