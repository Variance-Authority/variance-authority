import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { ImportTargets } from './entry.js';
import { requested } from './exports.js';
import { readImportTargets } from './manifest.js';

/** What an import between packages is followed into, read from the manifests of a workspace. */

const temporary: string[] = [];

/** The targets of a workspace whose members are `manifests`. */
function targetsOf(manifests: readonly Readonly<Record<string, unknown>>[]): ImportTargets {
  const root = mkdtempSync(join(tmpdir(), 'variance-import-targets-'));
  temporary.push(root);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'root', private: true, workspaces: ['packages/*'] }));
  manifests.forEach((manifest, at) => {
    const dir = join(root, 'packages', String(at));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
  });
  return readImportTargets(root);
}

afterAll(() => {
  for (const root of temporary) rmSync(root, { recursive: true, force: true });
});

describe('which specifiers a manifest declares, followed or not', () => {
  // TanStack's `@tanstack/angular-query-experimental/devtools` names its types in
  // `./dist/`, which no `outDir` builds, so the subpath is declared and unread.
  const angular = {
    name: '@scope/angular',
    exports: { '.': './src/index.ts', './devtools': { types: './dist/devtools.d.mts' }, './locales/*': './src/locales/*', './locales/internal': null },
  };
  const { declared } = targetsOf([angular, { name: 'legacy', typings: 'index.d.ts' }, { name: 'mixed', exports: { '.': './a.js', import: './b.js' } }]);

  it('is every subpath `exports` names with a target, and the bare name of a manifest that writes `main`, `types` or `typings`', () => {
    expect(declared.has(requested('@scope/angular/devtools'))).toBe(true);
    expect(declared.has(requested('@scope/angular'))).toBe(true);
    expect(declared.has(requested('legacy'))).toBe(true);
  });

  it('is not a specifier only a pattern matches, since every file a pattern matches is opened', () => {
    // MUI's `@mui/lab/Alert` matches `./*` and names a directory that was deleted.
    expect(declared.has(requested('@scope/angular/locales/gone.js'))).toBe(false);
  });

  it('is not a subpath `exports` closes with `null`, nor one it leaves out', () => {
    expect(declared.has(requested('@scope/angular/locales/internal'))).toBe(false);
    expect(declared.has(requested('@scope/angular/src/index.ts'))).toBe(false);
  });

  it('is nothing of an `exports` Node refuses to load', () => {
    expect([...declared].filter((key) => key.startsWith('mixed '))).toEqual([]);
  });
});

describe('a manifest that writes `exports: null`', () => {
  // Node consults `exports` only when it is neither `null` nor `undefined`, and
  // otherwise loads `main`, so `null` reads exactly as no `exports` at all.
  const { declared, unentered } = targetsOf([{ name: 'nulled', exports: null, main: 'index.js' }, { name: 'bare', exports: null }]);

  it('declares the bare name `main` names', () => {
    expect(declared.has(requested('nulled'))).toBe(true);
    expect(unentered.has('nulled')).toBe(false);
  });

  it('declares no entry when it writes none of `main`, `types` or `typings`', () => {
    expect(unentered.has('bare')).toBe(true);
  });
});
