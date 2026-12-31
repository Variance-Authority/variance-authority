import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { describe, expect, it, vi } from 'vitest';
import * as addon from '../addon.js';
import { readEdit } from './edit-readings.js';
import { runsAsBefore } from './runs-as-before.js';

/**
 * Which changed files run what they ran at a commit, read in a real checkout:
 * the text at the commit from git, the text now from the disk.
 */

const PRICE = 'export function price(total: number): number {\n  return total * 2;\n}\n';

function checkout(files: Readonly<Record<string, string>>): { root: string; commit: string } {
  const root = mkdtempSync(join(tmpdir(), 'va-runs-as-before-'));
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '--quiet');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  write(root, files);
  git('add', '--all');
  git('commit', '--quiet', '--message', 'the merge base');
  return { root, commit: git('rev-parse', 'HEAD') };
}

function write(root: string, files: Readonly<Record<string, string>>): void {
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), body);
  }
}

/** A graph of files that import nothing. */
const alone = (...files: string[]) => relationsOfFiles(files.map((file) => ({ file, edges: [] })));

it('says it read nothing on a machine without the native addon', () => {
  const scanner = vi.spyOn(addon, 'native').mockReturnValue(undefined);
  try {
    expect(runsAsBefore('/nowhere', 'HEAD', ['src/price.ts'])).toEqual({ unread: 'addon' });
  } finally {
    scanner.mockRestore();
  }
});

describe.runIf(addon.nativeAvailable())('what each changed file moves for its importers', () => {
  it('names no export for an edit that was a comment, a type or formatting, and the export whose code moved', () => {
    const { root, commit } = checkout({
      'src/price.ts': PRICE,
      'src/typed.ts': PRICE,
      'src/moved.ts': PRICE,
      'src/style.css': '.a { color: red; }\n',
    });
    try {
      write(root, {
        'src/price.ts': `/** Doubles it. */\n${PRICE.replace('  return', '\n  return')}`,
        'src/typed.ts': PRICE.replaceAll('number', 'bigint'),
        'src/moved.ts': PRICE.replace('* 2', '* 3'),
        'src/style.css': '/* red */\n.a { color: red; }\n',
      });
      const answer = runsAsBefore(root, commit, ['src/moved.ts', 'src/price.ts', 'src/style.css', 'src/typed.ts']);
      expect(answer).toEqual({
        moved: new Map([['src/moved.ts', ['price']], ['src/price.ts', []], ['src/typed.ts', []]]),
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('charges a file added or deleted since the commit whole, because one side has no text', () => {
    const { root, commit } = checkout({ 'src/price.ts': PRICE });
    try {
      rmSync(join(root, 'src/price.ts'));
      write(root, { 'src/added.ts': '// nothing yet\n' });
      expect(runsAsBefore(root, commit, ['src/added.ts', 'src/price.ts'])).toEqual({ moved: new Map() });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('charges a file that does not parse whole', () => {
    const { root, commit } = checkout({ 'src/price.ts': PRICE });
    try {
      write(root, { 'src/price.ts': `// half an edit\n${PRICE}export function (\n` });
      expect(runsAsBefore(root, commit, ['src/price.ts'])).toEqual({ moved: new Map() });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.each([
    ['re-exports a name of', "export { paint } from './paint.js';\n"],
    ['imports a name from', "import { paint } from './paint.js';\nexport const painted = () => paint;\n"],
  ])('charges a file whole when it newly %s a module its package declares to do something on load', (_, added) => {
    const { root, commit } = checkout({
      'package.json': '{ "sideEffects": ["./src/paint.ts"] }\n',
      'src/index.ts': PRICE,
      'src/paint.ts': 'export const paint = 1;\n',
      'src/quiet.ts': PRICE,
      'src/plain.ts': 'export const plain = 1;\n',
    });
    try {
      write(root, {
        'src/index.ts': `${PRICE}${added}`,
        'src/quiet.ts': `${PRICE}export { plain } from './plain.js';\n`,
      });
      // `src/plain.ts` is declared by nobody, so its new name is all that moves.
      const relations = alone('src/index.ts', 'src/paint.ts', 'src/plain.ts', 'src/quiet.ts');
      expect(runsAsBefore(root, commit, ['src/index.ts', 'src/quiet.ts'], { root, relations })).toEqual({
        moved: new Map([['src/quiet.ts', ['plain']]]),
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('charges a file whole when its own package declares it, whichever export moves, and not for a comment', () => {
    const { root, commit } = checkout({
      'package.json': '{ "sideEffects": ["./src/*.ts"] }\n',
      'src/index.ts': PRICE,
      'src/quiet.ts': PRICE,
    });
    try {
      write(root, { 'src/index.ts': `${PRICE}export const more = 1;\n`, 'src/quiet.ts': `// Prices.\n${PRICE}` });
      expect(runsAsBefore(root, commit, ['src/index.ts', 'src/quiet.ts']).moved).toEqual(new Map([['src/quiet.ts', []]]));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.each([
    ['re-exports no more a module the change deletes', "export { paint } from './paint.js';\n", '', ['paint']],
    ['imports a builtin no more', "import { sep } from 'node:path';\nexport const painted = () => sep;\n", '', ['painted']],
    ['imports a module only a bundler provides', '', "import { theme } from 'virtual:theme';\nexport const painted = () => theme;\n", ['painted']],
  ])('follows the exports that moved when no file answers for the source: %s', (_, was, is, exports) => {
    const { root, commit } = checkout({ 'src/index.ts': `${PRICE}${was}`, 'src/paint.ts': 'export const paint = 1;\n' });
    try {
      write(root, { 'src/index.ts': `${PRICE}${is}` });
      rmSync(join(root, 'src/paint.ts'));
      expect(runsAsBefore(root, commit, ['src/index.ts'], { root, relations: alone('src/index.ts') })).toEqual({
        moved: new Map([['src/index.ts', exports]]),
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('charges a file whole when the declared module is loaded by the one it re-exports, as the graph holds it', () => {
    const files = {
      'package.json': '{ "sideEffects": ["./app/paint.ts"] }\n',
      'app/index.ts': PRICE,
      'app/button.ts': "import './paint.js';\nexport const button = 1;\n",
      'app/paint.ts': 'globalThis.name = "paint";\n',
    };
    const { root, commit } = checkout(files);
    try {
      write(root, { 'app/index.ts': `${PRICE}export { button } from './button.js';\n` });
      // The graph is read from `app`, and names its files from there.
      const relations = relationsOfFiles([
        { file: 'index.ts', edges: [{ to: 'button.ts', kind: 'imports' }] },
        { file: 'button.ts', edges: [{ to: 'paint.ts', kind: 'imports' }] },
        { file: 'paint.ts', edges: [] },
      ]);
      expect(runsAsBefore(root, commit, ['app/index.ts'], { root: join(root, 'app'), relations })).toEqual({ moved: new Map() });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('charges a file whole for a declared module only its new re-export loads, though a file it imports imports it back', () => {
    const { root, commit } = checkout({
      'package.json': '{ "sideEffects": ["./src/paint.ts"] }\n',
      'src/index.ts': `import { a } from './a.js';\n${PRICE}`,
      'src/a.ts': "import { price } from './index.js';\nexport const a = () => price(1);\n",
      'src/paint.ts': 'export const paint = 1;\n',
    });
    try {
      write(root, { 'src/index.ts': `import { a } from './a.js';\n${PRICE}export { paint } from './paint.js';\n` });
      const relations = relationsOfFiles([
        { file: 'src/a.ts', edges: [{ to: 'src/index.ts', kind: 'imports' }] },
        { file: 'src/index.ts', edges: [{ to: 'src/a.ts', kind: 'imports' }, { to: 'src/paint.ts', kind: 'imports' }] },
        { file: 'src/paint.ts', edges: [] },
      ]);
      expect(runsAsBefore(root, commit, ['src/index.ts'], { root, relations })).toEqual({ moved: new Map() });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('charges a file whole, on a walk and on a landing alike, when it binds a new import and no graph holds it to say what that loads', () => {
    const { root, commit } = checkout({ 'src/index.ts': PRICE, 'src/button.ts': 'export const button = 1;\n' });
    try {
      const after = `import { button } from './button.js';\n${PRICE}const inner = () => button;\n`;
      write(root, { 'src/index.ts': after });
      expect(runsAsBefore(root, commit, ['src/index.ts'])).toEqual({ moved: new Map() });
      expect(runsAsBefore(root, commit, ['src/index.ts'], { root, relations: alone('src/button.ts') })).toEqual({ moved: new Map() });
      expect(readEdit(root, 'src/index.ts', PRICE, after)).toBe('load');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
