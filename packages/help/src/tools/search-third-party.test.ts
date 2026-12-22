import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { FileRecord } from '@variance-authority/mcp/tools';
import { treeOf } from '@variance-authority/mcp/tools';
import { readHelp } from '../walk.js';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { refreshDependencyLexicon } from '../dependency-lexicon.js';
import { searchNames } from '../tools.js';
import { answerSearch } from './search.js';
import { searchIndexOf } from '../snapshot.js';
import { symbol } from './symbol.js';

/**
 * A dependency is usable where the manifest owning the location declares it.
 * `beta` imports `alpha`, so `alpha` is in `beta`'s closure, and what `alpha`
 * declares is still not something `beta` may import: asking from `beta` must not
 * offer it, while asking from `alpha` does.
 */

const before = process.env['VARIANCE_AUTHORITY_CACHE'];
afterEach(() => {
  if (before === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = before;
});

const reads = (file: string, ...to: readonly string[]): FileRecord =>
  to.length === 0 ? { file } : { file, edges: to.map((target) => ({ to: target, kind: 'imports' as const })) };

/** A workspace of two packages, each declaring its own installed kit, indexed with its lexicon. */
async function workspace(more: Readonly<Record<string, string>> = {}, lexicon = true): Promise<string> {
  process.env['VARIANCE_AUTHORITY_CACHE'] = mkdtempSync(join(tmpdir(), 'va-owner-cache-'));
  const root = mkdtempSync(join(tmpdir(), 'va-owner-fixture-'));
  execFileSync('git', ['init', '--quiet', root]);
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'fixture', workspaces: ['packages/*'] }),
    'packages/alpha/package.json': JSON.stringify({ name: 'alpha', dependencies: { 'alpha-kit': '1.0.0' } }),
    'packages/alpha/src/index.ts': 'export const alpha = 1;\n',
    'packages/beta/package.json': JSON.stringify({ name: 'beta', dependencies: { 'beta-kit': '1.0.0' } }),
    'packages/beta/src/index.ts': "import { alpha } from '../../alpha/src/index.js';\nexport const beta = alpha;\n",
    'node_modules/alpha-kit/package.json': JSON.stringify({ name: 'alpha-kit', version: '1.0.0', types: 'index.d.ts' }),
    'node_modules/alpha-kit/index.d.ts': 'export declare const alphaOnlyName: true;\n',
    'node_modules/beta-kit/package.json': JSON.stringify({ name: 'beta-kit', version: '1.0.0', types: 'index.d.ts' }),
    'node_modules/beta-kit/index.d.ts': 'export declare const betaOwnName: true;\n',
    ...more,
  };
  for (const [path, value] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), value);
  }
  execFileSync('git', ['add', '-f', '.'], { cwd: root });
  await updateSourceIndex(root);
  if (lexicon) await refreshDependencyLexicon(root);
  return root;
}

it('offers a name only from the workspace whose manifest declares it, not from one that merely reaches it', async () => {
  const root = await workspace();
  const tree = treeOf([reads('packages/alpha/src/index.ts'), reads('packages/beta/src/index.ts', 'packages/alpha/src/index.ts')], root);
  const index = searchIndexOf(readHelp(root));
  const total = (query: string, from: string): number | undefined => searchNames(index, { query, from }, tree, root).thirdParty?.total;
  expect(total('alphaOnlyName', 'packages/beta/src/index.ts')).toBe(0);
  expect(total('betaOwnName', 'packages/beta/src/index.ts')).toBe(1);
  expect(total('alphaOnlyName', 'packages/alpha/src/index.ts')).toBe(1);

  const said = (query: string, from?: string): string => answerSearch(index, from === undefined ? { query } : { query, from }, tree, root);
  const own = said('betaOwnName', 'packages/beta/src/index.ts');
  expect(own).toContain('usable from that start point');
  expect(own).toContain('beta-kit · betaOwnName [const] @1.0.0 · dependency in packages/beta/package.json · not imported');
  const limitedOwn = answerSearch(index, { query: 'betaOwnName', from: 'packages/beta/src/index.ts', limit: 1 }, tree, root);
  expect(limitedOwn).toContain('beta-kit · betaOwnName [const] @1.0.0 · dependency in packages/beta/package.json · not imported');
  expect(said('betaOwnName')).toContain('offered by some manifest in this workspace');
  expect(said('alphaOnlyName', 'packages/beta/src/index.ts')).toContain(
    'No third-party name matches `alphaonlyname`. Third-party names searched: 1 package under packages/beta/package.json.',
  );
  expect(symbol.run(readHelp(root), { name: 'betaOwnName' }, { root })).toContain(
    '@1.0.0 · dependency in packages/beta/package.json · not imported',
  );
});

it('answers an installed name a workspace file passes on as well as the file that passes it on', async () => {
  const root = await workspace({
    'packages/beta/src/fixtures.ts': "import { betaOwnName } from 'beta-kit';\nexport { betaOwnName };\n",
  });

  const said = symbol.run(readHelp(root), { name: 'betaOwnName' }, { root });
  expect(said).toContain('exported, without being published, at packages/beta/src/fixtures.ts:');
  expect(said).toContain('beta-kit · betaOwnName [const] · beta-kit@1.0.0');
});

it('names a matching installed name on one line when a workspace name answers too', async () => {
  const root = await workspace({
    'packages/beta/src/fixtures.ts': "import { betaOwnName } from 'beta-kit';\nexport { betaOwnName };\n",
  });
  const said = answerSearch(searchIndexOf(readHelp(root)), { query: 'betaOwnName' }, treeOf([], root), root);

  expect(said).toContain('packages/beta/src/fixtures.ts');
  expect(said).toMatch(/^1 third-party name matches `betaownname`: beta-kit · betaOwnName\.$/mu);
  expect(said).not.toContain('`docs_search`');
  expect(said).not.toContain('· dependency in packages/beta/package.json');
});

it('keeps installed names compact while a limit widens how many the line names', async () => {
  const names = ['betaOwnName', 'betaOwnNameAlpha', 'betaOwnNameBravo', 'betaOwnNameCharlie', 'betaOwnNameDelta', 'betaOwnNameEcho', 'betaOwnNameFoxtrot'];
  const declarations = names.map((name) => `export declare const ${name}: true;`).join('\n');
  const exports = names.map((name) => `export const ${name} = true;`).join('\n');
  const root = await workspace({
    'packages/beta/src/fixtures.ts': `${exports}\n`,
    'node_modules/beta-kit/index.d.ts': `${declarations}\n`,
  });
  const index = searchIndexOf(readHelp(root));
  const said = (limit: number): string => answerSearch(index, { query: 'betaOwnName', limit }, treeOf([], root), root);

  const narrow = said(1);
  expect(narrow).toContain('packages/beta/src/fixtures.ts');
  expect(narrow).toMatch(/^7 third-party names match `betaownname`: beta-kit · betaOwnName and 6 more\. `docs_search` with `query` `betaOwnName` and `limit` `20` lists all matching names\.$/mu);
  expect(narrow).not.toContain('· dependency in packages/beta/package.json');

  const widened = said(names.length);
  const summary = widened.split('\n').find((line) => line.startsWith('7 third-party names match')) ?? '';
  for (const name of names) expect(summary).toContain(`beta-kit · ${name}`);
  expect(widened).not.toContain('`docs_search`');
  expect(widened).not.toContain('· dependency in packages/beta/package.json');

  expect(() => said(0)).toThrow('`limit` takes a whole number of rows, at least 1');
});

it('answers a workspace export when no lexicon of installed names is published', async () => {
  const root = await workspace({ 'packages/beta/src/fixtures.ts': 'export const fixtureOnly = 1;\n' }, false);

  expect(symbol.run(readHelp(root), { name: 'fixtureOnly' }, { root })).toContain(
    'exported, without being published, at packages/beta/src/fixtures.ts:1',
  );
});
