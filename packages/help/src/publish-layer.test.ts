import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { openQuestionsStore } from '@variance-authority/sense/names';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishWorkspaceFromIndex } from './refresh-native.js';
import { readWorkspaceSnapshot, workspaceSnapshotPath } from './snapshot.js';
import { nativeAnswer } from './tools/native-answer.js';

/** How many times the rows and a layer were merged into one segment. */
const merges = vi.hoisted(() => ({ count: 0 }));

vi.mock('@variance-authority/sense/names', async (actual) => {
  const sense = await actual<typeof import('@variance-authority/sense/names')>();
  return {
    ...sense,
    mergedQuestionsRows: (...args: Parameters<typeof sense.mergedQuestionsRows>) => {
      merges.count += 1;
      return sense.mergedQuestionsRows(...args);
    },
  };
});

/**
 * The questions `variance index` publishes after a small edit: the rows of
 * the owners that moved, as a layer over the rows standing, which stay the
 * file they were, byte for byte; and a value read over the two that is the value a store
 * published whole from the same tree holds.
 */

/** Enough packages that one edited file is a small share of every row. */
const PACKAGES = 200;
const BEGAN = '2026-10-18T00:00:00.000Z';

const temporary: string[] = [];
let root: string;
let index: string;

function write(file: string, contents: string): void {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

const name = (at: number): string => `p${String(at).padStart(3, '0')}`;

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'help-publish-layer-')));
  temporary.push(root);
  const members = Array.from({ length: PACKAGES }, (_, at) => `packages/${name(at)}`);
  write('package.json', JSON.stringify({ name: 'root', private: true, workspaces: members }));
  for (let at = 0; at < PACKAGES; at++) {
    write(`packages/${name(at)}/package.json`, JSON.stringify({ name: name(at), exports: { '.': './src/index.ts' } }));
    const uses = at === 0 ? '' : `import { widget${at - 1} } from '${name(at - 1)}';\nexport const leans${at} = widget${at - 1};\n`;
    write(`packages/${name(at)}/src/index.ts`, `${uses}export const widget${at} = ${at};\nexport function make${at}(): number { return ${at}; }\n`);
  }
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'fixture'], { cwd: root });
  // Where a name question reads the source index of the checkout.
  index = sourceIndexPath(root);
  await updateSourceIndex(root, { index });
  await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
});

afterAll(() => {
  for (const dir of temporary) rmSync(dir, { recursive: true, force: true });
});

/** The files the published store names, each as its path, its inode and its bytes. */
async function published(): Promise<{ readonly rows: readonly [string, number, Buffer]; readonly layer?: number }> {
  const files = await openQuestionsStore(workspaceSnapshotPath(index));
  files.close();
  const rows = [files.rows.path, statSync(files.rows.path).ino, readFileSync(files.rows.path)] as const;
  return files.layer === undefined ? { rows } : { rows, layer: files.layer.length };
}

async function edited(): Promise<void> {
  write(`packages/${name(7)}/src/index.ts`, "import { widget6 } from 'p006';\nexport const leans7 = widget6;\nexport const widget7 = 7;\nexport const added7 = 'added';\n");
  await updateSourceIndex(root, { index });
  await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
}

describe('publishing the questions after a one-file edit', () => {
  it('leaves the rows standing as they were, and writes a layer beside them', async () => {
    const before = await published();

    await edited();

    const after = await published();
    expect(after.rows).toEqual(before.rows);
    // How small a layer must be to be written is the fold rule's (`ready_index::worth_folding`), weighed in the addon.
    expect(after.layer).toBeLessThan(before.rows[2].length);
  });

  it('reads over the layer as a store published whole from the same tree', async () => {
    await edited();
    const layered = await readWorkspaceSnapshot(root, { index });

    rmSync(workspaceSnapshotPath(index));
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect((await published()).layer).toBeUndefined();
    expect(await readWorkspaceSnapshot(root, { index })).toEqual(layered);
  });

  it('is a layer when a manifest changed in nothing it offers', async () => {
    const listed = async () => {
      const { listing } = await updateSourceIndex(root, { index });
      expect(listing).toBeDefined();
      return publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN, listing: listing! });
    };
    write(`packages/${name(7)}/src/index.ts`, 'export const widget7 = 7;\n');
    await listed();
    write(`packages/${name(9)}/package.json`, JSON.stringify({ name: name(9), exports: { '.': './src/index.ts' }, scripts: { test: 'vitest' } }));
    write(`packages/${name(7)}/src/index.ts`, "export const widget7 = 7;\nexport const added7 = 'added';\n");

    expect(await listed()).toMatchObject({ kept: false, line: `questions: published at ${workspaceSnapshotPath(index)}` });

    expect((await published()).layer).toBeDefined();
    const layered = await readWorkspaceSnapshot(root, { index });
    rmSync(workspaceSnapshotPath(index));
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    expect(await readWorkspaceSnapshot(root, { index })).toEqual(layered);
  });

  it('answers a name question over the layer as over a store published whole, and merges nothing', async () => {
    await edited();
    const answers = async () => {
      const help = await readWorkspaceSnapshot(root, { index });
      return (['symbol', 'uses'] as const).flatMap((question) =>
        ['added7', 'widget6', 'widget100'].map((asked) => nativeAnswer(question, help, { root }, { name: asked }, undefined)));
    };
    merges.count = 0;
    const layered = await answers();
    expect(merges.count).toBe(0);
    // The name the edit added is declared, read from the layer.
    expect(layered[0]?.found).toBe(true);

    rmSync(workspaceSnapshotPath(index));
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect((await published()).layer).toBeUndefined();
    expect(await answers()).toEqual(layered);
  });
});
