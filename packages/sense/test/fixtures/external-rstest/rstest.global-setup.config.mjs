import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/rstest';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
if (coverageFile === undefined) {
  throw new Error('VARIANCE_AUTHORITY_COVERAGE is required');
}

const selection = { coverageFile, include: (file) => file.startsWith(source), preconditions: ['rstest.global-setup.config.mjs'] };
const base = withTestSelection({ root, name: 'withSetup', globals: true }, selection);
const withSetup = {
  extends: [base, { globalSetup: ['<rootDir>/test/global-setup.mjs'] }],
  include: ['test/uses-global-setup-dom.ts', 'test/uses-global-setup.ts'],
};
const sibling = {
  extends: [base],
  name: 'sibling',
  include: ['test/gamma.injected.ts'],
};

export default withTestSelection({ root, projects: [withSetup, sibling] }, { coverageFile });
