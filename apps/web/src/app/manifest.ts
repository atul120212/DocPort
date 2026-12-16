import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Aligarh Doctor Finder',
    short_name: 'AligarhDoctors',
    description: 'Find verified doctors in Aligarh and book clinic appointments online.',
    start_url: '/en',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#059669',
    icons: [
      {
        src: '/icons/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
