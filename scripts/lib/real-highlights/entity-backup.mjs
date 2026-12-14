/**
 * The entity step writes the stops, routes and services highlights files;
 * the real highlights step (generate-gtfs-real-highlights.mjs) replaces them.
 * It first copies them to .build/entity-highlights/, and the default
 * highlights step puts them back, so switching between the two needs no
 * entity rebuild.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { highlightsFilePath } from '../../../src/app/screens/GtfsDiffToolV2/lib/diff-layout.ts';

export const ENTITY_SECTIONS = ['stops', 'routes', 'services'];
export const ENTITY_BACKUP_DIR = '.build/entity-highlights';

/** A highlights file the real step wrote (`generator: 'real'`). */
export function isReal(path) {
  if (!existsSync(path)) return false;
  try {
    return JSON.parse(readFileSync(path, 'utf8')).generator === 'real';
  } catch {
    return false;
  }
}

/** Copies the entity step's section files aside (never a real one). */
export function backupEntityHighlights(dir) {
  for (const section of ENTITY_SECTIONS) {
    const file = join(dir, highlightsFilePath(section));
    if (!existsSync(file) || isReal(file)) continue;
    const to = join(dir, ENTITY_BACKUP_DIR, `${section}.json`);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(file, to);
  }
}

/**
 * Puts the entity step's section files back over real ones. A real file
 * with no copy replaced nothing (the entity step wrote none) and is removed.
 * Returns true (kept for callers that check).
 */
export function restoreEntityHighlights(dir) {
  for (const section of ENTITY_SECTIONS) {
    const file = join(dir, highlightsFilePath(section));
    if (!isReal(file)) continue;
    const from = join(dir, ENTITY_BACKUP_DIR, `${section}.json`);
    if (existsSync(from)) copyFileSync(from, file);
    else rmSync(file, { force: true });
  }
  return true;
}
