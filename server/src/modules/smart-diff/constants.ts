import type { SmartDiffRole } from '@devdigest/shared';

/** Fixed display order of Smart Diff groups (substance first, mechanical last). */
export const SMART_DIFF_ROLE_ORDER = [
  'core',
  'tests',
  'wiring',
  'docs',
  'boilerplate',
] as const satisfies readonly SmartDiffRole[];

/** Lock files by exact basename (any `*.lock` also counts). */
export const LOCK_FILES: ReadonlySet<string> = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'go.sum',
  'Cargo.lock',
  'poetry.lock',
]);

/** Directory segments whose contents are generated / vendored. */
export const BOILERPLATE_SEGMENTS: ReadonlySet<string> = new Set(['__snapshots__', 'dist', 'vendor']);

/** Directory segments that hold tests, mocks and fixtures. */
export const TEST_SEGMENTS: ReadonlySet<string> = new Set([
  '__tests__',
  'test',
  'tests',
  'e2e',
  '__mocks__',
  '__fixtures__',
]);

/** Prose file extensions (lower-case, no dot). */
export const DOC_EXTENSIONS: ReadonlySet<string> = new Set(['md', 'mdx', 'rst', 'txt']);

/** Basenames that hook the core into the app. */
export const WIRING_BASENAMES: ReadonlySet<string> = new Set([
  'package.json',
  'Dockerfile',
  'server.ts',
  'app.ts',
  'main.ts',
  'config.ts',
  'routes.ts',
]);

/** Config-file extensions (lower-case, no dot). */
export const WIRING_EXTENSIONS: ReadonlySet<string> = new Set(['yml', 'yaml', 'toml', 'ini']);

/** Barrel files (`index.ts`, `index.tsx`, `index.js`, `index.mjs`). */
export const BARREL_RE = /^index\.(ts|tsx|js|mjs)$/;
