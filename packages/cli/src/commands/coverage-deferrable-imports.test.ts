import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import type { DeferrableImport } from '@variance-authority/sense/coverage-count';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { deferrableImportsLines, deferrableImportsMarkdown } from './coverage-deferrable-imports-text.js';

const TEXTS: Readonly<Record<string, string>> = {
  'src/routes.tsx': `import { memo } from 'react';
import { Chart } from './chart';
import { Dialog } from './dialog';

export const LazyChart = memo(Chart);
export function Page() {
  return <Dialog />;
}
`,
  'src/chart.tsx': `import { scale } from './scale';\nexport function Chart() { return scale(1); }\n${'// a line\n'.repeat(398)}`,
  'src/scale.ts': `export function scale(by: number) { return by; }\n${'// a line\n'.repeat(99)}`,
  'src/dialog.tsx': `export function Dialog() { return null; }\n${'// a line\n'.repeat(299)}`,
};
const TEST = "import { Page } from './routes';\nPage();\n";

const RUNS = 'a static import runs what it imports when the file loads, whatever uses it: import it lazily, and move the use into a function';
const SMALLER = 'smaller ones are not named: `--from <dir>` asks about one directory';
const LEFT_OUT = 'not counted: code that another static import loads too or that waits behind an `import()`, installed packages, and what a test file imports itself; code a setup file loads too is counted; an import that adds no code by itself has no row';

async function ask(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => (out += text), err: (text) => (err += text) });
  return { code, out, err };
}

let cache: string;
let root: string;
let previous: string | undefined;

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-deferrable-cache-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  root = await mkdtemp(join(tmpdir(), 'variance-deferrable-'));
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(join(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
  await mkdir(join(root, 'src'));
  for (const [file, text] of Object.entries({ ...TEXTS, 'src/a.test.ts': TEST })) await writeFile(join(root, file), text);
  // The index is published first: in CI a command reads one, and never makes it.
  await updateSourceIndex(root);
  const at = testCoverageFile(root, { suite: 'unit' });
  await mkdir(dirname(at), { recursive: true });
  const loaded = ['src/a.test.ts'];
  await writeTestCoverage(at, {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: [{ file: 'src/a.test.ts', complete: true, preconditions: [] }],
    modules: Object.entries(TEXTS).map(([file, text]) => ({
      file, sourceDigest: digestString(text), instrumented: true,
      blocks: [{
        ordinal: 0, kind: 'module' as const, digest: digestString(file), name: '', path: 'module',
        startLine: 1, endLine: text.split('\n').length - 1, source: true, testFiles: loaded, loadedBy: loaded,
      }],
    })),
  }, {
    index: encodeExecutionIndex({
      tests: [{ id: 'a', file: 'src/a.test.ts', name: 'one', stopped: false }],
      modules: Object.keys(TEXTS).map((file) => ({ file, blocks: [] })),
    }),
  });
});

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  await rm(cache, { recursive: true, force: true });
  await rm(root, { recursive: true, force: true });
});

describe('coverage --deferrable-imports', () => {
  it('names the import a top-level call holds, with its line and all it brings in, and not one a component uses', async () => {
    const answer = await ask(['coverage', '--root', root, '--deferrable-imports', '--format', 'json']);

    expect(answer.err).toBe('');
    expect(JSON.parse(answer.out)).toMatchObject({
      deferrableImports: {
        imports: [
          { file: 'src/routes.tsx', imported: 'src/chart.tsx', uses: [{ name: 'Chart', line: 5 }], lines: 500, testFiles: 1 },
        ],
        more: false,
        unread: [],
      },
    });
  });

  it('says that the import runs its target until it is lazy, and what the size leaves out', async () => {
    const answer = await ask(['coverage', '--root', root, '--deferrable-imports']);

    expect(answer.code).toBe(0);
    expect(answer.out).toContain('imports only the top level uses: 1 in 1 file\n');
    expect(answer.out).toMatch(/src\/routes\.tsx -> src\/chart\.tsx\s+500\s+1\s+Chart 5\n/u);
    expect(answer.out).toContain(RUNS);
    expect(answer.out).toContain(LEFT_OUT);
  });

  it('says nothing of imports when it was not asked', async () => {
    const answer = await ask(['coverage', '--root', root, '--format', 'json']);

    expect(JSON.parse(answer.out)).not.toHaveProperty('deferrableImports');
  });

  it.each(['html', 'badge'])('refuses --format %s, which draws none of it', async (format) => {
    const answer = await ask(['coverage', '--root', root, '--deferrable-imports', '--format', format]);

    expect(answer.code).toBe(2);
    expect(answer.err).toContain('draws no imports');
  });
});

describe('the deferrable-imports list', () => {
  const held = (at: number, uses = 1): DeferrableImport => ({
    file: 'src/a.ts', imported: `src/${at}.ts`, lines: 1200, testFiles: 2,
    uses: Array.from({ length: uses }, (_, line) => ({ name: 'Page', line: line + 1 })),
  });

  it('names five uses of each import, and says when smaller imports were left out', () => {
    const answer = { imports: Array.from({ length: 20 }, (_, at) => held(at, 7)), more: true, unread: [] };

    expect(deferrableImportsLines(answer).filter((line) => line.endsWith('Page 5 and 2 more'))).toHaveLength(20);
    expect(deferrableImportsLines(answer)).toContain(`  ${SMALLER}`);
    expect(deferrableImportsMarkdown(answer)).toContain(SMALLER);
  });

  it('is a closed table in markdown, with what was not read under it', () => {
    expect(deferrableImportsMarkdown({ imports: [held(1)], more: false, unread: [{ file: 'src/b.ts', why: 'it does not parse' }] })).toEqual([
      '', '<details><summary>Imports only the top level uses</summary>', '',
      '**imports only the top level uses**: 1 in 1 file', '',
      '| Import | Lines | Test files | Used at |', '|---|--:|--:|---|',
      '| `src/a.ts -> src/1.ts` | 1,200 | 2 | `Page 1` |',
      '', RUNS, '', LEFT_OUT, '', 'not read, so what holds their imports is not known: src/b.ts (it does not parse)', '', '</details>',
    ]);
  });

  it('says what a static import does when it found nothing', () => {
    const none = 'no import was found that only the top level of its file uses and that alone brings code in';
    expect(deferrableImportsLines({ imports: [], more: false, unread: [] })).toEqual([none, `  ${RUNS}`, `  ${LEFT_OUT}`]);
    expect(deferrableImportsMarkdown({ imports: [], more: false, unread: [] })).toEqual(['', none, '', RUNS, '', LEFT_OUT]);
  });
});
