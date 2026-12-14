/**
 * Where the collector import goes in a module the build probes.
 *
 * A directive is only a directive in the prologue: React Server Components
 * read `"use client"` and `"use server"` there, and a module whose first
 * statement is anything else is a server module. A probed client component
 * that stopped being one would render on the server and never reach the page
 * that was to be recorded.
 */
import { resolve } from 'node:path';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { parseSync } from 'oxc-parser';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { instrumentationId, probeRecipe } from '../instrument/index.js';
import { EXECUTION_GLOBAL, TELLER_GLOBAL } from './execution-global.js';
import { withoutCollectorImport } from './collector-import.js';
import { type ExecutionCollector, testSelectionProbes } from './probes.js';
import { inRoot } from './__fixtures__/browser-page.js';

const CLIENT = '"use client";\nimport { useState } from "react";\nexport function Since() { return useState(0)[0]; }\n';

function statements(code: string): readonly { type: string; directive?: string; source?: { value: string } }[] {
  return parseSync('module.js', code, { sourceType: 'module' }).program.body as never;
}

describe('the collector import', () => {
  it('leaves a directive prologue first, so a client component stays one', async () => {
    await inRoot(async (root) => {
      const module = resolve(root, 'Since.js');
      await writeFile(module, CLIENT, 'utf8');

      const { code } = testSelectionProbes({ root }).transform.handler(CLIENT, module)!;
      const body = statements(code);

      expect(body[0]).toMatchObject({ type: 'ExpressionStatement', directive: 'use client' });
      expect(body.some((statement) => statement.type === 'ImportDeclaration' && statement.source?.value === 'variance-authority:execution-collector')).toBe(true);
      // Every line of the module stays where the file had it.
      expect(code.split('\n')[0]).toMatch(/^"use client";/);
      expect(code.split('\n')[1]).toMatch(/^import \{ useState \} from "react";/);
    });
  });

  it('comes off again for a realm with no bundler, and nothing else does', async () => {
    await inRoot(async (root) => {
      const module = resolve(root, 'Since.js');
      await writeFile(module, CLIENT, 'utf8');

      const { code } = testSelectionProbes({ root }).transform.handler(CLIENT, module)!;
      const served = withoutCollectorImport(code);

      expect(statements(served).some((statement) => statement.type === 'ImportDeclaration' && statement.source?.value === 'variance-authority:execution-collector')).toBe(false);
      expect(served.startsWith('"use client";')).toBe(true);
      expect(() => withoutCollectorImport(CLIENT)).toThrow(/collector import/);
    });
  });
});

describe('a build under the loads recipe', () => {
  it('names its own recipe, and carries the digest of the presence recipe, which covers the header and the walk', () => {
    const presence = probeRecipe('presence');
    expect(probeRecipe('loads')).toBe(`${instrumentationId('loads')}${presence.slice(presence.indexOf('+'))}`);
  });

  it('marks each module as loaded after its own text, and probes nothing inside it', async () => {
    await inRoot(async (root) => {
      const module = resolve(root, 'Since.js');
      await writeFile(module, CLIENT, 'utf8');

      const { code } = testSelectionProbes({ root, mode: 'loads' }).transform.handler(CLIENT, module)!;

      expect(code.startsWith(`${CLIENT}\n;`)).toBe(true);
      expect(code).toContain('.m("Since.js@~');
      expect(code).not.toMatch(/__va\(\d+\)/);
      expect(statements(code).some((statement) => statement.type === 'ImportDeclaration' && statement.source?.value === 'variance-authority:execution-collector')).toBe(true);
    });
  });
});

describe('a module the dev server loads, whose file is there and cannot be read', () => {
  it('fails, naming the file and why, rather than probing it as a module no file holds', async () => {
    await inRoot(async (root) => {
      const module = resolve(root, 'Since.js');
      await writeFile(module, CLIENT, 'utf8');
      const plugin = testSelectionProbes({ root });
      plugin.configResolved({ command: 'serve', plugins: [] } as never);
      // A directory where the file was: unreadable to every user, root included.
      await rm(module);
      await mkdir(module);
      expect(() => plugin.load(module)).toThrow(/Since\.js.*EISDIR/s);
    });
  });
});

describe('one plugin a script gives a dev server and then a build', () => {
  it('spells the collector for each by who loads the module, whichever was set up last', async () => {
    await inRoot(async (root) => {
      const module = resolve(root, 'Since.js');
      await writeFile(module, CLIENT, 'utf8');
      const plugin = testSelectionProbes({ root });
      const collected = (context: object) => plugin.transform.handler.call(context as never, CLIENT, module)!.code.split('\n').at(-1);
      const served = { command: 'serve', base: '/shop/' };
      const built = { command: 'build', base: '/' };
      const byUrl = ';import "/shop/@id/__x00__variance-authority:execution-collector";';
      const byName = ';import "variance-authority:execution-collector";';

      plugin.configResolved({ ...served, plugins: [] });
      // Vite 5 names no environment, so the config it resolved last answers.
      expect(collected({})).toBe(byUrl);
      plugin.configResolved({ ...built, plugins: [] });
      expect(collected({})).toBe(byName);
      // Vite 6 and 7 do not say whether an environment is bundled.
      expect(collected({ environment: { config: { ...served, consumer: 'client' } } })).toBe(byUrl);
      expect(collected({ environment: { config: { ...built, consumer: 'client' } } })).toBe(byName);
    });
  });
});

describe('a plugin that runs its `transform` after the probes', () => {
  const handler = (code: string) => code;

  it('stops the run, naming the plugin and both ways out', () => {
    const plugin = testSelectionProbes();
    const plugins = [plugin, { name: 'their-post', transform: { order: 'post', handler } }];
    expect(() => plugin.configResolved({ command: 'build', plugins } as never)).toThrow(
      /`their-post` runs its `transform` after `variance-authority:test-selection-probes`.*move it ahead of the probes, or set `placement: 'before-transforms'`/s,
    );
  });

  it('is no matter under `before-transforms`, where the probes go in ahead of every transform', () => {
    const plugin = testSelectionProbes({ placement: 'before-transforms' });
    const plugins = [plugin, { name: 'their-post', transform: { order: 'post', handler } }];
    expect(() => plugin.configResolved({ command: 'build', plugins } as never)).not.toThrow();
  });
});

describe('the collector a build asked for stories serves', async () => {
  /** Built, as `journey-story.test.ts` reads it: what tells the stories `require`s the tap by the names the build gives it. */
  const built = (await import('../../dist/test-selection/probes.js')) as typeof import('./probes.js');
  const COLLECTOR = '\0variance-authority:execution-collector';

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** What a page evaluating `source` is left with: what its drain carries, and whether it can tell an execution's story. */
  function page(source: string) {
    const realm: Record<string, unknown> = { document: {}, console: { log: () => {} }, TextEncoder, btoa };
    runInNewContext(source, realm);
    return { story: (realm[EXECUTION_GLOBAL] as ExecutionCollector).drain().story, teller: realm[TELLER_GLOBAL] };
  }

  it('tapes a page and tells its executions under `VARIANCE_AUTHORITY_STORY=1`', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_STORY', '1');
    const served = page(await built.testSelectionProbes().load(COLLECTOR) as string);
    expect(served.story).toMatchObject({ visits: 0, notes: [] });
    expect(served.teller).toMatchObject({ tell: expect.any(Function) });
  });

  it('serves the collector alone without it, as it was served before', () => {
    const source = built.testSelectionProbes().load(COLLECTOR) as string;
    expect(source).toBe(built.executionCollectorSource());
    expect(page(source)).toEqual({ story: undefined, teller: undefined });
  });
});
