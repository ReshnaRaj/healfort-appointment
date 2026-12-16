'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type ApiResult } from '@/lib/api/client';

type Query = Record<string, string | number | boolean | undefined | null>;

/** GET helper with loading/error state, abort-on-change and manual reload. Pass `null` path to skip. */
export function useApi<T>(path: string | null, query?: Query) {
  const [state, setState] = useState<{ data?: T; meta?: ApiResult<T>['meta']; loading: boolean; error?: string }>({ loading: !!path });
  const key = JSON.stringify([path, query]);
  const [tick, setTick] = useState(0);
  const first = useRef(true);

  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: undefined }));
    api.get<T>(path, query, ctrl.signal)
      .then((r) => setState({ data: r.data, meta: r.meta, loading: false }))
      .catch((e) => { if (ctrl.signal.aborted) return; setState((s) => ({ ...s, loading: false, error: e instanceof ApiError ? e.message : 'Unable to load data' })); });
    first.current = false;
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
