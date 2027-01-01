import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import './bin.fixture.js';
import { main } from './bin.js';
import { commentMarker } from './commands/comment-marker.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from './exit.js';

/**
 * `variance comment --marker`, the one thing a poster needs from this CLI.
 *
 * A repository running two gates has two configs, and each gate's poster has to
 * find its own comment and not the other's. The config's `project` is what
 * tells them apart, so the marker is read from the config, and a directory with
 * no config gets a refusal rather than a marker no project owns.
 */

const made: string[] = [];

afterEach(async () => {
  for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function configFor(project: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'va-comment-marker-'));
  made.push(root);
  const path = join(root, 'variance.config.json');
  await writeFile(
    path,
    JSON.stringify({
      project,
      profile: 'chromium',
      viewport: { width: 1280, height: 800 },
      retention: 'ephemeral',
      subjects: { kind: 'list', ids: ['cart/empty'], collector: './collector.mjs' },
      fonts: [],
    }),
    'utf8',
  );
  return path;
}

async function marker(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  return comment(['--marker', ...argv]);
}

async function comment(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(['comment', ...argv], {
    out: (text) => {
      out += text;
    },
    err: (text) => {
      err += text;
    },
  });
  return { code, out, err };
}

describe('comment --cleared', () => {
  it("prints what a clean run leaves in a docket's place, under the project's marker and heading", async () => {
    const { code, out, err } = await comment(['--cleared', '--config', await configFor('tribunal')]);

    expect({ code, err }).toEqual({ code: EXIT_CLEAN, err: '' });
    expect(out.startsWith(`${commentMarker('tribunal')}\n`)).toBe(true);
    expect(out).toContain('## Visual variance in project `tribunal` — nothing to review');
  });

  it('spells the project as the docket does, whatever the project holds', async () => {
    const { out } = await comment(['--cleared', '--config', await configFor('a`b')]);

    expect(out).toContain('## Visual variance in project ``a`b`` — nothing to review');
  });

  it('says who accepted when it is told, and claims no accept when it is not', async () => {
    const config = await configFor('tribunal');
    const named = await comment(['--cleared', '--by', 'ana', '--config', config]);
    const unnamed = await comment(['--cleared', '--config', config]);

    expect({ code: named.code, err: named.err }).toEqual({ code: EXIT_CLEAN, err: '' });
    expect(named.out).toContain('— nothing to review');
    expect(named.out).toContain('Accepted by `ana`');
    expect(unnamed.out).not.toMatch(/accepted/i);
  });
});

describe('comment --did-not-run', () => {
  it('says no verdict was reached, and links the job whose log says why', async () => {
    const config = await configFor('tribunal');
    const { code, out, err } = await comment(['--did-not-run', '--run-url', 'https://ci.test/job/1', '--config', config]);

    expect({ code, err }).toEqual({ code: EXIT_CLEAN, err: '' });
    expect(out.startsWith(`${commentMarker('tribunal')}\n`)).toBe(true);
    expect(out).toContain('## Visual variance in project `tribunal` — the run did not happen');
    expect(out).toContain('No verdict was reached');
    expect(out).toContain('[The job](https://ci.test/job/1)');
  });

  it('names the job without a link when it was given none', async () => {
    const { out } = await comment(['--did-not-run', '--config', await configFor('tribunal')]);

    expect(out).toContain("The job's log says why");
    expect(out).not.toContain('](');
  });
});

describe('comment --edits-file', () => {
  /** A run whose one change is walked back to `src/tokens.css`, in a project in `apps/shop`. */
  async function ran(): Promise<{ config: string; edits: string; diff: string }> {
    const config = await configFor('shop');
    const at = dirname(config);
    await writeFile(
      join(at, 'variance-report.json'),
      JSON.stringify({
        runVersion: 1,
        at: '2026-08-01T10:00:00.000Z',
        identity: { renderer: 'playwright-chromium', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
        retention: 'durable',
        observations: [
          {
            subject: 'cart/empty',
            verdict: 'changed',
            because: '40 pixels differ',
            changedPixels: 40,
            regions: [{ x: 0, y: 0, width: 10, height: 4, pixels: 40, component: 'Button', cause: true }],
            images: { change: 'change.png' },
          },
        ],
        notObserved: [],
        reach: {
          against: 'origin/main',
          changed: ['src/tokens.css'],
          components: [{ component: 'Button', trail: ['src/tokens.css', 'src/Button.tsx', 'Button'] }],
          subjects: { 'cart/empty': { reached: true, through: ['Button'], because: 'Button' } },
          directory: 'apps/shop',
        },
      }),
    );
    const diff = join(at, 'pull.diff');
    const file = 'apps/shop/src/tokens.css';
    await writeFile(diff, `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -10,1 +10,1 @@\n-a\n+b\n`);
    return { config, edits: join(at, 'edits.json'), diff };
  }

  it('writes the comment for the edited file, on the line the given diff changed', async () => {
    const { config, edits, diff } = await ran();
    const report = join(dirname(config), 'variance-report.json');
    const { code, err } = await comment(['--config', config, '--image-root', 'https://host.test/raw/abc', '--edits-file', edits, '--diff', diff, report]);

    expect({ code, err }).toEqual({ code: EXIT_CLEAN, err: '' });
    expect(JSON.parse(await readFile(edits, 'utf8'))).toMatchObject({
      comments: [{ path: 'apps/shop/src/tokens.css', on: { start: 10, end: 10, side: 'new' } }],
    });
  });

  it('puts the comment on the whole file without a diff', async () => {
    const { config, edits } = await ran();
    await comment(['--config', config, '--image-root', 'https://host.test/raw/abc', '--edits-file', edits, join(dirname(config), 'variance-report.json')]);

    const [written] = (JSON.parse(await readFile(edits, 'utf8')) as { comments: readonly object[] }).comments;
    expect(written).toMatchObject({ path: 'apps/shop/src/tokens.css' });
    expect(written).not.toHaveProperty('on');
  });
});

describe('comment --marker', () => {
  it("prints the marker of the config's project, one line and nothing else", async () => {
    const tribunal = await marker(['--config', await configFor('tribunal')]);
    const storybook = await marker(['--config', await configFor('storybook-case')]);

    expect(tribunal).toEqual({ code: EXIT_CLEAN, out: `${commentMarker('tribunal')}\n`, err: '' });
    expect(storybook).toEqual({ code: EXIT_CLEAN, out: `${commentMarker('storybook-case')}\n`, err: '' });
    expect(tribunal.out).not.toBe(storybook.out);
  });

  it('refuses where there is no config, because a marker names a project', async () => {
    const root = await mkdtemp(join(tmpdir(), 'va-comment-marker-none-'));
    made.push(root);

    const { code, out } = await marker(['--config', join(root, 'variance.config.json')]);

    expect(code).toBe(EXIT_OPERATOR);
    expect(out).toBe('');
  });
});

describe('commentMarker', () => {
  it("gives each project a marker that no other project's comment carries", () => {
    // Two gates on one pull request, two configs: the poster finds a comment by
    // the marker its body contains, so a marker that contained another's would
    // let one gate rewrite the other's docket. The unkeyed marker every comment
    // carried before markers named their project is not contained either, or
    // the poster asked to adopt an old comment would find a new one.
    const projects = ['storybook-case', 'storybook', 'tribunal', 'a-->b', 'a b', 'a\nb', 'a=b -->'];
    const markers = projects.map(commentMarker);

    for (const [index, marker] of markers.entries()) {
      // One HTML comment on one line, whatever the project is spelled with.
      expect(marker).toMatch(/^<!--[^\n]*-->$/);
      expect(marker.indexOf('-->')).toBe(marker.length - 3);
      expect(marker).not.toContain('<!-- variance-authority: pr-docket v1 -->');
      for (const [other, otherMarker] of markers.entries()) {
        if (other !== index) expect(otherMarker).not.toContain(marker);
      }
    }
  });

  it("spells the project as carry spells it, so a project's comment and its pictures name it alike", () => {
    // encodeURIComponent alone keeps `.` and `'`, which carry writes as bytes,
    // and the two spellings of one project would be two names for it.
    expect(commentMarker('a.b')).toBe('<!-- variance-authority: pr-docket v2 project=a%2Eb -->');
    expect(commentMarker("o'brien (web)")).toBe('<!-- variance-authority: pr-docket v2 project=o%27brien%20%28web%29 -->');
    expect(commentMarker('café')).toBe('<!-- variance-authority: pr-docket v2 project=caf%C3%A9 -->');
  });

  it('refuses a project holding a lone surrogate, which no byte spelling keeps apart from another', () => {
    expect(() => commentMarker('a\ud800')).toThrow(/lone surrogate/);
  });
});
