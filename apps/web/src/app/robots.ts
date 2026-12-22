import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  if (process.env.NEXT_PUBLIC_DIRECTORY_MODE === 'preview') {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  const base = process.env.NEXT_PUBLIC_APP_URL || 'https://aligarhdoctorfinder.in';
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/en/', '/hi/'],
        disallow: ['en', 'hi'].flatMap(locale =>
          ['admin', 'book/', 'bookings', 'doctor-portal', 'clinic-portal'].map(path => `/${locale}/${path}`)),
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
