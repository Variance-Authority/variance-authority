import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { recordOfRun } from './select-evidence.fixture.js';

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
    test: { file: `test/${name}.test.ts`, complete: true, preconditions: own ? itself(`test/${name}.test.ts`) : [] },
    entered: { [loads[name] ?? 'src/shared.ts']: [`for${name[0]!.toUpperCase()}${name.slice(1)}`] },
  })));
}
