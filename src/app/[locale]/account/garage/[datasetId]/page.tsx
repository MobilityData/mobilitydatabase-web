import { type ReactElement } from 'react';
import GarageDatasetDetail from '../GarageDatasetDetail';

interface PageProps {
  params: Promise<{ datasetId: string }>;
}

export default async function GarageDatasetPage({
  params,
}: PageProps): Promise<ReactElement> {
  const { datasetId } = await params;
  return <GarageDatasetDetail datasetId={datasetId} />;
}
