import { NextResponse } from 'next/server';

export async function middleware() {
  // Route protection is enforced by RoleGuard in portal layouts so login works
  // seamlessly inside cross-site preview iframes where browsers restrict cookies.
  return NextResponse.next();
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/operator/:path*',
    '/juri/:path*',
  ],
};
