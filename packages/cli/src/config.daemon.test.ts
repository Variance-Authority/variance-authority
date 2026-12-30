import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, loadRenderless } from './config-load.js';

/** Whether `variance serve` keeps a daemon: `daemon`, declared once at the repository root. */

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
  root = await mkdtemp(join(tmpdir(), 'variance-config-daemon-'));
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

describe('the daemon field', () => {
  it.each([true, false])('is read as %s from a root config, whether or not it renders', async (daemon) => {
    expect((await loadRenderless(await configAt(root, { daemon })))?.daemon).toBe(daemon);
    expect((await loadConfig(await configAt(root, { ...RENDERS, daemon }))).daemon).toBe(daemon);
  });

  it('is absent when no config names it', async () => {
    expect(await loadRenderless(await configAt(root, {}))).not.toHaveProperty('daemon');
  });

  it.each([true, false])('is the root\'s %s for a config below it', async (daemon) => {
    await configAt(root, { daemon });
    expect((await loadConfig(await configAt(member, RENDERS))).daemon).toBe(daemon);
  });

  it('is refused below the root, where no connection from the root would read it', async () => {
    await expect(loadConfig(await configAt(member, { ...RENDERS, daemon: true }))).rejects.toThrow(/`daemon` is read from the variance\.config\.json at the repository root/);
  });

  it('is refused in a second file beside the root config, which nothing reads for it', async () => {
    const second = join(root, 'second.json');
    await writeFile(second, JSON.stringify({ daemon: true }));
    await expect(loadRenderless(second)).rejects.toThrow(/`daemon` is read from the variance\.config\.json at the repository root/);
    await writeFile(second, JSON.stringify({ ...RENDERS, daemon: true }));
    await expect(loadConfig(second)).rejects.toThrow(/`daemon` is read from the variance\.config\.json at the repository root/);
  });

  it('is refused when it is neither true nor false, from below the root too', async () => {
    const refused = expect.objectContaining({ field: 'daemon' }) as Error;
    await expect(loadRenderless(await configAt(root, { daemon: 'on' }))).rejects.toThrow(refused);
    await expect(loadConfig(await configAt(member, RENDERS))).rejects.toThrow(refused);
  });
});
