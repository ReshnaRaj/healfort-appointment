import { NextResponse, type NextRequest } from 'next/server';

/**
 * UX-level gate only: redirects anonymous visitors away from /admin/** pages.
 * Real authorisation is always enforced by the NestJS backend on every API call.
 */
const PUBLIC_ADMIN = ['/admin/login', '/admin/forgot-password', '/admin/reset-password'];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_ADMIN.some((p) => pathname.startsWith(p))) return NextResponse.next();
  // access_token may be expired while refresh_token is still valid – the client refreshes silently.
  const hasSession = req.cookies.has('access_token') || req.cookies.has('refresh_token');
  if (!hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = '/admin/login';
    url.search = `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/admin/:path*'] };
