import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/jest';

// Two projects over one test file, told apart by an environment variable a
// setup file sets, and a third that takes other files.
const root = fileURLToPath(new URL('.', import.meta.url));
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
const cacheDirectory = process.env['VARIANCE_AUTHORITY_JEST_CACHE'];
if (coverageFile === undefined || cacheDirectory === undefined) {
  throw new Error('VARIANCE_AUTHORITY_COVERAGE and VARIANCE_AUTHORITY_JEST_CACHE are required');
}

const project = (displayName, testMatch = ['<rootDir>/test/*.case.ts']) => ({
  displayName,
  rootDir: root,
  testEnvironment: 'node',
  testMatch,
  setupFiles: [`<rootDir>/${displayName}.cjs`],
  transform: {
    '\\.[jt]sx?$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript' } } }],
  },
});

export default withTestSelection(
  {
    rootDir: root,
    cacheDirectory,
    projects: [project('mobile'), project('desktop'), { ...project('elsewhere', ['<rootDir>/elsewhere/*.case.ts']), setupFiles: [] }],
  },
  { coverageFile },
);
