import { useCallback, useEffect, useState } from 'react';
import { httpBase } from '../lib/auth';

/**
 * GETs a Voice API path with the user's token. Reloads when `refreshKey`
 * changes (after each dictation) and when the window regains focus, so admin
 * changes and usage show up without restarting.
 */
export function useRemote<T>(
  serverUrl: string,
  path: string,
  token: string | null,
  refreshKey = 0,
) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!token) return;
    const ctrl = new AbortController();
    fetch(`${httpBase(serverUrl)}${path}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: ctrl.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<T>;
      })
      .then((d) => {
        setData(d);
        setFailed(false);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true); // offline: dictation still works
      });
    return () => ctrl.abort();
  }, [serverUrl, path, token, refreshKey, tick]);

  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  return { data, failed, reload };
}
