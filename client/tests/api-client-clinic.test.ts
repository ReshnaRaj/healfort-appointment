import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, clinicHeaders, downloadFile, getActiveClinicId, setActiveClinicId } from '@/lib/api/client';

const ID = 'cm9abcdefghijklmnopqrstuv';
const ok = () => new Response(JSON.stringify({ success: true, data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
const headersOf = (fetchMock: ReturnType<typeof vi.fn>, call = 0) => (fetchMock.mock.calls[call][1].headers ?? {}) as Record<string, string>;

describe('X-Clinic-Id on API requests', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetchMock = vi.fn().mockImplementation(async () => ok()); vi.stubGlobal('fetch', fetchMock); setActiveClinicId(null); });
  afterEach(() => { setActiveClinicId(null); vi.unstubAllGlobals(); });

  it('sends nothing when no clinic is selected', async () => {
    await api.get('/admin/patients');
    expect(headersOf(fetchMock)['X-Clinic-Id']).toBeUndefined();
  });

  it('sends the selected clinic on GET, POST, PATCH, PUT and DELETE', async () => {
    setActiveClinicId(ID);
    await api.get('/admin/patients'); await api.post('/admin/patients', { a: 1 }); await api.patch('/admin/patients/1', {}); await api.put('/admin/patients/1', {}); await api.delete('/admin/patients/1');
    for (let i = 0; i < 5; i++) expect(headersOf(fetchMock, i)['X-Clinic-Id']).toBe(ID);
    expect(headersOf(fetchMock, 1)['Content-Type']).toBe('application/json'); // body header is kept alongside
  });

  it('stops sending it as soon as the clinic is cleared', async () => {
    setActiveClinicId(ID); await api.get('/admin/doctors');
    setActiveClinicId(null); await api.get('/admin/doctors');
    expect(headersOf(fetchMock, 0)['X-Clinic-Id']).toBe(ID);
    expect(headersOf(fetchMock, 1)['X-Clinic-Id']).toBeUndefined();
  });

  it('never attaches it to auth or clinic-management calls', async () => {
    setActiveClinicId(ID);
    await api.get('/auth/me'); await api.post('/auth/login', {}); await api.get('/admin/clinics'); await api.get(`/admin/clinics/${ID}`); await api.post('/admin/clinics', {}); await api.patch(`/admin/clinics/${ID}`, {});
    for (let i = 0; i < 6; i++) expect(headersOf(fetchMock, i)['X-Clinic-Id']).toBeUndefined();
  });

  it('is also sent on file downloads and for the stream player', async () => {
    setActiveClinicId(ID);
    fetchMock.mockImplementationOnce(async () => new Response('a,b', { status: 200 }));
    URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn();
    await downloadFile('/admin/reports/x/export', {}, 'x.csv');
    expect(headersOf(fetchMock)['X-Clinic-Id']).toBe(ID);
    expect(clinicHeaders()).toEqual({ 'X-Clinic-Id': ID });
    expect(getActiveClinicId()).toBe(ID);
  });
});
