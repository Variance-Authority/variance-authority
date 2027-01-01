import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { openImmutableLog } from './immutable-log.js';
import { readSourceIndexSegment } from './source-index-reader.js';
import { openSourceIndexFile } from './source-index-file.js';
import { updateNatively } from './native-update.js';
import { parseStorePath } from './parse-store.js';
import { readySourceIndex } from './ready-index.js';
import { updateSourceIndex } from './published.js';
import { realPath } from './resolve.js';

/**
 * A warm update of a published chain and a cold build of the same tree are
 * compared record for record, each parse with the declarations it harvested:
 * `symbol` and `uses` read those for a changed file off the working layer.
 */
describe('the native warm update', () => {
  let root: string;
  let work: string;
  let step = 0;

  beforeAll(async () => {
    root = realPath(await mkdtemp(join(tmpdir(), 'variance-native-update-')));
    work = realPath(await mkdtemp(join(tmpdir(), 'variance-native-update-index-')));
    await write('package.json', '{ "name": "fixture" }');
    await write('app/index.ts', "import { lens } from './lens.js';\nexport const app = lens;\n");
    await write('app/lens.ts', "import { unit } from '../lib/unit.js';\nexport const lens = unit;\n");
    await write('lib/unit.ts', 'export const unit = 1;\n');
    await write('lib/alone.ts', 'export const alone = 2;\n');
    git('init', '--quiet');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'fixture');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(work, { recursive: true, force: true });
  });

  async function write(file: string, text: string): Promise<void> {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), text);
  }

  function git(...args: string[]): void {
    execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  }

  /** Both updates from one published chain, and what each one left. */
  async function both() {
    const index = join(work, `base-${step++}`, 'index.bin');
    await mkdir(dirname(index), { recursive: true });
    await updateSourceIndex(root, { index });
    return index;
  }

  async function held(index: string) {
    const file = await openSourceIndexFile(index);
    const sorted = (map: ReadonlyMap<string, unknown>) => JSON.stringify([...map].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    // Declarations included: `ask symbol` reads them from whichever update wrote the parse.
    return { records: sorted(file.stored.records), parses: sorted(file.stored.parses), directories: sorted(file.stored.directories) };
  }

  /** A warm update of the chain published before `change`, against a cold build of the tree after it. */
  async function agree(change: () => Promise<void>): Promise<void> {
    const start = await both();
    await change();
    expect(await updateNatively(root, start)).toBeDefined();
    const cold = join(work, `cold-${step}`, 'index.bin');
    await mkdir(dirname(cold), { recursive: true });
    await updateSourceIndex(root, { index: cold });
    expect(await held(start)).toEqual(await held(cold));
  }

  it('publishes what a cold build publishes after an edit', async () => {
    await agree(async () => {
      await write('lib/unit.ts', 'export const unit = 3;\nexport const more = 4;\n');
    });
    git('checkout', '--', 'lib/unit.ts');
  });

  it('publishes what a cold build publishes after a file is added and imported', async () => {
    await agree(async () => {
      await write('lib/added.ts', 'export const added = 5;\n');
      await write('lib/alone.ts', "import { added } from './added.js';\nexport const alone = added;\n");
      git('add', 'lib/added.ts');
    });
    git('checkout', '-f', 'HEAD', '--', 'lib/alone.ts');
    git('rm', '-q', '--cached', 'lib/added.ts');
    await rm(join(root, 'lib/added.ts'));
  });

  it('publishes what a cold build publishes after a file is deleted', async () => {
    await agree(async () => {
      await rm(join(root, 'lib/alone.ts'));
    });
    git('checkout', '--', 'lib/alone.ts');
  });

  /** The module whose glob reaches a file is not itself edited, so its record must be settled again. */
  it('publishes what a cold build publishes after a file an `import.meta.glob` matches is added, then deleted', async () => {
    await write('app/registry.ts', "export const parts = import.meta.glob('./parts/**/*.ts', { eager: true });\n");
    await write('app/parts/a.ts', 'export const a = 1;\n');
    git('add', '.');
    await agree(async () => {
      await write('app/parts/deep/b.ts', 'export const b = 1;\n');
      git('add', '.');
    });
    await agree(async () => {
      git('rm', '-q', '-f', 'app/parts/a.ts', 'app/parts/deep/b.ts');
    });
    git('rm', '-q', '-f', 'app/registry.ts');
  });

  it('publishes what a cold build publishes after a glob gains the first file of a directory that held only a declined one', async () => {
    await write('app/registry.ts', "export const parts = import.meta.glob('./parts/**/*.ts', { eager: true });\n");
    await write('app/parts/x/dist/a.ts', 'export const a = 1;\n');
    git('add', '--force', '.');
    await agree(async () => {
      await write('app/parts/x/b.ts', 'export const b = 1;\n');
      git('add', '.');
    });
    git('rm', '-q', '-f', 'app/registry.ts', 'app/parts/x/b.ts', 'app/parts/x/dist/a.ts');
  });

  /** The segments the manifest at `index` names, and how many of the last are the working layer. */
  async function chain(index: string): Promise<{ segments: number; working: number }> {
    const manifest = JSON.parse((await readFile(index)).subarray(12).toString('utf8')) as { segments: unknown[]; working?: number };
    return { segments: manifest.segments.length, working: manifest.working ?? 0 };
  }

  it('writes a first update as the base, leaving readying nothing to fold', async () => {
    const start = join(work, `first-${step++}`, 'index.bin');
    await mkdir(dirname(start), { recursive: true });
    expect(await updateNatively(root, start, undefined, ['.'], Promise.resolve([]))).toBeDefined();
    expect(await chain(start)).toEqual({ segments: 1, working: 0 });
    expect(await readySourceIndex(start)).toBe(false);
  });

  it('rewrites one working layer over the base, keeping what an earlier update deleted, and readying folds it in', async () => {
    const start = await both();
    const base = (await chain(start)).segments;
    await rm(join(root, 'lib/alone.ts'));
    await updateNatively(root, start);
    await write('lib/unit.ts', 'export const unit = 5;\n');
    await updateNatively(root, start);
    expect(await chain(start)).toEqual({ segments: base + 1, working: 1 });
    const twin = join(work, `twin-${step}`, 'index.bin');
    await mkdir(dirname(twin), { recursive: true });
    await updateSourceIndex(root, { index: twin });
    expect(await held(start)).toEqual(await held(twin));

    expect(await readySourceIndex(start)).toBe(true);
    expect(await chain(start)).toEqual({ segments: 1, working: 0 });
    expect(await held(start)).toEqual(await held(twin));
    expect(await readySourceIndex(start)).toBe(false);
    git('checkout', '--', 'lib/alone.ts', 'lib/unit.ts');
  });

  it('leaves a file put back as the base holds it out of the working layer', async () => {
    const start = await both();
    const base = (await chain(start)).segments;
    await write('lib/unit.ts', 'export const unit = 6;\n');
    await updateNatively(root, start);
    git('checkout', '--', 'lib/unit.ts');
    await updateNatively(root, start);
    expect(await chain(start)).toEqual({ segments: base + 1, working: 1 });
    const working = readSourceIndexSegment((await openImmutableLog(start)).segments.at(-1)!);
    expect([...working.records.keys()]).toEqual([]);
    // Its parse too: the base already holds the same harvested parse under that key.
    expect([...working.parses.keys()]).toEqual([]);
  });

  it('writes nothing when nothing changed', async () => {
    const start = await both();
    const before = await held(start);
    const native = await updateNatively(root, start);
    expect(native?.reread).toBe(0);
    expect(await held(start)).toEqual(before);
  });

  it('rebuilds an index whose segment of the published length names the wrong bytes', async () => {
    const start = await both();
    const before = await held(start);
    const [digest] = (await openImmutableLog(start)).digests;
    const segment = join(`${start}.segments`, `${digest!.replace(':', '-')}.bin`);
    const bytes = await readFile(segment);
    const length = bytes.readUInt32LE(0);
    const header = JSON.parse(bytes.subarray(4, 4 + length).toString().replace(/\0+$/, '')) as { sections: { name: string; offset: number }[] };
    header.sections.find((section) => section.name === 'index.config')!.offset = 0;
    Buffer.from(JSON.stringify(header).padEnd(length, '\0')).copy(bytes, 4);
    await writeFile(segment, bytes);

    await updateSourceIndex(root, { index: start });
    expect(await held(start)).toEqual(before);
  });

  it('rebuilds an index whose segment of the published length holds a flag that is neither 0 nor 1', async () => {
    const start = await both();
    const before = await held(start);
    const [digest] = (await openImmutableLog(start)).digests;
    const segment = join(`${start}.segments`, `${digest!.replace(':', '-')}.bin`);
    const bytes = await readFile(segment);
    const length = bytes.readUInt32LE(0);
    const header = JSON.parse(bytes.subarray(4, 4 + length).toString().replace(/\0+$/, '')) as { sections: { name: string; offset: number }[] };
    const present = 4 + length + header.sections.find((section) => section.name === 'records.edges-present')!.offset;
    expect(bytes[present]).toBe(1);
    bytes[present] = 3;
    await writeFile(segment, bytes);

    await updateSourceIndex(root, { index: start });
    expect(await held(start)).toEqual(before);
  });

  it('publishes what a cold build publishes after edits in every language it resolves', async () => {
    const mixed: Record<string, string> = {
      'styles/base.css': '.base { color: red; }\n',
      'styles/main.css': "@import './base.css';\n.main { color: blue; }\n",
      'py/pkg/__init__.py': '',
      'py/pkg/other.py': 'VALUE = 1\n',
      'py/pkg/mod.py': 'from pkg.other import VALUE\n',
      'crates/core/Cargo.toml': '[package]\nname = "core"\nversion = "0.0.0"\n',
      'crates/core/src/lib.rs': 'mod util;\npub fn run() { util::help(); }\n',
      'crates/core/src/util.rs': 'pub fn help() {}\n',
      'Package.swift': 'let package = Package(name: "Kit", targets: [.target(name: "Core"), .target(name: "App")])\n',
      'Sources/Core/Core.swift': 'public struct Core {}\n',
      'Sources/App/main.swift': 'import Core\nlet core = Core()\n',
      'jvm/src/main/java/a/b/Thing.java': 'package a.b;\npublic class Thing {}\n',
      'jvm/src/main/kotlin/a/b/helpers.kt': 'package a.b\n\nfun parse() {}\n',
      'jvm/src/main/java/a/c/Far.java': 'package a.c;\nimport a.b.Thing;\nclass Far {}\n',
      'jvm/src/main/kotlin/a/c/near.kt': 'package a.c\n\nimport a.b.parse\n\nfun near() = parse()\n',
    };
    for (const [file, text] of Object.entries(mixed)) await write(file, text);
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'mixed');
    await agree(async () => {
      await write('styles/main.css', "@import './base.css';\n.main { color: green; }\n");
      await write('py/pkg/mod.py', 'from pkg.other import VALUE\nfrom . import other\n');
      await write('crates/core/src/lib.rs', 'mod util;\npub fn run() { util::help(); util::help(); }\n');
      await write('Sources/App/main.swift', 'import Core\nlet core = Core()\nlet again = Core()\n');
      await write('jvm/src/main/java/a/c/Far.java', 'package a.c;\nimport a.b.*;\nclass Far {}\n');
      await write('jvm/src/main/kotlin/a/c/near.kt', 'package a.c\n\nimport a.b.parse\nimport a.b.Thing\n\nfun near() = parse()\n');
    });
    git('checkout', '--', '.');
  });

  describe('a Rust edit that moves what other files resolve to', () => {
    const crate: Record<string, string> = {
      'tiny/Cargo.toml': '[package]\nname = "tiny"\nversion = "0.0.0"\n',
      'tiny/src/lib.rs': 'pub mod add;\npub mod b;\npub mod later;\n',
      'tiny/src/add.rs': 'pub fn add() -> i32 { 1 }\n',
      'tiny/src/b.rs': 'pub fn moved() -> i32 { 3 }\n',
      'tiny/tests/extra.rs': 'fn all() { tiny::add::extra(); }\n',
      'tiny/tests/add.rs': 'fn all() { tiny::add::add(); }\n',
      'tiny/tests/moved.rs': 'fn all() { tiny::moved(); }\n',
      'tiny/tests/nested.rs': 'fn all() { tiny::b::nested::deep(); }\n',
      'tiny/tests/later.rs': 'fn all() { tiny::later::soon(); }\n',
      'tiny/src/b/nested.rs': 'pub fn deep() -> i32 { 4 }\n',
      'tiny/tests/named.rs': 'fn all() { renamed::add::add(); }\n',
      'tool/Cargo.toml': '[package]\nname = "tool"\nversion = "0.0.0"\n',
      'tool/src/main.rs': 'fn main() {}\n',
      'tool/tests/run.rs': 'fn all() { tool::run(); }\n',
      'bare/Cargo.toml': '[package]\nname = "bare"\nversion = "0.0.0"\n',
      'bare/tests/run.rs': 'fn all() { bare::run(); }\n',
      'pair/Cargo.toml': '[package]\nname = "pair"\nversion = "0.0.0"\n',
      'pair/src/lib.rs': '#[cfg(windows)]\n#[path = "windows/mod.rs"]\nmod imp;\n#[cfg(unix)]\n#[path = "unix/mod.rs"]\nmod imp;\n',
      'pair/src/unix/mod.rs': 'pub fn go() -> i32 { 1 }\n',
      'twin/src/lib.rs': 'pub mod add;\n',
      'twin/src/add.rs': 'pub fn add() -> i32 { 1 }\n',
    };

    beforeAll(async () => {
      for (const [file, text] of Object.entries(crate)) await write(file, text);
      git('add', '.');
      git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'tiny');
    });

    afterEach(() => {
      git('checkout', '--', '.');
      git('clean', '--quiet', '--force', '-d', 'tiny', 'tool', 'bare', 'pair', 'twin');
    });

    it.each([
      ['an item is added', 'tiny/src/add.rs', 'pub fn add() -> i32 { 1 }\npub fn extra() -> i32 { 2 }\n'],
      ['an item is removed', 'tiny/src/add.rs', 'pub fn other() -> i32 { 1 }\n'],
      ['a mod line is added', 'tiny/src/b.rs', 'pub mod nested;\npub fn moved() -> i32 { 3 }\n'],
      ['a pub use line is added', 'tiny/src/lib.rs', 'pub mod add;\npub mod b;\npub mod later;\npub use b::moved;\n'],
      ['a declared module gets its file', 'tiny/src/later.rs', 'pub fn soon() -> i32 { 5 }\n'],
      ['a module written once per platform gets its second file', 'pair/src/windows/mod.rs', 'pub fn go() -> i32 { 2 }\n'],
      ['a binary crate gets a library root', 'tool/src/lib.rs', 'pub fn run() {}\n'],
      ['a crate gets its first root', 'bare/src/lib.rs', 'pub fn run() {}\n'],
      ['a crate is renamed', 'tiny/Cargo.toml', '[package]\nname = "renamed"\nversion = "0.0.0"\n'],
      ['a second crate takes the name', 'twin/Cargo.toml', '[package]\nname = "tiny"\nversion = "0.0.0"\n'],
    ])('answers as a cold build does after %s', async (_, file, text) => {
      await agree(() => write(file, text));
    });

    it('keeps every other parse when an item is added', async () => {
      const start = join(work, `signed-${step++}`, 'index.bin');
      await mkdir(dirname(start), { recursive: true });
      const update = () => updateNatively(root, start, undefined, ['.'], Promise.resolve([parseStorePath(dirname(start))]));
      await update();
      await write('tiny/src/add.rs', 'pub fn add() -> i32 { 1 }\npub fn extra() -> i32 { 2 }\n');
      const updated = await update();
      expect(updated.parsed).toBe(1);
      // `add.rs`, and the three whose paths pass through it: `lib.rs`, `tests/add.rs` and `tests/extra.rs`.
      expect(updated.reread).toBe(4);
    });

    it('resolves no other record again when only a body is edited', async () => {
      const start = await both();
      await write('tiny/src/add.rs', 'pub fn add() -> i32 { 9 }\n');
      expect((await updateNatively(root, start)).reread).toBe(1);
    });
  });

  it('builds an index nobody published from the tree', async () => {
    const never = join(work, 'never', 'index.bin');
    await mkdir(dirname(never), { recursive: true });
    const built = await updateNatively(root, never);
    expect(built.files).toBeGreaterThan(0);
    expect(await chain(never)).toEqual({ segments: 1, working: 0 });
  });

  it('indexes a directory git does not list from the disk, with no listing to hand on', async () => {
    const loose = realPath(await mkdtemp(join(tmpdir(), 'variance-native-update-loose-')));
    try {
      await writeFile(join(loose, 'a.ts'), "import { b } from './b';\nexport const a = b;\n");
      await writeFile(join(loose, 'b.ts'), 'export const b = 1;\n');
      const index = join(work, `loose-${step++}`, 'index.bin');
      await mkdir(dirname(index), { recursive: true });
      const built = await updateNatively(loose, index);
      expect(built.files).toBe(2);
      expect(built.listing).toBeUndefined();
      expect(await chain(index)).toEqual({ segments: 1, working: 0 });
      const again = await updateNatively(loose, index);
      expect(again.files).toBe(2);
    } finally {
      await rm(loose, { recursive: true, force: true });
    }
  });
});
