import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readOfferings } from './manifest.js';

const temporary: string[] = [];

afterAll(() => {
  for (const root of temporary) rmSync(root, { recursive: true, force: true });
});

/** A one-package workspace written from a map of relative path to text. */
function workspace(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'variance-inherited-'));
  temporary.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

/** Each subpath the one package opens, with its source spelled from the root. */
function opened(files: Readonly<Record<string, string>>): readonly (readonly [string, string])[] {
  const root = workspace(files);
  return readOfferings(root).flatMap((offering) =>
    offering.entrypoints.map(({ subpath, source }) => [subpath, source.slice(source.indexOf(basename(root)) + basename(root).length)] as const),
  );
}

describe('the paths a package writes', () => {
  it('start at the package when they open with a slash, as Node reads `main`', () => {
    const src = { 'src/index.ts': 'export const one = 1;\n' };

    expect(opened({ 'package.json': '{ "name": "slash", "main": "/src/index.js" }', ...src })).toEqual([['.', '/src/index.ts']]);
    expect(opened({ 'package.json': '{ "name": "slash", "types": "/src/index.ts" }', ...src })).toEqual([['.', '/src/index.ts']]);
    expect(opened({ 'package.json': '{ "name": "slash", "exports": { "./*": "/src/*.ts" } }', ...src })).toEqual([['./index', '/src/index.ts']]);
    expect(opened({ 'package.json': '{ "name": "slash", "exports": { "./*": "/src/*" } }', ...src })).toEqual([['./index.js', '/src/index.ts']]);
  });

  it('are named in full, without the `./` its tsconfig writes, when no source is there', () => {
    const root = workspace({
      'package.json': '{ "name": "gone", "exports": { ".": { "types": "./dist/gone.d.ts" } } }',
      'tsconfig.json': '{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src" } }',
    });

    const [gone] = readOfferings(root, { tolerant: true });

    expect(gone?.unreadable).toEqual([`gone . — \`./dist/gone.d.ts\` maps to \`${join(gone?.dir ?? '', 'src/gone.ts')}\`, which is not there`]);
  });

  it('are not mapped through an `outDir` above the package', () => {
    expect(
      opened({
        'package.json': '{ "name": "above", "exports": "./dist/index.js" }',
        'tsconfig.json': '{ "compilerOptions": { "outDir": "../dist", "rootDir": "./src" } }',
        'dist/index.d.ts': 'export declare const kept: number;\n',
        'src/index.ts': 'export const one = 1;\n',
      }),
    ).toEqual([['.', '/dist/index.d.ts']]);
  });
});

describe('the `outDir` and `rootDir` a package inherits', () => {
  it('are taken from a base beside its tsconfig', () => {
    const root = workspace({
      'package.json': '{ "name": "built", "exports": "./dist/index.js" }',
      'tsconfig.json': '{ "extends": "./tsconfig.build.json" }',
      'tsconfig.build.json': '{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src" } }',
      'src/index.ts': 'export const one = 1;\n',
    });

    const [built] = readOfferings(root);

    expect(built?.entrypoints.map(({ subpath, source }) => [subpath, source.endsWith('/src/index.ts')])).toEqual([['.', true]]);
  });

  it('are unknown when the base does not parse, so the subpath is named and not guessed', () => {
    const root = workspace({
      'package.json': '{ "name": "broken", "exports": "./src/index.js" }',
      'tsconfig.json': '{ "extends": "./tsconfig.base.json", "compilerOptions": { "customConditions": [] } }',
      'tsconfig.base.json': '{ "compilerOptions": ',
      'src/index.ts': 'export const one = 1;\n',
    });

    const [broken] = readOfferings(root, { tolerant: true });

    expect(broken?.entrypoints).toEqual([]);
    expect(broken?.unreadable).toEqual([expect.stringMatching(/^broken \. — .*tsconfig\.base\.json is not readable JSON: /)]);
    expect(() => readOfferings(root)).toThrow(/tsconfig\.base\.json is not readable JSON/);
  });

  it.skipIf(process.getuid?.() === 0)('are unknown when its tsconfig cannot be read, and the reason names the file once', () => {
    const root = workspace({
      'package.json': '{ "name": "shut", "main": "./dist/index.js" }',
      'tsconfig.json': '{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src" } }',
      'src/index.ts': 'export const one = 1;\n',
    });
    chmodSync(join(root, 'tsconfig.json'), 0o000);

    const [shut] = readOfferings(root, { tolerant: true });

    expect(shut?.unreadable?.map((why) => why.split('could not be read').length - 1)).toEqual([1, 1]);
  });
});
