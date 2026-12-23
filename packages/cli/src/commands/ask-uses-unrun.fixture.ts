// compass: variance-authority.report.agent-surface

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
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
export const SOURCES: Record<string, string> = {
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
  // The one test that imports `mocked` runs a mock in its place, so the load recorded is not this file's.
  'src/mocked.ts': `${imported}\nexport const mocked = format('mocked');\n`,
  // No case ran line 3 either, and it uses the name only as a type.
  'src/shape.ts': `${imported.replace('import', 'import type')}\nexport function shape(): unknown {\n  const kept: typeof format | undefined = undefined;\n  return kept;\n}\n`,
  // A member of `Port`, and an export of the addon that `Port` declares: line 3 ran, and lines 6 and 9 did not.
  'Cargo.toml': '[package]\nname = "addon"\nversion = "0.1.0"\n',
  'src/lib.rs': 'mod walk;\n#[napi]\npub fn region_guards() {}\n',
  'src/walk.rs': 'use crate::region_guards;\n\npub fn walk() {\n    region_guards();\n}\n',
  'src/port.ts': 'export interface Port {\n  send(): unknown;\n  regionGuards(): unknown;\n}\n',
  'src/member.ts': [
    "import type { Port } from './port';",
    'export function first(port: Port): unknown {',
    '  return port.send();',
    '}',
    'export function second(port: Port): unknown {',
    '  return port.send();',
    '}',
    'export function third(port: Port): unknown {',
    '  return port.regionGuards();',
    '}',
    '',
  ].join('\n'),
  'test/page.test.ts': "import '../src/page';\nimport '../src/checks';\nimport '../src/member';\n",
  'test/header.test.ts': "import '../src/page';\n",
  'test/menu.test.ts': "import '../src/menu';\n",
  'test/mocked.test.ts': "import { vi } from 'vitest';\nimport '../src/mocked';\nvi.mock('../src/mocked', () => ({ mocked: 1 }));\n",
};

const TESTS: readonly { readonly id: string; readonly file: string; readonly name: string; readonly stopped?: boolean }[] = [
  { id: 't0', file: 'test/page.test.ts', name: 'renders the page', stopped: false },
  { id: 't1', file: 'test/header.test.ts', name: 'renders the closed header', stopped: false },
  { id: 't2', file: 'test/menu.test.ts', name: 'opens the menu', stopped: true },
  { id: 't3', file: 'test/mocked.test.ts', name: 'runs the mock', stopped: false },
];

export const region = (kind: string, name: string, startLine: number, endLine: number, entered: readonly number[], loaded = false) => ({
  kind, name, path: `${kind}#${startLine}`, startLine, endLine, source: true,
  ...(loaded ? { loaded: true as const } : {}),
  crossings: entered.map((test) => ({ test, distance: 0 })),
});

const MODULES: Record<string, ReturnType<typeof region>[]> = {
  'src/format.ts': [region('function', 'format', 1, 3, [0])],
  'src/page.ts': [region('function', 'page', 2, 4, [0]), region('function', 'header', 5, 10, [1]), region('branch', 'header', 6, 8, [])],
  'src/menu.ts': [region('function', 'menu', 2, 4, [])],
  'src/checks.ts': [region('module', '', 1, 4, [], true), region('function', 'checks', 2, 4, [])],
  'src/member.ts': [region('function', 'first', 2, 4, [0]), region('function', 'second', 5, 7, []), region('function', 'third', 8, 10, [])],
  'src/shape.ts': [region('function', 'shape', 2, 5, [])],
  'src/mocked.ts': [region('module', '', 1, 2, [], true)],
};

/** What one recording holds, where it differs from every test at the commit over the committed texts. */
interface Recording {
  /** The suite of `variance.config.json` it belongs to, or the only one of a checkout that declares none. */
  readonly suite?: string;
  /** The commit it names. */
  readonly commit?: string;
  /** The files whose regions a case entered; every other region is recorded as entered by none. */
  readonly entered?: readonly string[];
  /** Whether it keeps how each test ended. */
  readonly ends?: boolean;
  /** The files it names no text for. */
  readonly textless?: readonly string[];
  /** The regions of the files it holds other ones for. */
  readonly blocks?: Record<string, ReturnType<typeof region>[]>;
}

/** The texts in place of the committed ones of the files it names. */
type Texts = Readonly<Record<string, string>>;

function written(root: string, texts: Texts): void {
  for (const [path, text] of Object.entries(texts)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

/** Runs `variance index`, which exits with `code`: a question reads the generation it published. */
export async function reindexed(code = EXIT_CLEAN): Promise<void> {
  expect(await main(['index'], { out: () => {}, err: () => {} })).toBe(code);
}

/** A checkout of the sources above and `more`, committed, then edited to `edited`, and indexed. No case has run. */
export async function used({ more = {}, edited = {} }: { readonly more?: Texts; readonly edited?: Texts } = {}): Promise<string> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-uses-unrun-')));
  git(root, ['init', '--quiet', '--initial-branch', 'main']);
  process.chdir(root);
  written(root, { ...SOURCES, ...more });
  git(root, ['add', '.']);
  git(root, ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', 'commit', '--quiet', '-m', 'recorded']);
  written(root, edited);
  await reindexed();
  return root;
}

/** Where `suite` keeps its recording in the checkout at `root`. */
export function recordingOf(root: string, suite?: string): string {
  return testCoverageFile(root, suite === undefined ? {} : { suite });
}

/** Records the four tests over the texts the checkout at `root` holds now. */
export async function record(root: string, { suite, commit = git(root, ['rev-parse', 'HEAD']), entered, ends = true, textless = [], blocks: own = {} }: Recording = {}): Promise<void> {
  const modules = Object.entries({ ...MODULES, ...own }).map(([file, blocks]) => ({
    file,
    blocks: entered === undefined || entered.includes(file) ? blocks : blocks.map((block) => ({ ...block, crossings: [] })),
  }));
  const tests = ends ? TESTS : TESTS.map(({ stopped: _, ...test }) => test);
  const at = recordingOf(root, suite);
  mkdirSync(dirname(at), { recursive: true });
  await writeTestCoverage(at, {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit,
    tests: tests.map(({ file, stopped }) => ({ file, complete: stopped === false, preconditions: [] })),
    modules: modules.map(({ file, blocks }) => ({
      file,
      sourceDigest: digestString(readFileSync(join(root, file), 'utf8')),
      instrumented: !textless.includes(file),
      blocks: blocks.map(({ crossings, ...block }, ordinal) => ({
        ...block, ordinal, digest: `block:${file}:${ordinal}`, testFiles: crossings.map(({ test }) => TESTS[test]?.file ?? ''),
      })),
    })),
  }, { index: encodeAsSetExecutionIndex({ tests, modules }) });
}

/** Keeps the text `file` holds now beside the recording, as a landing over an uncommitted edit does. */
export function kept(root: string, file: string): void {
  const text = readFileSync(join(root, file), 'utf8');
  const at = join(dirname(recordingOf(root)), '.texts', digestString(text).replace(/^[^:]+:/u, ''));
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, text);
}
