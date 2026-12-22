import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/jest';
import { declaredSuites } from '@variance-authority/sense/suites';

const root = fileURLToPath(new URL('.', import.meta.url));
// As in `vitest.config.ts`: the fixture records as the repository's first suite, into the cache the run is given.
const suite = declaredSuites(resolve(root, '../../../../..'))?.[0]?.name;

// The same sources and cases under Jest: those that need nothing only Vitest has, `describe.concurrent` and `aroundEach` among it.
const cases = ['awaited', 'fine', 'handed', 'helped', 'judged', 'kept', 'late', 'leak', 'loop', 'pace', 'pair', 'quiet', 'table', 'thrown', 'used', 'wait'];

export default withTestSelection({
  rootDir: root,
  cacheDirectory: resolve(process.env['VARIANCE_AUTHORITY_CACHE'] ?? tmpdir(), 'jest'),
  testEnvironment: 'node',
  testMatch: cases.map((name) => `<rootDir>/test/${name}.case.ts`),
  moduleNameMapper: { '^vitest$': '<rootDir>/as-vitest.cjs', '^(\\.{1,2}/(?:src/)?[\\w-]+)\\.js$': ['$1.ts', '$1.js'] },
  transform: {
    '[/\\\\]src[/\\\\]fine\\.ts$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript' }, target: 'es2019' } }],
    '\\.ts$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript' } } }],
  },
}, {
  ...(suite === undefined ? {} : { suite }),
  // The helper beside the cases, which `vitest.config.ts` leaves unprobed by including `src` alone.
  unprobed: ['test/is-two.ts'],
});
