import { execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jsoncOf, rootConfig } from '@variance-authority/sense/record-location';
import { parseTypescript } from '@variance-authority/sense/typescript';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { loadRenderless } from '../config-load.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';

const cwd = process.cwd();
let root: string;
let file: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'variance-init-')));
  file = join(root, 'variance.config.json');
  execFileSync('git', ['init', '--quiet', root]);
  process.chdir(root);
});

afterEach(async () => {
  process.chdir(cwd);
  await rm(root, { recursive: true, force: true });
});

async function init(): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(['init'], { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

const SETTINGS = ['$schema', 'suites', 'before', 'typescript'];

/** A line that holds a setting under comment marks, and the setting's name. */
const COMMENTED = /^ {2}\/\/ "([^"]+)": /u;

/** The settings the file holds as comments. */
const settingsIn = (text: string): string[] => text.split('\n').flatMap((line) => COMMENTED.exec(line)?.[1] ?? []);

/** The file with the comment marks taken off the settings `named`. */
const uncommented = (text: string, named: readonly string[]): string =>
  text.split('\n').map((line) => named.includes(COMMENTED.exec(line)?.[1] ?? '') ? line.replace('// ', '') : line).join('\n');

describe('variance init', () => {
  it('writes the config at the repository root, from any folder in it', async () => {
    const below = join(root, 'packages', 'app');
    await mkdir(below, { recursive: true });
    process.chdir(below);

    expect(await init()).toMatchObject({ code: EXIT_CLEAN, out: expect.stringContaining(file), err: '' });
    expect(rootConfig(root)).toEqual({ file, value: { daemon: true } });
  });

  it('leaves a config that is there as it was, and says so', async () => {
    await writeFile(file, '{ "daemon": false }');

    const { code, out, err } = await init();
    expect(code).toBe(EXIT_OPERATOR);
    expect(out).toBe('');
    expect(err).toMatch(/variance\.config\.json is there already.*unchanged/u);
    expect(await readFile(file, 'utf8')).toBe('{ "daemon": false }');
  });

  // A superuser may write in any folder.
  it.skipIf(process.getuid?.() === 0)('says which file it could not write, as nothing wrong with the tool', async () => {
    await chmod(root, 0o555);
    const { code, out, err } = await init();
    await chmod(root, 0o755);
    expect({ code, out }).toEqual({ code: EXIT_OPERATOR, out: '' });
    expect(err).toMatch(/cannot write variance\.config\.json: EACCES/u);
    expect(err).not.toContain('defect in the tool');
  });

  it('says above `daemon` what it does, what it costs and when to turn it off', async () => {
    await init();
    const above = (await readFile(file, 'utf8')).split('"daemon": true')[0]!.replace(/\n\s*\/\/ /gu, ' ');
    expect(above).toContain('keeps the source index current');
    expect(above).toContain('It costs an index update');
    expect(above).toContain('Set `false`');
  });

  it('holds as comments the settings most projects meet first', async () => {
    await init();
    expect(settingsIn(await readFile(file, 'utf8'))).toEqual(SETTINGS);
  });

  it.each([...SETTINGS.map((one) => [one]), SETTINGS].map((named) => ({ named })))('is valid with the comment marks off $named', async ({ named }) => {
    await init();
    await writeFile(file, uncommented(await readFile(file, 'utf8'), named));
    expect(Object.keys(rootConfig(root)!.value).sort()).toEqual(['daemon', ...named].sort());
    // Every rule the CLI holds a config to, and no setting that asks for a rendering config.
    expect(await loadRenderless(file)).toBeDefined();
  });

  it('prints the default the code applies where a setting is left out', async () => {
    await init();
    const written = await readFile(file, 'utf8');
    const { typescript } = jsoncOf(file, uncommented(written, ['typescript'])) as { typescript: unknown };

    expect(typescript).toEqual(parseTypescript({}, file));
  });
});
