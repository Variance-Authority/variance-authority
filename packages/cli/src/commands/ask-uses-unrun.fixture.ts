// compass: variance-authority.report.agent-surface

import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { expect } from 'vitest';
import { main } from '../bin.js';
import { EXIT_CLEAN } from '../exit.js';
import { git } from './review-fixture.js';

const imported = "import { format } from './format';";

/** Every file that uses `format`, and the tests that import them. */
const SOURCES: Record<string, string> = {
  'package.json': JSON.stringify({ name: 'resonance', private: true }),
  'src/format.ts': 'export function format(value: unknown): unknown {\n  return value;\n}\n',
  // `page` runs on line 3. `header` runs, and its branch on line 7 does not.
  'src/page.ts': [
    imported,
    'export function page(): unknown {',
    "  return format('page');",
    '}',
    'export function header(open: boolean): unknown {',
    '  if (open) {',
    "    return format('open');",
    '  }',
    "  return 'closed';",
    '}',
    '',
  ].join('\n'),
  // The one case that imports `menu` stopped before it called it.
  'src/menu.ts': `${imported}\nexport function menu(): unknown {\n  return format('menu');\n}\n`,
  // Line 2 runs as the file loads; the callback that starts on it never does.
  'src/checks.ts': `${imported}\nexport const checks = format((value: unknown) => {\n  return value;\n});\n`,
  // No recording holds this file.
  'src/idle.ts': `${imported}\nexport function idle(): unknown {\n  return format('idle');\n}\n`,
  'src/shape.ts': `${imported.replace('import', 'import type')}\nexport type Shape = typeof format;\n`,
  'test/page.test.ts': "import '../src/page';\nimport '../src/checks';\n",
  'test/header.test.ts': "import '../src/page';\n",
  'test/menu.test.ts': "import '../src/menu';\n",
};

const TESTS = [
  { id: 't0', file: 'test/page.test.ts', name: 'renders the page', stopped: false },
  { id: 't1', file: 'test/header.test.ts', name: 'renders the closed header', stopped: false },
  { id: 't2', file: 'test/menu.test.ts', name: 'opens the menu', stopped: true },
];

const region = (kind: string, name: string, startLine: number, endLine: number, entered: readonly number[], loaded = false) => ({
  kind, name, path: `${kind}#${startLine}`, startLine, endLine, source: true,
  ...(loaded ? { loaded: true as const } : {}),
  crossings: entered.map((test) => ({ test, distance: 0 })),
});

const MODULES: Record<string, ReturnType<typeof region>[]> = {
  'src/format.ts': [region('function', 'format', 1, 3, [0])],
  'src/page.ts': [region('function', 'page', 2, 4, [0]), region('function', 'header', 5, 10, [1]), region('branch', 'header', 6, 8, [])],
  'src/menu.ts': [region('function', 'menu', 2, 4, [])],
  'src/checks.ts': [region('module', '', 1, 4, [], true), region('function', 'checks', 2, 4, [])],
};

/**
 * A checkout of the sources above, indexed, with a recording of the three
 * tests at the commit the sources are written at, or none when `recording` is
 * false.
 */
export async function usedAndRecorded({ recording = true }: { readonly recording?: boolean } = {}): Promise<string> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-uses-unrun-')));
  git(root, ['init', '--quiet', '--initial-branch', 'main']);
  process.chdir(root);
  for (const [path, text] of Object.entries(SOURCES)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  git(root, ['add', '.']);
  git(root, ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', 'commit', '--quiet', '-m', 'recorded']);
  // A question reads the generation `variance index` published.
  expect(await main(['index'], { out: () => {}, err: () => {} })).toBe(EXIT_CLEAN);
  if (!recording) return root;
  const modules = Object.entries(MODULES).map(([file, blocks]) => ({ file, blocks }));
  await writeTestCoverage(testCoverageFile(root), {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit: git(root, ['rev-parse', 'HEAD']),
    tests: TESTS.map(({ file, stopped }) => ({ file, complete: !stopped, preconditions: [] })),
    modules: modules.map(({ file, blocks }) => ({
      file,
      sourceDigest: digestString(SOURCES[file] ?? ''),
      instrumented: true,
      blocks: blocks.map(({ crossings, ...block }, ordinal) => ({
        ...block, ordinal, digest: `block:${file}:${ordinal}`, testFiles: crossings.map(({ test }) => TESTS[test]?.file ?? ''),
      })),
    })),
  }, { index: encodeAsSetExecutionIndex({ tests: TESTS, modules }) });
  return root;
}
