import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/vitest';

// Two projects over one test file, told apart by an environment variable and a module of its own, and
// a third that takes other files.
const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
if (coverageFile === undefined) throw new Error('VARIANCE_AUTHORITY_COVERAGE is required');

const wrapped = (test: object, config: object = {}) =>
  withTestSelection({ root, test, ...config }, { coverageFile, include: (file) => file.startsWith(source) });
const project = (name: string) => wrapped(
  { name, include: ['test/*.case.ts'], env: { WHICH: name } },
  { resolve: { alias: { '#own': resolve(source, `for-${name}.ts`) } } },
);

export default wrapped({
  projects: [project('mobile'), project('desktop'), wrapped({ name: 'elsewhere', include: ['elsewhere/*.case.ts'] })],
});
