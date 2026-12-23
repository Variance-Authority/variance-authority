import { withTestSelection } from '@variance-authority/sense/jest';
import { recording, root } from './settings.mjs';

export default withTestSelection(
  {
    rootDir: root,
    cacheDirectory: process.env['VARIANCE_AUTHORITY_JEST_CACHE'],
    testEnvironment: 'node',
    // The `.mjs` file is loaded as a native module, the others through the transform.
    testMatch: ['<rootDir>/test/*.case.js', '<rootDir>/test/*.esm.mjs'],
    transform: { '\\.js$': ['@swc/jest', { module: { type: 'commonjs' } }] },
  },
  recording,
);
