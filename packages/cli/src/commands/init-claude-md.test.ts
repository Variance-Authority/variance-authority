import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runInit } from './init.js';

let root = '';

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-init-')));
  mkdirSync(join(root, '.git'));
  put('node_modules/.bin/variance', '');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

async function install(): Promise<string> {
  let said = '';
  const out = (text: string): void => void (said += text);
  await runInit({ command: 'init', remove: false, approval: 'given' }, { out, err: out }, { cwd: root });
  return said;
}

describe('`variance init --agent` in a project with a `CLAUDE.md`', () => {
  it.each([
    ['CLAUDE.md', '# Ours\n', '@AGENTS.md'],
    ['.claude/CLAUDE.md', '# Ours\n', '@../AGENTS.md'],
    ['CLAUDE.local.md', '# Mine\n', '@AGENTS.md'],
    ['CLAUDE.md', 'See @AGENTS.md\n', undefined],
    ['.claude/CLAUDE.md', 'See @../AGENTS.md.\n', undefined],
    ['CLAUDE.md', 'See @packages/web/AGENTS.md\n', '@AGENTS.md'],
    ['.claude/CLAUDE.md', 'See @AGENTS.md\n', '@../AGENTS.md'],
  ])('says what makes the host read the guidance beside %s that holds %j', async (path, held, line) => {
    put(path, held);
    expect(/add the line `(.*)` to (\S+)$/m.exec(await install())?.slice(1)).toEqual(line && [line, path]);
  });

  it('asks for no line where it is the same file', async () => {
    put('CLAUDE.md', '# Ours\n');
    symlinkSync('CLAUDE.md', join(root, 'AGENTS.md'));
    expect(await install()).not.toContain('add the line');
  });

  it.skipIf(process.getuid?.() === 0)('installs beside one it cannot read', async () => {
    put('CLAUDE.md', '# Ours\n');
    chmodSync(join(root, 'CLAUDE.md'), 0);
    expect(await install()).toContain('Done.');
    expect(existsSync(join(root, 'AGENTS.md'))).toBe(true);
  });
});
