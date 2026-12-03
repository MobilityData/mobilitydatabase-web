import { type SxProps, type Theme } from '@mui/material';
import { fontFamily } from '../../Theme';

export const AlertErrorBoxStyles = (
  theme: Theme,
  showDetails: boolean,
): SxProps<Theme> => ({
  whiteSpace: 'pre-wrap',
  fontFamily:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
  bgcolor: theme.vars.palette.action.hover,
  p: 1.5,
  borderRadius: 1,
  maxHeight: showDetails ? 400 : 140,
  overflow: 'auto',
  border: '1px solid',
  borderColor: 'divider',
});

export const rowButtonOutlineErrorSx: SxProps<Theme> = (theme: Theme) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  opacity: 0,
  pointerEvents: 'none',
  transition: 'opacity 120ms, transform 120ms',
  whiteSpace: 'nowrap',
  px: theme.spacing(1),
  py: theme.spacing(0.5),
  borderRadius: '5px',
  border: `1px solid ${theme.vars.palette.error.main}`,
  color: theme.vars.palette.error.main,
  fontSize: '0.8125rem',
  fontFamily: fontFamily.secondary,
  fontWeight: 500,
  background: 'transparent',
  '&:hover': {
    backgroundColor: theme.vars.palette.error.light,
    color: theme.vars.palette.error.contrastText,
  },
});

export const rowButtonOutlinePrimarySx: SxProps<Theme> = (theme: Theme) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  opacity: 0,
  pointerEvents: 'none',
  transition: 'opacity 120ms, transform 120ms',
  whiteSpace: 'nowrap',
  px: theme.spacing(1),
  py: theme.spacing(0.5),
  borderRadius: '5px',
  border: `1px solid ${theme.vars.palette.primary.main}`,
  color: theme.vars.palette.primary.main,
  fontSize: '0.8125rem',
  fontFamily: fontFamily.secondary,
  fontWeight: 500,
  background: 'transparent',
  cursor: 'pointer',
  '&:hover': {
    backgroundColor: theme.vars.palette.primary.main,
    color: theme.vars.palette.primary.contrastText,
  },
});
