import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../bin.js';
import '../bin.fixture.js';
import { runHook } from './hook.js';

let root = '';
let big = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'variance-hook-'));
  mkdirSync(join(root, '.git'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(root, 'cache'));
  big = Array.from({ length: 200 }, (_, at) => `export function step${at}(value: number): number {\n  // ${'x'.repeat(60)}\n  return value + ${at};\n}\n`).join('');
  writeFileSync(join(root, 'big.ts'), big);
  writeFileSync(join(root, 'small.ts'), 'export const one = 1;\n');
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

/** What the hook prints for one payload, parsed, or undefined when it leaves the output alone. */
const said: string[] = [];

async function hook(payload: unknown): Promise<Record<string, any> | undefined> {
  let out = '';
  const code = await runHook({ out: (text) => void (out += text), err: (text) => void said.push(text) }, typeof payload === 'string' ? payload : JSON.stringify(payload));
  expect(code).toBe(0);
  return out === '' ? undefined : (JSON.parse(out) as Record<string, any>)['hookSpecificOutput'];
}

function read(name: string, input: Record<string, unknown> = {}, over: Record<string, unknown> = {}): Record<string, unknown> {
  const filePath = join(root, name);
  const content = readFileSync(filePath, 'utf8');
  return { hook_event_name: 'PostToolUse', session_id: 's1', tool_use_id: 't1', cwd: root, tool_name: 'Read', tool_input: { file_path: filePath, ...input }, tool_response: { type: 'text', file: { filePath, content, numLines: content.split('\n').length, startLine: 1, totalLines: content.split('\n').length } }, ...over };
}

function bash(command: string, stdout: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  return { hook_event_name: 'PostToolUse', session_id: 's1', cwd: root, tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '', interrupted: false, ...over } };
}

function logged(): readonly Record<string, unknown>[] {
  const held = join(root, 'cache', 'hook');
  return readdirSync(held).flatMap((name) => readFileSync(join(held, name), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Record<string, unknown>));
}

describe('a whole read of a large source file', () => {
  it('comes back as a skeleton, and the same read again as the text', async () => {
    const first = await hook(read('big.ts'));

    expect(first?.['hookEventName']).toBe('PostToolUse');
    const file = first?.['updatedToolOutput'].file;
    expect(file.content).toContain('[big.ts has 800 lines, and this is its skeleton');
    expect(file.content).toContain('\n1–4 export function step0');
    expect(file.numLines).toBe(file.content.split('\n').length);
    expect(file.content.length).toBeLessThan(big.length / 2);
    expect(await hook(read('big.ts'))).toBeUndefined();
    expect(logged().map((line) => line['did'])).toEqual(['skeleton', 'left']);
    expect(logged()[1]).toMatchObject({ why: 'asked again' });
  });

  it('is replaced again for another session and for another agent of this one', async () => {
    await hook(read('big.ts'));

    expect(await hook(read('big.ts', {}, { session_id: 's2' }))).toBeDefined();
    expect(await hook(read('big.ts', {}, { agent_id: 'a1' }))).toBeDefined();
  });

  it('is told from another file of the same name, from whichever directory each is read', async () => {
    for (const name of ['a', 'b']) {
      mkdirSync(join(root, name));
      writeFileSync(join(root, name, 'index.ts'), big);
    }

    expect(await hook(read('a/index.ts', {}, { cwd: join(root, 'a') }))).toBeDefined();
    expect(await hook(read('b/index.ts', {}, { cwd: join(root, 'b') }))).toBeDefined();
    expect(await hook(read('a/index.ts'))).toBeUndefined();
  });

  it.each([['cat big.ts', 500], ['cat -n big.ts', 500], ['cat -n big.ts', 5_003], ['nl -ba "big.ts"', 5_005], ['cd . && cat ./big.ts', 500], ['cat big.ts 2>/dev/null', 500], ['cd "."; cat -- big.ts', 500]])('is read from `%s` too, past the %i characters the host kept of it', async (command, at) => {
    let line = 0;
    const numbered = /-n|nl/.test(command) ? big.replace(/^/gm, () => `${String(++line).padStart(6)}\t`) : big;
    const output = await hook(bash(command, numbered.slice(0, at), { persistedOutputPath: '/kept', persistedOutputSize: big.length }));

    expect(output?.['updatedToolOutput'].stdout).toContain('this is its skeleton');
    expect(output?.['updatedToolOutput']).not.toHaveProperty('persistedOutputPath');
  });

  it.each(['users.$id.tsx', 'users.{a,b}.tsx', '[slug]*?.tsx'])('is replaced where its name holds what a shell expands, and is quoted: %s', async (name) => {
    writeFileSync(join(root, name), big);
    expect((await hook(bash(`cat '${name}'`, big)))?.['updatedToolOutput'].stdout).toContain('this is its skeleton');
  });
});

describe('a file read after `cd`', () => {
  it('is found in a folder whose name a shell takes as it is written', async () => {
    mkdirSync(join(root, '[slug]'));
    writeFileSync(join(root, '[slug]', 'page.ts'), big);
    expect((await hook({ ...bash('cd [slug] && cat page.ts', big), cwd: root }))?.['updatedToolOutput'].stdout).toContain('this is its skeleton');
  });

  const moved = (cwd: string, command = 'cd pkg && cat only.ts'): Record<string, unknown> => ({ ...bash(command, big), cwd });

  beforeEach(() => {
    mkdirSync(join(root, 'pkg'));
    writeFileSync(join(root, 'pkg', 'only.ts'), big);
  });

  it.each([['moved by it', 'pkg'], ['put back after it', '.']])('is found from the directory the host reports, %s', async (_, at) => {
    const output = await hook(moved(join(root, at)));

    expect(output?.['updatedToolOutput'].stdout).toContain('this is its skeleton');
    expect(logged()[0]).toMatchObject({ file: join(root, 'pkg', 'only.ts') });
  });

  it.each([['cd ~/variance-no-such-folder && cat only.ts', 'not on disk'], ['cd - && cat only.ts', 'another call'], ['cd pkg && cat only.ts', 'another text']])('is not taken for another file of the same name: `%s`', async (command, why) => {
    const other = big.replaceAll('step', 'stage');

    writeFileSync(join(root, 'only.ts'), big);
    rmSync(join(root, 'pkg', 'only.ts'));
    expect(await hook({ ...bash(command, other), cwd: root })).toBeUndefined();
    expect(logged()[0]).toMatchObject({ why });
  });

  it('is not taken for a file that only begins the same', async () => {
    writeFileSync(join(root, 'only.ts'), big);
    rmSync(join(root, 'pkg', 'only.ts'));

    expect(await hook({ ...bash('cd pkg && cat only.ts', `${big}export const more = 1;\n`), cwd: root })).toBeUndefined();
    expect(await hook({ ...bash('cd pkg && cat only.ts', `${big.slice(0, 5_000)}\n// other\n`, { persistedOutputPath: '/kept' }), cwd: root })).toBeUndefined();
    expect(logged().map((line) => line['why'])).toEqual(['another text', 'another text']);
  });

  it('is the one of two files whose text was printed', async () => {
    writeFileSync(join(root, 'only.ts'), big.replaceAll('step', 'stage'));

    expect((await hook(moved(root)))?.['updatedToolOutput'].stdout).toContain('function step0');
  });

  it('is left alone when it could be either of two files', async () => {
    writeFileSync(join(root, 'only.ts'), big);

    expect(await hook(moved(root))).toBeUndefined();
    expect(logged()[0]).toMatchObject({ why: 'either of two files' });
  });
});

describe('the whole text after a skeleton', () => {
  it('was asked for again when the host says the file has not changed', async () => {
    const unchanged = { ...read('big.ts'), tool_response: { type: 'file_unchanged', file: { filePath: join(root, 'big.ts') } } };
    expect(await hook(unchanged)).toBeUndefined();
    await hook(read('big.ts'));
    expect(await hook(unchanged)).toBeUndefined();

    expect(logged().map((line) => line['why'])).toEqual(['unchanged', undefined, 'asked again']);
  });

  it('was asked for again when a range takes every line', async () => {
    // As the host counts: the empty piece after the last line break is a line of the file, and no part of the range.
    const all = { ...read('big.ts', { offset: 1, limit: 800 }), tool_response: { type: 'text', file: { filePath: join(root, 'big.ts'), content: big.trimEnd(), startLine: 1, numLines: 800, totalLines: 801 } } };
    expect(await hook(all)).toBeUndefined();
    await hook(read('big.ts'));
    expect(await hook(all)).toBeUndefined();

    expect(logged().map((line) => line['why'])).toEqual(['a range', undefined, 'asked again']);
  });
});

describe('a call it leaves alone', () => {
  it('logs what went wrong when a file has no outline', async () => {
    writeFileSync(join(root, 'broken.ts'), `function (\n${big}`);
    await hook(read('broken.ts'));

    expect(logged()[0]?.error).toMatch(/^broken\.ts does not parse: /);
  });

  it('says on stderr what stopped it from answering or logging', async () => {
    said.length = 0;

    expect(await hook('not a payload')).toBeUndefined();
    expect(said.join('')).toMatch(/^variance hook: .*JSON/);
  });

  it.each([
    ['a small file', () => read('small.ts'), 'small'],
    ['a range', () => read('big.ts', { offset: 10, limit: 5 }), 'a range'],
    ['a file of another kind', () => { writeFileSync(join(root, 'big.md'), big); return read('big.md'); }, 'not parsed here'],
    ['a file that does not parse', () => { writeFileSync(join(root, 'broken.ts'), `function (\n${big}`); return read('broken.ts'); }, 'no outline'],
    ['a command it does not know', () => bash('cat big.ts | sort', big), 'another call'],
    ...['cat big.ts; cd "$(git rev-parse --show-toplevel)" && npm test', 'cat big.ts; cd $OUT && npm test', 'cat big.ts; cd - && npm test', 'cat big.ts <<X\nX\nnpm test'].map((command) => [`\`${command}\``, () => bash(command, big.slice(0, 5_000), { persistedOutputPath: '/kept' }), 'another call'] as const),
    ['two files at once', () => bash('cat big.ts small.ts', big), 'another call'],
    ['a file it cannot find', () => bash('cat gone.ts', ''), 'not on disk'],
    ...['cat "$F"', 'cat *.ts'].map((command) => [`\`${command}\``, () => bash(command, big), 'not on disk'] as const),
  ])('is %s, and the log says why', async (_, payload, why) => {
    expect(await hook(payload())).toBeUndefined();
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toMatchObject({ did: 'left', why });
  });

  it.each(['', 'not json', '[]', '{}', '{"session_id":"../up","cwd":"/"}'])('is %j, with nothing logged', async (payload) => {
    expect(await hook(payload)).toBeUndefined();
    expect(readdirSync(root)).not.toContain('cache');
  });

  it('is every call when the log cannot be written, because a repeat could not be told', async () => {
    writeFileSync(join(root, 'cache'), 'a file stands where the cache goes');

    expect(await hook(read('big.ts'))).toBeUndefined();
  });
});

describe('the log', () => {
  it('is read past a row that was cut short', async () => {
    await hook(read('small.ts'));
    const [name = ''] = readdirSync(join(root, 'cache', 'hook'));
    appendFileSync(join(root, 'cache', 'hook', name), '{"at":"2026-12-17","did":"skeleton"\n');

    expect(await hook(read('big.ts'))).toBeDefined();
    expect(await hook(read('big.ts'))).toBeUndefined();
  });

  it('holds what each call cost, and no command and no text', async () => {
    await hook(read('big.ts'));
    await hook(bash('deploy --token hunter2', 'done'));

    const [first, second] = logged();
    expect(first).toMatchObject({ session: 's1', call: 't1', tool: 'Read', file: join(root, 'big.ts'), did: 'skeleton', before: big.length });
    expect(first?.['after']).toBeLessThan(big.length / 2);
    expect(typeof first?.['ms']).toBe('number');
    expect(new Date(String(first?.['at'])).toISOString()).toBe(first?.['at']);
    expect(second).toMatchObject({ tool: 'Bash', did: 'left', before: 4 });
    expect(JSON.stringify(second)).not.toContain('hunter2');
  });
});

describe('`variance hook`', () => {
  it('takes no flag', async () => {
    let said = '';
    expect(await main(['hook', '--log-only'], { out: () => undefined, err: (text) => void (said += text) })).not.toBe(0);
    expect(said).toContain('--log-only');
  });

  it('reads the call the host puts on stdin', async () => {
    const stdin = vi.spyOn(process, 'stdin', 'get').mockReturnValue(Readable.from([JSON.stringify(read('big.ts'))]) as unknown as typeof process.stdin);
    let out = '';
    try {
      expect(await main(['hook'], { out: (text) => void (out += text), err: (text) => void (out += text) })).toBe(0);
    } finally {
      stdin.mockRestore();
    }

    expect(out).toContain('this is its skeleton');
    expect(logged()).toHaveLength(1);
  });
});
