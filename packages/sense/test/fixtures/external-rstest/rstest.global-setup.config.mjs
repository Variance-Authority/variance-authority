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
const withSetup = withTestSelection({
  root,
  globals: true,
  include: ['test/uses-global-setup.ts'],
  extends: [{ globalSetup: ['<rootDir>/test/global-setup.mjs'] }],
}, selection);
const sibling = withTestSelection({
  root,
  name: 'sibling',
  globals: true,
  include: ['test/gamma.injected.ts'],
}, selection);

export default withTestSelection({ root, projects: [withSetup, sibling] }, { coverageFile });
