'use client';

import * as React from 'react';
import { Box } from '@mui/material';
import { mount, type Viewer } from 'gtfs-garage-web';
import { mapPart } from 'gtfs-garage-web/map';
import { ParquetSource } from 'gtfs-garage-web/parquet';
import 'gtfs-garage-web/style.css';
import 'maplibre-gl/dist/maplibre-gl.css';

interface GarageViewerProps {
  /** Folder holding the dataset's `manifest.json` and `{table}.parquet` files. */
  baseUrl: string;
  name: string;
}

/**
 * The GTFS Garage viewer over a converted dataset, read in the browser with
 * DuckDB-WASM. Client-only: it needs a worker and the DOM.
 */
export default function GarageViewer({
  baseUrl,
  name,
}: GarageViewerProps): React.ReactElement {
  const container = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const host = container.current;
    if (host == null) {
      return;
    }
    // `mount` is async and clears its root on destroy. The package's React
    // wrapper shares one root between runs, so under StrictMode the discarded
    // first run wipes the second one's markup. Each run gets its own element
    // and its own source instead; `destroy` does not close the source.
    const root = document.createElement('div');
    root.style.height = '100%';
    host.appendChild(root);
    const source = new ParquetSource({ baseUrl, name });
    let viewer: Viewer | undefined;
    let cancelled = false;

    mount(root, { source, map: mapPart }).then(
      (mounted) => {
        if (cancelled) {
          mounted.destroy();
        } else {
          viewer = mounted;
        }
      },
      (error: unknown) => {
        console.error('GTFS Garage failed to mount:', error);
      },
    );

    return () => {
      cancelled = true;
      viewer?.destroy();
      root.remove();
      void source.close();
    };
  }, [baseUrl, name]);

  return (
    <Box
      ref={container}
      sx={{
        height: { xs: '70vh', md: '75vh' },
        borderRadius: 1,
        overflow: 'hidden',
        border: 1,
        borderColor: 'divider',
      }}
    />
  );
}
