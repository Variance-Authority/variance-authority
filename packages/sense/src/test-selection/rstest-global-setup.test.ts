import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { digestString } from '../digest.js';
import { placeModule } from './captured-modules.js';
import { buildingPlugin, isBuilding, projectKey, projectOwner } from './rstest-entries.js';
import { captureRstestSetup, recordRstestSetupInputs, type RstestHost } from './rstest-global-setup.js';
import { runFor, type SelectionRun } from './selection-run.js';

type ResolvedSetup = ReturnType<RstestHost['getRstestConfig']>;

function registerProject(run: SelectionRun, names: readonly string[]): void {
  const marker = buildingPlugin(run);
  for (const name of names) {
    marker.setup({
      onBeforeCreateCompiler: (handler) => handler(),
      useExposed: () => ({ getRstestConfig: () => ({ name }) }),
    });
  }
}

function resolveSetup(run: SelectionRun, config: ResolvedSetup, wrapper: object, declared: Set<string>) {
  const loaded = new Set<string>();
  let entries: readonly string[] | undefined;
  captureRstestSetup(run, {
    getRstestConfig: () => config,
    modifyRstestConfig: (change) => { entries = change(config)?.globalSetup; },
  }, wrapper, declared, loaded);
  return { entries, loaded };
}

/** The setup worker sends back the module IDs it received from the compiler. */
async function observe(run: SelectionRun, name: string | undefined, file: string): Promise<string> {
  const source = 'export const value = 1;\n';
  const path = resolve(run.root, file);
  await writeFile(path, source);
  const captured = placeModule(run.root, path, source, () => true, undefined, run.mode)!;
  run.modules.set(captured.module.id, captured.module);
  const key = digestString(JSON.stringify([run.root, name]));
  const record = resolve(run.runDirectory, `rstest-setup-${key}.json`);
  await mkdir(run.runDirectory, { recursive: true });
  await writeFile(record, JSON.stringify([captured.module.id]));
  return record;
}

it('shares a setup observation with its environment partitions and keeps sibling projects separate', async ({ onTestFinished }) => {
  const root = await mkdtemp(resolve(tmpdir(), 'variance-rstest-setup-'));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const run = runFor(resolve(root, 'coverage.bin'), root, 'presence');
  const wrapper = {};
  const declared = new Set([resolve(root, 'setup-file.mjs')]);
  const globalSetup = [resolve(root, 'global.mjs')];

  registerProject(run, ['one', 'one-jsdom']);
  registerProject(run, ['two']);
  registerProject(run, ['idle']);
  for (const name of ['one', 'one-jsdom', 'two', 'idle']) {
    run.configs.set(projectKey(name), declared);
    resolveSetup(run, { root, name, globalSetup }, wrapper, declared);
  }
  resolveSetup(run, { root, name: 'no-setup', globalSetup: [] }, wrapper, declared);
  await observe(run, 'one', 'one.mjs');
  await observe(run, 'two', 'two.mjs');
  recordRstestSetupInputs(run);

  const inputs = (name: string) => [...run.configs.get(projectKey(name))!].map((file) => file.slice(root.length + 1));
  expect(inputs('one')).toEqual(['setup-file.mjs', 'one.mjs']);
  expect(inputs('one-jsdom')).toEqual(['setup-file.mjs', 'one.mjs']);
  expect(inputs('two')).toEqual(['setup-file.mjs', 'two.mjs']);
  expect(inputs('idle')).toEqual(['setup-file.mjs']);
  expect(inputs('no-setup')).toEqual(['setup-file.mjs']);
  expect([...declared]).toEqual([resolve(root, 'setup-file.mjs')]);
});

it('brackets an unnamed setup once and retains the observed run-wide input across folds', async ({ onTestFinished }) => {
  const root = await mkdtemp(resolve(tmpdir(), 'variance-rstest-setup-'));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const run = runFor(resolve(root, 'coverage.bin'), root, 'presence');
  const wrapper = {};
  const setup = resolve(root, 'global.mjs');
  const globalSetup = [setup];
  const { entries, loaded } = resolveSetup(run, { root, globalSetup }, wrapper, run.preconditions);

  expect(entries).toHaveLength(3);
  expect(entries?.[1]).toBe(setup);
  expect([...loaded]).toEqual(entries);
  expect(run.shims.has(entries![0]!)).toBe(true);
  expect(run.shims.has(entries![2]!)).toBe(true);
  expect(resolveSetup(run, { root, globalSetup: entries }, wrapper, run.preconditions).entries).toBeUndefined();

  const record = await observe(run, undefined, 'input.mjs');
  recordRstestSetupInputs(run);
  await expect(access(record)).rejects.toMatchObject({ code: 'ENOENT' });
  expect([...run.preconditions]).toEqual([resolve(root, 'input.mjs')]);
  // Apply the remembered observation again without relying on what the first fold added.
  run.preconditions.delete(resolve(root, 'input.mjs'));
  resolveSetup(run, { root, globalSetup }, wrapper, run.preconditions);
  recordRstestSetupInputs(run);
  expect([...run.preconditions]).toEqual([resolve(root, 'input.mjs')]);
});

it('notes compilation and waits for a resolved root before bracketing setup', async ({ onTestFinished }) => {
  const root = await mkdtemp(resolve(tmpdir(), 'variance-rstest-setup-'));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const run = runFor(resolve(root, 'coverage.bin'), root, 'presence');
  buildingPlugin(run).setup({
    onBeforeCreateCompiler: (handler) => handler(),
    useExposed: () => ({ getRstestConfig: () => ({}) }),
  });
  const result = resolveSetup(run, { globalSetup: ['./global.mjs'] }, {}, run.preconditions);

  expect(isBuilding(run)).toBe(true);
  expect(projectOwner(run, projectKey('undefined'))).toBeUndefined();
  expect(result.entries).toBeUndefined();
  expect(result.loaded.size).toBe(0);
  expect(run.shims.size).toBe(0);
});
