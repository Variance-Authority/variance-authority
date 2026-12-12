import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { RenderIdentity } from '@variance-authority/core/format';
import type { VantageState } from '@variance-authority/vantage';
import type { VantageReading } from '@variance-authority/vantage/attach';
import { readHelp, readWorkspace } from '@variance-authority/help';
import { HELP_TOOLS, type Help } from '@variance-authority/help/tools';
import { TOOLS, VANTAGE_TOOLS, toolByName, vantageToolByName, verbOf } from '@variance-authority/mcp/tools';
import { ask, askSource, type Sourced } from './ask.js';
import { ASKED } from './ask-previous.js';
import { questions } from './ask-questions.js';
import type { CliRunReport } from './run-report.js';

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@131',
  platform: 'linux/x64',
  deviceScaleFactor: 1,
  fonts: ['Inter/400/normal/sha256-abc'],
};

const REPORT: CliRunReport = {
  runVersion: 1,
  at: '2026-08-01T10:00:00.000Z',
  identity: IDENTITY,
  retention: 'durable',
  observations: [
    {
      subject: 'story:toggle',
      verdict: 'changed',
      because: '86 pixel(s) differ across 1 region(s) in Toggle',
      changedPixels: 86,
      regions: [
        {
          x: 4,
          y: 4,
          width: 16,
          height: 16,
          pixels: 86,
          component: 'Toggle',
          where: 'main → list item 2 of 3',
          file: 'src/ds/components.tsx:107',
          cause: true,
        },
      ],
    },
  ],
};

async function directory(): Promise<string> {
  return await mkdtemp(join(tmpdir(), 'variance-ask-'));
}

function asking(
  path: string,
  question: string,
  rest: Record<string, unknown> = {},
): Parameters<typeof ask>[0] {
  return { question, report: path, read: () => Promise.resolve(REPORT), ...rest };
}

/** The questions listed under one heading, in the order they are printed. */
function listed(heading: string): readonly string[] {
  const lines = questions().split('\n');
  const from = lines.indexOf(heading);
  const rest = lines.slice(from + 1).join('\n').split(/^[A-Z ]+$/m)[0]!;

  return rest.split('\n').flatMap((line) => /^([a-z][a-z-]*)(?: |$)/.exec(line)?.[1] ?? []);
}

describe('the questions', () => {
  it('offers every tool an MCP client is offered, and invents none', () => {
    // The whole claim of this command: an agent that cannot host a server is not
    // holding a smaller product. A tool added to either MCP set and not to this
    // list would make that false silently, in the one direction nobody checks.
    expect(listed('ABOUT THE LAST RUN')).toEqual(TOOLS.map(verbOf));
    expect(listed('ABOUT A SUITE THAT IS STILL RUNNING')).toEqual(VANTAGE_TOOLS.map(verbOf));
    const workspaceQuestions = [
      ...listed('ABOUT THE WORKSPACE SOURCE'),
      ...listed('ABOUT RECORDED TESTS'),
      ...listed('ABOUT CHANGES IN GIT'),
    ];
    expect(workspaceQuestions.sort()).toEqual(HELP_TOOLS.map(verbOf).sort());
  });

  it('lists workspace questions with the evidence they need', () => {
    expect(listed('ABOUT RECORDED TESTS')).toEqual([
      'slowest-tests', 'retried-tests', 'not-run', 'journey-map', 'test-composition', 'test-claims',
    ]);
    expect(listed('ABOUT CHANGES IN GIT')).toEqual(['containment', 'concurrent']);
    expect(listed('ABOUT THE WORKSPACE SOURCE')).toEqual(expect.arrayContaining([
      'classify', 'symbol', 'search', 'grep', 'intersection', 'orient',
    ]));
    expect(questions()).toContain('Recorded test questions read what a supported runner recorded.');
    expect(questions()).toContain('Git questions read the checkout and its history.');
    expect(questions()).toContain('`grep --test` needs a recording.');
  });

  it('lists the question that is both under both, because it answers about both', () => {
    // `diff` is one function over either subject. Printing it once would make a
    // reader in the half it was left out of believe it cannot be asked there.
    expect(listed('ABOUT THE LAST RUN')).toContain('diff');
    expect(listed('ABOUT A SUITE THAT IS STILL RUNNING')).toContain('diff');
  });

  it('names each question after its tool, without the transport in the name', () => {
    expect(verbOf(toolByName('variance_trace_component')!)).toBe('trace-component');
  });

  it('answers without a report, because nothing about a run decides what may be asked', () => {
    expect(questions()).toContain('summary');
  });
});

/**
 * A workspace with one published name, read the way every answer is: its
 * files written to a checkout and read into a store, which holds the search.
 */
async function workspace(): Promise<Help> {
  return readHelp(await written(await directory()));
}

async function written(root: string): Promise<string> {
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'fixture', private: true, workspaces: ['packages/*'] }),
    'packages/alpha/package.json': JSON.stringify({ name: '@example/alpha', version: '1.0.0', main: 'src/index.ts' }),
    'packages/alpha/src/index.ts': "export { viewport } from './viewport.js';\n",
    'packages/alpha/src/viewport.ts':
      'export interface Viewport { readonly width: number }\n\n/** The box a subject is rendered in. */\nexport function viewport(width: number): Viewport {\n  return { width };\n}\n',
    'packages/beta/package.json': JSON.stringify({ name: '@example/beta', version: '1.0.0', main: 'src/index.ts', dependencies: { '@example/alpha': '1.0.0' } }),
    'packages/beta/src/index.ts': "import { viewport } from '@example/alpha';\n\nexport const wide = viewport(1280);\n",
  };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
}

describe('a question about the code', () => {
  let held: Promise<Help> | undefined;
  const sourced = async (): Promise<Sourced> => ({ help: await (held ??= workspace()) });

  it('is answered from the checkout, with no report read at all', async () => {
    // The report reader is a trap here: a source question that touched it would
    // be a question with two subjects, answering from whichever it read first.
    const read = (): Promise<CliRunReport> => Promise.reject(new Error('read the report'));
    // `symbol` reads the source index published for the checkout it is asked in, so the fixture is indexed there.
    const root = realpathSync(await directory());
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', await directory());
    const started = vi.spyOn(process, 'cwd').mockReturnValue(root);
    onTestFinished(() => (started.mockRestore(), vi.unstubAllEnvs()));
    execFileSync('git', ['init', '--quiet', '--initial-branch', 'main'], { cwd: root, stdio: 'pipe' });
    const help = await readWorkspace(await written(root));
    const answer = await ask(asking('/nowhere/report.json', 'symbol', { name: 'viewport', read, source: () => Promise.resolve({ help }) }));

    expect(answer).toContain('viewport [function]');
    expect(answer).toContain("import { viewport } from '@example/alpha'");
  });

  it('is reachable on its own, before any config, with only the flags it takes', async () => {
    const answer = await askSource({ question: 'search', query: 'box', source: sourced });

    expect(answer).toContain('viewport');
  });

  it('hands an authoritative changed-file list to the source reader', async () => {
    const changedFile = join(await directory(), 'changed.txt');
    await writeFile(changedFile, 'src/button.tsx\nsrc/theme.ts\n');
    let received: readonly string[] | undefined;
    const source = (_root: string, options?: { readonly changed?: readonly string[] }): Promise<Sourced> => {
      received = options?.changed;
      return sourced();
    };

    await askSource({ question: 'search', query: 'box', changedFile, source });

    expect(received).toEqual(['src/button.tsx', 'src/theme.ts']);
  });

  it('asks the source reader for the published generation alone when no changed path or taint is named', async () => {
    let received: { readonly justAnswer?: boolean; readonly changed?: readonly string[] } | undefined;
    const source = (_root: string, options?: typeof received): Promise<Sourced> => {
      received = options;
      return sourced();
    };

    await askSource({ question: 'search', query: 'box', source });

    expect(received).toEqual({ justAnswer: true });
  });

  it('hands an addition-only taint table to the source reader', async () => {
    const taintFile = join(await directory(), 'loaders.json');
    await writeFile(taintFile, JSON.stringify({ 'src/route.ts': { '+': ['./screen'] } }));
    let names: readonly string[] = [];
    const source = (_root: string, options?: { readonly taints?: readonly { readonly name: string }[] }): Promise<Sourced> => {
      names = options?.taints?.map((taint) => taint.name) ?? [];
      return sourced();
    };

    await askSource({ question: 'search', query: 'box', taintFile, source });

    expect(names).toEqual([taintFile]);
  });

  it('does not silently apply a changed-file list to a report question', async () => {
    await expect(ask(asking('/nowhere/report.json', 'summary', { changedFile: '/tmp/changed.txt' })))
      .rejects.toThrow('can only be used with a source question');
  });

  it('does not silently apply a taint table to a report question', async () => {
    await expect(ask(asking('/nowhere/report.json', 'summary', { taintFile: '/tmp/loaders.json' })))
      .rejects.toThrow('can only be used with a source question');
  });

  it('answers without the arguments of the other subjects, and names each one it ignored', async () => {
    // A question reads and writes nothing, so a flag it does not take costs a
    // line on stderr rather than a second round trip to ask again without it.
    const warned: string[] = [];
    const warn = (line: string): void => { warned.push(line); };
    const plain = await askSource({ question: 'search', query: 'box', source: sourced });

    expect(await askSource({ question: 'search', query: 'box', source: sourced, name: 'x', warn } as never)).toBe(plain);
    expect(
      await ask(asking('/nowhere/report.json', 'search', { query: 'box', subject: 'story:toggle', source: sourced, warn })),
    ).toBe(plain);
    expect(warned).toEqual([
      expect.stringContaining('`--name` is not an argument `variance ask search` takes, so the answer is what it is without it'),
      expect.stringContaining('`--subject` is not an argument `variance ask search` takes, so the answer is what it is without it'),
    ]);
  });

  it('answers `search` as data when asked for json', async () => {
    const answer = JSON.parse(await askSource({ question: 'search', query: 'box', format: 'json', source: sourced }));

    expect(answer.query).toBe('box');
    expect(answer.published.shown.map((match: { name: string }) => match.name)).toContain('viewport');
    expect(answer.published.total).toBeGreaterThanOrEqual(answer.published.shown.length);
  });

  it('refuses json for a question that has no shape to give', async () => {
    await expect(askSource({ question: 'symbol', name: 'viewport', format: 'json', source: sourced })).rejects.toThrow(
      '`symbol` answers in text only',
    );
    await expect(ask(asking('/nowhere/report.json', 'summary', { format: 'json' }))).rejects.toThrow(
      '`summary` answers in text only',
    );
  });

  it('is not a run question, and says so when asked as one', async () => {
    await expect(askSource({ question: 'summary', source: sourced })).rejects.toThrow('about a run');
  });
});

describe('an answer', () => {
  it('is the tool’s own answer, unedited', async () => {
    // Not "the same information". The same string, from the same function: two
    // renderings of one report is how a person and an agent end up describing
    // different runs to each other.
    const path = join(await directory(), 'report.json');
    const expected = toolByName('variance_summary')!.run(REPORT, {});

    expect(await ask(asking(path, 'summary'))).toBe(`${expected}\n`);
  });

  it('passes a flag through as the argument the tool declares', async () => {
    const path = join(await directory(), 'report.json');
    const expected = toolByName('variance_describe')!.run(REPORT, { subject: 'story:toggle' });

    expect(await ask(asking(path, 'describe', { subject: 'story:toggle' }))).toBe(`${expected}\n`);
  });

  it('answers past a flag the question has no argument for, and names it and the ones it takes', async () => {
    // The answer covers the whole suite, so the line says it is what it is without the flag:
    // whoever typed `--subject` reads that beside the answer, not after it.
    const path = join(await directory(), 'report.json');
    const warned: string[] = [];
    const warn = (line: string): void => { warned.push(line); };

    expect(await ask(asking(path, 'summary', { subject: 'story:toggle', warn }))).toBe(await ask(asking(path, 'summary')));
    expect(await ask(asking(path, 'findings', { component: 'Toggle', warn }))).toBe(await ask(asking(path, 'findings')));
    expect(warned).toEqual([
      'variance: `--subject` is not an argument `variance ask summary` takes, so the answer is what it is without it; it takes none.',
      expect.stringMatching(/^variance: `--component` is not an argument `variance ask findings` takes, .*; it takes --rule/),
    ]);
  });

  it('reads the word after an unknown flag as the report it is, where the question reads reports', async () => {
    // `summary --verbose report.json`: the word is the report, not the flag's value.
    const path = join(await directory(), 'report.json');
    const warned: string[] = [];
    const warn = (line: string): void => { warned.push(line); };
    const unknown = [{ flag: '--verbose', typed: '--verbose', next: 0 }];

    expect(await ask(asking(path, 'summary', { unknown, reports: ['shard.json'], warn }))).toBe(await ask(asking(path, 'summary')));
    expect(warned).toEqual([
      'variance: `--verbose` is not an argument `variance ask summary` takes, so the answer is what it is without it; it takes none.',
    ]);
  });

  it('answers past `--claims` at a question that takes none, without reading the file', async () => {
    const path = join(await directory(), 'report.json');
    const warned: string[] = [];
    const warn = (line: string): void => { warned.push(line); };

    expect(await ask(asking(path, 'summary', { claims: join(path, '..', 'missing.json'), warn }))).toBe(await ask(asking(path, 'summary')));
    expect(warned).toEqual([
      'variance: `--claims` is not an argument `variance ask summary` takes, so the answer is what it is without it; it takes none.',
    ]);
  });

  it('still refuses a missing required argument, having named the flag it ignored', async () => {
    const path = join(await directory(), 'report.json');
    const warned: string[] = [];

    await expect(ask(asking(path, 'describe', { component: 'Toggle', warn: (line: string) => { warned.push(line); } })))
      .rejects.toThrow('`variance ask describe` needs --subject');
    expect(warned).toEqual([expect.stringContaining('`--component` is not an argument `variance ask describe` takes')]);
  });

  it('refuses a missing required argument before it reads anything', async () => {
    const path = join(await directory(), 'report.json');
    const request = {
      ...asking(path, 'describe'),
      read: () => Promise.reject(new Error('the report was read')),
    };

    await expect(ask(request)).rejects.toThrow('`variance ask describe` needs --subject');
  });

  it('refuses an unknown question by naming the nearest one and where the rest are listed', async () => {
    const path = join(await directory(), 'report.json');

    await expect(ask(asking(path, 'summarise'))).rejects.toThrow(
      '`summarise` is not a question.\nDid you mean `summary`?\n`variance ask` lists them.',
    );
  });
});

describe('the state `diff` compares against', () => {
  it('survives the process, which is the whole difference from a connection', async () => {
    // An MCP server holds the previous subject in memory because it is one
    // process for as long as the agent is asking. A command line is not, so the
    // same tool would answer "first invocation" forever.
    const path = join(await directory(), 'report.json');

    expect(await ask(asking(path, 'diff'))).toContain('No previous invocation was recorded');
    expect(await ask(asking(path, 'diff'))).toContain('matches the previous invocation');

    const moved = { ...REPORT, at: '2026-08-02T10:00:00.000Z' };
    const answer = await ask({ ...asking(path, 'diff'), read: () => Promise.resolve(moved) });

    expect(answer).toContain('~ $.at:');
  });

  it('is replaced by any successful answer, as a connection replaces it', async () => {
    const path = join(await directory(), 'report.json');
    await ask(asking(path, 'summary'));

    expect(await ask(asking(path, 'diff'))).toContain('matches the previous invocation');
  });

  it('is not replaced by a refusal', async () => {
    // The rule that makes the answer mean something: a call that failed must not
    // become the run a later diff reports no change against.
    const path = join(await directory(), 'report.json');
    await ask(asking(path, 'summary'));
    await expect(ask(asking(path, 'describe'))).rejects.toThrow('needs --subject');

    const recorded = JSON.parse(await readFile(join(path, '..', ASKED), 'utf8')) as CliRunReport;
    expect(recorded.at).toBe(REPORT.at);
  });

  it('treats an unreadable record as no record rather than refusing the question', async () => {
    // It is a derived file in the run's output directory, reproducible by asking
    // again. Withholding the report over it would be the wrong thing to protect.
    const where = await directory();
    await writeFile(join(where, ASKED), 'not json', 'utf8');

    expect(await ask(asking(join(where, 'report.json'), 'diff'))).toContain(
      'No previous invocation was recorded',
    );
  });
});

const RUNNING: VantageState = {
  address: 'http://127.0.0.1:4100',
  tests: [
    {
      id: 't-1',
      title: 'cart adds an item',
      file: 'cart.spec.ts',
      worker: 0,
      ordinal: 0,
      state: 'passed',
      heard: [],
      forgotten: 0,
      pending: [],
      remarks: [],
    },
  ],
  forgotten: 0,
  ran: { executions: [], forgotten: 0, common: [], lost: 0 },
};

function about(question: string, reading: VantageReading, rest: Record<string, unknown> = {}) {
  return {
    ...asking('/nowhere/report.json', question, rest),
    at: 'http://127.0.0.1:4100',
    look: () => Promise.resolve(reading),
    read: () => Promise.reject(new Error('the report was read')),
  };
}

describe('a question about a suite that is still running', () => {
  it('is the watcher’s own answer, from the same function a connection calls', async () => {
    // The parity claim again, on the half that has a process behind it: what an
    // agent reads over stdio and what it reads from a terminal is one string.
    const expected = vantageToolByName('variance_run_signals')!.run(RUNNING, {});

    expect(await ask(about('run-signals', { state: RUNNING }))).toBe(`${expected}\n`);
  });

  it('reads `--file` from the checkout it is asked in, as an editor copies the path', async () => {
    const asked = await ask(about('run-signals', { state: RUNNING }, { file: join(process.cwd(), 'cart.spec.ts') }));

    expect(asked).toContain('cart adds an item');
  });

  it('reads a relative `--file` from the directory it is asked in, as a shell does', async () => {
    const root = process.cwd();
    const inPackage: VantageState = { ...RUNNING, tests: RUNNING.tests.map((one) => ({ ...one, file: 'packages/cli/cart.spec.ts' })) };
    const started = vi.spyOn(process, 'cwd').mockReturnValue(join(root, 'packages/cli'));

    try {
      const asked = await ask(about('run-signals', { state: inPackage }, { file: './cart.spec.ts' }));
      expect(asked).toContain('cart adds an item');
    } finally {
      started.mockRestore();
    }
  });

  it('reads the run without touching the report, which may not exist at all', async () => {
    // A watcher is asked while the suite is going. There is no report yet, and
    // falling back to one would answer about the run before this one.
    expect(await ask(about('self', { state: RUNNING }))).toContain('http://127.0.0.1:4100');
  });

  it('names `limit` as a shell takes it, from the watcher and from the timed run alike', async () => {
    const two: VantageState = { ...RUNNING, tests: [...RUNNING.tests, { ...RUNNING.tests[0]!, id: 't-2', ordinal: 1 }] };
    expect(await ask(about('run-signals', { state: two }, { limit: 1 }))).toContain('a higher `--limit` lists them');
    const timed = { from: 'The report run.json', subjects: [{ subject: 'story:a', ms: 2 }, { subject: 'story:b', ms: 1 }] };
    expect(await ask({ question: 'costs', costs: () => Promise.resolve(timed), limit: 1 })).toContain('a higher `--limit` lists them');
  });

  it('compares against the reading the watcher handed out last', async () => {
    // The watcher holds it, because this process exits between questions and has
    // nothing to hold. Same bargain one connection makes for its one client.
    const moved: VantageState = { ...RUNNING, forgotten: 3 };

    expect(await ask(about('diff', { state: moved, previous: RUNNING }))).toContain(
      '~ $.forgotten:',
    );
    expect(await ask(about('diff', { state: RUNNING }))).toContain(
      'No previous invocation was recorded',
    );
  });

  it('refuses a report named beside a watcher, because the watcher is what answers', async () => {
    // `diff` reads a report when no watcher is named, so the word is a report
    // here, and answering from the watcher would leave it unread without a word.
    await expect(ask(about('diff', { state: RUNNING }, { reports: ['shard-a.json'] }))).rejects.toThrow(
      '`shard-a.json` is a report, and `variance ask diff` was asked of the watcher at `http://127.0.0.1:4100`',
    );
    await expect(ask(about('run-signals', { state: RUNNING }, { reports: ['bogus'] }))).rejects.toThrow(
      '`bogus` is not an argument `variance ask run-signals` takes',
    );
  });

  it('records nothing, because a watcher is not a run that finished', async () => {
    // `ASKED` is the report path's state. Writing it here would leave the next
    // report `diff` comparing against a suite that was still running.
    const where = await directory();
    await ask({
      ...about('run-signals', { state: RUNNING }),
      report: join(where, 'report.json'),
    });

    await expect(readFile(join(where, ASKED), 'utf8')).rejects.toThrow('ENOENT');
  });

  it('refuses a live question with no watcher, and says what to start', async () => {
    // Nothing about the name `run-signals` says it needs a process started before
    // the suite was. Being told is the whole of the help.
    const path = join(await directory(), 'report.json');

    await expect(ask(asking(path, 'run-signals'))).rejects.toThrow(
      'is about a suite or an application that is still running, and needs a watcher to ask',
    );
  });

  it('answers a report question from the report even when a watcher is reachable', async () => {
    // `VARIANCE_AUTHORITY_VANTAGE` is exported for the whole shell while a suite
    // runs. If that turned `summary` into a refusal, setting it once would break
    // every other question in the session.
    const path = join(await directory(), 'report.json');
    const expected = toolByName('variance_summary')!.run(REPORT, {});

    expect(
      await ask({ ...asking(path, 'summary'), at: 'http://127.0.0.1:4100', look: () => Promise.reject(new Error('asked the watcher')) }),
    ).toBe(`${expected}\n`);
  });
});
