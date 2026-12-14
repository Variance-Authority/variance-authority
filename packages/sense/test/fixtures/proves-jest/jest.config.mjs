import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/jest';
import { declaredSuites } from '@variance-authority/sense/test-selection';

const root = fileURLToPath(new URL('.', import.meta.url));
// As in `proves-vitest`: the fixture records as the repository's first suite, into the cache the run is given.
const suite = declaredSuites(resolve(root, '../../../../..'))?.[0]?.name;

export const options = suite === undefined ? {} : { suite };
export const project = {
  rootDir: root,
  cacheDirectory: resolve(process.env['VARIANCE_AUTHORITY_CACHE'] ?? tmpdir(), 'jest'),
  testEnvironment: 'node',
  globals: { STRICT: false },
  testMatch: ['<rootDir>/test/*.case.ts'],
  transform: {
    '\\.[jt]sx?$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript' } } }],
  },
};

export default withTestSelection(project, options);
