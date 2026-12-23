import { withTestSelection } from '@variance-authority/sense/vitest';

// Two projects that run one file and set no name.
export default withTestSelection(
  { test: { projects: ['unnamed/*'] } },
  { coverageFile: process.env['VARIANCE_AUTHORITY_COVERAGE']!, include: (file) => file.endsWith('/add.ts') },
);
