import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ColumnLabelsProvider, useTableLabels } from '@/lib/columns/column-labels';
import { ColumnLabelsButton } from '@/components/admin/column-labels-dialog';

let perms: string[] = ['settings:write'];
vi.mock('@/lib/auth/auth-context', () => ({ useAuth: () => ({ can: (...p: string[]) => p.every((x) => perms.includes(x)) }) }));

const COLS = [{ key: 'name', label: 'Name' }, { key: 'actions', label: 'Actions' }];
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 });

function Page() {
  const L = useTableLabels('people', 'People', COLS);
  return <><ColumnLabelsButton /><span data-testid="head">{L('name')}</span></>;
}
const mount = () => render(<ColumnLabelsProvider scopeKey="c1"><Page /></ColumnLabelsProvider>);

describe('Customize column names dialog', () => {
  afterEach(() => { vi.unstubAllGlobals(); perms = ['settings:write']; });

  it('is hidden for users without settings:write', async () => {
    perms = [];
    vi.stubGlobal('fetch', vi.fn(async () => ok({})));
    mount();
    await waitFor(() => expect(screen.getByTestId('head').textContent).toBe('Name'));
    expect(screen.queryByLabelText('Customize column names')).toBeNull();
  });

  it('renames a column, saves it and updates the header', async () => {
    const puts: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => {
      if (init?.method === 'PUT') { const b = JSON.parse(String(init.body)); puts.push(b); return ok({ tableKey: 'people', labels: b.labels, saved: 1, reset: 0 }); }
      return ok({});
    }));
    mount();
    fireEvent.click(await screen.findByLabelText('Customize column names'));
    const input = await screen.findByLabelText('Name for Name');
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true); // nothing changed yet
    fireEvent.change(input, { target: { value: 'Patient name' } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByTestId('head').textContent).toBe('Patient name'));
    expect(puts).toEqual([{ labels: { name: 'Patient name' } }]);
  });

  it('typing the default name is not saved as an override', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok({})));
    mount();
    fireEvent.click(await screen.findByLabelText('Customize column names'));
    fireEvent.change(await screen.findByLabelText('Name for Name'), { target: { value: 'Name' } });
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
