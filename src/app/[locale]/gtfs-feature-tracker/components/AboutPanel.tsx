'use client';

import { useState, type ReactElement } from 'react';
import Image from 'next/image';
import { Box, Button, Link as MuiLink, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import type { Consumer, UpdateEvent } from './types';
import { STATUS_LEGEND } from '../lib/status';
import { RECENT_ADOPTION_WINDOW_MONTHS } from '../lib/trackerSheet';
import {
  formatDate,
  getLevelIcon,
  getStatusText,
} from './GtfsFeatureTracker.helpers';
import ConsumerLogo from './ConsumerLogo';

export const CONTRIBUTE_URL = 'https://forms.gle/W3iJGgoaPDYLypZ38';
const UPDATES_SHOWN = 6;

interface AboutPanelProps {
  updates: UpdateEvent[];
  consumersById: ReadonlyMap<string, Consumer>;
  onShowFeature: (consumerId: string, featureName: string) => void;
}

const legendRowSx = {
  display: 'grid',
  gridTemplateColumns: { xs: '24px 1fr', sm: '24px 11rem 1fr' },
  columnGap: 1.5,
  alignItems: 'center',
} as const;

export default function AboutPanel({
  updates,
  consumersById,
  onShowFeature,
}: AboutPanelProps): ReactElement {
  return (
    <Box sx={{ maxWidth: 760, pt: 3 }}>
      <Typography variant='sectionTitle' component='h2'>
        About this tracker
      </Typography>
      <Typography sx={{ mt: 1 }}>
        This data is provided voluntarily by the GTFS consumers themselves.
      </Typography>
      <MuiLink
        href='https://gtfs.org'
        target='_blank'
        rel='noopener noreferrer'
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 1,
          mt: 1.5,
          fontWeight: 700,
        }}
      >
        <Image src='/assets/gtfs-logo.png' alt='' width={28} height={28} />
        GTFS reference on gtfs.org
      </MuiLink>

      <Typography
        variant='h6'
        component='h3'
        fontWeight={700}
        sx={{ mt: 4, mb: 1.5 }}
      >
        What the icons mean
      </Typography>
      <Box
        component='ul'
        sx={{
          listStyle: 'none',
          m: 0,
          p: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.25,
        }}
      >
        {STATUS_LEGEND.map((item) => (
          <Box component='li' key={item.level} sx={legendRowSx}>
            {getLevelIcon(item.level)}
            <Typography variant='body2' fontWeight={700}>
              {item.label}
            </Typography>
            <Typography
              variant='body2'
              color='text.secondary'
              sx={{ gridColumn: { xs: 2, sm: 'auto' } }}
            >
              {item.meaning}
            </Typography>
          </Box>
        ))}
        <Box component='li' sx={legendRowSx}>
          <AutoAwesomeIcon
            sx={{ fontSize: 18, color: 'success.main', justifySelf: 'center' }}
          />
          <Typography variant='body2' fontWeight={700}>
            Recently adopted
          </Typography>
          <Typography
            variant='body2'
            color='text.secondary'
            sx={{ gridColumn: { xs: 2, sm: 'auto' } }}
          >
            {`Support added in the last ${RECENT_ADOPTION_WINDOW_MONTHS} months`}
          </Typography>
        </Box>
      </Box>
      <Typography variant='body2' color='text.secondary' sx={{ mt: 1.5 }}>
        Click an icon to read the status. Where a consumer left notes, the
        &quot;i&quot; next to it opens them.
      </Typography>

      <Typography
        variant='h6'
        component='h3'
        fontWeight={700}
        sx={{ mt: 4, mb: 0.5 }}
      >
        Are you a GTFS consumer?
      </Typography>
      <Typography variant='body2' sx={{ mb: 1.5 }}>
        Tell us which GTFS features your app or planner uses.
      </Typography>
      <Button
        variant='contained'
        href={CONTRIBUTE_URL}
        target='_blank'
        rel='noopener noreferrer'
        endIcon={<AddIcon />}
      >
        Add a consumer
      </Button>

      {updates.length > 0 ? (
        <RecentUpdates
          updates={updates}
          consumersById={consumersById}
          onShowFeature={onShowFeature}
        />
      ) : null}
    </Box>
  );
}

function RecentUpdates({
  updates,
  consumersById,
  onShowFeature,
}: AboutPanelProps): ReactElement {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? updates : updates.slice(0, UPDATES_SHOWN);

  const months: Array<{ label: string; events: UpdateEvent[] }> = [];
  for (const event of shown) {
    const label = new Date(`${event.date}T00:00:00Z`).toLocaleDateString(
      'en-US',
      { month: 'long', year: 'numeric', timeZone: 'UTC' },
    );
    const last = months[months.length - 1];
    if (last?.label === label) last.events.push(event);
    else months.push({ label, events: [event] });
  }

  return (
    <Box
      component='section'
      aria-labelledby='recent-updates-title'
      sx={{ mt: 5 }}
    >
      <Typography
        id='recent-updates-title'
        variant='h6'
        component='h3'
        fontWeight={700}
      >
        Recent updates
      </Typography>
      {months.map((month) => (
        <Box key={month.label}>
          <Typography
            component='h4'
            sx={{
              fontFamily: 'monospace',
              fontSize: '0.68rem',
              fontWeight: 600,
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: 'text.secondary',
              mt: 2,
              mb: 0.5,
            }}
          >
            {month.label}
          </Typography>
          <Box component='ol' sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {month.events.map((event) => {
              const consumer = consumersById.get(event.consumerId);
              const name = consumer?.name ?? event.consumerId;
              return (
                <Box
                  component='li'
                  key={`${event.consumerId}|${event.date}`}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: '7rem 1fr' },
                    gap: { xs: 0.25, sm: 2 },
                    py: 1.25,
                    borderTop: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Typography
                    component='time'
                    dateTime={event.date}
                    variant='caption'
                    color='text.secondary'
                    sx={{ fontFamily: 'monospace', pt: 0.25 }}
                  >
                    {formatDate(event.date)}
                  </Typography>
                  <Box sx={{ minWidth: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      {consumer !== undefined ? (
                        <ConsumerLogo
                          name={name}
                          src={consumer.logoUrl}
                          size={20}
                        />
                      ) : null}
                      <Typography variant='body2'>
                        <Box component='span' sx={{ fontWeight: 700 }}>
                          {name}
                        </Box>
                        {' updated its data'}
                      </Typography>
                    </Box>
                    {event.changes.length > 0 ? (
                      <Box
                        component='ul'
                        sx={{
                          listStyle: 'none',
                          m: 0,
                          mt: 0.5,
                          p: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 0.25,
                        }}
                      >
                        {event.changes.map((change) => {
                          const link = (
                            <MuiLink
                              component='button'
                              type='button'
                              onClick={() => {
                                onShowFeature(
                                  event.consumerId,
                                  change.featureName,
                                );
                              }}
                              sx={{
                                fontWeight: 700,
                                fontSize: 'inherit',
                                verticalAlign: 'baseline',
                              }}
                            >
                              {change.featureName}
                            </MuiLink>
                          );
                          return (
                            <Typography
                              component='li'
                              variant='body2'
                              color='text.secondary'
                              key={change.featureName}
                            >
                              {change.adopted ? (
                                <>
                                  <Box
                                    component='span'
                                    sx={{
                                      color: 'success.main',
                                      fontWeight: 700,
                                    }}
                                  >
                                    Now supports
                                  </Box>{' '}
                                  {link}
                                  {` · ${getStatusText(change.to)}`}
                                </>
                              ) : (
                                <>
                                  {link}
                                  {`: ${getStatusText(change.from)} → ${getStatusText(change.to)}`}
                                </>
                              )}
                            </Typography>
                          );
                        })}
                      </Box>
                    ) : null}
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>
      ))}
      {updates.length > UPDATES_SHOWN ? (
        <Button
          size='small'
          variant='outlined'
          sx={{ mt: 1.5 }}
          onClick={() => {
            setShowAll((value) => !value);
          }}
        >
          {showAll ? 'Show less' : `Show all ${updates.length} updates`}
        </Button>
      ) : null}
    </Box>
  );
}
