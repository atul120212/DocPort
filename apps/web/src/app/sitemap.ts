import type { MetadataRoute } from 'next';
import { fetchSitemapData } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (process.env.NEXT_PUBLIC_DIRECTORY_MODE === 'preview') return [];
  const base = process.env.NEXT_PUBLIC_APP_URL || 'https://aligarhdoctorfinder.in';
  const data = await fetchSitemapData();
  const entries: MetadataRoute.Sitemap = [];

  for (const locale of ['en', 'hi']) {
    entries.push({ url: `${base}/${locale}`, changeFrequency: 'daily', priority: 1.0 });
    entries.push({ url: `${base}/${locale}/search`, changeFrequency: 'daily', priority: 0.9 });
    entries.push({ url: `${base}/${locale}/emergency`, changeFrequency: 'monthly', priority: 0.7 });

    for (const spec of data.specialties) {
      entries.push({
        url: `${base}/${locale}/aligarh/${spec.slug}`,
        changeFrequency: 'daily',
        priority: 0.85,
      });
      for (const area of data.areas) {
        entries.push({
          url: `${base}/${locale}/aligarh/${spec.slug}/${area.slug}`,
          changeFrequency: 'daily',
          priority: 0.8,
        });
      }
    }

    for (const doc of data.doctors) {
      entries.push({
        url: `${base}/${locale}/doctor/${doc.slug}`,
        changeFrequency: 'weekly',
        priority: 0.85,
      });
    }

    for (const cl of data.clinics) {
      entries.push({
        url: `${base}/${locale}/clinic/${cl.slug}`,
        changeFrequency: 'weekly',
        priority: 0.75,
      });
    }
  }

  return entries;
}
