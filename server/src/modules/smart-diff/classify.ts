import type { SmartDiffRole } from '@devdigest/shared';
import {
  BARREL_RE,
  BOILERPLATE_SEGMENTS,
  DOC_EXTENSIONS,
  LOCK_FILES,
  TEST_SEGMENTS,
  WIRING_BASENAMES,
  WIRING_EXTENSIONS,
} from './constants.js';

/** Lower-case extension after the last dot of a basename ('' when none). */
function extensionOf(base: string): string {
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

/**
 * M3 Smart Diff — classify a changed file by its role from the path alone.
 * Pure: no I/O. Rules run in order and the first match wins:
 * boilerplate → tests → docs → wiring → core.
 */
export function classifyFile(path: string): SmartDiffRole {
  const normalized = path.replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  const parts = normalized.split('/').filter((p) => p.length > 0);
  const base = parts[parts.length - 1] ?? '';
  const dirs = parts.slice(0, -1);
  const lower = base.toLowerCase();
  const ext = extensionOf(base);
  const inDir = (set: ReadonlySet<string>) => dirs.some((d) => set.has(d));

  // 1. boilerplate — generated, vendored or mechanical
  if (
    LOCK_FILES.has(base) ||
    ext === 'lock' ||
    ext === 'snap' ||
    inDir(BOILERPLATE_SEGMENTS) ||
    `/${normalized}`.includes('/db/migrations/') ||
    lower.includes('.generated.') ||
    lower.includes('.gen.') ||
    lower.endsWith('.min.js')
  ) {
    return 'boilerplate';
  }

  // 2. tests
  if (lower.includes('.test.') || lower.includes('.spec.') || inDir(TEST_SEGMENTS)) return 'tests';

  // 3. docs
  if (
    DOC_EXTENSIONS.has(ext) ||
    dirs.includes('docs') ||
    lower.startsWith('license') ||
    lower.startsWith('changelog')
  ) {
    return 'docs';
  }

  // 4. wiring — config, entry points, barrels
  if (
    WIRING_BASENAMES.has(base) ||
    lower === 'dockerfile' ||
    (lower.startsWith('tsconfig') && ext === 'json') ||
    lower.includes('.config.') ||
    lower.startsWith('.env') ||
    lower.startsWith('docker-compose') ||
    dirs.includes('.github') ||
    WIRING_EXTENSIONS.has(ext) ||
    BARREL_RE.test(base) ||
    dirs.includes('config')
  ) {
    return 'wiring';
  }

  return 'core';
}
