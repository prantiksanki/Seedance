"use client";
import { useCallback, useEffect, useState } from "react";

export class ApiError extends Error {
  constructor(message: string, public status: number, public hint?: string) {
    super(message);
  }
}

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { ...(init?.json !== undefined ? { "Content-Type": "application/json" } : {}), ...init?.headers },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined") window.location.href = "/login";
    throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, data.hint);
  }
  return data as T;
}

/**
 * Fetch + optional polling. `pollMs` may be a function of the latest data so polling stops when work is done.
 * A function passed here must have a stable identity (define it at module level).
 */
export function useApi<T>(url: string | null, pollMs?: number | ((d: T | null) => number | null)) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [tick, setTick] = useState(0);

  const reload = useCallback(async () => {
    if (!url) return;
    try {
      setData(await api<T>(url));
      setError(null);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setLoading(false);
      setTick((t) => t + 1);
    }
  }, [url]);

  useEffect(() => {
    // Initial fetch on mount / url change; state updates happen after the awaited request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  // Schedule the next poll after every completed fetch, based on the latest data.
  useEffect(() => {
    if (!url || tick === 0) return;
    const next = typeof pollMs === "function" ? pollMs(data) : pollMs;
    if (!next) return;
    const t = setTimeout(() => void reload(), next);
    return () => clearTimeout(t);
  }, [tick, url, pollMs, data, reload]);

  return { data, error, loading, reload };
}
