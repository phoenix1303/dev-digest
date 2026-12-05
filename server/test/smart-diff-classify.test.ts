import { describe, it, expect } from 'vitest';
import { SmartDiffRole } from '@devdigest/shared';
import { classifyFile } from '../src/modules/smart-diff/classify.js';
import { SMART_DIFF_ROLE_ORDER } from '../src/modules/smart-diff/constants.js';

/** M3 Smart Diff — pure path → role classifier (first match wins). */
describe('classifyFile', () => {
  it.each([
    ['pnpm-lock.yaml', 'boilerplate'],
    ['server/src/db/migrations/0015_x.sql', 'boilerplate'],
    ['server/src/db/migrations/meta/_journal.json', 'boilerplate'],
    ['src/__snapshots__/a.snap', 'boilerplate'],
    ['dist/app.js', 'boilerplate'],
    ['Gemfile.lock', 'boilerplate'],
    ['server/src/vendor/shared/contracts/brief.ts', 'boilerplate'],
    ['api.generated.ts', 'boilerplate'],
    ['server/test/x.test.ts', 'tests'],
    ['src/a.spec.tsx', 'tests'],
    ['e2e/package.json', 'tests'],
    ['src/__mocks__/fs.ts', 'tests'],
    ['README.md', 'docs'],
    ['docs/guide/setup.ts', 'docs'],
    ['LICENSE', 'docs'],
    ['CHANGELOG.md', 'docs'],
    ['package.json', 'wiring'],
    ['tsconfig.build.json', 'wiring'],
    ['client/next.config.mjs', 'wiring'],
    ['.env.example', 'wiring'],
    ['Dockerfile', 'wiring'],
    ['docker-compose.yml', 'wiring'],
    ['.github/workflows/ci.yml', 'wiring'],
    ['src/index.ts', 'wiring'],
    ['server/src/modules/index.ts', 'wiring'],
    ['server/src/modules/x/routes.ts', 'wiring'],
    ['src/config/db.ts', 'wiring'],
    ['src/middleware/ratelimit.ts', 'core'],
    ['server/src/modules/x/service.ts', 'core'],
    ['./src/a.ts', 'core'],
  ] as const)('%s → %s', (path, role) => {
    expect(classifyFile(path)).toBe(role);
  });

  it('role order covers exactly the contract roles', () => {
    expect([...SMART_DIFF_ROLE_ORDER].sort()).toEqual([...SmartDiffRole.options].sort());
  });
});
