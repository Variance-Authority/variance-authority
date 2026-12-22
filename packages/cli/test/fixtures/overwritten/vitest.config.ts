import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/vitest';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');

export default withTestSelection(
  defineConfig({ root, test: { include: ['src/*.test.ts'], environment: 'node' } }),
  { coverageFile: process.env['VARIANCE_AUTHORITY_COVERAGE']!, include: (file) => file.startsWith(source) && !file.endsWith('.test.ts') },
);
