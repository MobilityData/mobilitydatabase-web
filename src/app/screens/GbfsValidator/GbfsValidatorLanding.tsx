'use client';

import { OpenInNew } from '@mui/icons-material';
import { Box, Link, Typography } from '@mui/material';
import { GBFS_CYAN, GbfsValidateForm, riseSx } from './GbfsValidateForm';

/**
 * Landing state of the GBFS validator: one prominent URL field, with the
 * auth options and resources receding below it.
 */
export default function GbfsValidatorLanding(): React.ReactElement {
  return (
    <Box sx={{ px: 2 }}>
      <Box
        sx={{
          maxWidth: 890,
          mx: 'auto',
          pt: { xs: 6, md: 12 },
          pb: { xs: 8, md: 12 },
          textAlign: 'center',
        }}
      >
        <Box
          component='img'
          src='/assets/gbfs.svg'
          alt='gbfs logo'
          sx={{ height: 64, mb: 3, ...riseSx() }}
        />
        <Typography
          component='h1'
          sx={{
            fontSize: { xs: 36, md: 48 },
            fontWeight: 800,
            letterSpacing: '-0.02em',
            lineHeight: 1.1,
            mb: 1.5,
            ...riseSx(40),
          }}
        >
          <Box
            component='span'
            sx={{
              backgroundImage: `linear-gradient(transparent 76%, ${GBFS_CYAN} 76%, ${GBFS_CYAN} 92%, transparent 92%)`,
              px: 0.5,
            }}
          >
            GBFS Validator
          </Box>
        </Typography>
        <Typography
          sx={{ color: 'text.secondary', fontSize: 18, mb: 5, ...riseSx(80) }}
        >
          Validate and visualize GBFS feeds against the official GBFS
          specification
        </Typography>

        <GbfsValidateForm />
      </Box>

      <Box
        sx={(theme) => ({
          maxWidth: 1040,
          mx: 'auto',
          pb: 10,
          pt: 6,
          borderTop: `1px solid ${theme.vars.palette.divider}`,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1.3fr 1fr' },
          gap: { xs: 5, md: 8 },
        })}
      >
        <Box>
          <Typography sx={{ fontWeight: 700, mb: 1 }}>
            Validate and Explore GBFS Feeds
          </Typography>
          <Typography sx={{ color: 'text.secondary', fontSize: 15, mb: 2 }}>
            GBFS Validator & Visualizer lets you instantly check GBFS feeds
            against the official specification — and see the results on an
            interactive map. For more information about GBFS or the official
            specification, please visit
          </Typography>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <QuietLink
              label='GBFS Schema Repository'
              href='https://github.com/MobilityData/gbfs-json-schema'
            />
            <QuietLink label='GBFS.org' href='https://gbfs.org' />
          </Box>
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 700, mb: 1 }}>Contribute</Typography>
          <Typography sx={{ color: 'text.secondary', fontSize: 15, mb: 2 }}>
            The GBFS Validator & Visualizer is an open-source tool. We welcome
            contributions from the community — whether through feature
            improvements, testing, or documentation. Special thanks to{' '}
            <Link href='https://entur.no/' target='_blank' rel='noreferrer'>
              Entur
            </Link>{' '}
            for their outstanding work on the validation engine
          </Typography>
          <QuietLink
            label='Explore on Github'
            href='https://github.com/MobilityData/gbfs-validator-java'
          />
        </Box>
      </Box>
    </Box>
  );
}

function QuietLink({
  label,
  href,
}: {
  label: string;
  href: string;
}): React.ReactElement {
  return (
    <Link
      href={href}
      target='_blank'
      rel='noreferrer'
      underline='hover'
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        fontWeight: 600,
        fontSize: 15,
      }}
    >
      {label}
      <OpenInNew sx={{ fontSize: 15 }} />
    </Link>
  );
}
