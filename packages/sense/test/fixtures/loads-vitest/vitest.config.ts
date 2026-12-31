import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/vitest';
import { defineConfig } from 'vitest/config';

// A module that uses its imports as it loads, beside one only the setup file loads.
const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
if (coverageFile === undefined) throw new Error('VARIANCE_AUTHORITY_COVERAGE is required');

export default withTestSelection(
  defineConfig({
    root,
    test: {
      include: ['test/*.case.ts'],
      environment: 'node',
      setupFiles: ['./src/setup.ts'],
    },
  }),
  {
    coverageFile,
    include: (file) => file.startsWith(source),
    mode: process.env['LOADS_MODE'] === 'entries' ? 'entries' : 'presence',
  },
);
