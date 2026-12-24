import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { coveringTestsInFile, type ExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { namedTestFiles } from './covering-ran.js';
import { ASSUMED, DAY, HELD_NOT, HOUR, MINUTE, PAY, UNREAD, iso, oneRun, recordFixture, unplaced } from './covering-record.fixture.js';

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));

/**
 * Where and when each test file a `covering` answer names last ran, and
 * whether it ran over the asked text: read from the runs record beside the
 * snapshot, by the time those runs landed and the digest of the text they ran
 * over, never by counting or dating commits.
 */

const { checkout, ask } = recordFixture();
/** Why which text a test file ran over is not known when the runs record does not place it. */
const NOT_CARRIED = 'the record does not say where that run stood, so not which text of src/pay.ts it ran over';

describe('a covering answer says when the test files it names last ran, and over which text', () => {
  it('dates the answer by when its test file\'s runs landed, not by a later partial run that stamped the record', async () => {
    const now = Date.now();
    const { at, commit, first } = await checkout({
      committed: now - (9 * HOUR + 30 * MINUTE),
      second: { committed: now - (6 * MINUTE + 30_000) },
      runs: (base, recorded) => ({
        commit: recorded, over: base, ...oneRun(iso(now - 6 * MINUTE), ['src/other.test.ts']),
        standing: [{ commit: base, files: ['src/pay.test.ts'], first: iso(now - 9 * HOUR - MINUTE), latest: iso(now - 9 * HOUR - MINUTE), runs: 1, dirtyTexts: {} }],
      }),
    });
    const { text, json } = await ask(at, '--file', 'src/pay.ts');

    expect(json).toMatchObject({ at: commit, frame: 'recorded', ran: { stands: [{ commit: first, tests: ['src/pay.test.ts'], landed: { runs: 1 }, text: 'held' }] } });
    expect(json['ran']).not.toHaveProperty('assumed');
    expect(text).toContain('src/pay.ts is the text the test file named here ran over, in a run that landed 9 hours ago.\n');
    expect(text).not.toContain('minute');
    expect(text).not.toContain(first.slice(0, 12));
  });

  it('says a test file ran over another text when the file changed after its run, and whether the asked function is the same in both', async () => {
    const now = Date.now();
    const { at, first } = await checkout({
      committed: now - (9 * HOUR + 30 * MINUTE),
      second: { committed: now - (6 * MINUTE + 30_000), pay: `${PAY}export const fee = 0;\n` },
      runs: (base, recorded) => ({
        commit: recorded, over: base, ...oneRun(iso(now - 6 * MINUTE), ['src/other.test.ts']),
        standing: [{ commit: base, files: ['src/pay.test.ts'], first: iso(now - 9 * HOUR - MINUTE), latest: iso(now - 9 * HOUR - MINUTE), runs: 1, dirtyTexts: {} }],
      }),
    });
    const file = await ask(at, '--file', 'src/pay.ts');
    const named = await ask(at, '--file', 'src/pay.ts', '--function', 'pay');

    expect(file.json).toMatchObject({ frame: 'recorded', ran: { stands: [{ commit: first, text: 'other', other: ['src/pay.ts'] }] } });
    expect(file.text).toContain('src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 9 hours ago.\n');
    expect(named.json).toMatchObject({ ran: { stands: [{ text: 'other', region: 'same' }] } });
    expect(named.text).toContain('src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 9 hours ago; `pay` is the same in both.\n');
  });

  it('says the asked function is not in the file as it is now when an edit removed every block of it, never that it is the same', async () => {
    const now = Date.now();
    const fee = 'export const fee = 0;\n';
    const { at } = await checkout({
      committed: now - (9 * HOUR + 30 * MINUTE),
      second: { committed: now - (6 * MINUTE + 30_000), pay: `${PAY}${fee}` },
      runs: (base, recorded) => ({
        commit: recorded, over: base, ...oneRun(iso(now - 6 * MINUTE), ['src/other.test.ts']),
        standing: [{ commit: base, files: ['src/pay.test.ts'], first: iso(now - 9 * HOUR - MINUTE), latest: iso(now - 9 * HOUR - MINUTE), runs: 1, dirtyTexts: {} }],
      }),
    });
    await writeFile(join(at, 'src/pay.ts'), fee);
    const { text, json } = await ask(at, '--file', 'src/pay.ts', '--function', 'pay');

    expect(json).toMatchObject({ frame: 'mapped', ran: { stands: [{ text: 'other', region: 'gone' }] } });
    expect(text).toContain('src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 9 hours ago; `pay` is not in src/pay.ts as it is now.\n');
  });

  it('says whether the asked function differs is not known when the edited file holds two of its name, never that it is not there', async () => {
    const now = Date.now();
    const fee = 'export const fee = 0;\n';
    const { at } = await checkout({
      committed: now - (9 * HOUR + 30 * MINUTE),
      second: { committed: now - (6 * MINUTE + 30_000), pay: `${PAY}${fee}` },
      runs: (base, recorded) => ({
        commit: recorded, over: base, ...oneRun(iso(now - 6 * MINUTE), ['src/other.test.ts']),
        standing: [{ commit: base, files: ['src/pay.test.ts'], first: iso(now - 9 * HOUR - MINUTE), latest: iso(now - 9 * HOUR - MINUTE), runs: 1, dirtyTexts: {} }],
      }),
    });
    await writeFile(join(at, 'src/pay.ts'), 'export const a = {\n  pay() {\n    return 1;\n  },\n};\nexport const b = {\n  pay() {\n    return 2;\n  },\n};\n');
    const { text, json } = await ask(at, '--file', 'src/pay.ts', '--function', 'pay');

    const why = 'the record does not say which code of src/pay.ts as it is now is the recorded one';

    expect(json).toMatchObject({ frame: 'mapped', ran: { stands: [{ text: 'other', region: { unknown: why } }] } });
    expect(text).toContain(`; whether \`pay\` differs is not known: ${why}`);
  });

  it('says whether the asked function differs is not known when only one of two functions of its name is placed, never that it is the same', async () => {
    const now = Date.now();
    const { at } = await checkout({
      committed: now - (9 * HOUR + 30 * MINUTE),
      twin: { startLine: 8, endLine: 10 },
      second: { committed: now - (6 * MINUTE + 30_000), pay: `${PAY}export const b = {\n  pay() {\n    return 2;\n  },\n};\n` },
      runs: (base, recorded) => ({
        commit: recorded, over: base, ...oneRun(iso(now - 6 * MINUTE), ['src/other.test.ts']),
        standing: [{ commit: base, files: ['src/pay.test.ts'], first: iso(now - 9 * HOUR - MINUTE), latest: iso(now - 9 * HOUR - MINUTE), runs: 1, dirtyTexts: {} }],
      }),
    });
    await writeFile(join(at, 'src/pay.ts'), `${PAY}export const c = {\n  pay() {\n    return 3;\n  },\n};\nexport const d = {\n  pay() {\n    return 4;\n  },\n};\n`);
    const { text, json } = await ask(at, '--file', 'src/pay.ts', '--function', 'pay');

    expect(text).not.toContain('`pay` is the same in both');
    expect(json).toMatchObject({ frame: 'mapped', ran: { stands: [{ text: 'other', region: { unknown: 'the record does not say which code of src/pay.ts as it is now is the recorded one' } }] } });
  });

  it('says whether the asked function differs is not known when the record does not say which text its lines are numbered in', async () => {
    const now = Date.now();
    const { at } = await checkout({
      row: false,
      committed: now - (9 * HOUR + 30 * MINUTE),
      second: { committed: now - (6 * MINUTE + 30_000), pay: `${PAY}export const fee = 0;\n` },
      runs: (base, recorded) => ({
        commit: recorded, over: base, ...oneRun(iso(now - 6 * MINUTE), ['src/other.test.ts']),
        standing: [{ commit: base, files: ['src/pay.test.ts'], first: iso(now - 9 * HOUR - MINUTE), latest: iso(now - 9 * HOUR - MINUTE), runs: 1, dirtyTexts: {} }],
      }),
    });
    const { text, json } = await ask(at, '--file', 'src/pay.ts', '--function', 'pay');
    const why = 'the record does not say which text of src/pay.ts its lines are numbered in';

    expect(json).not.toHaveProperty('frame');
    expect(json['ran']).toMatchObject({ stands: [{ tests: ['src/pay.test.ts'], text: 'other', other: ['src/pay.ts'], region: { unknown: why } }] });
    expect(text).toContain(`src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 9 hours ago; whether \`pay\` differs is not known: ${why}.\n`);
  });

  it('says which text a test file a later run ran in part ran over is not known when the two runs ran over different texts, naming both times', async () => {
    const now = Date.now();
    const { at, commit, first } = await checkout({
      committed: now - (9 * HOUR + 30 * MINUTE),
      second: { committed: now - (6 * MINUTE + 30_000), pay: `${PAY}export const fee = 0;\n` },
      runs: (base, recorded) => ({
        commit: recorded, over: base, first: iso(now - 6 * MINUTE), latest: iso(now - 6 * MINUTE), runs: 1, files: ['src/other.test.ts'],
        landings: [{ files: ['src/other.test.ts'], partly: ['src/pay.test.ts'], first: iso(now - 6 * MINUTE), latest: iso(now - 6 * MINUTE), runs: 1, dirtyTexts: {} }],
        standing: [{ commit: base, files: ['src/pay.test.ts'], first: iso(now - 9 * HOUR - MINUTE), latest: iso(now - 9 * HOUR - MINUTE), runs: 1, dirtyTexts: {} }],
      }),
    });
    const { text, json } = await ask(at, '--file', 'src/pay.ts');
    const why = 'its cases ran in runs over different texts of src/pay.ts, and the runs record does not say which case ran in which';

    expect(json['ran']).toMatchObject({ stands: [{ commit: first, tests: ['src/pay.test.ts'], partly: [{ commit, landed: { runs: 1 } }], unknown: why }] });
    expect(text).toContain(`Whether src/pay.test.ts ran over src/pay.ts as it is now, in runs that landed from 9 hours ago to 6 minutes ago, is not known: ${why}.\n`);
  });

  it('says the same of a run in part over an uncommitted text, and that the file ran over another text when both runs did', async () => {
    const now = Date.now();
    const dirty = `${PAY}export const dirty = 1;\n`;
    const { at } = await checkout({
      committed: now - (9 * HOUR + 30 * MINUTE),
      second: { committed: now - (6 * MINUTE + 30_000) },
      runs: (base, recorded) => ({
        commit: recorded, over: base, first: iso(now - 6 * MINUTE), latest: iso(now - 6 * MINUTE), runs: 1, files: ['src/other.test.ts'],
        landings: [{ files: ['src/other.test.ts'], partly: ['src/pay.test.ts'], first: iso(now - 6 * MINUTE), latest: iso(now - 6 * MINUTE), runs: 1, dirtyTexts: { 'src/pay.ts': digestString(dirty) } }],
        standing: [{ commit: base, files: ['src/pay.test.ts'], first: iso(now - 9 * HOUR - MINUTE), latest: iso(now - 9 * HOUR - MINUTE), runs: 1, dirtyTexts: {} }],
      }),
    });
    const mixed = await ask(at, '--file', 'src/pay.ts');
    await writeFile(join(at, 'src/pay.ts'), `${PAY}export const fee = 0;\n`);
    const both = await ask(at, '--file', 'src/pay.ts', '--function', 'pay');

    expect(mixed.json['ran']).toMatchObject({ stands: [{ tests: ['src/pay.test.ts'], unknown: expect.stringContaining('its cases ran in runs over different texts of src/pay.ts') }] });
    expect(both.json['ran']).toMatchObject({ stands: [{ tests: ['src/pay.test.ts'], text: 'other', region: { unknown: 'the text of src/pay.ts that run ran over is neither kept nor committed' } }] });
    expect(both.text).toContain(
      'src/pay.test.ts ran over another text of src/pay.ts, in runs that landed from 9 hours ago to 6 minutes ago; whether `pay` differs is not known: the text of src/pay.ts that run ran over is neither kept nor committed.\n',
    );
  });

  it('says whether a test file ran the asked text is not known for a stand the record holds no text for', async () => {
    const { at } = await checkout({
      second: { committed: Date.now() - MINUTE },
      runs: (base, recorded) => ({ commit: recorded, over: base, first: iso(Date.now()), latest: iso(Date.now()), runs: 1, files: ['src/other.test.ts'], standing: [{ commit: base, files: ['src/pay.test.ts'] }] }),
    });
    const { text, json } = await ask(at, '--file', 'src/pay.ts');

    expect(json['ran']).toMatchObject({ stands: [{ unknown: 'the runs record does not say which text of src/pay.ts its runs there ran over' }] });
    expect(json['ran']).not.toMatchObject({ stands: [{ landed: {} }] });
    expect(text).toContain(
      'Whether src/pay.test.ts ran over src/pay.ts as it is now, at a time the record does not hold, is not known: the runs record does not say which text of src/pay.ts its runs there ran over.\n',
    );
  });

  it('gives the span a record written before landings holds, for a test file its runs ran, and names no text they ran over', async () => {
    const now = Date.now();
    const { at, commit } = await checkout({
      runs: (_, recorded) => ({ commit: recorded, first: iso(now - (3 * HOUR + MINUTE)), latest: iso(now - (6 * MINUTE + 30_000)), runs: 2, files: ['src/pay.test.ts'] }),
    });
    const { text, json } = await ask(at, '--file', 'src/pay.ts', '--function', 'pay');

    expect(json).toMatchObject({ ran: { stands: [{ commit, landed: { runs: 2 } }] } });
    expect(text).toContain(
      'Whether src/pay.test.ts ran over src/pay.ts as it is now, in runs that landed from 3 hours ago to 6 minutes ago, is not known: the runs record does not say which text of src/pay.ts its runs there ran over.\n',
    );
  });

  it('holds no time for a record seeded before landings, which was stamped when it was seeded', async () => {
    const seeded = iso(Date.now() - 10 * MINUTE);
    const { at, commit } = await checkout({
      runs: (_, recorded) => ({ commit: recorded, first: seeded, latest: seeded, runs: 0, files: ['src/pay.test.ts'], standing: [], installed: {} }),
    });
    const { text, json } = await ask(at, '--file', 'src/pay.ts', '--line', '3');

    expect(json).toMatchObject({ ran: { stands: [{ commit }] } });
    expect(json.ran.stands[0]).not.toHaveProperty('landed');
    expect(text).toContain('at a time the record does not hold');
    expect(text).not.toContain('10 minutes ago');
  });

  it('reads a test file the runs at the record\'s commit did not observe as having run there, says that is assumed, and that which text it ran over is not known', async () => {
    const { at, commit } = await checkout({
      runs: (_, recorded) => ({ commit: recorded, ...oneRun(iso(Date.now()), ['src/other.test.ts']) }),
    });
    const { text, json } = await ask(at, '--file', 'src/pay.ts');

    expect(json).toMatchObject({ ran: { stands: [{ commit, assumed: true, unknown: NOT_CARRIED }], assumed: expect.stringContaining('does not say where 1 test(s) last ran') } });
    expect(json['ran']).not.toMatchObject({ stands: [{ text: 'held' }] });
    expect(text).toContain(`Whether src/pay.test.ts ran over src/pay.ts as it is now, at a time the record does not hold, is not known: ${NOT_CARRIED}.\n`);
    expect(text).toContain(ASSUMED);
  });

  it('says the same when no runs record lies beside the snapshot, or the one there names another commit, and names where in the JSON', async () => {
    const { at, commit } = await checkout();
    const { text, json } = await ask(at, '--file', 'src/pay.ts');
    const elsewhere = await checkout({ runs: () => ({ commit: 'f'.repeat(40), ...oneRun(iso(Date.now()), ['src/pay.test.ts']) }) });
    const foreign = await ask(elsewhere.at, '--file', 'src/pay.ts');

    expect(json).toMatchObject({ ran: { stands: [{ commit, tests: ['src/pay.test.ts'], unknown: NOT_CARRIED }], assumed: unplaced(commit) } });
    expect(text).toContain(ASSUMED);
    expect(text).not.toContain(unplaced(commit));
    expect(foreign.json).toMatchObject({ ran: { stands: [{ commit: elsewhere.commit, assumed: true, unknown: NOT_CARRIED }] } });
  });

  it('leaves only the stand whose commit this clone does not hold unknown', async () => {
    const now = Date.now();
    const foreign = 'f'.repeat(40);
    const { at } = await checkout({
      fee: true,
      runs: (_, recorded) => ({
        commit: recorded, ...oneRun(iso(now - 6 * MINUTE), ['src/fee.test.ts']),
        standing: [{ commit: foreign, files: ['src/pay.test.ts'], first: iso(now - 2 * HOUR), latest: iso(now - 2 * HOUR), runs: 1, dirtyTexts: {} }],
      }),
    });
    const { text, json } = await ask(at, '--file', 'src/pay.ts');

    expect(json['ran']).toMatchObject({
      stands: [
        { commit: foreign, tests: ['src/pay.test.ts'], unknown: expect.stringMatching(UNREAD('src/pay.ts')) },
        { tests: ['src/fee.test.ts'], text: 'held' },
      ],
    });
    expect(text).toContain([
      `Whether src/pay.test.ts ran over src/pay.ts as it is now, in a run that landed 2 hours ago, is not known: git could not give the text of src/pay.ts where that run stood: ${HELD_NOT}.`,
      'src/pay.ts is the text the other test file named here ran over, in a run that landed 6 minutes ago.',
    ].join('\n  '));
  });

  it('dates a record of a run outside a checkout by when it landed, and reads its text from the snapshot it wrote', async () => {
    const now = Date.now();
    const landed = iso(now - 6 * MINUTE);
    const { at } = await checkout({
      recordedAt: null,
      runs: () => ({ latest: landed, runs: 1, landings: [{ files: ['src/pay.test.ts'], first: landed, latest: landed, runs: 1 }] }),
    });
    const held = await ask(at, '--file', 'src/pay.ts');
    await writeFile(join(at, 'src/pay.ts'), PAY.replace('return amount;', 'return amount + 0;'));
    const edited = await ask(at, '--file', 'src/pay.ts');

    expect(held.json).not.toHaveProperty('at');
    expect(held.json['ran']).toEqual({ stands: [{ tests: ['src/pay.test.ts'], landed: { first: landed, latest: landed, runs: 1 }, text: 'held' }] });
    expect(held.text).toContain('src/pay.ts is the text the test file named here ran over, in a run that landed 6 minutes ago.\n');
    expect(edited.json['ran']).toMatchObject({ stands: [{ text: 'other', other: ['src/pay.ts'] }] });
    expect(edited.text).toContain('src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 6 minutes ago.\n');
  });

  it('reads a record that names no commit, with no runs beside it, as run where it was recorded, over a text not known', async () => {
    const { at } = await checkout({ recordedAt: null });
    const { text, json } = await ask(at, '--file', 'src/pay.ts');

    expect(json['ran']).toEqual({
      stands: [{ assumed: true, tests: ['src/pay.test.ts'], unknown: NOT_CARRIED }],
      assumed: 'no runs record lies beside the snapshot, so every test is read as though it last ran where the snapshot was recorded',
    });
    expect(text).toContain(ASSUMED);
    expect(text).toContain(`Whether src/pay.test.ts ran over src/pay.ts as it is now, at a time the record does not hold, is not known: ${NOT_CARRIED}.\n`);
  });

  it('says why when the runs record beside the snapshot cannot be read', async () => {
    const { at } = await checkout({ runs: () => 'not json' });
    const { text } = await ask(at, '--file', 'src/pay.ts');

    expect(text).toContain(`Where and when the test file named here last ran is not known: the runs record at ${commitRunsFile(testCoverageFile(at, { suite: 'unit' }))} is not JSON`);
  });

  it('gives the landing time itself when it is later than this machine\'s clock', async () => {
    const later = iso(Date.now() + 2 * DAY);
    const { at } = await checkout({ runs: (_, recorded) => ({ commit: recorded, ...oneRun(later, ['src/pay.test.ts']) }) });
    const { text } = await ask(at, '--file', 'src/pay.ts');

    expect(text).toContain(`src/pay.ts is the text the test file named here ran over, in a run that landed at ${later}, later than this machine's clock.\n`);
  });

  it('dates a line no case ran by the test files that entered the file', async () => {
    const { at } = await checkout({ runs: (_, recorded) => ({ commit: recorded, ...oneRun(iso(Date.now() - 6 * MINUTE), ['src/pay.test.ts']) }) });
    const { text, json } = await ask(at, '--file', 'src/pay.ts', '--line', '3');

    expect(json).toMatchObject({ tests: [], ran: { named: 'entered', stands: [{ tests: ['src/pay.test.ts'], text: 'held' }] } });
    expect(text).toContain('src/pay.ts is the text the test file that entered it ran over, in a run that landed 6 minutes ago.\n');
  });

  it('says a file a test file read did not exist where its run stood, when that run\'s commit lacks it', async () => {
    const now = Date.now();
    const { at, commit } = await checkout({ fee: true });
    // A commit this clone holds whose tree holds no file at all, where `src/pay.test.ts` last ran.
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: at, encoding: 'utf8' }).trim();
    const bare = git('commit-tree', git('mktree', '--missing'), '-m', 'bare');
    await writeFile(commitRunsFile(testCoverageFile(at, { suite: 'unit' })), JSON.stringify({
      commit, ...oneRun(iso(now - 6 * MINUTE), ['src/fee.test.ts']),
      standing: [{ commit: bare, files: ['src/pay.test.ts'], first: iso(now - 2 * HOUR), latest: iso(now - 2 * HOUR), runs: 1, dirtyTexts: {} }],
    }));
    const { text, json } = await ask(at, '--file', 'src/pay.ts');

    expect(json['ran']).toEqual({
      stands: [
        { commit: bare, tests: ['src/pay.test.ts'], landed: expect.any(Object), text: 'other', absent: ['src/pay.ts'] },
        { commit, tests: ['src/fee.test.ts'], landed: expect.any(Object), text: 'held' },
      ],
    });
    expect(text).toContain('src/pay.ts did not exist where src/pay.test.ts ran, in a run that landed 2 hours ago.\n');
  });

  it('never says the asked function is the same when one run its cases may have last run in stood where the file did not exist', async () => {
    const now = Date.now();
    const { at, commit } = await checkout({ second: { committed: now - HOUR, pay: `${PAY}export const fee = 0;\n` } });
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: at, encoding: 'utf8' }).trim();
    const bare = git('commit-tree', git('mktree', '--missing'), '-m', 'bare');
    // The later run in part ran over the committed text, where `pay` is as it is now.
    await writeFile(commitRunsFile(testCoverageFile(at, { suite: 'unit' })), JSON.stringify({
      commit, first: iso(now - 6 * MINUTE), latest: iso(now - 6 * MINUTE), runs: 1, files: ['src/other.test.ts'],
      landings: [{ files: ['src/other.test.ts'], partly: ['src/pay.test.ts'], first: iso(now - 6 * MINUTE), latest: iso(now - 6 * MINUTE), runs: 1, dirtyTexts: {} }],
      standing: [{ commit: bare, files: ['src/pay.test.ts'], first: iso(now - 2 * HOUR), latest: iso(now - 2 * HOUR), runs: 1, dirtyTexts: {} }],
    }));
    await writeFile(join(at, 'src/pay.ts'), `${PAY}export const dirty = 1;\n`);
    const { json } = await ask(at, '--file', 'src/pay.ts', '--function', 'pay');
    const why = 'its cases ran in runs over different texts of src/pay.ts, and the runs record does not say which case ran in which';

    expect(json['ran']).toMatchObject({ stands: [{ commit: bare, tests: ['src/pay.test.ts'], text: 'other', other: ['src/pay.ts'], region: { unknown: why } }] });
  });
});

describe('namedTestFiles', () => {
  const tests = [
    { id: 'p', file: 'src/pay.test.ts', name: 'charges once' },
    { id: 'f', file: 'src/fee.test.ts', name: 'charges a fee' },
  ];
  const whole = {
    tests,
    modules: [
      { file: 'src/pay.ts', blocks: [{ kind: 'function', name: 'pay', path: 'entry', startLine: 1, endLine: 6, source: true, crossings: [{ test: 0, distance: 0 }] }] },
      { file: 'src/idle.ts', blocks: [{ kind: 'function', name: 'idle', path: 'entry', startLine: 1, endLine: 2, source: true, crossings: [] }] },
    ],
  } as unknown as ExecutionIndex;

  const entered = new Map([['src/pay.test.ts', [{ ...tests[0]!, distance: 0 }]]]);
  const both = new Map([['src/pay.test.ts', [tests[0]!]], ['src/fee.test.ts', [tests[1]!]]]);
  /** The cases that entered `file`, as the answer's own fold reads them. */
  const into = (file: string) => vi.fn(() => coveringTestsInFile(whole, file).flatMap((range) => range.tests));

  it('names the test files of the cases an answer lists, and of those that stopped before it, with those cases', () => {
    const asked = into('src/pay.ts');
    expect(namedTestFiles({ file: 'src/pay.ts', tests: [tests[1]!], stopped: [tests[0]!] }, whole, asked))
      .toEqual({ tests: ['src/fee.test.ts', 'src/pay.test.ts'], cases: new Map([['src/fee.test.ts', [tests[1]!]], ['src/pay.test.ts', [tests[0]!]]]) });
    expect(asked).not.toHaveBeenCalled();
  });

  it('dates an answer naming none by the cases that entered its file, else by every case it was read from', () => {
    expect(namedTestFiles({ file: 'src/pay.ts', tests: [] }, whole, into('src/pay.ts'))).toEqual({ tests: ['src/pay.test.ts'], named: 'entered', cases: entered });
    expect(namedTestFiles({ file: 'src/idle.ts', tests: [] }, whole, into('src/idle.ts'))).toEqual({ tests: ['src/fee.test.ts', 'src/pay.test.ts'], named: 'read', cases: both });
    const unasked = into('src/pay.ts');
    expect(namedTestFiles({ changed: [] }, whole, unasked)).toEqual({ tests: ['src/fee.test.ts', 'src/pay.test.ts'], named: 'read', cases: both });
    expect(unasked).not.toHaveBeenCalled();
  });
});
