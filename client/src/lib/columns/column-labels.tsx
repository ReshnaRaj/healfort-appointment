'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api/client';

/**
 * Customisable table column names.
 *
 * Each table calls `useTableLabels(tableKey, title, columns)` with its built-in column names. The returned `L(key)` gives the
 * clinic's custom name for that column, or the built-in one. Names are stored per clinic on the server, so every user of a clinic
 * (and every page that shows the same table) sees the same headers, and they survive a refresh.
 *
 * It never gets in the way: with no provider (tests, public pages) or while/if the labels fail to load, the built-in names are used.
 */

export interface ColumnDef { key: string; label: string }
export type TableLabels = Record<string, string>;
type AllLabels = Record<string, TableLabels>;
export interface RegisteredTable { title: string; columns: ColumnDef[] }

/** Mirrors the server's limit (table-columns.dto.ts). */
export const MAX_LABEL_LENGTH = 40;

/** Same normalisation the server applies, so what the user sees in the form is what gets stored. */
export const cleanLabel = (v: string) => v.replace(/\s+/g, ' ').trim();

interface Ctx {
  labels: AllLabels;
  loaded: boolean;
  tables: Record<string, RegisteredTable>;
  register: (tableKey: string, table: RegisteredTable) => () => void;
  /** `null` (or an empty string) resets that column to its built-in name. Resolves with the table's resulting overrides. */
  save: (tableKey: string, changes: Record<string, string | null>) => Promise<TableLabels>;
  resetTable: (tableKey: string) => Promise<void>;
}

const ColumnLabelsContext = createContext<Ctx | null>(null);

export function ColumnLabelsProvider({ scopeKey, children }: { scopeKey?: string | null; children: React.ReactNode }) {
  const [labels, setLabels] = useState<AllLabels>({});
  const [loaded, setLoaded] = useState(false);
  const [tables, setTables] = useState<Record<string, RegisteredTable>>({});

  // Reload when the clinic in use changes: every clinic has its own names.
  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setLabels({});
    api.get<AllLabels>('/admin/table-columns')
      .then((r) => { if (!cancelled) setLabels(r.data ?? {}); })
      .catch(() => { /* built-in names are used */ })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [scopeKey]);

  const register = useCallback((tableKey: string, table: RegisteredTable) => {
    setTables((t) => ({ ...t, [tableKey]: table }));
    return () => setTables((t) => {
      if (t[tableKey] !== table) return t; // a newer registration replaced this one
      const { [tableKey]: _gone, ...rest } = t;
      return rest;
    });
  }, []);

  const save = useCallback(async (tableKey: string, changes: Record<string, string | null>) => {
    const body: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(changes)) { const c = v == null ? '' : cleanLabel(v); body[k] = c === '' ? null : c; }
    const r = await api.put<{ labels: TableLabels }>(`/admin/table-columns/${encodeURIComponent(tableKey)}`, { labels: body });
    const next = r.data?.labels ?? {};
    setLabels((l) => ({ ...l, [tableKey]: next }));
    return next;
  }, []);

  const resetTable = useCallback(async (tableKey: string) => {
    await api.delete(`/admin/table-columns/${encodeURIComponent(tableKey)}`);
    setLabels((l) => { const { [tableKey]: _gone, ...rest } = l; return rest; });
  }, []);

  const value = useMemo<Ctx>(() => ({ labels, loaded, tables, register, save, resetTable }), [labels, loaded, tables, register, save, resetTable]);
  return <ColumnLabelsContext.Provider value={value}>{children}</ColumnLabelsContext.Provider>;
}

export const useColumnLabels = () => useContext(ColumnLabelsContext);

/**
 * Registers a table (so it appears in the "Customize column names" dialog) and returns `L(columnKey)` for its headers.
 * Call it where the table's data lives, before any early return, so the table is registered even while it is loading or empty.
 */
export function useTableLabels(tableKey: string, title: string, columns: ColumnDef[]) {
  const ctx = useContext(ColumnLabelsContext);
  const register = ctx?.register;
  const defs = useRef(columns);
  defs.current = columns;
  const sig = JSON.stringify(columns);

  useEffect(() => {
    if (!register) return;
    return register(tableKey, { title, columns: defs.current });
    // `sig` stands in for the column list so a new array with the same names does not re-register.
  }, [register, tableKey, title, sig]);

  const overrides = ctx?.labels[tableKey];
  return useCallback((key: string) => {
    const custom = overrides?.[key];
    if (custom) return custom;
    return defs.current.find((c) => c.key === key)?.label ?? key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overrides, sig]);
}
