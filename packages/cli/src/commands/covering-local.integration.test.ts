import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import '../bin.fixture.js';
import { flagsFor, synopsisFor } from '../usage.js';
import type { Covering } from './covering.js';
import { coveringAnswer } from './covering-suites.js';
import { formatCovering } from './covering-text.js';
import { checkout, vitest } from './covering-overwritten.fixture.js';

const executable = fileURLToPath(new URL('../../dist/variance', import.meta.url));

// Two test files ran at the commit, and one of them ran again over an edit
// that was not committed. The first run is in the commits' record and the
// second in the local one, and a question about the file is asked of both.

const SOURCE = `export function near(value: number): number {
  return value * 2;
}

export function far(value: number): number {
  return value + 1;
}
`;

const EDITED = SOURCE.replace('  return value * 2;', `  if (value > 0) {
    return value * 3;
  }
  return 0;`);

const tests = (name: 'near' | 'far', body: string): string => `import { expect, it } from 'vitest';
import { ${name} } from './a.js';

it('${name} answers', () => expect(typeof ${body}).toBe('number'));
`;

const ask = async (root: string, ...argv: string[]): Promise<{ readonly answer: Covering; readonly text: string }> => {
  const answer = await coveringAnswer(parseCoveringArgs(readFlags(['--root', root, ...argv], 'covering', flagsFor('covering'), synopsisFor('covering')))) as Covering;
  return { answer, text: formatCovering(answer, 'text', Date.now()) };
};

/** What the command prints, started as a person starts it. */
const printed = (root: string, ...argv: string[]): string =>
  execFileSync(executable, ['covering', '--root', root, ...argv], { encoding: 'utf8', env: process.env });

describe('a file one test ran over an edit and another ran at the commit', () => {
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  let root: string;
  let cache: string;

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-covering-local-cache-'));
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
    root = await checkout({ 'src/a.ts': SOURCE, 'src/near.test.ts': tests('near', 'near(2)'), 'src/far.test.ts': tests('far', 'far(2)') });
    await vitest(root);
    await writeFile(join(root, 'src/a.ts'), EDITED);
    await vitest(root, 'src/near.test.ts');
    await updateSourceIndex(root);
  }, 120_000);

  afterAll(async () => {
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await Promise.all([root, cache].map((path) => rm(path, { recursive: true, force: true })));
  });

  it('names the test that ran the edited line, and the one that ran the line the edit left alone', async () => {
    expect((await ask(root, '--file', 'src/a.ts', '--line', '3')).text).toContain('near answers');
    expect((await ask(root, '--file', 'src/a.ts', '--line', '9')).text).toContain('far answers');
  });

  it('gives the command the same tests to run', () => {
    expect(printed(root, '--file', 'src/a.ts', '--line', '3', '--format', 'refs')).toContain('src/near.test.ts');
    expect(printed(root, '--file', 'src/a.ts', '--line', '9', '--format', 'refs')).toContain('src/far.test.ts');
  });

  it('says of a line that ran only in a text since written over that it is not known', async () => {
    const edited = await readFile(join(root, 'src/a.ts'), 'utf8');
    await writeFile(join(root, 'src/a.ts'), edited.replace('value * 3', 'value * 4'));
    try {
      const { text } = await ask(root, '--file', 'src/a.ts', '--line', '2');
      expect(text).not.toContain('near answers');
      expect(text).not.toMatch(/No named test covered|unwalked/);
      expect(text).toMatch(/not known|unknown/);
    } finally {
      await writeFile(join(root, 'src/a.ts'), edited);
    }
  });

  it('answers from the run at the commit once the edit is undone', async () => {
    const edited = await readFile(join(root, 'src/a.ts'), 'utf8');
    await writeFile(join(root, 'src/a.ts'), SOURCE);
    try {
      expect((await ask(root, '--file', 'src/a.ts', '--line', '2')).text).toMatch(/1 named test covered line 2[^]*near answers/);
      expect((await ask(root, '--file', 'src/a.ts', '--line', '6')).text).toMatch(/1 named test covered line 6[^]*far answers/);
    } finally {
      await writeFile(join(root, 'src/a.ts'), edited);
    }
  });

  it('names a test that came to run a line by an edit of the test alone', async () => {
    const [edited, far] = await Promise.all(['src/a.ts', 'src/far.test.ts'].map((file) => readFile(join(root, file), 'utf8')));
    await writeFile(join(root, 'src/a.ts'), SOURCE);
    await writeFile(join(root, 'src/far.test.ts'), tests('near', 'near(3)'));
    try {
      await vitest(root, 'src/far.test.ts');
      expect(printed(root, '--file', 'src/a.ts', '--line', '2', '--format', 'refs')).toContain('src/far.test.ts');
    } finally {
      await writeFile(join(root, 'src/a.ts'), edited!);
      await writeFile(join(root, 'src/far.test.ts'), far!);
    }
  });
});
