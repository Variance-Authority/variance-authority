import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { writeJournals } from './case-journals.js';
import journalFormat from './journal-format.cjs';

const temporary: string[] = [];
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

describe('landing a test file\'s cases as journals', () => {
  // V8 refuses a call with more than about 125k arguments.
  it('writes a module whose case entered 150k regions', () => {
    const root = mkdtempSync(join(tmpdir(), 'variance-case-journals-'));
    temporary.push(root);
    const selection = { runDirectory: join(root, 'run'), caseDirectory: join(root, 'cases') };
    const ordinals = Uint32Array.from({ length: 150_000 }, (_, index) => index);
    writeJournals(selection, 'wide.test.py', [{ name: 'wide' }], [[{ id: 'wide.py', ordinals }]]);
    const [file] = readdirSync(selection.runDirectory);
    const journal = journalFormat.decodeJournal(readFileSync(join(selection.runDirectory, file!)));
    expect(journal.modules.find((module) => module.id === 'wide.py')?.hits).toEqual([...ordinals]);
  });
});
