import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { VITEST_SELECTION } from '../../../../tools/runner-selection.js';
import { committedCheckout, repository } from './committed-checkout.fixture.js';

const CONFIG = `${VITEST_SELECTION}import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');

export default withTestSelection(
  defineConfig({ root, test: { include: ['src/*.test.ts'], environment: 'node' } }),
  { coverageFile: process.env['VARIANCE_AUTHORITY_COVERAGE']!, include: (file) => file.startsWith(source) && !file.endsWith('.test.ts') },
);
`;

export const vitest = (root: string, ...argv: string[]) => promisify(execFile)(
  process.execPath,
  [resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--config', resolve(root, 'vitest.config.ts'), ...argv],
  { cwd: root, env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: testCoverageFile(root) } },
);

/** A committed checkout of `files` beside the repository's modules, with a vitest config that records the source. */
export const checkout = (files: Readonly<Record<string, string>>): Promise<string> =>
  committedCheckout('variance-covering-overwritten-', {
    'package.json': '{ "name": "overwritten-fixture", "private": true, "type": "module" }\n',
    'vitest.config.ts': CONFIG,
    ...files,
  });

const BRANCHED = `export function gamma(value: number): number {
  if (value > 0) {
    return value - 1;
  }
  return 0;
}

export function negative(value: number): number {
  return value < 0 ? 1 : 0;
}
`;

const GAMMA = `import { describe, expect, it } from 'vitest';
import { gamma } from './a.js';

describe('a', () => {
  it('gamma subtracts', () => expect(gamma(2)).toBe(1));
  it('gamma zero', () => expect(gamma(0)).toBe(0));
});
`;

// A full run, an edit inside the branch of `gamma`, and a run of the one case
// that calls `gamma` without taking it, over the edited text. The case that
// took the branch ran it in the committed text, so which case runs the branch
// now is not known, though a case called into `gamma` over this text.
export async function branchCutAway(): Promise<string> {
  const root = await checkout({ 'src/a.ts': BRANCHED, 'src/a.test.ts': GAMMA });
  await vitest(root);
  await writeFile(join(root, 'src/a.ts'), BRANCHED.replace('return value - 1;', 'return value - 1 + 0;'));
  await vitest(root, 'src/a.test.ts', '-t', 'gamma zero');
  await updateSourceIndex(root);
  return root;
}
