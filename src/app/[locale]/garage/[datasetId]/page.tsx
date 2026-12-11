import { type ReactElement } from 'react';
import GarageDatasetPage from '../GarageDatasetPage';

interface PageProps {
  params: Promise<{ datasetId: string }>;
}

export default async function GarageDatasetRoute({
  params,
}: PageProps): Promise<ReactElement> {
  const { datasetId } = await params;
  return <GarageDatasetPage datasetId={datasetId} />;
}
