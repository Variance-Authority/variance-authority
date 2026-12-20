import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The tree-sitter grammars are droppable, and stay droppable.
 *
 * They are C parsers, and a machine's `cc` can fail on one. `native/build.mjs`
 * then builds again with `--no-default-features`, and the binary records files
 * in those five languages as unknown. A grammar outside the feature breaks that
 * retry, and nobody finds out until a release does.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NATIVE = join(ROOT, 'packages', 'sense', 'native');

const addon = readFileSync(join(NATIVE, 'Cargo.toml'), 'utf8');
const readers = readFileSync(join(NATIVE, 'read', 'Cargo.toml'), 'utf8');

/** One TOML table's lines, by the header that opens it. */
function table(cargo: string, name: string): string[] {
  const lines = cargo.split('\n');
  const at = lines.indexOf(`[${name}]`);
  expect(at, `Cargo.toml has no [${name}]`).toBeGreaterThan(-1);
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((line) => line.startsWith('['));
  return end === -1 ? rest : rest.slice(0, end);
}

describe('the tree-sitter grammars', () => {
  const declared = table(readers, 'dependencies').filter((line) => line.startsWith('tree-sitter'));

  it('are dependencies at all', () => {
    expect(declared.length).toBeGreaterThan(1);
  });

  it.each(declared)('%s is optional', (line) => {
    expect(line).toContain('optional = true');
  });

  // Not a subset: a grammar left out of the feature is a grammar the fallback
  // still tries to compile, which is the whole failure this guards.
  it('are the whole `grammars` feature', () => {
    const feature = readers.slice(readers.indexOf('grammars = ['));
    const listed = [...feature.slice(0, feature.indexOf(']')).matchAll(/"dep:(tree-sitter[^"]*)"/g)].map(
      (found) => found[1],
    );
    expect(listed.sort()).toEqual(declared.map((line) => line.split(' ')[0]).sort());
  });

  it('are on unless something asks otherwise', () => {
    expect(table(readers, 'features')).toContain('default = ["grammars"]');
    expect(table(addon, 'features')).toContain('default = ["grammars"]');
  });

  it('reach the addon through its own feature alone', () => {
    const dependencies = table(addon, 'dependencies');
    expect(dependencies).toContain('variance-sense-read = { path = "read", default-features = false }');
    expect(dependencies.filter((line) => line.startsWith('tree-sitter-'))).toEqual([]);
    expect(table(addon, 'features')).toContain('grammars = ["dep:tree-sitter", "variance-sense-read/grammars"]');
  });

  it('are what the build drops rather than failing on', () => {
    expect(readFileSync(join(NATIVE, 'build.mjs'), 'utf8')).toContain('--no-default-features');
  });

  // The method has to exist on a binary built without them, because `record.ts`
  // calls it unconditionally and turns its `null` into an unknown record with a
  // reason. A method that is gone is a `TypeError` in the middle of a scan.
  it('leave `readLanguage` answering nothing rather than gone', () => {
    const lib = readFileSync(join(NATIVE, 'src', 'read_napi.rs'), 'utf8');
    expect(lib).toContain('#[cfg(not(feature = "grammars"))]');
    expect(lib.slice(lib.indexOf('#[cfg(not(feature = "grammars"))]'))).toContain(
      'pub fn read_language',
    );
  });
});
