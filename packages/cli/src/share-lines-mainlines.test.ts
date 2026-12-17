// compass: variance-authority.reach.crossings
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Config } from './config.js';
import { mainlinesOf } from './share-lines.js';

/** Which branches are mainlines, against a real repository, because one of the answers is git's. */

let home: string;
const git = (...args: string[]) => execFileSync('git', args, { cwd: home, encoding: 'utf8' }).trim();

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'va-mainlines-'));
  git('init', '-q', '-b', 'main');
});

afterEach(() => rmSync(home, { recursive: true, force: true }));

it('is the config, then the branch the remote names, then the event, and never a guess', async () => {
  const configured = { share: { kind: 'directory', root: home, mainlines: ['release', 'main'] } } as unknown as Config;
  expect(await mainlinesOf(configured, {}, home)).toEqual({ names: ['release', 'main'] });

  expect(await mainlinesOf({} as Config, {}, home)).toEqual({ missing: ['config', 'remote-head', 'event'] });
  expect(await mainlinesOf(undefined, {}, home)).toEqual({ missing: ['config', 'remote-head', 'event'] });

  const event = join(home, 'event.json');
  writeFileSync(event, JSON.stringify({ repository: { default_branch: 'trunk' } }));
  expect(await mainlinesOf({} as Config, { GITHUB_EVENT_PATH: event }, home)).toEqual({ names: ['trunk'] });

  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  expect(await mainlinesOf({} as Config, { GITHUB_EVENT_PATH: event }, home)).toEqual({ names: ['main'] });
});
