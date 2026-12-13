import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PageError } from '../components/PageError';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Skeleton } from '../components/ui';
import { IconChevronLeft, IconChevronRight, IconSearch, IconUsers } from '../components/ui/Icons';
import { Avatar } from '../components/Layout';
import { adminApi } from '../lib/api';
import { formatCount, formatPageRange } from '../lib/format';
import { useApi } from '../lib/useApi';

const LIMIT = 25;

export function Users() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const search = params.get('search') ?? '';
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);

  const { data, error, loading, reload } = useApi(
    useCallback(() => adminApi.users({ page, limit: LIMIT, search }), [page, search]),
  );
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  const go = useCallback(
    (next: { page?: number; search?: string }) => {
      const p = new URLSearchParams();
      const s = next.search ?? search;
      if (s) p.set('search', s);
      if ((next.page ?? 1) > 1) p.set('page', String(next.page));
      setParams(p, { replace: next.search !== undefined });
    },
    [search, setParams],
  );

  // Search as you type, after a short pause.
  useEffect(() => {
    const s = draft.trim().slice(0, 100);
    if (s === search) return;
    const t = window.setTimeout(() => go({ search: s, page: 1 }), 350);
    return () => window.clearTimeout(t);
  }, [draft, search, go]);

  if (error && !data) return <PageError text={error} onRetry={reload} />;

  return (
    <div>
      <PageHeader
        title="Users"
        description={
          data
            ? `${formatCount(data.total)} ${search ? 'matching' : 'total'}`
            : 'Everyone with an account.'
        }
      />

      <form
        role="search"
        className="mb-4 max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          go({ search: draft.trim().slice(0, 100), page: 1 });
        }}
      >
        <Input
          label="Search users"
          hideLabel
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Search by email"
          maxLength={100}
          leading={<IconSearch size={16} />}
        />
      </form>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm" aria-busy={loading}>
            <caption className="sr-only">
              Users, page {page} of {pages}
            </caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-fg-muted">
                <th scope="col" className="px-5 py-3 font-medium">
                  User
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  Plan
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-5 py-3 text-right font-medium">
                  Joined
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && !data
                ? Array.from({ length: 8 }, (_, i) => (
                    <tr key={i} className="border-t border-line first:border-t-0">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Skeleton className="size-8 rounded-full" />
                          <Skeleton className="h-3.5 w-48" />
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <Skeleton className="h-5 w-12 rounded-full" />
                      </td>
                      <td className="px-5 py-3">
                        <Skeleton className="h-5 w-16 rounded-full" />
                      </td>
                      <td className="px-5 py-3">
                        <Skeleton className="ml-auto h-3.5 w-20" />
                      </td>
                    </tr>
                  ))
                : data?.items.map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => void navigate(`/users/${u.id}`)}
                      className={`cursor-pointer border-t border-line transition first:border-t-0 hover:bg-surface-2/60 ${loading ? 'opacity-60' : ''}`}
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar email={u.email} />
                          <Link
                            to={`/users/${u.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="truncate font-medium text-fg hover:underline"
                          >
                            {u.email ?? '(no email)'}
                          </Link>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={u.plan === 'pro' ? 'accent' : 'neutral'}>
                          {u.plan === 'pro' ? 'Pro' : 'Free'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3">
                        {u.disabled ? (
                          <Badge tone="danger" dot>
                            Disabled
                          </Badge>
                        ) : (
                          <Badge tone="success" dot>
                            Active
                          </Badge>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right text-fg-muted tabular-nums">
                        {new Date(u.createdAt).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {data?.items.length === 0 && (
          <EmptyState
            icon={<IconUsers size={22} />}
            title={search ? 'No users match' : 'No users yet'}
            description={search ? `Nothing found for “${search}”.` : undefined}
            action={
              search ? (
                <Button size="sm" onClick={() => go({ search: '', page: 1 })}>
                  Clear search
                </Button>
              ) : undefined
            }
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm text-fg-muted">
          <span className="tabular-nums" aria-live="polite">
            {data ? formatPageRange(page, LIMIT, data.total) : ' '}
          </span>
          <nav aria-label="Pagination" className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              icon={<IconChevronLeft size={14} />}
              disabled={page <= 1 || loading}
              onClick={() => go({ page: page - 1 })}
            >
              Previous
            </Button>
            <span className="px-1 tabular-nums">
              Page {page} of {pages}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={page >= pages || loading}
              onClick={() => go({ page: page + 1 })}
            >
              Next
              <IconChevronRight size={14} />
            </Button>
          </nav>
        </div>
      </Card>
    </div>
  );
}
