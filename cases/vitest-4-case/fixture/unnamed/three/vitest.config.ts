import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/vitest';

// Sets no name, so Vitest names the project after this directory.
export default withTestSelection(
  { root: fileURLToPath(new URL('.', import.meta.url)), test: { include: ['../../two.case.ts'] } },
  { coverageFile: process.env['VARIANCE_AUTHORITY_COVERAGE']!, include: (file) => file.endsWith('/add.ts') },
);
