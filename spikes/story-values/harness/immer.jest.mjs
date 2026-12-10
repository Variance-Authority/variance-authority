import { withTestSelection } from '@variance-authority/sense/jest';

// What each 2021-2023 parent's jest.config.js says, spelled for Jest 30. Types are not checked: `isolatedModules`.
const own = {
  rootDir: process.cwd(),
  globals: { __DEV__: true },
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.[jt]s?(x)'],
  snapshotResolver: new URL('snapshots.cjs', import.meta.url).pathname,
  setupFilesAfterEnv: [new URL('jest-matchers.cjs', import.meta.url).pathname],
  // An unused import that the parent's compiler dropped: the file had moved.
  moduleNameMapper: { '^\.\./src/common$': '<rootDir>/src/utils/common' },
  // Jest 25's own snapshot defaults, which Jest 29 changed.
  ...(process.env.OLD_SNAPSHOTS === '1' ? { snapshotFormat: { escapeString: true, printBasicPrototype: true } } : {}),
  transform: { '^.+\\.[tj]sx?$': ['ts-jest', { diagnostics: false, isolatedModules: true, tsconfig: { target: 'es2020', module: 'commonjs', esModuleInterop: true, allowJs: true, sourceMap: true } }] },
};
export default process.env.PLAIN === '1' ? own : withTestSelection(own);
