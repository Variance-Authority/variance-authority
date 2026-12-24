import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { recordOfRun } from './select-evidence.fixture.js';

/** The runs record as it was written before a landing named the texts it ran over. */
export function forgetTexts(file: string): void {
  rewriteTexts(file, () => ({}));
}

/** The runs record as an earlier build wrote it, with the texts of its code under `texts`. */
export function renameTexts(file: string): void {
  rewriteTexts(file, (texts) => ({ texts: Object.fromEntries(Object.entries(texts).filter(([named]) => named.endsWith('.ts'))) }));
}

function rewriteTexts(file: string, as: (texts: Record<string, unknown>) => object): void {
  const runs = join(dirname(file), 'coverage.runs.json');
  const held = readFileSync(runs, 'utf8');
  if (!held.includes('"dirtyTexts"')) throw new Error(`${runs} names no text a run ran over`);
  writeFileSync(runs, JSON.stringify(JSON.parse(held, (_, value: unknown) => {
    if (typeof value !== 'object' || value === null || !('dirtyTexts' in value)) return value;
    const { dirtyTexts, ...rest } = value;
    return { ...rest, ...as(dirtyTexts as Record<string, unknown>) };
  })));
}

export const TESTS = {
  'test/far.test.ts': "import '../src/shared.js';\n",
  'test/near.test.ts': "import '../src/shared.js';\n",
};

/** Two functions, `forFar` and `forNear`, returning the expressions given. */
export function shared(far: string, near: string): string {
  return `export function forFar(n) {\n  return ${far};\n}\n\nexport function forNear(n) {\n  return ${near};\n}\n`;
}

/**
 * What a run of `names` records. A test enters the function named for it: `far` enters `forFar`.
 * `loads` names the module a test loads instead of `src/shared.ts`,
 * and with `own` a test declares its own file, as a runner does.
 */
export function run(root: string, commit: string, names: readonly string[], loads: Readonly<Record<string, string>> = {}, own = false) {
  const itself = (file: string) => [{ name: file, digest: digestString(readFileSync(join(root, file), 'utf8')) }];
  return recordOfRun(root, commit, names.map((name) => ({
    test: { file: `test/${name}.test.ts`, complete: true, startedPrograms: [], preconditions: own ? itself(`test/${name}.test.ts`) : [] },
    entered: { [loads[name] ?? 'src/shared.ts']: [`for${name[0]!.toUpperCase()}${name.slice(1)}`] },
  })));
}
