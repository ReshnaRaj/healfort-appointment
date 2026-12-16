import { useEffect, useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, renderHook, waitFor, render, screen } from '@testing-library/react';
import { ColumnLabelsProvider, useColumnLabels, useTableLabels, cleanLabel } from '@/lib/columns/column-labels';
import { ActionsHead } from '@/components/admin/table-actions';
import { Table, TableHeader, TableRow } from '@/components/ui/table';

const COLS = [{ key: 'name', label: 'Name' }, { key: 'actions', label: 'Actions' }];
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 });

function mockFetch(initial: Record<string, Record<string, string>> | 'fail' = {}) {
  const calls: { method: string; url: string; body?: unknown; clinic?: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method === 'GET') return initial === 'fail' ? new Response('{}', { status: 500 }) : ok(initial);
    if (method === 'PUT') { const b = JSON.parse(String(init!.body)).labels as Record<string, string | null>; return ok({ tableKey: 'people', labels: Object.fromEntries(Object.entries(b).filter(([, v]) => v)), saved: 1, reset: 0 }); }
    return ok({ tableKey: 'people', labels: {}, removed: 1 });
  }));
  return calls;
}
const wrap = (scope = 'c1') => ({ children }: { children: React.ReactNode }) => <ColumnLabelsProvider scopeKey={scope}>{children}</ColumnLabelsProvider>;
const useBoth = () => ({ L: useTableLabels('people', 'People', COLS), ctx: useColumnLabels()! });

describe('column labels', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses built-in names without a provider', () => {
    const { result } = renderHook(() => useTableLabels('people', 'People', COLS));
    expect(result.current('name')).toBe('Name');
    expect(result.current('unknown')).toBe('unknown');
  });

  it('shows saved custom names and falls back to defaults for the rest', async () => {
    mockFetch({ people: { name: 'Full name' } });
    const { result } = renderHook(useBoth, { wrapper: wrap() });
    await waitFor(() => expect(result.current.L('name')).toBe('Full name'));
    expect(result.current.L('actions')).toBe('Actions');
  });

  it('keeps defaults when loading fails', async () => {
    mockFetch('fail');
    const { result } = renderHook(useBoth, { wrapper: wrap() });
    await waitFor(() => expect(result.current.ctx.loaded).toBe(true));
    expect(result.current.L('name')).toBe('Name');
  });

  it('registers the table for the dialog and unregisters on unmount', async () => {
    mockFetch();
    const Reg = () => { useTableLabels('people', 'People', COLS); return null; };
    const view = render(<ColumnLabelsProvider scopeKey="c1"><Reg /><Probe /></ColumnLabelsProvider>);
    await waitFor(() => expect(screen.getByTestId('tables').textContent).toBe('people'));
    view.rerender(<ColumnLabelsProvider scopeKey="c1"><Probe /></ColumnLabelsProvider>);
    await waitFor(() => expect(screen.getByTestId('tables').textContent).toBe(''));
  });

  it('save sends a PUT with cleaned labels (blank resets) and updates headers immediately', async () => {
    const calls = mockFetch();
    const { result } = renderHook(useBoth, { wrapper: wrap() });
    await waitFor(() => expect(result.current.ctx.loaded).toBe(true));
    await act(async () => { await result.current.ctx.save('people', { name: '  Patient   name ', actions: '   ' }); });
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toContain('/admin/table-columns/people');
    expect(put.body).toEqual({ labels: { name: 'Patient name', actions: null } });
    expect(result.current.L('name')).toBe('Patient name');
    expect(result.current.L('actions')).toBe('Actions');
  });

  it('resetTable sends DELETE and restores defaults', async () => {
    const calls = mockFetch({ people: { name: 'Full name' } });
    const { result } = renderHook(useBoth, { wrapper: wrap() });
    await waitFor(() => expect(result.current.L('name')).toBe('Full name'));
    await act(async () => { await result.current.ctx.resetTable('people'); });
    expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/admin/table-columns/people'))).toBe(true);
    expect(result.current.L('name')).toBe('Name');
  });

  it('reloads the names when the clinic changes', async () => {
    const calls = mockFetch({ people: { name: 'Full name' } });
    const { result } = renderHook(useBoth, { wrapper: ({ children }: { children: React.ReactNode }) => <Scope>{children}</Scope> });
    await waitFor(() => expect(result.current.L('name')).toBe('Full name'));
    const before = calls.filter((c) => c.method === 'GET').length;
    act(() => document.dispatchEvent(new CustomEvent('test:scope', { detail: 'c2' })));
    await waitFor(() => expect(calls.filter((c) => c.method === 'GET').length).toBe(before + 1));
  });

  it('ActionsHead shows a custom label and defaults to "Actions"', () => {
    render(<Table><TableHeader><TableRow><ActionsHead /><ActionsHead label="Manage" /></TableRow></TableHeader></Table>);
    expect(screen.getByText('Actions')).toBeTruthy();
    expect(screen.getByText('Manage')).toBeTruthy();
  });

  it('cleanLabel collapses whitespace', () => { expect(cleanLabel('  a \n b ')).toBe('a b'); });
});

function Probe() { const c = useColumnLabels()!; return <span data-testid="tables">{Object.keys(c.tables).join(',')}</span>; }
function Scope({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState('c1');
  useEffect(() => { const h = (e: Event) => setS((e as CustomEvent).detail); document.addEventListener('test:scope', h); return () => document.removeEventListener('test:scope', h); }, []);
  return <ColumnLabelsProvider scopeKey={s}>{children}</ColumnLabelsProvider>;
}
