/// <depends path="../../../../docs/agent-workspace-api.md" />
/// <depends path="../../skills/variance-authority/references/hook.md" />
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedInit } from '../init-args.js';
import { parseArgs } from '../parse.js';
import { main } from '../bin.js';
import { AGENT_GUIDE, markOf } from './init-agents-md.js';
import { runInit } from './init.js';

let top = '';
let root = '';

beforeEach(() => {
  top = realpathSync(mkdtempSync(join(tmpdir(), 'variance-init-')));
  root = join(top, 'checkout');
  mkdirSync(join(root, '.git'), { recursive: true });
  mkdirSync(join(top, 'home'));
  vi.stubEnv('HOME', join(top, 'home'));
  put('node_modules/.bin/variance', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(top, { recursive: true, force: true });
});

function put(path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

const text = (path: string): string => readFileSync(join(root, path), 'utf8');

/** Every file, link and folder under `at`, with what it holds. */
function held(at: string): Record<string, string> {
  return Object.fromEntries(readdirSync(at, { recursive: true, withFileTypes: true }).map((entry) => {
    const path = join(entry.parentPath, entry.name);
    return [path, entry.isSymbolicLink() ? `-> ${readlinkSync(path)}` : entry.isDirectory() ? 'folder' : readFileSync(path, 'utf8')];
  }).sort());
}

async function init(flags = '--yes', ask?: (question: string) => Promise<boolean>): Promise<{ code: number; out: string }> {
  let out = '';
  const parsed = parseArgs(['init', '--agent', ...flags.split(' ').filter(Boolean)]);
  if (parsed.command !== 'init') throw new Error(parsed.command);
  const code = await runInit(parsed, { out: (said) => void (out += said), err: (said) => void (out += said) }, { cwd: root, ask });
  return { code, out };
}

const TEAM = '{\n  "permissions": {\n    "allow": ["Bash(ls)"]\n  },\n  "hooks": {\n    "PostToolUse": [\n      { "matcher": "Edit", "hooks": [{ "type": "command", "command": "yarn lint" }] }\n    ]\n  }\n}\n';

interface Hooks { readonly PostToolUse: readonly unknown[] }
const THEIRS = { hooks: [{ type: 'command', command: 'yarn variance hook' }] };

describe('`variance init --agent`', () => {
  it('prints each file and the lines it adds, and writes nothing on --dry-run', async () => {
    put('.claude/settings.json', TEAM);
    const before = held(top);

    const { code, out } = await init('--dry-run');

    expect(code).toBe(0);
    for (const line of ['AGENTS.md', '+## Finding your way in the code', '.claude/settings.json', 'variance hook']) expect(out).toContain(line);
    expect(out).not.toContain('yarn lint');
    expect(held(top)).toEqual(before);
  });

  it('turns the hook on and adds the guidance, inside the checkout alone', async () => {
    put('.claude/settings.json', TEAM);

    expect((await init()).code).toBe(0);

    const settings = JSON.parse(text('.claude/settings.json'));
    expect(settings.permissions).toEqual({ allow: ['Bash(ls)'] });
    expect(settings.hooks.PostToolUse).toHaveLength(2);
    expect(settings.hooks.PostToolUse[0]).toMatchObject({ matcher: 'Read|Bash|Grep', hooks: [{ type: 'command', command: expect.stringMatching(/^npx --no-install variance hook # variance init /) }] });
    expect(text('AGENTS.md')).toContain(AGENT_GUIDE);
    expect(readdirSync(top).sort()).toEqual(['checkout', 'home']);
    expect(readdirSync(join(top, 'home'))).toEqual([]);
  });

  it('changes nothing the second time', async () => {
    put('.claude/settings.json', TEAM);
    put('AGENTS.md', '# Ours\n');
    await init();
    const before = held(root);

    const { code, out } = await init();

    expect([code, out]).toEqual([0, 'Nothing to change.\n']);
    expect(held(root)).toEqual(before);
  });

  it.each([
    ['only an empty settings folder', undefined, undefined],
    ['its own settings', TEAM, '# Ours\n'],
    ['no newline at the end', TEAM.trimEnd(), '# Ours'],
    ['CRLF and no newline at the end', TEAM.trimEnd().replaceAll('\n', '\r\n'), '# Ours\r\nmore'],
    ['empty files', '{}', ''],
    ['an empty list, tabs and CRLF', '{\r\n\t"hooks": {\r\n\t\t"PostToolUse": [ ]\r\n\t}\r\n}\r\n', '# Ours\r\n'],
    ['one line', '{"model":"x","hooks":{"Stop":[]}}', '\n\n'],
    ['a lone CR in its last line', undefined, '# Ours\rmore\r'],
    ['numbers, words and strings with brackets', `{"a": -1.5e3, "b": null, "c": "]}\\"", "d": 1${'0'.repeat(600)}}`, '# Ours'],
  ])('is taken out to the byte by --remove from a checkout with %s', async (_, settings, agents) => {
    mkdirSync(join(root, '.claude'));
    if (settings !== undefined) put('.claude/settings.json', settings);
    if (agents !== undefined) put('AGENTS.md', agents);
    const before = held(root);

    await init();
    expect(held(root)).not.toEqual(before);
    if (settings?.includes('\r\n') === true) expect(text('.claude/settings.json') + text('AGENTS.md')).not.toMatch(/[^\r]\n/);
    expect((await init('--remove --yes')).code).toBe(0);

    expect(held(root)).toEqual(before);
  });

  it('is taken out of files that gained lines and entries since', async () => {
    await init();
    const settings = JSON.parse(text('.claude/settings.json'));
    settings.hooks.PostToolUse.unshift({ matcher: 'Edit', hooks: [] });
    put('.claude/settings.json', JSON.stringify(settings));
    put('AGENTS.md', `# Ours\n${text('AGENTS.md')}after\n`);

    await init('--remove --yes');

    expect(JSON.parse(text('.claude/settings.json'))).toEqual({ hooks: { PostToolUse: [{ matcher: 'Edit', hooks: [] }] } });
    expect(text('AGENTS.md')).toBe('# Ours\nafter\n');
  });

  it.each([
    ['above', 'AGENTS.md', (now: string) => now.replace('# Ours\n', '# Ours\nmine\n'), '# Ours\nmine\n'],
    ['below', 'AGENTS.md', (now: string) => `${now}mine\n`, '# Ours\nmine\n'],
    ['in place of the first line', 'AGENTS.md', (now: string) => now.replace('# Ours\n\n', '# Ours\nmine\n').replace('# Ours\n<', '# Ours\nmine\n<'), '# Ours\nmine\n'],
  ])('keeps the end of a line a person wrote %s', async (_, path, edit, left) => {
    put(path, '# Ours\n');
    await init();
    put(path, edit(text(path)));

    await init('--remove --yes');

    expect(text(path)).toBe(left);
  });

  it('leaves lines written around the block on lines of their own', async () => {
    put('AGENTS.md', '# Ours');
    await init();
    put('AGENTS.md', `${text('AGENTS.md')}after\n`);

    await init('--remove --yes');

    expect(text('AGENTS.md')).toBe('# Ours\nafter\n');
  });

  it('is taken out after the CLI was uninstalled', async () => {
    await init();
    rmSync(join(root, 'node_modules'), { recursive: true });

    expect((await init('--remove --yes')).code).toBe(0);

    expect(held(root)).toEqual({ [join(root, '.claude')]: 'folder', [join(root, '.git')]: 'folder' });
  });

  it.each(['--yes', '--remove --yes'])('names a block edited by hand and leaves it, on %s', async (flags) => {
    await init();
    put('AGENTS.md', text('AGENTS.md').replace('Finding your way', 'Getting lost'));
    put('.claude/settings.json', text('.claude/settings.json').replace('Read|Bash|Grep', 'Read'));
    const before = [text('AGENTS.md'), text('.claude/settings.json')];

    const { code, out } = await init(flags);

    expect(code).toBe(0);
    expect(out).toMatch(/Left AGENTS\.md: .*edited/);
    expect(out).toMatch(/Left \.claude\/settings\.json: .*edited/);
    expect([text('AGENTS.md'), text('.claude/settings.json')]).toEqual(before);
  });

  it.each([
    ['runs on after a failure', ' || true'],
    ['has a note after its mark', ' (ours)'],
    ['is spaced after its mark', ' '],
  ])('names a hook that %s and leaves it, on both', async (_, tail) => {
    await init();
    put('.claude/settings.json', text('.claude/settings.json').replace(/(# variance init 3 [0-9a-f]+)/, `$1${tail}`));
    const before = text('.claude/settings.json');

    for (const flags of ['--yes', '--remove --yes']) {
      const { out } = await init(flags);
      expect(out, flags).toMatch(/Left \.claude\/settings\.json: .*edited by hand/);
      expect(text('.claude/settings.json')).toBe(before);
    }
  });

  it('names a hook whose mark lost its digest, on --remove', async () => {
    await init();
    put('.claude/settings.json', text('.claude/settings.json').replace(/( # variance init) 3 [0-9a-f]+/, '$1'));

    expect((await init('--remove --yes')).out).toMatch(/Left \.claude\/settings\.json: .*edited by hand/);
  });

  it('is taken out after a formatter spaced and wrapped the guidance another way', async () => {
    put('AGENTS.md', '# Ours\n');
    await init();
    put('AGENTS.md', text('AGENTS.md').replace(' -->\n## ', ' -->\n\n## ').replace('for importers,\n', 'for\nimporters, ').replace('\n<!-- end', '\n\n<!-- end'));
    expect((await init()).out).toBe('Nothing to change.\n');

    await init('--remove --yes');

    expect(text('AGENTS.md')).toBe('# Ours\n');
  });

  it.each([
    ['settings it cannot read', '.claude/settings.json', '{ // note\n}'],
    ['a hook somebody else turned on', '.claude/settings.json', '{"hooks":{"PostToolUse":[{"hooks":[{"type":"command","command":"yarn variance hook"}]}]}}'],
    ['settings that are a list', '.claude/settings.json', '[]'],
    ['hooks in another shape', '.claude/settings.json', '{"hooks":[]}'],
    ['hooks that are null', '.claude/settings.json', '{"hooks":null}'],
    ['a list of hooks in another shape', '.claude/settings.json', '{"hooks":{"PostToolUse":{}}}'],
    ['a marker without its end', 'AGENTS.md', '<!-- variance init 0 -->\n'],
    ['guidance pasted by hand', 'AGENTS.md', `# Ours\n\n${AGENT_GUIDE}`],
  ])('names and leaves %s, and does the rest', async (_, path, content) => {
    put(path, content);

    const { code, out } = await init();

    expect(code).toBe(0);
    expect(out).toContain(`Left ${path}: `);
    expect(text(path)).toBe(content);
    expect(text('.claude/settings.json') + text('AGENTS.md')).toContain(path === 'AGENTS.md' ? '# variance init 3 ' : AGENT_GUIDE);
  });

  it.each([
    ['nothing at all', undefined],
    ['files of the project alone', TEAM],
    ['settings nobody can read', '{ // note\n}'],
    ['a hook somebody else turned on', '{"hooks":{"PostToolUse":[{"hooks":[{"type":"command","command":"yarn variance hook"}]}]}}'],
  ])('changes nothing on --remove where it added nothing, with %s', async (_, settings) => {
    if (settings !== undefined) {
      put('.claude/settings.json', settings);
      put('AGENTS.md', '# Ours\n');
    }
    const before = held(root);

    expect(await init('--remove --yes')).toEqual({ code: 0, out: 'Nothing to change.\n' });

    expect(held(root)).toEqual(before);
  });

  it.each([['y', true], ['Yes', true], ['', false], ['no', false], ['\x03', false], ['\x04', false]])('asks at a terminal, where %j is taken as %s', async (answer, written) => {
    const [stdin, stdout] = [0, 1].map(() => Object.assign(new PassThrough(), { isTTY: true }));
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    vi.spyOn(process, 'stdin', 'get').mockReturnValue(stdin as never);
    vi.spyOn(process, 'stdout', 'get').mockReturnValue(stdout as never);
    let printed = '';
    stdout!.on('data', (chunk) => void (printed += String(chunk)));
    stdin!.write(`${answer}\n`);
    const parsed = parseArgs(['init', '--agent']);

    expect(await runInit(parsed as ParsedInit, { out: () => {}, err: () => {} })).toBe(0);

    vi.restoreAllMocks();
    expect(printed).toContain(`Make these changes in ${root}? [y/N]`);
    expect(existsSync(join(root, 'AGENTS.md'))).toBe(written);
  });

  it.each([
    ['somebody else\'s hook above it', (hooks: Hooks) => ({ PostToolUse: [THEIRS, ...hooks.PostToolUse] }), { hooks: { PostToolUse: [THEIRS] } }],
    ['somebody else\'s hook on an earlier event', (hooks: Hooks) => ({ PreToolUse: [THEIRS], ...hooks }), { hooks: { PreToolUse: [THEIRS] } }],
    ['a second copy of it', (hooks: Hooks) => ({ PostToolUse: [...hooks.PostToolUse, ...hooks.PostToolUse] }), undefined],
  ])('is taken out from beside %s, and not added again', async (_, edit, left) => {
    await init();
    put('.claude/settings.json', JSON.stringify({ hooks: edit(JSON.parse(text('.claude/settings.json')).hooks) }));
    expect((await init()).out).toBe('Nothing to change.\n');

    await init('--remove --yes');

    expect(existsSync(join(root, '.claude/settings.json')) ? JSON.parse(text('.claude/settings.json')) : undefined).toEqual(left);
  });

  it.each([
    ['a folder in place of the guidance', 'AGENTS.md', () => mkdirSync(join(root, 'AGENTS.md'))],
    ['a file in place of the settings folder', '.claude/settings.json', () => put('.claude', 'mine\n')],
  ])('names %s and does the rest', async (_, path, make) => {
    make();

    const { code, out } = await init();

    expect(code).toBe(0);
    expect(out).toContain(`Left ${path}: `);
    expect(existsSync(join(root, path === 'AGENTS.md' ? '.claude/settings.json' : 'AGENTS.md'))).toBe(true);
  });

  it.runIf(process.getuid?.() !== 0).each([['read', 0o000], ['write', 0o444]])('names a file it may not %s and does the rest', async (_, mode) => {
    put('AGENTS.md', '# Ours\n');
    chmodSync(join(root, 'AGENTS.md'), mode);

    const { code, out } = await init();

    chmodSync(join(root, 'AGENTS.md'), 0o644);
    expect(code).toBe(mode === 0o444 ? 2 : 0);
    expect(out).toMatch(/Left AGENTS\.md: .*permission denied/);
    expect(text('AGENTS.md')).toBe('# Ours\n');
    expect(existsSync(join(root, '.claude/settings.json'))).toBe(true);
  });

  it('names settings that hold its entry and cannot be read, on --remove', async () => {
    await init();
    put('.claude/settings.json', `// note\n${text('.claude/settings.json')}`);

    const { out } = await init('--remove --yes');

    expect(out).toMatch(/Left \.claude\/settings\.json: .*not JSON/);
    expect(text('.claude/settings.json')).toContain('variance hook');
  });

  it.each(['shared.md', 'missing.md'])('writes through no link that leaves the checkout, to %s', async (target) => {
    mkdirSync(join(top, 'home/.claude'));
    symlinkSync(join(top, 'home/.claude'), join(root, '.claude'));
    writeFileSync(join(top, 'shared.md'), 'shared\n');
    symlinkSync(join(top, target), join(root, 'AGENTS.md'));

    const { out } = await init();

    expect(out).toMatch(/Left AGENTS\.md: .*outside/);
    expect(out).toMatch(/Left \.claude\/settings\.json: .*outside/);
    expect(readFileSync(join(top, 'shared.md'), 'utf8')).toBe('shared\n');
    expect(existsSync(join(top, 'missing.md'))).toBe(false);
    expect(readdirSync(join(top, 'home/.claude'))).toEqual([]);
  });

  it('leaves a file that is not UTF-8 with its bytes', async () => {
    const bytes = Buffer.from('# caf\u00e9\n', 'latin1');
    writeFileSync(join(root, 'AGENTS.md'), bytes);

    const { out } = await init();

    expect(out).toMatch(/Left AGENTS\.md: .*UTF-8/);
    expect(readFileSync(join(root, 'AGENTS.md'))).toEqual(bytes);
  });

  it('leaves a file whose change it cannot show', async () => {
    put('AGENTS.md', '# Ours\0\n');

    const { out } = await init();

    expect(out).toMatch(/Left AGENTS\.md: .*NUL/);
    expect(text('AGENTS.md')).toBe('# Ours\0\n');
  });

  it('is taken out where an editor stripped the last line end', async () => {
    await init();
    put('AGENTS.md', text('AGENTS.md').trimEnd());
    await init('--remove --yes');
    expect(existsSync(join(root, 'AGENTS.md'))).toBe(false);
  });

  it('is named as an older one, where another version wrote it', async () => {
    const group = (mark: string): object => ({ matcher: 'Read', hooks: [{ type: 'command', command: `variance hook${mark}` }] });
    put('AGENTS.md', `<!-- variance init new ${markOf('old words')} -->\nold words\n<!-- end variance init -->\n`);
    put('.claude/settings.json', JSON.stringify({ hooks: { PostToolUse: [group(` # variance init 3 ${markOf(JSON.stringify(group('')))}`)] } }));

    expect((await init()).out).toMatch(/^Left AGENTS\.md: .*older.*--remove.*\nLeft \.claude\/settings\.json: .*older.*--remove.*\nNothing else to change\.\n$/);
    await init('--remove --yes');

    expect(readdirSync(root, { recursive: true }).filter((path) => !/^(?:\.git|node_modules)/.test(String(path)))).toEqual(['.claude']);
  });

  it('is written and taken out through a folder that is a link inside the checkout', async () => {
    mkdirSync(join(root, 'agent'));
    symlinkSync('agent', join(root, '.claude'));

    await init();
    expect(existsSync(join(root, 'agent/settings.json'))).toBe(true);
    await init('--remove --yes');

    expect(readdirSync(root).sort()).toEqual(['.claude', '.git', 'agent', 'node_modules']);
  });
});

describe('the approval `variance init --agent` waits for', () => {
  it('comes after the diff, and a no writes nothing', async () => {
    const before = held(root);
    const asked: string[] = [];

    const { code, out } = await init('', async (question) => (asked.push(question), false));

    expect(asked).toHaveLength(1);
    expect(out).toContain('+## Finding your way in the code');
    expect([code, held(root)]).toEqual([0, before]);
  });

  it('writes on a yes', async () => {
    await init('', async () => true);
    expect(existsSync(join(root, 'AGENTS.md'))).toBe(true);
  });

  it('is refused where nobody can be asked, with the flag that stands in for it', async () => {
    const before = held(root);
    const { code, out } = await init('');
    expect(code).toBe(2);
    expect(out).toContain('--yes');
    expect(held(root)).toEqual(before);
  });

  it('does not cover a file that changed while the question stood', async () => {
    put('AGENTS.md', '# Ours\n');
    const { code, out } = await init('', async () => (put('AGENTS.md', '# Theirs\n'), true));
    expect(code).toBe(2);
    expect(text('AGENTS.md')).toBe('# Theirs\n');
    expect(out).toMatch(/Left AGENTS\.md: .*changed/);
    expect(out).toContain('Done, except for what was left.');
  });

  it.each([['a file outside that is not there', undefined], ['a file outside that reads the same', '# Ours\n']])('does not cover a link put in its place since, to %s', async (_, held) => {
    if (held !== undefined) for (const at of [root, top]) writeFileSync(join(at, 'AGENTS.md'), held);
    const { code, out } = await init('', async () => (rmSync(join(root, 'AGENTS.md'), { force: true }), symlinkSync('../AGENTS.md', join(root, 'AGENTS.md')), true));
    expect([code, existsSync(join(top, 'AGENTS.md')) ? readFileSync(join(top, 'AGENTS.md'), 'utf8') : undefined]).toEqual([2, held]);
    expect(out).toMatch(/Left AGENTS\.md: .*outside this checkout/);
  });
});

describe('what `variance init --agent` says at the end', () => {
  it('is that nothing was written, where every file changed since', async () => {
    const { code, out } = await init('', async () => (put('AGENTS.md', '# Theirs\n'), put('.claude/settings.json', '{}'), true));
    expect(code).toBe(2);
    expect(out).toContain('Nothing was written.');
    expect(out).not.toContain('Done');
  });

  it.each([['--yes', 'Done'], ['--remove --yes', 'Removed']])('is that something was left, on %s', async (flags, done) => {
    if (done === 'Removed') await init();
    put('AGENTS.md', '<!-- variance init 0 -->\n');

    expect((await init(flags)).out).toContain(`\n${done}, except for what was left. `);
    expect((await init(flags)).out).toMatch(/^Left AGENTS\.md: .*\nNothing else to change\.\n$/);
  });

  it('is said by the command itself, in a project with no config', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    let out = '';

    const code = await main(['init', '--agent', '--yes'], { out: (said) => void (out += said), err: (said) => void (out += said) });

    vi.restoreAllMocks();
    expect([code, out.split('\n').at(-2)]).toEqual([0, 'Done. Start a new agent session for it to take effect.']);
  });
});

describe('what `variance init --agent` stands on', () => {
  it('refuses a checkout the CLI is not installed in', async () => {
    rmSync(join(root, 'node_modules'), { recursive: true });
    await expect(init()).rejects.toThrow(/install @variance-authority\/cli/i);
    expect(readdirSync(root)).toEqual(['.git']);
  });

  it.each(['--yes', '--dry-run', '--remove --yes'])('refuses the home directory, whose settings are the user\'s own, on %s', async (flags) => {
    put('.claude/settings.json', TEAM);
    const before = held(top);
    vi.stubEnv('HOME', root);

    await expect(init(flags)).rejects.toThrow(/home directory/);

    expect(held(top)).toEqual(before);
  });

  it.each([
    [['init'], /--agent/],
    [['init', '--agent', '--dry-run', '--yes'], /--dry-run/],
    [['init', '--agent', 'here'], /here/],
  ])('refuses %j', (argv, why) => {
    expect(() => parseArgs(argv)).toThrow(why);
  });

  it('writes the guidance the documentation shows', () => {
    const page = readFileSync(new URL('../../../../docs/agent-workspace-api.md', import.meta.url), 'utf8');
    expect(page).toContain(`\`\`\`markdown\n${AGENT_GUIDE}\`\`\``);
  });

  it('adds the hook entry the reference shows', async () => {
    const page = readFileSync(new URL('../../skills/variance-authority/references/hook.md', import.meta.url), 'utf8');
    const shown = JSON.parse(/## Turn it on[^]*?```json\n([^]*?)```/.exec(page)![1]!);
    await init();
    expect(JSON.parse(text('.claude/settings.json').replace(/ # variance init [^"]*/, ''))).toEqual(shown);
  });
});
