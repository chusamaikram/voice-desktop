import { useCallback, useEffect, useState } from 'react';
import { ApiError } from './api';
import { errorMessage } from './format';

/**
 * Loads data whenever `load` changes (wrap it in useCallback with its inputs);
 * exposes reload for after edits.
 */
export function useApi<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    setLoading(true);
    load()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => setError(errorMessage(e instanceof ApiError ? e.code : 'error')))
      .finally(() => setLoading(false));
  }, [load]);

  useEffect(reload, [reload]);
  return { data, error, loading, reload };
}
