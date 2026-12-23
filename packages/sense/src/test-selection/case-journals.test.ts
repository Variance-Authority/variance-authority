import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openRun, writeJournals } from './case-journals.js';
import { decodeTestCoverage } from './format.js';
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

  // Its tests run in no Node process, so "started none" would be a guess.
  it('records that the Node programs a file starts cannot be seen', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-case-journals-')));
    temporary.push(root);
    const testFile = join(root, 'starts_test.py');
    writeFileSync(testFile, 'def test_starts(): pass\n');
    writeFileSync(join(root, 'subject.py'), 'def subject(): pass\n');
    const { selection, fold, coverageFile } = openRun(root, { cwd: root, coverageFile: join(root, 'coverage.bin') }, 'nothing entered');
    writeJournals(selection, testFile, [{ name: 'starts' }], [[{ id: 'subject.py', ordinals: Uint32Array.of(0) }]]);
    await fold([{ filepath: testFile, complete: true }]);
    expect(decodeTestCoverage(readFileSync(coverageFile)).tests).toMatchObject([{ file: 'starts_test.py', startedPrograms: 'unwatchable' }]);
  });
});
