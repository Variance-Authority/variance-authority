import { describe, expect, it } from 'vitest';
import { docket, edited, github, HEAD, MARKER, rerun, RUN, tick } from './tick.fake.js';

/**
 * Who may tick the box besides a person with write access: a bot that `signOff`
 * names, in the `variance.config.json` the default branch holds.
 */

const BOT = { login: 'acme-reviewer[bot]', type: 'Bot' };
const named = JSON.stringify({ signOff: [BOT.login] });

const acceptedNothing = (repo: Awaited<ReturnType<typeof github>>) => {
  expect(repo.calls).not.toContain(rerun);
  expect(repo.calls.filter((call) => call.startsWith('PATCH'))).toEqual([]);
};

describe('a tick by a bot', () => {
  it('accepts in its name when the default branch names it, through the rerun that reads the record', async () => {
    const repo = await github({ configs: { HEAD: named }, permission: 'none' });

    const { code, out } = await tick(repo, ['answer'], edited(repo, docket(' '), BOT));

    expect(out).toContain('accepted by @acme-reviewer[bot]');
    expect(code).toBe(0);
    expect(repo.calls).toContain(rerun);

    const { outputs } = await tick(repo, ['read', '--marker', MARKER], {
      pull_request: { number: 7, title: 'Move a button', head: { sha: HEAD } },
    }, { GITHUB_RUN_ID: String(RUN), GITHUB_RUN_ATTEMPT: '2', VARIANCE_TICK_JOB: '56' });
    expect(outputs).toContain('accept<<');
    expect(outputs).toContain('ticked by @acme-reviewer[bot]');
  });

  it('accepts for a bot GitHub gives no `[bot]` in its login, such as its own coding agent', async () => {
    const copilot = { login: 'Copilot', type: 'Bot' };
    const repo = await github({ configs: { HEAD: JSON.stringify({ signOff: ['Copilot'] }) }, permission: 'none' });

    expect((await tick(repo, ['answer'], edited(repo, docket(' '), copilot))).out).toContain('accepted by @Copilot');
  });

  it('is found in a config with comments and trailing commas, as the CLI reads one', async () => {
    const repo = await github({
      configs: { HEAD: `\uFEFF{\n  // who signs off\n  "$schema": "https://x.test/a.json", # a note\n  "signOff": [/* ours */ "${BOT.login}",],\n}\n` },
    });

    await tick(repo, ['answer'], edited(repo, docket(' '), BOT));

    expect(repo.calls).toContain(rerun);
  });

  it.each([
    ['there is no config', {}],
    ['the config names nobody', { HEAD: '{}' }],
    ['the config names another bot', { HEAD: '{ "signOff": ["other[bot]"] }' }],
    ['only the pull request\'s branch names it', { HEAD: '{}', [HEAD]: named }],
  ])('accepts nothing when %s, and names the bot and the setting', async (_, configs) => {
    const repo = await github({ configs });

    const { code, out } = await tick(repo, ['answer'], edited(repo, docket(' '), BOT));

    expect(code).toBe(0);
    expect(out).toContain('@acme-reviewer[bot]');
    expect(out).toContain('signOff');
    acceptedNothing(repo);
  });

  it.each([
    ['GitHub does not answer', { workflows: 'down' as const }],
    ['GitHub refuses the query', { workflows: 'refused' as const }],
    ['the token sees no commit', { workflows: 'unreadable' as const }],
    ['the file is not JSON', { configs: { HEAD: `${named},` } }],
    ['`signOff` is one name and no list', { configs: { HEAD: `{ "signOff": "${BOT.login}" }` } }],
  ])('accepts nothing when %s, and fails saying the config could not be read', async (_, overrides) => {
    const repo = await github({ configs: { HEAD: named }, ...overrides });

    const { code, out } = await tick(repo, ['answer'], edited(repo, docket(' '), BOT));

    expect(code).toBe(2);
    expect(out).toContain('variance.config.json');
    acceptedNothing(repo);
  });
});

describe('a tick by a person', () => {
  it.each([{}, { HEAD: named }])('reads no config and needs write access, with the config %j', async (configs) => {
    const repo = await github({ configs });
    await tick(repo, ['answer'], edited(repo, docket(' ')));
    expect(repo.calls).toContain(rerun);
    expect(repo.calls).not.toContain('POST /graphql');

    const reader = await github({ configs, permission: 'read' });
    await tick(reader, ['answer'], edited(reader, docket(' ')));
    acceptedNothing(reader);
  });
});
