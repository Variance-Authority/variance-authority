import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runInit } from './init.js';

let top = '';

beforeEach(() => {
  top = realpathSync(mkdtempSync(join(tmpdir(), 'variance-init-')));
  mkdirSync(join(top, 'node_modules/.bin'), { recursive: true });
  writeFileSync(join(top, 'node_modules/.bin/variance'), '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(top, { recursive: true, force: true });
});

async function init(root: string, remove = false, yes = true): Promise<{ code: number; said: string }> {
  let said = '';
  const out = (text: string): void => void (said += text);
  const code = await runInit({ command: 'init', remove, yes }, { out, err: out }, root);
  return { code, said };
}

describe('where `variance init --agent` finds what it needs', () => {
  it('takes the CLI from a folder above the checkout, as the hook does', async () => {
    const nested = join(top, 'nested');
    mkdirSync(join(nested, '.git'), { recursive: true });

    expect((await init(nested)).code).toBe(0);
    expect(existsSync(join(nested, 'AGENTS.md'))).toBe(true);
  });

  it.each(['{}\n', undefined])("leaves the settings of the user, where the home directory links to the checkout's %j", async (settings) => {
    const [home, dotfiles] = [join(top, 'home'), join(top, 'dotfiles')];
    mkdirSync(join(dotfiles, '.git'), { recursive: true });
    mkdirSync(join(dotfiles, '.claude'));
    if (settings !== undefined) writeFileSync(join(dotfiles, '.claude/settings.json'), settings);
    mkdirSync(home);
    symlinkSync(join(dotfiles, '.claude'), join(home, '.claude'));
    vi.stubEnv('HOME', home);

    const { code, said } = await init(dotfiles);

    expect(existsSync(join(home, '.claude/settings.json')) ? readFileSync(join(home, '.claude/settings.json'), 'utf8') : undefined).toBe(settings);
    expect(code).toBe(0);
    expect(said).toMatch(/^Left \.claude\/settings\.json: .*home directory/m);
    expect(existsSync(join(dotfiles, 'AGENTS.md'))).toBe(true);
  });

  it.each([
    ['AGENTS.md', 'CLAUDE.md'],
    ['.claude/settings.json', 'shared/settings.json'],
  ])('leaves %s and says so on --remove, where it is now a link to a file that holds only what init wrote', async (path, moved) => {
    mkdirSync(join(top, '.git'));
    await init(top);
    mkdirSync(dirname(join(top, moved)), { recursive: true });
    renameSync(join(top, path), join(top, moved));
    symlinkSync(join(top, moved), join(top, path));
    const written = readFileSync(join(top, moved), 'utf8');

    const named = new RegExp(`^Left ${path.replaceAll('.', '\\.')}: it is a link.*delete both`, 'm');
    for (const yes of [false, true]) {
      const { code, said } = await init(top, true, yes);
      expect(code).toBe(0);
      expect(said).toMatch(named);
      expect(said).not.toContain(`${path} (deleted)`);
    }
    expect(readFileSync(join(top, path), 'utf8')).toBe(written);
  });
});
