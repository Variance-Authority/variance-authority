import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import type { TestCoverage } from '@variance-authority/sense/coverage';

export const NEAR = 'test/near.test.ts';
export const MID = 'test/mid.test.ts';
export const FAR = 'test/far.test.ts';
export const GHOST = 'test/ghost.test.ts';
export const IDLE = 'test/idle.test.ts';
export const WHOLE = [FAR, GHOST, IDLE, MID, NEAR];

export const WIDGET = ['export function widget(): string {', "  return 'a';", '}', ''].join('\n');
export const CALLER = ["import { widget } from './widget';", 'export const caller = (): string => widget();', ''].join('\n');
/** Two functions: a test that did not run whole entered the first, and nothing entered the second. */
export const SPARE = ['export function untouched(): string {', "  return 'a';", '}', 'export function spare(): string {', "  return 'b';", '}', ''].join('\n');
export const PARTIAL = 'test/partial.test.ts';
export const OUTER = ["import { caller } from './caller';", 'export const outer = (): string => caller();', ''].join('\n');

/** A widget, a caller of it and a caller of that, with one test at each distance and two more. */
export function checkout(extra: Readonly<Record<string, string>> = {}): { root: string; head: string } {
  const root = mkdtempSync(join(tmpdir(), 'va-select-leg-'));
  const git = (args: readonly string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git(['init', '--quiet', '--initial-branch', 'main']);
  git(['config', 'user.email', 'fixture@example.test']);
  git(['config', 'user.name', 'Fixture']);
  const files: Record<string, string> = {
    'src/widget.ts': WIDGET,
    'src/caller.ts': CALLER,
    'src/outer.ts': OUTER,
    [NEAR]: "import { widget } from '../src/widget';\nwidget();\n",
    [MID]: "import { caller } from '../src/caller';\ncaller();\n",
    [FAR]: "import { outer } from '../src/outer';\nouter();\n",
    // Loads the widget by a path no import names, so no executed path is measured.
    [GHOST]: "await import(['..', 'src', 'widget'].join('/'));\n",
    [IDLE]: 'export {};\n',
    ...extra,
  };
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  git(['add', '-A']);
  git(['commit', '--quiet', '-m', 'the text these line numbers are coordinates in']);
  return { root, head: git(['rev-parse', 'HEAD']) };
}

/** One module whose every region ran under `testFiles`; `named` is a function spanning the whole text. */
export function moduleOf(file: string, text: string, lines: number, testFiles: readonly string[], named?: string): TestCoverage['modules'][number] {
  const region = { source: true, startLine: 1, endLine: lines, testFiles: [...testFiles] };
  return {
    file,
    sourceDigest: digestString(text),
    instrumented: true,
    blocks: [
      { ...region, ordinal: 0, kind: 'module', digest: digestString(file), name: file, path: 'module' },
      ...(named === undefined
        ? []
        : [{ ...region, ordinal: 1, kind: 'function' as const, owner: 0, digest: digestString(named), name: named, path: named }]),
    ],
  };
}

export function snapshot(commit: string): TestCoverage {
  return {
    version: 3,
    instrumentation: 'fixture',
    commit,
    tests: WHOLE.map((file) => ({ file, complete: true, preconditions: [] })),
    modules: [
      moduleOf('src/widget.ts', WIDGET, 3, [FAR, GHOST, MID, NEAR], 'widget'),
      moduleOf('src/caller.ts', CALLER, 2, [FAR, MID]),
      moduleOf('src/outer.ts', OUTER, 2, [FAR]),
    ],
  };
}

/** `src/spare.ts`, as a run that skipped some of `PARTIAL`'s cases recorded it. */
export function spareModule(): TestCoverage['modules'][number] {
  const block = { source: true, testFiles: [PARTIAL] };
  return {
    file: 'src/spare.ts',
    sourceDigest: digestString(SPARE),
    instrumented: true,
    blocks: [
      { ...block, ordinal: 0, kind: 'module', digest: digestString('src/spare.ts'), name: 'src/spare.ts', path: 'module', startLine: 1, endLine: 6 },
      { ...block, ordinal: 1, kind: 'function', owner: 0, digest: digestString('untouched'), name: 'untouched', path: 'untouched', startLine: 1, endLine: 3 },
      { ...block, ordinal: 2, kind: 'function', owner: 0, digest: digestString('spare'), name: 'spare', path: 'spare', startLine: 4, endLine: 6, testFiles: [] },
    ],
  };
}
