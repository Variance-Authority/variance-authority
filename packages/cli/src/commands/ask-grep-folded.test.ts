import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask grep` for a name written in another notation, or a letter off:
 * a name no line holds as written is matched again folded — letters and
 * digits alone, whatever the case and the separators — and one letter off for
 * a word of five letters or more. The lines it finds are said as matched that
 * way, never as an exact match. The index signs each file it parses beside
 * its parses, for the search to rule files out by.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-grep-folded-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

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

  it('says the area held nothing when no line holds the name folded either', async () => {
    checkout(BODY);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'grep', '--query', 'saveorder', '--from', 'src/body.ts']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('Nothing in those files matches `saveorder`.');
  });
});
