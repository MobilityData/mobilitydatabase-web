'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SearchIcon from '@mui/icons-material/Search';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Link,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  keyframes,
  type SxProps,
  type Theme,
} from '@mui/material';
import { useRef, useState } from 'react';
import { Link as LocaleLink, useRouter } from '../../../i18n/navigation';
import { AuthTypeEnum, useGbfsAuth } from '../../context/GbfsAuthProvider';
import {
  areCustomHeadersValid,
  getCustomHeaderError,
  toRequestHeaders,
  type CustomHeader,
  type CustomHeaderError,
} from '../../utils/custom-headers';

// GBFS brand cyan. Text on top of it stays black.
export const GBFS_CYAN = '#43e0ff';
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

const rise = keyframes`
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
`;
const fade = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

/** Entrance for page sections and revealed form content. */
export function riseSx(
  delayMs = 0,
  durationMs = 320,
): Record<string, string | Record<string, string>> {
  return {
    animation: `${rise} ${durationMs}ms ${EASE_OUT} ${delayMs}ms both`,
    '@media (prefers-reduced-motion: reduce)': {
      animation: `${fade} 160ms ${EASE_OUT} ${delayMs}ms both`,
    },
  };
}

// Public feeds from well-known systems, so first-time visitors can try the
// validator in one click. Vélib' publishes no version field, so it is 1.0.
const SAMPLE_FEEDS: Array<{ name: string; city: string; url: string }> = [
  {
    name: 'Citi Bike',
    city: 'New York',
    url: 'https://gbfs.citibikenyc.com/gbfs/2.3/gbfs.json',
  },
  {
    name: 'Divvy',
    city: 'Chicago',
    url: 'https://gbfs.lyft.com/gbfs/2.3/chi/gbfs.json',
  },
  {
    name: 'Bay Wheels',
    city: 'San Francisco',
    url: 'https://gbfs.lyft.com/gbfs/2.3/bay/gbfs.json',
  },
  {
    name: 'BIXI',
    city: 'Montréal',
    url: 'https://gbfs.velobixi.com/gbfs/2-2/gbfs.json',
  },
  {
    name: 'Vélib’ Métropole',
    city: 'Paris',
    url: 'https://velib-metropole-opendata.smovengo.cloud/opendata/Velib_Metropole/gbfs.json',
  },
  {
    name: 'Oslo Bysykkel',
    city: 'Oslo',
    url: 'https://gbfs.urbansharing.com/oslobysykkel.no/gbfs.json',
  },
];

const AUTH_OPTIONS: Array<{ value: AuthTypeEnum; label: string }> = [
  { value: AuthTypeEnum.BASIC, label: 'Basic Auth' },
  { value: AuthTypeEnum.BEARER, label: 'Bearer Token' },
  { value: AuthTypeEnum.OAUTH, label: 'Oauth Client Credentials' },
  { value: AuthTypeEnum.CUSTOM_HEADERS, label: 'Custom Headers' },
];

const HEADER_ERROR_TEXT: Record<CustomHeaderError, string> = {
  invalidName: 'Not a valid header name',
  restrictedName: 'This header cannot be set',
  invalidValue: 'Value contains characters that cannot be sent',
};

interface HeaderRow extends CustomHeader {
  id: number;
}

interface GbfsValidateFormProps {
  /** Called when the form sends the user to a feed (submit or sample). */
  onNavigate?: () => void;
}

/**
 * The validator's entry form: one prominent URL field, the authentication
 * options, and sample feeds. Used by the landing page and by "Validate
 * another feed" on a report.
 */
export function GbfsValidateForm({
  onNavigate,
}: GbfsValidateFormProps): React.ReactElement {
  const router = useRouter();
  const { setAuth } = useGbfsAuth();
  const [url, setUrl] = useState('');
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [authType, setAuthTypeRaw] = useState<AuthTypeEnum | ''>('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [tokenUrl, setTokenUrl] = useState('');
  const nextHeaderId = useRef(1);
  const emptyHeaderRow = (): HeaderRow => ({
    id: nextHeaderId.current++,
    key: '',
    value: '',
  });
  const [headers, setHeaders] = useState<HeaderRow[]>(() => [emptyHeaderRow()]);

  const updateHeader = (id: number, change: Partial<CustomHeader>): void => {
    setHeaders((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...change } : row)),
    );
  };

  const setAuthType = (v: AuthTypeEnum | ''): void => {
    setAuthTypeRaw(v);
    setUsername('');
    setPassword('');
    setToken('');
    setClientId('');
    setClientSecret('');
    setTokenUrl('');
    setHeaders([emptyHeaderRow()]);
  };

  const isSubmitDisabled =
    url === '' ||
    (requiresAuth && authType === '') ||
    (requiresAuth &&
      authType === AuthTypeEnum.CUSTOM_HEADERS &&
      !areCustomHeadersValid(headers));

  const submit = (): void => {
    if (isSubmitDisabled) return;
    if (!requiresAuth) setAuth(url, undefined);
    else if (authType === AuthTypeEnum.BASIC)
      setAuth(url, { authType, username, password });
    else if (authType === AuthTypeEnum.BEARER)
      setAuth(url, { authType, token });
    else if (authType === AuthTypeEnum.OAUTH)
      setAuth(url, { authType, clientId, clientSecret, tokenUrl });
    else if (authType === AuthTypeEnum.CUSTOM_HEADERS)
      setAuth(url, { authType, headers: toRequestHeaders(headers) });
    router.push(`/gbfs-validator?AutoDiscoveryUrl=${encodeURIComponent(url)}`);
    onNavigate?.();
  };

  const credentialRowSx: SxProps<Theme> = {
    display: 'flex',
    gap: 2,
    flexDirection: { xs: 'column', md: 'row' },
    ...riseSx(0, 200),
  };

  return (
    <Box>
      <Box
        component='form'
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        sx={riseSx(120)}
      >
        {/* Same field as the home page SearchBox: default outlined size,
            2px primary border and a soft primary-tinted shadow. */}
        <TextField
          fullWidth
          value={url}
          onChange={(e) => {
            setUrl(e.target.value.trim());
          }}
          placeholder='Paste a GBFS auto-discovery URL, eg: https://example.com/gbfs.json'
          sx={{
            '.MuiOutlinedInput-root fieldset, .MuiOutlinedInput-root:hover fieldset':
              {
                borderColor: 'primary.main',
                borderWidth: 2,
              },
            '.MuiOutlinedInput-root': {
              backgroundColor: 'background.default',
              boxShadow:
                '0 4px 14px color-mix(in srgb, var(--mui-palette-primary-main) 16%, transparent)',
            },
          }}
          slotProps={{
            htmlInput: { 'aria-label': 'GBFS Auto-Discovery URL' },
            input: {
              startAdornment: (
                <InputAdornment position='start'>
                  <SearchIcon />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position='end'>
                  <Button
                    type='submit'
                    variant='contained'
                    disabled={isSubmitDisabled}
                    sx={{ mr: '-6px', px: 2 }}
                  >
                    Validate
                  </Button>
                </InputAdornment>
              ),
            },
          }}
        />
      </Box>

      <Box
        sx={{
          mt: 2,
          px: 1,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        <FormControlLabel
          control={
            <Checkbox
              size='small'
              checked={requiresAuth}
              onChange={(e) => {
                setRequiresAuth(e.target.checked);
              }}
            />
          }
          label='Requires Authentication'
          slotProps={{ typography: { fontSize: 14 } }}
        />
        <Box sx={{ display: 'flex', gap: 2, fontSize: 14 }}>
          <Link href='/feeds?gbfs=true' underline='hover'>
            Browse GBFS Feeds
          </Link>
          <Link
            href='https://mobilitydata.github.io/gbfs-validator-java/'
            target='_blank'
            rel='noreferrer'
            underline='hover'
          >
            View GBFS Validator API Docs
          </Link>
        </Box>
      </Box>

      {requiresAuth && (
        <Box
          // App section block: grey paper surface, 6px radius, no border.
          sx={{
            mt: 2,
            p: 3,
            borderRadius: '6px',
            bgcolor: 'background.paper',
            textAlign: 'left',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            '& .MuiInputBase-root': { bgcolor: 'background.default' },
            ...riseSx(0, 200),
          }}
        >
          <Typography
            variant='subtitle1'
            component='h2'
            sx={{ fontWeight: 700 }}
          >
            Authentication Type
          </Typography>
          <ToggleButtonGroup
            exclusive
            fullWidth
            color='primary'
            value={authType}
            onChange={(_, v: AuthTypeEnum | null) => {
              setAuthType(v ?? '');
            }}
            aria-label='authentication type select'
            sx={{
              bgcolor: 'background.default',
              flexWrap: { xs: 'wrap', sm: 'nowrap' },
              '& .MuiToggleButton-root': { textTransform: 'capitalize' },
            }}
          >
            {AUTH_OPTIONS.map((o) => (
              <ToggleButton key={o.value} value={o.value}>
                {o.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {authType === '' && (
            <Typography variant='body2' sx={{ color: 'text.secondary' }}>
              Select Authentication Type to continue.
            </Typography>
          )}
          {authType === AuthTypeEnum.BASIC && (
            <Box key={authType} sx={credentialRowSx}>
              <TextField
                size='small'
                label='Username'
                placeholder='Enter Username'
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                }}
                fullWidth
              />
              <TextField
                size='small'
                label='Password'
                placeholder='Enter Password'
                type='password'
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
                fullWidth
              />
            </Box>
          )}
          {authType === AuthTypeEnum.BEARER && (
            <Box key={authType} sx={credentialRowSx}>
              <TextField
                size='small'
                label='Token'
                placeholder='Enter Bearer Token'
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                }}
                fullWidth
              />
            </Box>
          )}
          {authType === AuthTypeEnum.OAUTH && (
            <Box key={authType} sx={credentialRowSx}>
              <TextField
                size='small'
                label='Client Id'
                placeholder='Client Id'
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                }}
                fullWidth
              />
              <TextField
                size='small'
                label='Client Secret'
                placeholder='Enter Client Secret'
                value={clientSecret}
                onChange={(e) => {
                  setClientSecret(e.target.value);
                }}
                fullWidth
              />
              <TextField
                size='small'
                label='Token Url'
                placeholder='Enter Token Url'
                value={tokenUrl}
                onChange={(e) => {
                  setTokenUrl(e.target.value);
                }}
                fullWidth
              />
            </Box>
          )}
          {authType === AuthTypeEnum.CUSTOM_HEADERS && (
            <Box
              key={authType}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                ...riseSx(0, 200),
              }}
            >
              <Typography variant='body2' sx={{ color: 'text.secondary' }}>
                Headers such as an API key, sent with every request to the
                feed&apos;s own domain.
              </Typography>
              {headers.map((row, index) => {
                const error = getCustomHeaderError(row);
                const keyError =
                  error === 'invalidName' || error === 'restrictedName'
                    ? HEADER_ERROR_TEXT[error]
                    : undefined;
                const valueError =
                  error === 'invalidValue'
                    ? HEADER_ERROR_TEXT[error]
                    : undefined;
                return (
                  <Box
                    key={row.id}
                    sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}
                  >
                    <Box
                      sx={{
                        display: 'flex',
                        gap: 2,
                        flex: 1,
                        flexDirection: { xs: 'column', md: 'row' },
                      }}
                    >
                      <TextField
                        size='small'
                        label='Header Name'
                        placeholder='eg: X-API-Key'
                        value={row.key}
                        onChange={(e) => {
                          updateHeader(row.id, { key: e.target.value });
                        }}
                        error={keyError != null}
                        helperText={keyError}
                        fullWidth
                        slotProps={{
                          htmlInput: {
                            'aria-label': `Header ${index + 1} name`,
                          },
                        }}
                      />
                      <TextField
                        size='small'
                        label='Header Value'
                        placeholder='Enter Header Value'
                        value={row.value}
                        onChange={(e) => {
                          updateHeader(row.id, { value: e.target.value });
                        }}
                        error={valueError != null}
                        helperText={valueError}
                        fullWidth
                        slotProps={{
                          htmlInput: {
                            'aria-label': `Header ${index + 1} value`,
                          },
                        }}
                      />
                    </Box>
                    <IconButton
                      aria-label={`Remove header ${index + 1}`}
                      disabled={headers.length === 1}
                      onClick={() => {
                        setHeaders((rows) =>
                          rows.filter((r) => r.id !== row.id),
                        );
                      }}
                      sx={{ mt: 0.25 }}
                    >
                      <DeleteOutlineIcon />
                    </IconButton>
                  </Box>
                );
              })}
              <Box>
                <Button
                  variant='text'
                  startIcon={<AddIcon />}
                  onClick={() => {
                    setHeaders((rows) => [...rows, emptyHeaderRow()]);
                  }}
                >
                  Add Header
                </Button>
              </Box>
            </Box>
          )}
        </Box>
      )}

      <Box sx={{ mt: 4, px: 1, textAlign: 'left' }}>
        <Typography
          variant='subtitle2'
          component='h2'
          sx={{ color: 'text.secondary', fontWeight: 700, mb: 1.5 }}
        >
          Sample Feeds
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {SAMPLE_FEEDS.map((feed) => (
            <Chip
              key={feed.url}
              component={LocaleLink}
              href={`/gbfs-validator?AutoDiscoveryUrl=${encodeURIComponent(feed.url)}`}
              clickable
              onClick={() => {
                // Samples are public: forget the previous credentials.
                setAuth(feed.url, undefined);
                onNavigate?.();
              }}
              variant='outlined'
              color='info'
              label={`${feed.name} ${feed.city}`}
            />
          ))}
        </Box>
      </Box>
    </Box>
  );
}
