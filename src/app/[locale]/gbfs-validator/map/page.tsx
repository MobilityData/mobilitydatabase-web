import { type ReactElement, Suspense } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { type Metadata } from 'next';
import { type Locale, routing } from '../../../../i18n/routing';
import ExpandedMapView from '../../../screens/GbfsValidator/ExpandedMapView';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'GBFS Validator map | Mobility Database',
  description:
    'Explore a GBFS feed and its validation errors on a full-page map.',
};

export function generateStaticParams(): Array<{ locale: Locale }> {
  return routing.locales.map((locale) => ({ locale }));
}

interface PageProps {
  params: Promise<{ locale: string }>;
}

export default async function GbfsValidatorMapPage({
  params,
}: PageProps): Promise<ReactElement> {
  const { locale } = await params;
  setRequestLocale(locale);
  // The view reads the feed URL from the query string.
  return (
    <Suspense fallback={null}>
      <ExpandedMapView />
    </Suspense>
  );
}
