import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';

const req = (path: string, cookie?: string) => new NextRequest(`http://localhost:9002${path}`, { headers: cookie ? { cookie } : {} });

describe('admin middleware', () => {
  it('redirects anonymous users to login with next=', () => {
    const res = middleware(req('/admin/patients?page=2'));
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get('location')!);
    expect(loc.pathname).toBe('/admin/login');
    expect(loc.searchParams.get('next')).toBe('/admin/patients?page=2');
  });
  it('allows public auth pages', () => {
    for (const p of ['/admin/login', '/admin/forgot-password', '/admin/reset-password']) expect(middleware(req(p)).headers.get('location')).toBeNull();
  });
  it('lets through with access or refresh cookie', () => {
    expect(middleware(req('/admin/dashboard', 'access_token=x')).headers.get('location')).toBeNull();
    expect(middleware(req('/admin/dashboard', 'refresh_token=x')).headers.get('location')).toBeNull();
  });
});
