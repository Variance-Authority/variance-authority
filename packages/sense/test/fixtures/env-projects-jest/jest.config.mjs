import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/jest';

// Two projects over one test file, told apart by an environment variable a
// setup file sets, and a third that takes other files. `desktop` has a root of
// its own and a preset that says where its tests are.
const root = fileURLToPath(new URL('.', import.meta.url));
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
const cacheDirectory = process.env['VARIANCE_AUTHORITY_JEST_CACHE'];
if (coverageFile === undefined || cacheDirectory === undefined) {
  throw new Error('VARIANCE_AUTHORITY_COVERAGE and VARIANCE_AUTHORITY_JEST_CACHE are required');
}

const project = (displayName, own) => ({
  displayName,
  rootDir: root,
  testEnvironment: 'node',
  transform: {
    '\\.[jt]sx?$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript' } } }],
  },
  ...own,
});

export default withTestSelection(
  {
    rootDir: root,
    cacheDirectory,
    projects: [
      project('mobile', { testMatch: ['<rootDir>/test/*.case.ts'], setupFiles: ['<rootDir>/mobile.cjs'] }),
      project('desktop', { rootDir: `${root}desktop`, preset: './preset.cjs', setupFiles: ['<rootDir>/setup.cjs'] }),
      project('elsewhere', { testMatch: ['<rootDir>/elsewhere/*.case.ts'], setupFiles: ['<rootDir>/desktop/setup.cjs'] }),
    ],
  },
  { coverageFile },
);
