import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { affectedBy, relationsOfFiles, RUNTIME_EDGES, type Relations } from '@variance-authority/core/relate';
import { readSourceRecords, sourceIndexPath } from '@variance-authority/sense/source-index';
import { declaration } from './tla-plan-declaration.mjs';

/**
 * Which plans a change explores. Every plan is a test that names the files TLC reads, so
 * `variance` answers it as for any other test. Asked here over the real plans, copied to
 * a repository of their own, so the index of this one is not needed and not replaced.
 */

const ROOT = resolve(import.meta.dirname, '..');
const PLANS = 'tools/tla-test-plans';
const names = readdirSync(join(ROOT, PLANS)).filter((file) => file.endsWith('.json')).map((file) => file.slice(0, -'.json'.length));

const casesOf = (name: string): string[] => declaration(`${PLANS}/${name}.json`).checks
  .flatMap((check: { cases?: { file: string } }) => check.cases === undefined ? [] : [check.cases.file]);

describe('a plan', () => {
  it.each(names)('%s is well formed, and has a test that explores it', (name) => {
    expect(declaration(`${PLANS}/${name}.json`).checks).not.toEqual([]);
    expect(existsSync(join(ROOT, PLANS, `${name}.integration.test.ts`))).toBe(true);
  });
});

describe('a change explores', () => {
  let root: string;
  let relations: Relations;

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'tla-plan-reach-'));
    const tools = readdirSync(join(ROOT, 'tools')).filter((file) => /^(tla|markdown|slices)/.test(file)).map((file) => `tools/${file}`);
    for (const file of ['package.json', 'README.md', 'packages/cli/src/commands', ...tools, ...names.flatMap(casesOf)]) {
      cpSync(join(ROOT, file), join(root, file), { recursive: true });
    }
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
    git('init', '--quiet');
    git('add', '--all');
    execFileSync(process.execPath, [join(ROOT, 'packages/cli/dist/bin.js'), 'index', '--fast-index'], { cwd: root, stdio: 'pipe' });
    relations = relationsOfFiles(await readSourceRecords(sourceIndexPath(root)));
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  /** The plans whose exploration a change to `file` reaches, by the walk that selection takes. */
  function explored(file: string): string[] {
    const reached = new Set(affectedBy(relations, [file], { through: RUNTIME_EDGES }).files);
    return names.filter((name) => reached.has(`${PLANS}/${name}.integration.test.ts`));
  }

  it.each(names)('%s, for each file it is explored from', (name) => {
    const plan = declaration(`${PLANS}/${name}.json`);
    const models = [plan.model, ...plan.instances].map((file: string) => relative(ROOT, file).split(sep).join('/'));
    const read: string[] = [plan.path, ...models, ...casesOf(name)];
    expect(read.filter((file) => !explored(file).includes(name))).toEqual([]);
  });

  it.each([
    ['nothing, for a file no plan reads', 'README.md', []],
    ['nothing, for code that a replay speaks for: TLC reads the model and never the code', 'packages/cli/src/commands/select.ts', []],
    ['its own plan, for a model', `${PLANS}/evidence/SelectionLoop.tla`, ['selection-loop']],
    ['its own plan and the one that instances it, for a model', `${PLANS}/evidence/ShardFold.tla`, ['queue-chain', 'shard-fold']],
    ['its own plan, for a declaration', `${PLANS}/shard-fold.json`, ['shard-fold']],
    ['its own plan, for committed cases', 'packages/cli/src/commands/__fixtures__/queue-placement.cases.json', ['queue-carry']],
    ['every plan, for the evidence contract', `${PLANS}/evidence/EvidenceClaims.tla`, names],
    ['every plan, for the build of TLC', 'tools/tla2tools.jar', names],
    ['every plan, for the tool that explores them', 'tools/tla-plan-explorer.mjs', names],
  ])('%s', (_, file, plans) => {
    expect(explored(file)).toEqual(plans);
  });
});
