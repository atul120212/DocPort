'use client';

import dynamic from 'next/dynamic';
import { useState, type ComponentProps } from 'react';
import { MapPin } from 'lucide-react';
import { useLocale } from 'next-intl';

export const DeferredMap = dynamic(() => import('./LeafletMap').then(m => m.LeafletMap), {
  ssr: false,
});

export function ClinicMap(props: ComponentProps<typeof DeferredMap>) {
  const [visible, setVisible] = useState(false);
  const locale = useLocale();
  if (visible) return <DeferredMap {...props} />;
  return (
    <button type="button" onClick={() => setVisible(true)}
      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-50 text-sm font-semibold text-emerald-800 hover:bg-emerald-100">
      <MapPin size={16} />
      {locale === 'hi' ? 'नक्शा देखें' : 'Show clinic map'}
    </button>
  );
}
