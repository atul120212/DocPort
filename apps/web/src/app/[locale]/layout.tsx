import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Footer } from '@/components/Footer';
import { Navbar } from '@/components/Navbar';
import { PwaRegister } from '@/components/PwaRegister';
import { routing } from '@/i18n/routing';
import '../globals.css';

export const metadata: Metadata = {
  title: 'Aligarh Doctor Finder | Verified Doctors & Online Appointments',
  description:
    'Search verified doctors across Ramghat Road, Civil Lines, Center Point & AMU Medical Road in Aligarh. Compare fees, timings & book in 60 seconds.',
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as 'en' | 'hi')) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body className="min-h-screen flex flex-col font-sans">
        <NextIntlClientProvider messages={messages}>
          <PwaRegister />
          <Navbar />
          {process.env.NEXT_PUBLIC_DIRECTORY_MODE === 'preview' && (
            <p className="bg-amber-50 p-2 text-center text-sm text-amber-950">
              {locale === 'hi' ? 'नमूना सूची • लाइव बुकिंग उपलब्ध नहीं है।' : 'Sample directory · Live booking unavailable'}
            </p>
          )}
          <main className="flex-1">{children}</main>
          <Footer locale={locale as 'en' | 'hi'} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
