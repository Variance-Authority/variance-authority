// compass: variance-authority.reach.crossings
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { prepareCodeMap, updateSourceIndex } from '@variance-authority/sense';
import { encodeTestCoverage, testCoverageFile } from '@variance-authority/sense/test-selection';

const manifest = (name: string, dependencies: readonly string[] = []): string =>
  JSON.stringify({ name, exports: './src/index.ts', dependencies: Object.fromEntries(dependencies.map((taken) => [taken, 'workspace:*'])) });

/** `app` takes `kit` and `core`, `kit` takes `core`, and `lone` takes nothing and is taken by nothing. */
const FILES: Readonly<Record<string, string>> = {
  'package.json': JSON.stringify({ name: 'map-fixture', private: true, workspaces: ['packages/*'] }),
  'packages/core/package.json': manifest('@t/core'),
  'packages/core/src/index.ts': 'export const core = () => 1;\n',
  'packages/core/src/index.test.ts': "import { core } from './index.js';\ncore();\n",
  'packages/core/src/dead.ts': 'export const dead = () => 0;\n',
  'packages/kit/package.json': manifest('@t/kit', ['@t/core']),
  'packages/kit/src/index.ts': "import { core } from '@t/core';\nexport const kit = () => core();\n",
  'packages/app/package.json': manifest('@t/app', ['@t/core', '@t/kit']),
  'packages/app/src/index.ts': "import { core } from '@t/core';\nimport { kit } from '@t/kit';\nexport const app = () => core() + kit();\n",
  'packages/lone/package.json': manifest('@t/lone'),
  'packages/lone/src/index.ts': 'export const lone = () => 1;\n',
};

/** A committed workspace of four packages and any `more` files, indexed, with its code map kept. */
export async function mappedWorkspace(more: Readonly<Record<string, string>> = {}): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'va-view-map-'));
  for (const [file, value] of Object.entries({ ...FILES, ...more })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), value);
  }
  for (const args of [['init', '--quiet'], ['add', '.'], ['commit', '-qm', 'fixture']]) {
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { cwd: root });
  }
  await prepareCodeMap(root, undefined, await updateSourceIndex(root));
  return root;
}

const region = (ordinal: number, testFiles: readonly string[]) => ({ ordinal, kind: 'function' as const, digest: `b${ordinal}`, name: `f${ordinal}`, path: `f${ordinal}`, startLine: 1, endLine: 1, source: true, testFiles: [...testFiles] });
const TEST = 'packages/core/src/index.test.ts';

/** A record in which every region of `core` was entered, one of `kit`'s two, none of `app`'s, and `lone` is not named. */
export function recordWorkspace(root: string): void {
  const at = testCoverageFile(root, {});
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, Buffer.from(encodeTestCoverage({
    version: 3,
    instrumentation: 'fixture',
    tests: [{ file: TEST, duration: 5, complete: true, preconditions: [] }],
    modules: [
      { file: 'packages/app/src/index.ts', sourceDigest: 'a', instrumented: true, blocks: [region(0, [])] },
      { file: 'packages/core/src/index.ts', sourceDigest: 'c', instrumented: true, blocks: [region(0, [TEST])] },
      { file: 'packages/kit/src/index.ts', sourceDigest: 'k', instrumented: true, blocks: [region(0, [TEST]), region(1, [])] },
    ],
  })));
}
