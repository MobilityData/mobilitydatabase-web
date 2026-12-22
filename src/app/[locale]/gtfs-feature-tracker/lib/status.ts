/**
 * The status vocabulary of the tracker sheet, reduced to five display levels.
 * Pure so both the server-side view model and the client UI share it.
 */

export type StatusLevel = 'full' | 'partial' | 'planned' | 'none' | 'unknown';

export function getStatusLevel(raw: string): StatusLevel {
  const normalized = raw.toLowerCase().trim();
  if (normalized.startsWith('yes - for some feeds')) return 'partial';
  if (normalized.startsWith('yes')) return 'full';
  if (
    normalized === 'some fields are ignored' ||
    normalized === 'partial integration'
  )
    return 'partial';
  if (normalized === 'integration planned' || normalized === 'test in progress')
    return 'planned';
  if (normalized.startsWith('no')) return 'none';
  return 'unknown';
}

export function getStatusText(raw: string): string {
  const normalized = raw.toLowerCase().trim();
  if (normalized.startsWith('yes - for every feed')) return 'Every feed';
  if (normalized.startsWith('yes - for some feeds')) return 'Some feeds';
  if (normalized.startsWith('yes')) return 'Yes';
  if (normalized.startsWith('no')) return 'Not planned';
  if (normalized === 'integration planned') return 'Planned';
  if (normalized === 'test in progress') return 'Test in progress';
  if (normalized === 'partial integration') return 'Partial integration';
  if (normalized === 'some fields are ignored') return 'Some fields ignored';
  return raw.trim() !== '' ? raw.trim() : 'No information';
}

export const STATUS_LEGEND: ReadonlyArray<{
  level: StatusLevel;
  label: string;
  meaning: string;
}> = [
  { level: 'full', label: 'Full support', meaning: 'Yes, for every feed' },
  {
    level: 'partial',
    label: 'Partial',
    meaning: 'Yes for some feeds, some fields ignored, or partial integration',
  },
  {
    level: 'planned',
    label: 'Planned or testing',
    meaning: 'Integration planned, or test in progress',
  },
  { level: 'none', label: 'Not planned', meaning: 'No integration planned' },
  { level: 'unknown', label: 'No information', meaning: 'Not filled in yet' },
];
