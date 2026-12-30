import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { rootConfig } from '@variance-authority/sense/record-location';
import { DEFAULT_BASELINE_PATH } from '@variance-authority/store/durable';
import { findConfig } from '../config-load.js';
import { schemaSettings } from '../config-schema.js';
import { DEFAULT_REPORT_PATH } from '../config-placement.js';
import { DEFAULT_ALONE_LIMIT } from '../config-sections.js';
import { parseConfig } from '../config.js';
import { configLines } from './doctor-config.js';
import { concurrencyOf } from './schedule.js';

const HOME = process.cwd();
afterEach(() => process.chdir(HOME));

const RENDERS = {
  project: 'site',
  profile: 'chromium',
  viewport: { width: 800, height: 600 },
  retention: 'ephemeral',
  subjects: { kind: 'list', ids: ['fixture:button'], collector: './collector.mjs' },
};

/** A repository holding `files`, with this process standing at its root. */
function standIn(files: Readonly<Record<string, unknown>>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-doctor-config-')));
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  for (const [file, settings] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), JSON.stringify(settings));
  }
  process.chdir(root);
  return root;
}

async function doctor(...flags: string[]) {
  let out = '';
  let err = '';
  const code = await main(['doctor', ...flags], { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

/** The section for the config in this folder, with no renderer opened. */
async function shown(): Promise<readonly string[]> {
  return configLines(await findConfig(join(process.cwd(), 'variance.config.json'), true), rootConfig(process.cwd()), schemaSettings());
}

describe('the settings `variance doctor` shows', () => {
  it('says there is no config, and shows the defaults that act without one', async () => {
    standIn({});
    const { code, out } = await doctor();

    expect(code).toBe(0);
    expect(out.split('\n\n')[0]).toBe([
      'config: none',
      '  daemon: true, the default',
      '  conventions.next: true, the default',
      '  conventions.react-router: true, the default',
      '  conventions.tanstack-router: true, the default',
      '  typescript.tsconfig: "auto", the default',
    ].join('\n'));
    expect(out).toContain('no config here names project, profile,');
  });

  it('names the file it read, and shows the value the file sets as the file\'s', async () => {
    standIn({ 'variance.config.json': { daemon: false } });
    const { code, out } = await doctor();

    expect(code).toBe(0);
    expect(out).toMatch(/^config: variance\.config\.json$/m);
    expect(out).toContain('  daemon: false, set in variance.config.json\n');
    expect(out).toContain('  typescript.tsconfig: "auto", the default\n');
  });

  it('says a value the file sets is the file\'s when it equals the default', async () => {
    standIn({ 'variance.config.json': { daemon: true } });

    expect((await doctor()).out).toContain('  daemon: true, set in variance.config.json\n');
  });

  it('reads what only the root may set from the root config, for a config in a folder below it', async () => {
    standIn({ 'variance.config.json': { daemon: false }, 'packages/app/variance.config.json': {} });
    const { out } = await doctor('--config', 'packages/app/variance.config.json');

    expect(out).toMatch(/^config: packages\/app\/variance\.config\.json$/m);
    expect(out).toContain('  daemon: false, set in variance.config.json\n');
  });

  it.each([['a config named that is not there', {}, ['--config', 'elsewhere.json']], ['`--baselines` with no config', {}, ['--baselines']]])(
    'still refuses %s',
    async (_name, files, flags) => {
      standIn(files);
      const { code, err } = await doctor(...flags);

      expect(code).toBe(2);
      expect(err).toContain('no such file');
    },
  );

  it('prints no setting of a file it refuses', async () => {
    standIn({ 'variance.config.json': { daemon: 'off' } });

    expect(await doctor()).toMatchObject({ code: 2, out: '' });
  });

  it('shows what the root config sets to a folder below it that has none', async () => {
    const root = standIn({ 'variance.config.json': { daemon: false }, 'packages/app/package.json': {} });
    process.chdir(join(root, 'packages/app'));
    const { code, out } = await doctor();

    expect(code).toBe(0);
    expect(out).toMatch(/^config: none in this folder$/m);
    expect(out).toMatch(/^ {2}daemon: false, set in .*variance\.config\.json$/m);
  });

  it.each([
    ['a folder with no config', { daemon: 'off' }, []],
    ['a config in a folder below', { typescript: { tsconfig: 5 } }, ['--config', 'variance.config.json']],
    ['a config in a folder below, and a misspelled setting', { deamon: false }, ['--config', 'variance.config.json']],
  ])('refuses a root config it would refuse at the root, asked from %s', async (_name, settings, flags) => {
    const root = standIn({ 'variance.config.json': settings, 'app/package.json': {}, ...(flags.length > 0 ? { 'app/variance.config.json': {} } : {}) });
    process.chdir(join(root, 'app'));

    expect(await doctor(...flags)).toMatchObject({ code: 2, out: '' });
  });

  it('states the tsconfig setting once, and reads the repository the config is in', async () => {
    const other = standIn({ 'variance.config.json': { typescript: { tsconfig: false } }, 'tsconfig.json': {} });
    execFileSync('git', ['add', '.'], { cwd: other });
    standIn({});
    const { out } = await doctor('--config', join(other, 'variance.config.json'));

    expect(out).toMatch(/^ {2}typescript\.tsconfig: false, set in /m);
    expect(out).toMatch(/^typescript: 1 tsconfig file in the repository/m);
    expect(out).not.toContain('auto');
  });

  it('shows what a shared record is given where the file names only its kind', async () => {
    standIn({ 'variance.config.json': { share: { kind: 'git', remote: 'upstream' } } });
    const { out } = await doctor();

    expect(out).toContain('  share.remote: "upstream", set in variance.config.json\n');
    expect(out).toContain('  share.namespace: "refs/variance", the default\n');
  });
});

describe('the settings of a config that renders', () => {
  it('adds what a render reads, and leaves out a section that is not set', async () => {
    standIn({ 'variance.config.json': { ...RENDERS, locale: 'de-DE' } });
    const lines = await shown();

    expect(lines).toContain('  locale: "de-DE", set in variance.config.json');
    expect(lines).toContain('  browser: "chromium", the default');
    expect(lines).toContain('  viewport.colorScheme: "light", the default');
    expect(lines.join('\n')).not.toContain('source.');
  });

  it('shows the defaults of a section once the file sets the section', async () => {
    standIn({ 'variance.config.json': { ...RENDERS, source: { dirs: ['src'] } } });

    expect(await shown()).toContain('  source.relations: false, the default');
  });

  it('opens the whole diagnosis with it', async () => {
    standIn({ 'variance.config.json': { ...RENDERS, renderer: { endpoint: 'http://paint.test' } } });
    const { code, out } = await doctor();

    expect(code).toBe(0);
    expect(out).toMatch(/^config: variance\.config\.json\n/);
    expect(out).toContain('\n\nprofile: chromium\n');
  });

  it('names no local browser where a remote renderer paints', async () => {
    standIn({ 'variance.config.json': { ...RENDERS, renderer: { endpoint: 'http://paint.test' } } });

    expect((await shown()).join('\n')).not.toContain('browser:');
  });

  it('answers `--baselines` from the store alone, without the settings', async () => {
    standIn({ 'variance.config.json': { ...RENDERS, retention: 'durable', baselines: { kind: 'directory', root: 'baselines' } } });

    const { code, out } = await doctor('--baselines');

    expect(code).toBe(0);
    expect(out).toContain('\n  baselines does not exist yet');
    // Each section of the page opens on an unindented line, so this is the only one.
    expect(out.split('\n').filter((line) => /^\S/.test(line))).toEqual(['baselines: directory']);
  });

  it('shows where baselines are kept once the file says what keeps them', async () => {
    standIn({ 'variance.config.json': { ...RENDERS, retention: 'durable', baselines: { kind: 'directory', root: 'baselines' } } });

    expect(await shown()).toContain(`  baselines.path: "${DEFAULT_BASELINE_PATH}", the default`);
  });

  it('shows the defaults the code applies', async () => {
    standIn({ 'variance.config.json': RENDERS });
    const { viewport, ...config } = parseConfig(RENDERS, { source: 'variance.config.json', baseDir: process.cwd() });

    expect(await shown()).toEqual(expect.arrayContaining([
      `  viewport.deviceScaleFactor: ${viewport.deviceScaleFactor}, the default`,
      `  viewport.colorScheme: "${viewport.colorScheme}", the default`,
      `  report: "${DEFAULT_REPORT_PATH}", the default`,
      `  alone.limit: ${DEFAULT_ALONE_LIMIT}, the default`,
      `  concurrency: ${concurrencyOf({ viewport, ...config })}, the default`,
    ]));
  });
});
