import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sourceIndexChain, sourceIndexPath } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';
import { asOlderRelease, OLDER } from './source-index-fixture.js';

/**
 * `variance ask grep` for a name written in another notation, or a letter off:
 * a name no line holds as written, in the area or any folder around it, is
 * matched again folded — ASCII letters and digits alone, whatever the case and
 * the separators — and one letter off for a word of five letters or more. The
 * lines it finds are said as matched that way, never as an exact match. The
 * index signs each file it parses beside its parses, for the search to rule
 * files out by.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-grep-folded-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

/** How many blobs the signature store beside the parses at `parses` holds: each `VASIGN01` segment counts its own after its magic. */
async function signed(parses: string): Promise<number> {
  const chain = await sourceIndexChain(join(parses, 'signatures.bin'));
  return (chain?.segments ?? []).reduce((sum, segment) => sum + readFileSync(segment.path).readUInt32LE(8), 0);
}

const BODY = {
  'src/body.ts': [
    'export function profilePage(id: string): string {',
    '  LoadUser(id);',
    '  const loadUsr = id;',
    '  load_user_by_id(id);',
    '  const user_loader = id;',
    '  return id;',
    '}',
    '',
  ].join('\n'),
};

describe('variance ask grep for a name no line holds as written', () => {
  it('reaches the name in every notation and a letter off, under a heading that says so', async () => {
    checkout(BODY);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const parses = join(process.env.VARIANCE_AUTHORITY_CACHE!, 'test-selection', '.parses');
    expect(statSync(join(parses, 'signatures.bin')).size).toBeGreaterThan(0);

    const { code, out } = await run(['ask', 'grep', '--query', 'loaduser', '--from', 'src/body.ts']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('3 lines in 1 file match `loaduser` folded, 1 of them one letter off; none matches as written. Nearest first:');
    expect(out).toContain('src/body.ts\n  2: LoadUser(id);\n  3: const loadUsr = id;\n  4: load_user_by_id(id);');
    expect(out).not.toContain('user_loader');
  });

  it('answers a line in the folder around the start that holds the name as written, before any line that holds it folded', async () => {
    checkout({ 'src/a/one.ts': 'export const one = load_user(1);\n', 'src/a/two.ts': 'export const two = loadUser;\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'grep', '--query', 'loadUser', '--from', 'src/a/one.ts']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('1 matching line in 1 file reachable from `src/a/`');
    expect(out).toContain('src/a/two.ts:1: export const two = loadUser;');
    expect(out).not.toContain('folded');
  });

  it('walks every folder around the start as written before it reads any of them folded', async () => {
    checkout({
      'src/fb/a/b/start.ts': 'export const nothing = 1;\n',
      'src/fb/a/near.ts': 'tidy_up_gadgets();\n',
      'src/fb/far.ts': 'tidyUpGadgets();\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'grep', '--query', 'tidyUpGadgets', '--from', 'src/fb/a/b/start.ts']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('src/fb/far.ts:1: tidyUpGadgets();');
    expect(out).not.toContain('near.ts');
    expect(out).not.toContain('folded');
  });

  it('answers a name written in a folder around the start, not a letter off in the start itself', async () => {
    checkout({ 'src/fb2/start.ts': 'export const s = tidyUpBasketz;\n', 'src/fb2sib/sib.ts': 'export function tidyUpBaskets() {}\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'grep', '--query', 'tidyUpBaskets', '--from', 'src/fb2/start.ts']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('src/fb2sib/sib.ts:1: export function tidyUpBaskets() {}');
    expect(out).not.toContain('folded');
  });

  it.each([
    ['a limit', ['--from', 'src/fb3', '--limit', '5']],
    ['an offset', ['--from', 'src/fb3', '--offset', '0']],
    ['a limit on the files that reach it', ['--to', 'src/fb3', '--limit', '5']],
  ])('under %s, reads no name folded while a folder around the start holds it as written', async (_, where) => {
    checkout({ 'src/fb3/start.ts': 'export const s = tidyUpBasketz;\n', 'src/fb3sib/sib.ts': 'export function tidyUpBaskets() {}\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'grep', '--query', 'tidyUpBaskets', ...where]);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('Nothing in those files matches `tidyUpBaskets`.');
    expect(out).not.toContain('folded');
  });

  it('signs every file it reaches over an index another release wrote, beside parses no signature covers', async () => {
    const root = checkout(BODY);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const parses = join(process.env.VARIANCE_AUTHORITY_CACHE!, 'test-selection', '.parses');
    const every = await signed(parses);
    expect(every).toBeGreaterThan(1);
    rmSync(join(parses, 'signatures.bin'));
    rmSync(join(parses, 'signatures.bin.segments'), { recursive: true });
    await asOlderRelease(sourceIndexPath(root));

    const { code, out } = await run(['index']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(`source index rebuilt over one written in format version ${String(OLDER)}`);
    expect(await signed(parses)).toBe(every);
  });

  it('says the area held nothing when no line holds the name folded either', async () => {
    checkout(BODY);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'grep', '--query', 'saveorder', '--from', 'src/body.ts']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('Nothing in those files matches `saveorder`.');
  });
});
