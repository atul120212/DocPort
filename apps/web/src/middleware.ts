import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  matcher: ['/', '/(hi|en)/:path*', '/((?!_next|_vercel|api|manifest.webmanifest|sitemap.xml|robots.txt|sw.js|icons|.*\\..*).*)'],
};
