import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { declaredSuites } from '@variance-authority/sense/test-selection';
import { withTestSelection } from '@variance-authority/sense/vitest';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');
// The repository declares its suites, so the fixture records as the first of
// them, into whichever cache the run is given: `proves` gives each of its runs
// one of its own.
const suite = declaredSuites(resolve(root, '../../../../..'))?.[0]?.name;

export default withTestSelection(
  defineConfig({
    root,
    test: { include: ['test/*.case.ts'], exclude: ['test/projects.case.ts'], environment: 'node' },
  }),
  {
    ...(suite === undefined ? {} : { suite }),
    // One test file is a `describe.concurrent`, which needs the async context.
    continuations: true,
    include: (file) => file.startsWith(source),
  },
);
