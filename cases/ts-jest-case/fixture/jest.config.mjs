import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/jest';
import { declaredSuites } from '@variance-authority/sense/test-selection';

const root = fileURLToPath(new URL('.', import.meta.url));
// As in `proves-jest`: the fixture records as the repository's first suite, into the cache the run is given.
const suite = declaredSuites(resolve(root, '../../..'))?.[0]?.name;

// ts-jest as a project runs it by default: its diagnostics on, every file type-checked under a strict tsconfig.
export default withTestSelection({
  rootDir: root,
  cacheDirectory: resolve(process.env['VARIANCE_AUTHORITY_CACHE'] ?? tmpdir(), 'jest'),
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/*.case.ts'],
  // ts-jest finds its compiler from the working directory first, which is the repository's: TypeScript 7, with no
  // compiler API. The case's own TypeScript 5 is named.
  transform: { '\\.ts$': ['ts-jest', { tsconfig: resolve(root, 'tsconfig.json'), compiler: createRequire(root).resolve('typescript') }] },
}, suite === undefined ? {} : { suite });
