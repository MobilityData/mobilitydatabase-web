import { type ReactElement } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { type Locale, routing } from '../../../i18n/routing';
import { type Metadata } from 'next';
import GtfsFeatureTracker from './components/GtfsFeatureTracker';
import { fetchTrackerData } from './lib/fetchTrackerData';

export const dynamic = 'force-static';
// The spreadsheet is the source of truth; an hourly ISR pass is what makes a
// sheet edit show up without a deploy.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'GTFS Features Adoption Tracker | Mobility Database',
  description:
    'Track the adoption of GTFS features across major journey planners including Google, Transit, Motis, OpenTripPlanner, and more.',
  openGraph: {
    title: 'GTFS Features Adoption Tracker | Mobility Database',
    description:
      'Track the adoption of GTFS features across major journey planners including Google, Transit, Motis, OpenTripPlanner, and more.',
    url: 'https://mobilitydatabase.org/gtfs-feature-tracker',
    siteName: 'Mobility Database',
    type: 'website',
  },
};

export function generateStaticParams(): Array<{ locale: Locale }> {
  return routing.locales.map((locale) => ({ locale }));
}

interface PageProps {
  params: Promise<{ locale: string }>;
}

export default async function GtfsFeatureTrackerPage({
  params,
}: PageProps): Promise<ReactElement> {
  const { locale } = await params;
  setRequestLocale(locale);

  const { features, consumers, fields, recentAdoptions, updates } =
    await fetchTrackerData();

  return (
    <GtfsFeatureTracker
      features={features}
      consumers={consumers}
      fields={fields}
      recentAdoptions={recentAdoptions}
      updates={updates}
    />
  );
}
