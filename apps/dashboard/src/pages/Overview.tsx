import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { ChartFrame, type ChartTable } from '../components/charts/ChartFrame';
import { ColumnChart, type ColumnPoint } from '../components/charts/ColumnChart';
import { LineChart } from '../components/charts/LineChart';
import { SplitBar } from '../components/charts/SplitBar';
import { PageError } from '../components/PageError';
import { StatTile } from '../components/StatTile';
import { PageHeader, Segmented } from '../components/ui';
import { IconAlert, IconChart, IconMic, IconUser, IconUsers } from '../components/ui/Icons';
import { adminApi } from '../lib/api';
import { errorRate, formatTick } from '../lib/chart';
import { fillDays, formatCount, formatDay, formatMinutes, formatPercent } from '../lib/format';
import { useApi } from '../lib/useApi';

export const RANGES = [7, 14, 30, 90] as const;
export type Range = (typeof RANGES)[number];

export const parseRange = (raw: string | null): Range => {
  const n = Number(raw);
  return (RANGES as readonly number[]).includes(n) ? (n as Range) : 14;
};

const columnTable = (
  title: string,
  points: ColumnPoint[],
  cell: (p: ColumnPoint) => string,
): ChartTable => ({
  columns: ['Day (UTC)', title],
  rows: points.map((p) => ({ key: p.key, cells: [p.label, cell(p)] })),
});

export function Overview() {
  const [params, setParams] = useSearchParams();
  const days = parseRange(params.get('days'));

  const summary = useApi(useCallback(() => adminApi.summary(days), [days]));
  const stats = useApi(useCallback(() => adminApi.userStats(days), [days]));

  if (summary.error && !summary.data)
    return <PageError text={summary.error} onRetry={summary.reload} />;

  const loading = summary.loading && !summary.data;
  const statsLoading = stats.loading && !stats.data;
  const daily = fillDays(summary.data?.daily ?? [], days, (day) => ({
    day,
    audioMs: 0,
    sessions: 0,
    activeUsers: 0,
    errors: 0,
  }));
  const signups = fillDays(stats.data?.signups ?? [], days, (day) => ({ day, count: 0 }));
  const t = summary.data?.today ?? { audioMs: 0, sessions: 0, activeUsers: 0, errors: 0 };
  const sum = (f: (d: (typeof daily)[number]) => number) => daily.reduce((n, d) => n + f(d), 0);
  const totalMs = sum((d) => d.audioMs);
  const totalSessions = sum((d) => d.sessions);
  const totalErrors = sum((d) => d.errors);
  const totalSignups = signups.reduce((n, d) => n + d.count, 0);
  const range = `last ${days} days`;

  const minutes: ColumnPoint[] = daily.map((d) => ({
    key: d.day,
    label: formatDay(d.day),
    value: d.audioMs / 60_000,
    lines: [formatMinutes(d.audioMs), `${formatCount(d.sessions)} dictations`],
  }));
  const dictations: ColumnPoint[] = daily.map((d) => ({
    key: d.day,
    label: formatDay(d.day),
    value: d.sessions,
    lines: [`${formatCount(d.sessions)} dictations`, `${formatCount(d.errors)} failed`],
  }));
  const active: ColumnPoint[] = daily.map((d) => ({
    key: d.day,
    label: formatDay(d.day),
    value: d.activeUsers,
    lines: [`${formatCount(d.activeUsers)} active users`, `${formatMinutes(d.audioMs)} dictated`],
  }));
  const newUsers: ColumnPoint[] = signups.map((d) => ({
    key: d.day,
    label: formatDay(d.day),
    value: d.count,
    lines: [`${formatCount(d.count)} new ${d.count === 1 ? 'user' : 'users'}`],
  }));
  const errors = daily.map((d) => {
    const r = errorRate(d.errors, d.sessions);
    return {
      key: d.day,
      label: formatDay(d.day),
      value: r === null ? null : r * 100,
      lines:
        r === null
          ? ['No dictations']
          : [
              formatPercent(d.errors, d.sessions),
              `${formatCount(d.errors)} of ${formatCount(d.sessions)} failed`,
            ],
    };
  });

  const plan = stats.data?.byPlan ?? { free: 0, pro: 0 };
  const planTotal = plan.free + plan.pro;

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Usage across all users. Days are UTC."
        actions={
          <Segmented
            label="Date range"
            value={days}
            options={RANGES.map((r) => ({ value: r, label: `${r}d` }))}
            onChange={(r) => {
              const p = new URLSearchParams(params);
              if (r === 14) p.delete('days');
              else p.set('days', String(r));
              setParams(p, { replace: true });
            }}
          />
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatTile
          label="Total users"
          icon={<IconUsers size={16} />}
          loading={statsLoading}
          value={stats.data ? formatCount(stats.data.total) : '—'}
          hint={
            stats.data
              ? `${formatCount(stats.data.byPlan.pro)} on Pro · ${formatCount(stats.data.disabled)} disabled`
              : (stats.error ?? undefined)
          }
        />
        <StatTile
          label="Active today"
          icon={<IconUser size={16} />}
          loading={loading}
          value={formatCount(t.activeUsers)}
        />
        <StatTile
          label="Minutes today"
          icon={<IconMic size={16} />}
          loading={loading}
          value={formatMinutes(t.audioMs)}
        />
        <StatTile
          label="Dictations today"
          icon={<IconChart size={16} />}
          loading={loading}
          value={formatCount(t.sessions)}
        />
        <StatTile
          label="Error rate today"
          icon={<IconAlert size={16} />}
          loading={loading}
          value={formatPercent(t.errors, t.sessions)}
          hint={`${formatCount(t.errors)} failed`}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartFrame
          title="Dictation minutes per day"
          subtitle={`${formatMinutes(totalMs)} in the ${range}`}
          loading={loading}
          table={columnTable('Minutes', minutes, (p) => p.lines[0] ?? '')}
        >
          <ColumnChart points={minutes} label="Dictation minutes per day" />
        </ChartFrame>
        <ChartFrame
          title="Dictations per day"
          subtitle={`${formatCount(totalSessions)} in the ${range}`}
          loading={loading}
          table={columnTable('Dictations', dictations, (p) => formatCount(p.value))}
        >
          <ColumnChart points={dictations} label="Dictations per day" />
        </ChartFrame>
        <ChartFrame
          title="Active users per day"
          subtitle="Users with at least one dictation"
          loading={loading}
          table={columnTable('Active users', active, (p) => formatCount(p.value))}
        >
          <ColumnChart points={active} label="Active users per day" />
        </ChartFrame>
        <ChartFrame
          title="New signups per day"
          subtitle={stats.data ? `${formatCount(totalSignups)} in the ${range}` : undefined}
          loading={statsLoading}
          error={stats.data ? null : stats.error}
          table={columnTable('New users', newUsers, (p) => formatCount(p.value))}
        >
          <ColumnChart points={newUsers} label="New signups per day" />
        </ChartFrame>
        <ChartFrame
          title="Plan split"
          subtitle="All users by plan"
          loading={statsLoading}
          error={stats.data ? null : stats.error}
          table={{
            columns: ['Plan', 'Users', 'Share'],
            rows: [
              {
                key: 'free',
                cells: ['Free', formatCount(plan.free), formatPercent(plan.free, planTotal)],
              },
              {
                key: 'pro',
                cells: ['Pro', formatCount(plan.pro), formatPercent(plan.pro, planTotal)],
              },
            ],
          }}
        >
          <SplitBar
            label="Users by plan"
            parts={[
              { key: 'free', label: 'Free', value: plan.free, color: 'var(--color-series-1)' },
              { key: 'pro', label: 'Pro', value: plan.pro, color: 'var(--color-series-2)' },
            ]}
          />
        </ChartFrame>
        <ChartFrame
          title="Error rate per day"
          subtitle={`${formatPercent(totalErrors, totalSessions)} of dictations failed in the ${range}`}
          loading={loading}
          table={{
            columns: ['Day (UTC)', 'Error rate', 'Failed'],
            rows: errors.map((e, i) => ({
              key: e.key,
              cells: [
                e.label,
                e.value === null ? '—' : (e.lines[0] ?? ''),
                `${formatCount(daily[i]?.errors ?? 0)} / ${formatCount(daily[i]?.sessions ?? 0)}`,
              ],
            })),
          }}
        >
          <LineChart points={errors} label="Error rate per day" tick={(n) => `${formatTick(n)}%`} />
        </ChartFrame>
      </div>
    </div>
  );
}
