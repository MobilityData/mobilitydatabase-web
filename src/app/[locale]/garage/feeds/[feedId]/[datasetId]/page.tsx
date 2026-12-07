import { type ReactElement } from 'react';
import GarageCatalogBrowser from '../../../GarageCatalogBrowser';

interface PageProps {
  params: Promise<{ feedId: string; datasetId: string }>;
}

export default async function GarageCatalogBrowsePage({
  params,
}: PageProps): Promise<ReactElement> {
  const { feedId, datasetId } = await params;
  return <GarageCatalogBrowser feedId={feedId} datasetId={datasetId} />;
}
