'use client';

import { Box, type SxProps, type Theme, useTheme } from '@mui/material';
import type { SystemStyleObject } from '@mui/system';
import {
  Fragment,
  type ReactElement,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from 'react';
import type { JsonLine, LineRange, Token } from './jsonLines';

export const MONO =
  'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

export const tint = (channel: string, alpha: number): string =>
  `rgba(${channel} / ${alpha})`;

function tokenSx(kind: Token['kind']): SystemStyleObject<Theme> {
  switch (kind) {
    case 'key':
      return { color: 'text.primary', fontWeight: 600 };
    case 'str':
      return { color: 'success.main' };
    case 'num':
      return { color: 'info.main' };
    case 'bool':
      return { color: 'warning.main' };
    case 'null':
    case 'punct':
      return { color: 'text.secondary' };
    case 'summary':
      return { color: 'text.secondary', fontStyle: 'italic' };
    case 'missing':
      return { color: 'error.main', fontStyle: 'italic', fontWeight: 700 };
  }
}

/** The token on a line that "is" the value — what an error marks. */
function valueTokenIndex(line: JsonLine): number {
  if (line.role === 'missing') return 0;
  for (let i = line.tokens.length - 1; i >= 0; i -= 1) {
    const k = line.tokens[i].kind;
    if (k !== 'punct' && k !== 'summary') return i;
  }
  return 0;
}

export function LineTokens({
  line,
  marked = false,
}: {
  line: JsonLine;
  marked?: boolean;
}): ReactElement {
  const theme = useTheme();
  const boxed = marked ? valueTokenIndex(line) : -1;
  return (
    <>
      {'  '.repeat(line.depth)}
      {line.tokens.map((t, i) => (
        <Box
          key={i}
          component='span'
          sx={{
            ...tokenSx(t.kind),
            ...(i === boxed && {
              // Boxed rather than underlined: short values (`1`, `0`) need it.
              backgroundColor: tint(theme.vars.palette.error.mainChannel, 0.16),
              outline: `1px solid ${tint(theme.vars.palette.error.mainChannel, 0.5)}`,
              borderRadius: '3px',
              px: '3px',
              mx: '-1px',
            }),
          }}
        >
          {t.text}
        </Box>
      ))}
    </>
  );
}

interface CodeViewProps {
  lines: JsonLine[];
  /** Inclusive slice of `lines` to show. Defaults to all of them. */
  from?: number;
  to?: number;
  target: LineRange | null;
  /** Other lines with errors (absolute indices), drawn with a quieter mark. */
  marked?: Set<number>;
  lineNumbers?: boolean;
  /** Rendered right after the target's last line (inline annotations). */
  afterTarget?: ReactNode;
  /** Rendered at the end of the target's first line (ghost text). */
  targetSuffix?: ReactNode;
  /** Rendered before line `from` / after line `to`, e.g. "show more" rows. */
  header?: ReactNode;
  footer?: ReactNode;
  maxHeight?: number | string;
  /** Re-centre on the target whenever this value changes. */
  scrollKey?: string;
  dense?: boolean;
  sx?: SxProps<Theme>;
}

/**
 * A read-only JSON view built for pointing at one place: the target lines get
 * a red rail, a tinted band and a box around the value, and the
 * view opens scrolled so the target sits in the middle.
 */
export function CodeView({
  lines,
  from = 0,
  to = lines.length - 1,
  target,
  marked,
  lineNumbers = true,
  afterTarget,
  targetSuffix,
  header,
  footer,
  maxHeight = 360,
  scrollKey,
  dense = false,
  sx,
}: CodeViewProps): ReactElement {
  const theme = useTheme();
  const scrollRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = scrollRef.current;
    const el = targetRef.current;
    if (box == null || el == null) return;
    box.scrollTop = Math.max(
      0,
      el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2,
    );
  }, [scrollKey, from, to]);

  const numberWidth = `${String(to + 1).length + 1}ch`;
  const rows: ReactElement[] = [];
  for (let i = from; i <= to && i < lines.length; i += 1) {
    const line = lines[i];
    const inTarget = target != null && i >= target.start && i <= target.end;
    const isMarked = !inTarget && marked?.has(i) === true;
    rows.push(
      <Fragment key={i}>
        <Box
          ref={target != null && i === target.start ? targetRef : undefined}
          data-testid={inTarget ? 'code-target-line' : undefined}
          sx={{
            display: 'grid',
            gridTemplateColumns: lineNumbers
              ? `3px ${numberWidth} minmax(0, 1fr)`
              : '3px minmax(0, 1fr)',
            columnGap: 1.5,
            backgroundColor: inTarget
              ? tint(theme.vars.palette.error.mainChannel, 0.1)
              : 'transparent',
          }}
        >
          <Box
            aria-hidden
            sx={{
              backgroundColor: inTarget
                ? 'error.main'
                : isMarked
                  ? tint(theme.vars.palette.error.mainChannel, 0.35)
                  : 'transparent',
            }}
          />
          {lineNumbers && (
            <Box
              component='span'
              aria-hidden
              sx={{
                textAlign: 'right',
                color: inTarget ? 'error.main' : 'text.disabled',
                fontWeight: inTarget ? 700 : 400,
                userSelect: 'none',
              }}
            >
              {line.role === 'missing' ? '+' : i + 1}
            </Box>
          )}
          <Box
            component='span'
            // Long values (rental URIs) wrap instead of being cut off.
            sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', pr: 2 }}
          >
            <LineTokens
              line={line}
              marked={
                inTarget && (target.start === target.end || i === target.start)
              }
            />
            {target != null && i === target.start && targetSuffix}
          </Box>
        </Box>
        {target != null && i === target.end && afterTarget}
      </Fragment>,
    );
  }

  return (
    <Box
      ref={scrollRef}
      sx={[
        {
          position: 'relative',
          maxHeight,
          overflow: 'auto',
          backgroundColor: 'background.paper',
          borderRadius: '6px',
          fontFamily: MONO,
          fontSize: dense ? 12 : 13,
          lineHeight: dense ? '20px' : '22px',
          py: 1,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {header}
      {rows}
      {footer}
    </Box>
  );
}

/** Lines `[from, to]` around a target: its record, capped to `max` lines. */
export function snippetBounds(
  total: number,
  record: LineRange | null,
  target: LineRange | null,
  max = 40,
): { from: number; to: number } {
  const anchor = target ?? record ?? { start: 0, end: 0 };
  let from = record?.start ?? anchor.start;
  let to = record?.end ?? anchor.end;
  if (to - from + 1 > max) {
    const half = Math.floor(max / 2);
    from = Math.max(from, anchor.start - half);
    to = Math.min(to, from + max - 1);
  }
  return { from: Math.max(0, from), to: Math.min(total - 1, to) };
}
