import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/vitest';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
if (coverageFile === undefined) throw new Error('VARIANCE_AUTHORITY_COVERAGE is required');

const mode = process.env['FIXTURE_PROJECTS'] === 'types' ? 'loads' : 'presence';

export const wrapped = (test: object, config: object = {}) =>
  withTestSelection({ root, test, ...config }, { coverageFile, mode, include: (file) => file.startsWith(source) });

/** A project over the one test file, told from the others by an environment variable and a module of its own. */
export const project = (name: string) => wrapped(
  { name, include: ['test/*.case.ts'], env: { WHICH: name } },
  { resolve: { alias: { '#own': resolve(source, `for-${name}.ts`) } } },
);
