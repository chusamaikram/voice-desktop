import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';
import { errorMessage } from './format';

/**
 * Loads data whenever `load` changes (wrap it in useCallback with its inputs);
 * exposes reload for after edits and setData for applying a server response
 * directly. Responses that arrive after a newer request started are dropped.
 */
export function useApi<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const reload = useCallback(() => {
    const mine = ++seq.current;
    setLoading(true);
    load()
      .then((d) => {
        if (mine !== seq.current) return;
        setData(d);
        setError(null);
        setErrorCode(null);
      })
      .catch((e: unknown) => {
        if (mine !== seq.current) return;
        const code = e instanceof ApiError ? e.code : 'error';
        setError(errorMessage(code));
        setErrorCode(code);
      })
      .finally(() => {
        if (mine === seq.current) setLoading(false);
      });
  }, [load]);

  useEffect(reload, [reload]);
  return { data, error, errorCode, loading, reload, setData };
}
