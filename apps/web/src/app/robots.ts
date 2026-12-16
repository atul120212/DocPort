import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_APP_URL || 'https://aligarhdoctorfinder.in';
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/en/', '/hi/'],
        disallow: ['/en/admin', '/hi/admin', '/en/doctor-portal', '/en/clinic-portal'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
