import { digestBytes } from '@variance-authority/core/format';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, vi } from 'vitest';
import { readPublishedSources, updateSourceIndex } from '@variance-authority/sense/published';
import { SOURCE_INDEX_VERSION, sourceIndexChain, sourceIndexWrittenIn } from '@variance-authority/sense/source-index';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { BEFORE, DISCOUNTS, PUSH, collectedBoth, git, originAndCi, ranWhole, recordIn } from './mainline-fixture.js';
import { publishSuite } from './suite-share.js';

/** The format version of the release before this one. */
export const OLDER = SOURCE_INDEX_VERSION - 1;

/** Five modules that import one another, the record's `src/total.ts` among them. */
export const SOURCES: Readonly<Record<string, string>> = {
  'src/total.ts': BEFORE,
  'src/a.ts': "import { applyDiscount } from './total';\nexport const a = applyDiscount(10);\n",
  'src/b.ts': "import { a } from './a';\nexport const b = a + 1;\n",
  'src/c.ts': "import { b } from './b';\nexport const c = b + 1;\n",
  'src/d.ts': "import { c } from './c';\nexport const d = c + 1;\n",
  'test/total.test.ts': "import { applyDiscount } from '../src/total';\nit('discounts', () => applyDiscount(1));\n",
  'test/other.test.ts': "it('stands alone', () => {});\n",
};

/**
 * The index at `path` as the release before this one wrote it: each segment's
 * header names the older format version, and every digest is its bytes' own.
 */
export async function asOlderRelease(path: string): Promise<void> {
  // Every caller indexes first; the index it wrote is the one rewritten.
  const chain = (await sourceIndexChain(path))!;
  const length = chain.manifest.readUInt32LE(8);
  const manifest = JSON.parse(chain.manifest.subarray(12, 12 + length).toString('utf8')) as { segments: { digest: string; length: number }[] };
  const current = `"version":${String(SOURCE_INDEX_VERSION)},`;
  manifest.segments = [];
  for (const segment of chain.segments) {
    const bytes = await readFile(segment.path);
    const at = bytes.indexOf(current);
    expect(at).toBeGreaterThan(0);
    const older = Buffer.concat([bytes.subarray(0, at), Buffer.from(`"version":${String(OLDER)},`), bytes.subarray(at + current.length)]);
    const digest = digestBytes(older);
    await writeFile(join(`${path}.segments`, `${digest.replace(':', '-')}.bin`), older);
    await rm(segment.path);
    manifest.segments.push({ digest, length: older.length });
  }
  const json = Buffer.from(JSON.stringify(manifest), 'utf8');
  const head = Buffer.alloc(4);
  head.writeUInt32LE(json.length);
  await writeFile(path, Buffer.concat([chain.manifest.subarray(0, 8), head, json]));
  expect(await sourceIndexWrittenIn(path)).toBe(OLDER);
}

/**
 * CI on `main` under `home`: `variance index`, then the whole suite's record
 * published by `share --suite` to `to`, a directory share unless another is
 * named, which carries the index when `opted`. `indexed` runs between the index
 * and the publish.
 */
export async function ciPublished(
  home: string,
  opted: boolean,
  indexed: (ci: string) => Promise<void> = async () => undefined,
  to: { readonly kind: string; readonly root?: string } = { kind: 'directory', root: join(home, 'share') },
) {
  const { origin, ci } = await originAndCi(home);
  for (const [file, text] of Object.entries(SOURCES)) {
    await mkdir(join(ci, file, '..'), { recursive: true });
    await writeFile(join(ci, file), text);
  }
  const share = { ...to, mainlines: ['main'], ...(opted ? { sourceIndex: true } : {}) };
  await writeFile(join(ci, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' } }, share }));
  await git(ci, 'add', '-A');
  await git(ci, 'commit', '--quiet', '-m', 'first');
  await git(ci, 'remote', 'add', 'origin', origin);
  return { ci, origin, ...await ciPublishes(home, ci, indexed) };
}

/** CI on `main` pushes its `HEAD`, indexes it, and publishes the whole suite's record there, as {@link ciPublished} does. */
export async function ciPublishes(home: string, ci: string, indexed: (ci: string) => Promise<void> = async () => undefined) {
  const first = await git(ci, 'rev-parse', 'HEAD');
  await git(ci, 'push', '--quiet', 'origin', 'main');
  await git(ci, 'fetch', '--quiet', 'origin');
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
  await updateSourceIndex(ci);
  await indexed(ci);
  await recordIn(ci, first, ['test/total.test.ts'], [DISCOUNTS]);
  await ranWhole(testCoverageFile(ci, { suite: 'unit' }), first);
  const done = await publishSuite(ci, 'unit', { env: PUSH }, { collected: await collectedBoth(home) });
  return {
    first,
    written: 'published' in done ? done.published.written : [],
    unpublished: 'published' in done ? done.unpublished ?? [] : [],
  };
}

/** The records an index built from nothing under `home` holds for `root`. */
export async function coldRecords(home: string, root: string) {
  const cold = join(home, 'cold', 'source-index.bin');
  await rm(join(home, 'cold'), { recursive: true, force: true });
  await mkdir(join(home, 'cold'), { recursive: true });
  await updateSourceIndex(root, { index: cold });
  return (await readPublishedSources(cold)).records;
}
