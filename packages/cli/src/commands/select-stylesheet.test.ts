import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { indexOutput } from './index-command.js';
import { selectSuite } from './select-command.js';
import { moduleOf } from './select-leg-record.fixture.js';

/**
 * `variance select` over a stylesheet imported by a component the recording
 * left out, as an `include` of `src/page.ts` alone does: page ← card ← card.css
 * ← vars.css. The record answers at `page.ts`, the nearest file it holds.
 */
const PAGE = 'test/page.test.ts';
const MOCKS = 'test/mocks.test.ts';
const APART = 'test/apart.test.ts';
const PAGE_SOURCE = "import { card } from './card';\nexport const page = (): string => card;\n";

const FILES = {
  'package.json': JSON.stringify({ name: 'fixture', private: true }),
  'src/page.ts': PAGE_SOURCE,
  'src/card.ts': "import './card.css';\nexport const card = 'card';\n",
  'src/card.css': "@import './vars.css';\n.card { color: red; }\n",
  'src/vars.css': ':root { --gap: 1px; }\n',
  [PAGE]: "import { page } from '../src/page';\nexport const seen = page();\n",
  [MOCKS]: "import { vi } from 'vitest';\nimport { page } from '../src/page';\nvi.mock('../src/card', () => ({ card: 'mock' }));\nexport const seen = page();\n",
  [APART]: 'export const seen = 1;\n',
};

describe('a stylesheet behind a module the record does not hold', () => {
  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-stylesheet-cache-')));
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    ['the stylesheet it imports', 'src/card.css', "@import './vars.css';\n.card { color: blue; }\n"],
    ['a stylesheet only that stylesheet imports', 'src/vars.css', ':root { --gap: 2px; }\n'],
  ])('runs the test that reaches it for %s, and skips one that mocks the module or imports neither', async (_which, file, text) => {
    const root = await recorded();

    writeFileSync(join(root, file), text);

    expect([...(await selectSuite({ root })).skip].sort()).toEqual([APART, MOCKS]);
  });
});

async function recorded(): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'va-select-stylesheet-'));
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '--quiet', '--initial-branch', 'main');
  git('config', 'user.email', 'fixture@example.test');
  git('config', 'user.name', 'Fixture');
  for (const [file, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  git('add', '-A');
  git('commit', '--quiet', '-m', 'recorded');
  await writeTestCoverage(testCoverageFile(root), {
    version: 3,
    instrumentation: 'fixture',
    commit: git('rev-parse', 'HEAD'),
    tests: [APART, MOCKS, PAGE].map((file) => ({ file, complete: true, preconditions: [] })),
    modules: [moduleOf('src/page.ts', PAGE_SOURCE, 2, [MOCKS, PAGE], 'page')],
  });
  await indexOutput({ cwd: root });
  return root;
}
