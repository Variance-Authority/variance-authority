import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, loadRenderless } from './config-load.js';

/** The `signOff` setting: the bots whose tick accepts, named once at the repository root. */

const RENDERS = {
  project: 'acme',
  profile: 'chromium',
  viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
  retention: 'ephemeral',
  subjects: { kind: 'list', ids: ['a'], collector: 'c.mjs' },
  fonts: [],
  report: 'run.json',
};

let root: string;
let member: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'variance-config-sign-off-'));
  member = join(root, 'packages', 'app');
  execFileSync('git', ['init', '--quiet', root]);
  await mkdir(member, { recursive: true });
});

afterEach(() => rm(root, { recursive: true, force: true }));

async function configAt(folder: string, config: object): Promise<string> {
  const file = join(folder, 'variance.config.json');
  await writeFile(file, JSON.stringify(config));
  return file;
}

describe('the signOff field', () => {
  it.each([[[]], [['acme-reviewer[bot]', 'other[bot]']]])('takes %j at the root, whether or not the file renders', async (signOff) => {
    await expect(loadRenderless(await configAt(root, { signOff }))).resolves.toBeDefined();
    await expect(loadConfig(await configAt(root, { ...RENDERS, signOff }))).resolves.toBeDefined();
  });

  it.each([
    ['one name and no list', 'acme-reviewer[bot]', 'signOff'],
    ['a list of something else', [7], 'signOff[0]'],
    ['a name that is no bot\'s', ['acme-reviewer[bot]', 'ana'], 'signOff[1]'],
  ])('is refused when it is %s, from below the root too', async (_, signOff, field) => {
    const refused = expect.objectContaining({ field }) as Error;
    await expect(loadRenderless(await configAt(root, { signOff }))).rejects.toThrow(refused);
    await expect(loadConfig(await configAt(member, RENDERS))).rejects.toThrow(refused);
  });

  it('is refused below the root, where the tick does not look for it', async () => {
    await expect(loadConfig(await configAt(member, { ...RENDERS, signOff: [] }))).rejects.toThrow(/`signOff` is read from the variance\.config\.json at the repository root/);
  });
});
