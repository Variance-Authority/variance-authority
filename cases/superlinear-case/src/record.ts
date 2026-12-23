/// <depends path="../fixture/scenarios/dispatch-driven.test.js" />
/// <depends path="../fixture/scenarios/dispatch-global.test.js" />
/// <depends path="../fixture/scenarios/dispatch-indexed.test.js" />
/// <depends path="../fixture/scenarios/dispatches-only.test.js" />
/// <depends path="../fixture/scenarios/listening-rows.test.js" />
/// <depends path="../fixture/scenarios/mounted-rows-only.test.js" />
/// <depends path="../fixture/scenarios/react-placement.test.js" />
/// <depends path="../../../packages/cli/src/bin.ts" />
/// <depends path="../../../packages/sense/src/test-selection/vitest.ts" />

import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { foundAll, sizeOf, type Mark } from './score.js';

const here = import.meta.dirname;
const repository = resolve(here, '../../..');
const require = createRequire(import.meta.url);
const packageOf = (name: string) => dirname(require.resolve(`${name}/package.json`));

/** A library the inventory runs as the code before its fix, bundled into the project so the recorder reads it as source. */
const PINNED: Record<string, string> = {
  'jsdom.mjs': join(packageOf('jsdom'), 'lib/api.js'),
  'dom.mjs': join(packageOf('@testing-library/dom'), 'dist/@testing-library/dom.esm.js'),
  'immer.mjs': join(packageOf('immer'), 'dist/immer.mjs'),
};

/** esbuild's ESM output of a CommonJS module still calls `require` for what it leaves external. */
const REQUIRE = "import {createRequire as __cr} from 'node:module';const require=__cr(import.meta.url);";

/** Writes the project at `root`: the scenarios, the excerpts and the bundled libraries under `src/`, the repository's packages beside them. */
export function layOut(root: string): void {
  mkdirSync(join(root, 'src/pinned'), { recursive: true });
  cpSync(join(here, '../fixture'), join(root, 'src'), { recursive: true });
  const esbuild = join(packageOf('esbuild'), 'bin/esbuild');
  for (const [out, entry] of Object.entries(PINNED)) {
    execFileSync(esbuild, [entry, '--bundle', '--platform=node', '--format=esm', '--packages=external', `--outfile=src/pinned/${out}`, `--banner:js=${REQUIRE}`, '--log-level=error'], { cwd: root });
  }
  copyFileSync(join(packageOf('jsdom'), 'lib/jsdom/living/xhr/xhr-sync-worker.js'), join(root, 'src/pinned/xhr-sync-worker.js'));
  mkdirSync(join(root, 'node_modules'));
  const modules = join(repository, 'node_modules');
  for (const entry of readdirSync(modules)) if (!entry.startsWith('.')) symlinkSync(join(modules, entry), join(root, 'node_modules', entry));
  writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
  writeFileSync(join(root, 'package.json'), '{ "type": "module" }\n');
  writeFileSync(
    join(root, 'vitest.config.js'),
    "import { withTestSelection } from '@variance-authority/sense/vitest';\nexport default withTestSelection({ test: { include: ['src/scenarios/*.test.js'], testTimeout: 60000 } });\n",
  );
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=case', '-c', 'user.email=case@example.invalid', 'commit', '-qm', 'scenarios');
}

/** Runs every scenario once under Vitest with stories on. */
export function record(root: string, ...scenarios: string[]): void {
  const vitest = join(packageOf('vitest'), 'vitest.mjs');
  execFileSync(process.execPath, [vitest, 'run', ...scenarios.map(scenarioFile)], {
    cwd: root, stdio: 'pipe', env: { ...process.env, VARIANCE_AUTHORITY_STORY: '1', VARIANCE_AUTHORITY_STORY_PAGE: 'off' },
  });
}

/** The command an adopter types, run as a process: `variance story`. */
function asked(root: string, args: string[]): Record<string, unknown> {
  const bin = join(repository, 'packages/cli/dist/bin.js');
  const out = execFileSync(process.execPath, [bin, 'story', ...args, '--root', root, '--format', 'json'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  return JSON.parse(out) as Record<string, unknown>;
}

interface Named {
  file: string;
  name: string;
}
const spelled = ({ file, name }: Named) => `${file}#${name}`;
const scenarioFile = (scenario: string): string => `src/scenarios/${scenario}.test.js`;

export function growthOf(root: string, scenario: string) {
  return asked(root, ['--file', scenarioFile(scenario), '--growth']).growth as {
    found: Named[];
    more?: number;
    stories: number;
    compared: number;
    partial: number;
    sized?: { hidden: Named[] };
  };
}

export function amplifiersOf(root: string, scenario: string) {
  return asked(root, ['--file', scenarioFile(scenario), '--amplifiers']).amplifiers as {
    found: { caller?: Named; callee: Named; quadratic: boolean; driven: boolean; growing?: number }[];
    more?: number;
    partial: number;
    stories: number;
    unresolved: number;
  };
}

/** What one scenario file's stories read: each detector's marks, and the visits of each story by its name. */
export interface Read {
  marks: Mark[];
  visits: Record<string, number>;
}

/** Asks `--growth`, `--amplifiers` and `--repeats` of one scenario file. `--repeats` marks the top loop of its largest story, by the size in the name `n <size>`. */
export function read(root: string, scenario: string): Read {
  const file = scenarioFile(scenario);
  const marks: Mark[] = [];
  const growth = growthOf(root, scenario);
  for (const row of foundAll(growth, '--growth', () => true)) marks.push({ signal: 'growth', callee: spelled(row) });
  for (const row of growth.sized?.hidden ?? []) marks.push({ signal: 'growth:hidden', callee: spelled(row) });
  const amplifiers = amplifiersOf(root, scenario);
  for (const row of foundAll(amplifiers, '--amplifiers', (row) => row.quadratic || row.driven || (row.growing ?? 0) > 0)) {
    const caller = row.caller === undefined ? undefined : spelled(row.caller);
    if (row.quadratic) marks.push({ signal: 'amplifiers:quadratic', caller, callee: spelled(row.callee) });
    if (row.driven) marks.push({ signal: 'amplifiers:driven', caller, callee: spelled(row.callee) });
    if ((row.growing ?? 0) > 0) marks.push({ signal: 'amplifiers:growing', caller, callee: spelled(row.callee) });
  }
  const listed = asked(root, ['--file', file, '--repeats']).stories as { name: string; readings: { visits: number }[] }[];
  const visits = Object.fromEntries(listed.map((one) => [one.name, one.readings[0]!.visits]));
  const largest = listed.reduce((last, one) => (sizeOf(one.name) > sizeOf(last.name) ? one : last)).name;
  const ranked = (asked(root, ['--file', file, '--repeats', '--name', largest]).repeats as { found: Named[] }).found;
  for (const top of ranked.slice(0, 1)) marks.push({ signal: 'repeats', callee: spelled(top) });
  return { marks, visits };
}
