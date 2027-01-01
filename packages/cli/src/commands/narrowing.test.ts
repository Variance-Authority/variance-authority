import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { narrowingFor } from './narrowing.js';

/**
 * A run given refs, resolved in a real checkout: a branch off `main`, with
 * `older` one commit behind `main`, so a diff from each of the two refs names a
 * different set of files.
 */

const cwd = process.cwd();
let root: string;

function git(args: readonly string[]): void {
  execFileSync('git', args, { cwd: root, stdio: 'pipe' });
}

function commit(files: Readonly<Record<string, string>>, message: string): void {
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  git(['add', '-A']);
  git(['commit', '--quiet', '-m', message]);
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-narrowing-')));
  git(['init', '--quiet', '--initial-branch', 'main']);
  git(['config', 'user.email', 'fixture@example.test']);
  git(['config', 'user.name', 'Fixture']);
  commit({ 'src/a.ts': 'export const a = 1;\n' }, 'first');
  git(['tag', 'older']);
  commit({ 'src/b.ts': 'export const b = 1;\n' }, 'second');
  git(['checkout', '--quiet', '-b', 'feature']);
  commit({ 'src/a.ts': 'export const a = 2;\n' }, 'on the branch');
  process.chdir(root);
});

afterEach(() => process.chdir(cwd));

describe('the refs a run narrows by', () => {
  it('reads the files and the hunks `--since` names from where that ref parts', async () => {
    const narrowing = await narrowingFor({ since: 'main' }, []);

    expect(narrowing.since?.ref).toBe('main');
    expect(narrowing.since?.changed).toEqual(['src/a.ts']);
    expect(narrowing.since?.diff).toContain('@@ -1 +1 @@\n-export const a = 1;\n+export const a = 2;');
    expect(narrowing.against).toBeUndefined();
  });

  it('reads `--against` from its own ref when it names another one than `--since`', async () => {
    const narrowing = await narrowingFor({ since: 'main', against: 'older' }, []);

    expect(narrowing.since?.changed).toEqual(['src/a.ts']);
    expect(narrowing.against?.ref).toBe('older');
    expect(narrowing.against?.changed).toEqual(['src/a.ts', 'src/b.ts']);
  });

  it.each([['the same ref', 'main'], ['another ref', 'older']])('says where in the repository it stands when `--against` names %s as `--since`', async (_, against) => {
    process.chdir(join(root, 'src'));

    expect((await narrowingFor({ since: 'main', against }, [])).against?.directory).toBe('src');
  });

  it('reads the graph once for both refs, and by it charges a file whole when what it newly names loads a declared module', async () => {
    commit({
      'package.json': '{ "sideEffects": ["./src/paint.ts"] }\n',
      'src/button.ts': "import './paint.js';\nexport const button = 1;\n",
      'src/paint.ts': 'globalThis.painted = true;\n',
      'src/plain.ts': 'export const plain = 1;\n',
      'src/a.ts': "export const a = 1;\nexport { button } from './button.js';\n",
      'src/b.ts': "export const b = 1;\nexport { plain } from './plain.js';\n",
    }, 'two re-exports');
    const asked: (readonly string[])[] = [];
    const graph = async (changed: readonly string[]) => {
      asked.push(changed);
      return relationsOfFiles([
        { file: 'src/a.ts', edges: [{ to: 'src/button.ts', kind: 'imports' }] },
        { file: 'src/b.ts', edges: [{ to: 'src/plain.ts', kind: 'imports' }] },
        { file: 'src/button.ts', edges: [{ to: 'src/paint.ts', kind: 'imports' }] },
        { file: 'src/paint.ts', edges: [] },
        { file: 'src/plain.ts', edges: [] },
      ]);
    };

    const narrowing = await narrowingFor({ since: 'main', against: 'main~1' }, [], graph);

    expect(asked).toHaveLength(1);
    expect(narrowing.since?.movedExports).toEqual(new Map([['src/b.ts', ['plain']]]));
    expect(narrowing.against?.movedExports?.has('src/a.ts')).toBe(false);
  });
});
