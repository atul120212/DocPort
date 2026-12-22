'use client';

import { useLocale } from 'next-intl';

export default function DirectoryError({ reset }: { reset: () => void }) {
  const hi = useLocale() === 'hi';
  return (
    <section className="mx-auto max-w-xl space-y-4 px-4 py-16 text-center">
      <h1 className="text-xl font-bold">{hi ? 'पेज लोड नहीं हो सका' : 'We couldn’t load this page'}</h1>
      <button onClick={reset} className="rounded-xl bg-emerald-700 px-5 py-3 text-white">
        {hi ? 'फिर से प्रयास करें' : 'Try again'}
      </button>
    </section>
  );
}
