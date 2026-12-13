import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ErrorNote } from '../components/Layout';
import { adminApi } from '../lib/api';
import { useApi } from '../lib/useApi';

const LIMIT = 25;

export function Users() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const search = params.get('search') ?? '';
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);

  const { data, error, loading } = useApi(
    useCallback(() => adminApi.users({ page, limit: LIMIT, search }), [page, search]),
  );
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  const go = (next: { page?: number; search?: string }) => {
    const p = new URLSearchParams();
    const s = next.search ?? search;
    if (s) p.set('search', s);
    if ((next.page ?? 1) > 1) p.set('page', String(next.page));
    setParams(p);
  };

  return (
    <div className="grid gap-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          go({ search: draft.trim().slice(0, 100), page: 1 });
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Search by email"
          maxLength={100}
          className="flex-1 rounded-lg bg-white/[0.06] px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-lg bg-white/10 px-4 text-sm hover:bg-white/15">
          Search
        </button>
      </form>

      {error && <ErrorNote text={error} />}

      <div className="overflow-hidden rounded-2xl bg-white/[0.03]">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-white/50">
            <tr>
              <th className="px-4 py-2 font-normal">Email</th>
              <th className="px-4 py-2 font-normal">Plan</th>
              <th className="px-4 py-2 font-normal">Status</th>
              <th className="px-4 py-2 font-normal">Joined</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((u) => (
              <tr key={u.id} className="border-t border-white/5 hover:bg-white/[0.03]">
                <td className="px-4 py-2">
                  <Link to={`/users/${u.id}`} className="hover:underline">
                    {u.email ?? '(no email)'}
                  </Link>
                </td>
                <td className="px-4 py-2 capitalize">{u.plan}</td>
                <td className="px-4 py-2">
                  {u.disabled ? (
                    <span className="text-red-300">● Disabled</span>
                  ) : (
                    <span className="text-white/70">● Active</span>
                  )}
                </td>
                <td className="px-4 py-2 text-white/60">
                  {new Date(u.createdAt).toLocaleDateString('en-US')}
                </td>
              </tr>
            ))}
            {data?.items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-white/40">
                  No users found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-white/60">
        <span>
          {data ? `${data.total.toLocaleString('en-US')} users` : loading ? 'Loading…' : ''}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => go({ page: page - 1 })}
            className="rounded-lg bg-white/10 px-3 py-1 disabled:opacity-30"
          >
            Previous
          </button>
          <span className="tabular-nums">
            {page} / {pages}
          </span>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => go({ page: page + 1 })}
            className="rounded-lg bg-white/10 px-3 py-1 disabled:opacity-30"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
