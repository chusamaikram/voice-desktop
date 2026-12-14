import { useCallback } from 'react';
import { ErrorNote } from '../components/Layout';
import { StatTile } from '../components/StatTile';
import { UsageChart } from '../components/UsageChart';
import { adminApi } from '../lib/api';
import { fillDays, formatCount, formatMinutes, formatPercent } from '../lib/format';
import { useApi } from '../lib/useApi';

const DAYS = 14;

export function Overview() {
  const { data, error } = useApi(useCallback(() => adminApi.summary(DAYS), []));
  if (error) return <ErrorNote text={error} />;
  if (!data) return <p className="text-sm text-white/50">Loading…</p>;

  const daily = fillDays(data.daily, DAYS, (day) => ({
    day,
    audioMs: 0,
    sessions: 0,
    activeUsers: 0,
    errors: 0,
  }));
  const t = data.today;

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Active users today" value={formatCount(t.activeUsers)} />
        <StatTile label="Dictation today" value={formatMinutes(t.audioMs)} />
        <StatTile label="Dictations today" value={formatCount(t.sessions)} />
        <StatTile
          label="Error rate today"
          value={formatPercent(t.errors, t.sessions)}
          hint={`${formatCount(t.errors)} failed`}
        />
      </div>
      <UsageChart
        title={`Dictation minutes, last ${DAYS} days`}
        format={formatMinutes}
        points={daily.map((d) => ({
          day: d.day,
          value: d.audioMs,
          detail: `${formatCount(d.sessions)} dictations · ${formatCount(d.activeUsers)} users`,
        }))}
      />
      <UsageChart
        title={`Active users, last ${DAYS} days`}
        format={formatCount}
        points={daily.map((d) => ({
          day: d.day,
          value: d.activeUsers,
          detail: `${formatMinutes(d.audioMs)} dictated`,
        }))}
      />
    </div>
  );
}
