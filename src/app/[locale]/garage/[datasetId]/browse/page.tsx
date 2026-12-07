import { type ReactElement } from 'react';
import GarageDatasetBrowser from '../../GarageDatasetBrowser';

interface PageProps {
  params: Promise<{ datasetId: string }>;
}

export default async function GarageDatasetBrowsePage({
  params,
}: PageProps): Promise<ReactElement> {
  const { datasetId } = await params;
  return <GarageDatasetBrowser datasetId={datasetId} />;
}
