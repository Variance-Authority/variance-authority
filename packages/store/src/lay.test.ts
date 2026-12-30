import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Raster, RenderIdentity } from '@variance-authority/core/format';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDurableStore, layBaselines } from './durable.js';
import { BLUE, RED } from './image.fixture.js';

/** Accepted baselines kept in one directory, laid over the store of another. */

const MAC: RenderIdentity = { renderer: 'playwright-chromium', engine: 'chromium@131.0.0', platform: 'darwin/arm64', deviceScaleFactor: 1, fonts: [] };
const raster = (documentDigest: string, bytes?: string): Raster => ({
  documentDigest,
  identity: MAC,
  ...(bytes === undefined ? {} : { width: 10, height: 10, bytes }),
  missingFonts: [],
});
const named = (subject: string, title = 'Button', name = 'Primary') => ({ subject, title, name });

let home: string;
let layer: string;
let root: string;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'va-lay-'));
  layer = join(home, 'layer');
  root = join(home, 'root');
});
afterEach(() => rm(home, { recursive: true, force: true }));

describe('laying accepted baselines over a store', () => {
  it('replaces the baseline of the same subject and leaves every other one', async () => {
    const base = createDurableStore(root);
    await base.put(named('button'), raster('v1:base', RED));
    await base.put(named('card', 'Card'), raster('v1:card', RED));
    await createDurableStore(layer).put(named('button'), raster('v1:accepted', BLUE));

    expect(await layBaselines(layer, root)).toEqual({ laid: 1, overAny: true });

    const read = createDurableStore(root);
    expect((await read.find(named('button'), MAC))?.raster).toMatchObject({ documentDigest: 'v1:accepted', bytes: BLUE });
    expect((await read.find(named('card', 'Card'), MAC))?.raster.documentDigest).toBe('v1:card');
  });

  it('leaves the baseline of another subject at the same path, and the lookup names both', async () => {
    await createDurableStore(root).put(named('button--main'), raster('v1:base', RED));
    await createDurableStore(layer).put(named('button--accepted'), raster('v1:accepted', BLUE));

    expect(await layBaselines(layer, root)).toEqual({ laid: 0, overAny: true });

    expect((await createDurableStore(root).find(named('button--main'), MAC))?.raster.documentDigest).toBe('v1:base');
    await expect(createDurableStore(root).find(named('button--accepted'), MAC)).rejects.toThrow(/was accepted for subject "button--main"/u);
  });

  it('leaves no image of the replaced baseline beside a record accepted without one', async () => {
    await createDurableStore(root).put(named('button'), raster('v1:base', RED));
    await createDurableStore(layer).put(named('button'), raster('v1:accepted'));

    await layBaselines(layer, root);

    expect((await createDurableStore(root).find(named('button'), MAC))?.raster.documentDigest).toBe('v1:accepted');
  });

  it('lays a subject whose title names a file, so its directory ends like a record', async () => {
    const key = named('viewer', 'Viewers/package.json', 'Open');
    await createDurableStore(layer).put(key, raster('v1:accepted', BLUE));

    expect(await layBaselines(layer, root)).toEqual({ laid: 1, overAny: false });
    expect((await createDurableStore(root).find(key, MAC))?.raster.documentDigest).toBe('v1:accepted');
  });

  it('puts the records where the store keeps them apart from its images', async () => {
    const records = join(home, 'records');
    await createDurableStore(layer).put(named('button'), raster('v1:accepted', BLUE));

    await layBaselines(layer, root, records);

    expect((await createDurableStore(root, { recordRoot: records }).find(named('button'), MAC))?.raster.bytes).toBe(BLUE);
    expect((await readdir(root, { recursive: true })).filter((file) => file.endsWith('.json'))).toEqual([]);
  });

  it('replaces a damaged record, as an accept does', async () => {
    await createDurableStore(layer).put(named('button'), raster('v1:accepted', BLUE));
    const [record] = (await readdir(layer, { recursive: true })).filter((file) => file.endsWith('.json'));
    await mkdir(join(root, record!, '..'), { recursive: true });
    await writeFile(join(root, record!), '{');

    await layBaselines(layer, root);

    expect(JSON.parse(await readFile(join(root, record!), 'utf8'))).toMatchObject({ documentDigest: 'v1:accepted' });
  });

  it('does not take what an earlier run laid for a baseline the store held', async () => {
    await createDurableStore(layer).put(named('button'), raster('v1:accepted', BLUE));

    expect(await layBaselines(layer, root)).toEqual({ laid: 1, overAny: false });
    expect(await layBaselines(layer, root)).toEqual({ laid: 1, overAny: false });

    await createDurableStore(root).put(named('card', 'Card'), raster('v1:card', RED));
    expect(await layBaselines(layer, root)).toEqual({ laid: 1, overAny: true });
  });

  it('takes a restored baseline for the store\'s own when it is the very one accepted', async () => {
    await createDurableStore(layer).put(named('button'), raster('v1:accepted', BLUE));
    await cp(layer, root, { recursive: true });

    expect(await layBaselines(layer, root)).toEqual({ laid: 1, overAny: true });
    expect(await layBaselines(layer, root)).toEqual({ laid: 1, overAny: true });
  });

  it('lays nothing from a directory nobody wrote', async () => {
    expect(await layBaselines(layer, root)).toBeUndefined();
  });
});
