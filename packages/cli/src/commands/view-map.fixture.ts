// compass: variance-authority.reach.crossings
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { prepareCodeMap } from '@variance-authority/sense/code-map';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { encodeTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';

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
export const mappedWorkspace = (more: Readonly<Record<string, string>> = {}): Promise<string> => mapped({ ...FILES, ...more });

/** A repository whose root is its only package, with `lib` taking `src`. */
export const onePackage = (): Promise<string> =>
  mapped({
    'package.json': JSON.stringify({ name: 'solo', exports: './lib/b.ts' }),
    'src/a.ts': 'export const a = () => 1;\n',
    'lib/b.ts': "import { a } from '../src/a.js';\nexport const b = () => a();\n",
  });

/** A repository in which no manifest names a package. */
export const noPackage = (): Promise<string> => mapped({ 'src/a.ts': 'export const a = () => 1;\n' });

async function mapped(files: Readonly<Record<string, string>>): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'va-view-map-'));
  for (const [file, value] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), value);
  }
  for (const args of [['init', '--quiet'], ['add', '.'], ['commit', '-qm', 'fixture']]) {
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { cwd: root });
  }
  await prepareCodeMap(root, undefined, await updateSourceIndex(root));
  return root;
}

/** Commits `value` as the whole of `file`. */
export function commitTo(root: string, file: string, value: string): void {
  writeFileSync(join(root, file), value);
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '-qam', file], { cwd: root });
}

/** Puts `root` where its mainline, `origin/main`, was last fetched. */
export function atMainline(root: string): void {
  execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD'], { cwd: root });
  execFileSync('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], { cwd: root });
}

const FAMILIES = ['ash', 'bay', 'elm', 'fig', 'fir', 'gum', 'ink', 'ivy', 'nut', 'oak', 'rye', 'sea', 'yew'];

/**
 * More packages than one picture holds: thirteen families of ten, every package
 * taking all before it in its family, and the last of `sea` taking the last of `ink`.
 * `@t/kit` gains folders: `view` takes `model`, and `model` takes `deep/down`.
 */
export function crowded(): Readonly<Record<string, string>> {
  const files: Record<string, string> = {
    'packages/kit/src/model/index.ts': "import { down } from '../deep/down/index.js';\nexport const model = () => down();\n",
    'packages/kit/src/view/index.ts': "import { model } from '../model/index.js';\nexport const view = () => model();\n",
    'packages/kit/src/deep/down/index.ts': 'export const down = () => 1;\n',
  };
  for (const family of FAMILIES) {
    for (let at = 0; at < 10; at += 1) {
      const takes = Array.from({ length: at }, (_, to) => `${family}-${to}`);
      if (family === 'sea' && at === 9) takes.push('ink-9');
      files[`packages/${family}-${at}/package.json`] = manifest(`@t/${family}-${at}`, takes.map((name) => `@t/${name}`));
      files[`packages/${family}-${at}/src/index.ts`] = `${takes.map((name, index) => `import { it as i${index} } from '@t/${name}';\n`).join('')}export const it = () => [${takes.map((_, index) => `i${index}`).join(', ')}];\n`;
    }
  }
  return files;
}

const region = (ordinal: number, testFiles: readonly string[]) => ({ ordinal, kind: 'function' as const, digest: `b${ordinal}`, name: `f${ordinal}`, path: `f${ordinal}`, startLine: 1, endLine: 1, source: true, testFiles: [...testFiles] });
const TEST = 'packages/core/src/index.test.ts';

/** A record in which every region of `core` was entered, one of `kit`'s two, none of `app`'s, and `lone` is not named. */
export function recordWorkspace(root: string, emptyModules = false): void {
  const at = testCoverageFile(root, {});
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, Buffer.from(encodeTestCoverage({
    version: 3,
    instrumentation: 'fixture',
    tests: [
      { file: TEST, duration: 5, phases: { collect: 15, cases: 5 }, complete: true, preconditions: [] },
      { file: 'packages/core/src/zero.test.ts', duration: 0, complete: true, preconditions: [] },
      { file: 'packages/core/src/untimed.test.ts', complete: true, preconditions: [] },
      { file: 'packages/kit/src/index.test.ts', duration: 5, complete: true, preconditions: [] },
    ],
    modules: [
      { file: 'packages/app/src/index.ts', sourceDigest: 'a', instrumented: true, blocks: [region(0, [])] },
      ...(emptyModules ? [{ file: 'packages/core/src/unknown.ts', sourceDigest: 'u', instrumented: false, blocks: [] }] : []),
      { file: 'packages/core/src/index.ts', sourceDigest: 'c', instrumented: true, blocks: [region(0, [TEST, 'packages/kit/src/index.test.ts'])] },
      { file: 'packages/kit/src/index.ts', sourceDigest: 'k', instrumented: true, blocks: [region(0, [TEST]), region(1, [])] },
    ],
  })));
}
