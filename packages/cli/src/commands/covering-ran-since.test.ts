import { execFileSync } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { HELD_NOT, HOUR, MINUTE, PAY, UNREAD, iso, oneRun, recordFixture } from './covering-record.fixture.js';

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));

/**
 * Under `--since`, where and when the test files of a change's regions last
 * ran, and which text of each changed file they read they ran over, from the
 * runs record beside the snapshot.
 */

const { checkout, ask } = recordFixture();

describe('a covering answer under --since says when the test files it names last ran, and over which text', () => {
  it('dates the review reading by where the test files of its regions last ran, and says a run over the diff\'s base ran over its text, not another', async () => {
    const { at, commit } = await checkout({ runs: (_, recorded) => ({ commit: recorded, ...oneRun(iso(Date.now() - 6 * MINUTE), ['src/pay.test.ts']) }) });
    await writeFile(join(at, 'src/pay.ts'), PAY.replace('return amount;', 'return amount + 0;'));
    // `--since` reads its diff in the working directory, which is the checkout the record is of.
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));

    expect(json).toMatchObject({ at: commit, ran: { stands: [{ commit, text: 'base', base: ['src/pay.ts'] }] } });
    expect(text).toContain(`Read from the record, recorded at ${commit!}.\n`);
    expect(json['from']).toEqual(expect.stringMatching(/coverage\.bin$/u));
    expect(text).not.toContain(String(json['from']));
    expect(text).toContain('src/pay.test.ts ran over src/pay.ts as it is at the diff\'s base, in a run that landed 6 minutes ago.\n');
    expect(text).not.toContain('another text');
  });

  it('still names a run over a text of a changed file that is neither the diff\'s base nor the disk\'s', async () => {
    const third = PAY.replace('return amount;', 'return amount * 2;');
    const { at } = await checkout({
      ranOver: third,
      runs: (_, recorded) => ({ commit: recorded, ...oneRun(iso(Date.now() - 6 * MINUTE), ['src/pay.test.ts'], { 'src/pay.ts': digestString(third) }) }),
    });
    await writeFile(join(at, 'src/pay.ts'), PAY.replace('return amount;', 'return amount + 0;'));
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));

    expect(json['ran']).toMatchObject({ stands: [{ tests: ['src/pay.test.ts'], text: 'other', other: ['src/pay.ts'] }] });
    expect(text).toContain('src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 6 minutes ago.\n');
    expect(text).not.toContain('diff\'s base');
  });

  it('says a run the runs record names the base\'s text for ran over it, at a commit this clone lacks', async () => {
    const now = Date.now();
    const foreign = 'f'.repeat(40);
    const { at } = await checkout({
      runs: (_, recorded) => ({
        commit: recorded, ...oneRun(iso(now - 6 * MINUTE), ['src/other.test.ts']),
        standing: [{ commit: foreign, files: ['src/pay.test.ts'], first: iso(now - 2 * HOUR), latest: iso(now - 2 * HOUR), runs: 1, dirtyTexts: { 'src/pay.ts': digestString(PAY) } }],
      }),
    });
    await writeFile(join(at, 'src/pay.ts'), PAY.replace('return amount;', 'return amount + 0;'));
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));

    expect(json['ran']).toMatchObject({ stands: [{ commit: foreign, tests: ['src/pay.test.ts'], text: 'base', base: ['src/pay.ts'] }] });
    expect(text).toContain('src/pay.test.ts ran over src/pay.ts as it is at the diff\'s base, in a run that landed 2 hours ago.\n');
  });

  it('says the run that wrote a snapshot naming no commit ran over the diff\'s base, when its rows were cut from the base\'s text', async () => {
    // A run outside a checkout stood at no commit, so the rows it cut, named by the base's git blob, are all that says which text it ran over.
    const landed = iso(Date.now() - 6 * MINUTE);
    const { at } = await checkout({
      recordedAt: null,
      runs: () => ({ latest: landed, runs: 1, landings: [{ files: ['src/pay.test.ts'], first: landed, latest: landed, runs: 1 }] }),
    });
    await writeFile(join(at, 'src/pay.ts'), PAY.replace('return amount;', 'return amount + 0;'));
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));

    expect(json['ran']).toMatchObject({ stands: [{ tests: ['src/pay.test.ts'], text: 'base', base: ['src/pay.ts'] }] });
    expect(text).toContain('src/pay.test.ts ran over src/pay.ts as it is at the diff\'s base');
    expect(text).not.toContain('another text');
  });

  it('says which text a test file ran over is not known when a full run ran over the diff\'s base and a later run in part over a third text', async () => {
    const now = Date.now();
    const third = `${PAY}export const dirty = 1;\n`;
    const { at } = await checkout({
      committed: now - (9 * HOUR + 30 * MINUTE),
      runs: (_, recorded) => ({
        commit: recorded, first: iso(now - 6 * MINUTE), latest: iso(now - 6 * MINUTE), runs: 1, files: ['src/other.test.ts'],
        landings: [{ files: ['src/other.test.ts'], partly: ['src/pay.test.ts'], first: iso(now - 6 * MINUTE), latest: iso(now - 6 * MINUTE), runs: 1, dirtyTexts: { 'src/pay.ts': digestString(third) } }],
        standing: [{ commit: recorded, files: ['src/pay.test.ts'], first: iso(now - 9 * HOUR - MINUTE), latest: iso(now - 9 * HOUR - MINUTE), runs: 1, dirtyTexts: {} }],
      }),
    });
    await writeFile(join(at, 'src/pay.ts'), PAY.replace('return amount;', 'return amount + 0;'));
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));
    const why = 'its cases ran in runs over different texts of src/pay.ts, and the runs record does not say which case ran in which';

    expect(json['ran']).toMatchObject({ stands: [{ tests: ['src/pay.test.ts'], unknown: why }] });
    expect(text).not.toContain('src/pay.test.ts ran over another text');
  });

  it('says the run that wrote a snapshot naming no commit ran over a precondition as it is at the diff\'s base, when its row records the base\'s digest', async () => {
    const landed = iso(Date.now() - 6 * MINUTE);
    const { at } = await checkout({
      recordedAt: null,
      setup: 'export const setup = 1;\n',
      runs: () => ({ latest: landed, runs: 1, landings: [{ files: ['src/pay.test.ts'], first: landed, latest: landed, runs: 1 }] }),
    });
    // `src/pay.test.ts` holds `src/setup.ts` as a precondition, and its row records the committed text's digest.
    await writeFile(join(at, 'src/setup.ts'), 'export const setup = 2;\n');
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));

    expect(json['ran']).toMatchObject({ stands: [{ tests: ['src/pay.test.ts'], text: 'base', base: ['src/setup.ts'] }] });
    expect(text).toContain('src/pay.test.ts ran over src/setup.ts as it is at the diff\'s base');
    expect(text).not.toContain('another text');
  });

  it('claims no text of a changed file that is not on disk, and says it is not', async () => {
    const edited = PAY.replace('return amount;', 'return amount + 0;');
    const { at } = await checkout({
      ranOver: edited,
      setup: 'export const setup = 1;\n',
      runs: (_, recorded) => ({ commit: recorded, ...oneRun(iso(Date.now() - 6 * MINUTE), ['src/pay.test.ts'], { 'src/pay.ts': digestString(edited) }) }),
    });
    await writeFile(join(at, 'src/pay.ts'), edited);
    await rm(join(at, 'src/setup.ts'));
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));

    expect(json).toMatchObject({ ran: { unheld: ['src/setup.ts'], stands: [{ tests: ['src/pay.test.ts'], text: 'held' }] } });
    expect(text).toContain('src/setup.ts is not on disk, so no text of it is held.\n');
    expect(text).toContain('src/pay.ts is the text the test file named here ran over, in a run that landed 6 minutes ago.\n');
  });

  it('judges a test file only on the changed files it read: one its runs never loaded is neither another text nor one that did not exist', async () => {
    const now = Date.now();
    const edited = PAY.replace('return amount;', 'return amount + 0;');
    const { at, commit } = await checkout({
      second: { committed: now - HOUR },
      ranOver: edited,
      runs: (_, recorded) => ({ commit: recorded, ...oneRun(iso(now - 6 * MINUTE), ['src/pay.test.ts'], { 'src/pay.ts': digestString(edited) }) }),
    });
    // Both were on disk before the run landed, and it loaded neither: the run's texts name only what it read.
    await writeFile(join(at, 'src/pay.ts'), edited);
    await writeFile(join(at, 'src/other.ts'), 'export const other = 2;\n');
    await writeFile(join(at, 'src/extra.ts'), 'export const extra = 1;\n');
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));

    expect(json['ran']).toEqual({ stands: [{ commit, tests: ['src/pay.test.ts'], landed: expect.any(Object), files: ['src/pay.ts'], text: 'held' }] });
    expect(text).toContain('src/pay.ts is the text src/pay.test.ts ran over, in a run that landed 6 minutes ago.\n');
    expect(text).not.toContain('another text of');
    expect(text).not.toContain('did not exist');
  });

  it('dates a change no test file read by the test files it was read from, and judges none of them on it', async () => {
    const { at, commit } = await checkout({ runs: (_, recorded) => ({ commit: recorded, ...oneRun(iso(Date.now() - 6 * MINUTE), ['src/pay.test.ts']) }) });
    await writeFile(join(at, 'src/extra.ts'), 'export const extra = 1;\n');
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.'], { cwd: at });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'extra'], { cwd: at });
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD~1').finally(() => process.chdir(cwd));

    expect(json['ran']).toEqual({ named: 'read', stands: [{ commit, tests: ['src/pay.test.ts'], landed: expect.any(Object) }] });
    expect(text).toContain('The test file read here last ran in a run that landed 6 minutes ago.\n');
    expect(text).not.toContain('did not exist');
  });

  it('says which file\'s text is not known beside a file a test file ran another text of, judging each on the files it read', async () => {
    const now = Date.now();
    const foreign = 'f'.repeat(40);
    const third = PAY.replace('return amount;', 'return amount * 2;');
    const { at } = await checkout({
      fee: true,
      setup: 'export const setup = 1;\n',
      runs: (_, recorded) => ({
        commit: recorded, ...oneRun(iso(now - 6 * MINUTE), ['src/fee.test.ts']),
        standing: [{ commit: foreign, files: ['src/pay.test.ts'], first: iso(now - 2 * HOUR), latest: iso(now - 2 * HOUR), runs: 1, dirtyTexts: { 'src/pay.ts': digestString(third) } }],
      }),
    });
    // `src/pay.test.ts` holds `src/setup.ts` as a precondition, and `src/fee.test.ts` never loaded it.
    await writeFile(join(at, 'src/setup.ts'), 'export const setup = 2;\n');
    await writeFile(join(at, 'src/pay.ts'), PAY.replace('return amount;', 'return amount + 0;'));
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));

    expect(json['ran']).toMatchObject({
      stands: [{
        commit: foreign, tests: ['src/pay.test.ts'], text: 'other', other: ['src/pay.ts'],
        unknown: expect.stringMatching(UNREAD('src/setup.ts')),
      }, { tests: ['src/fee.test.ts'], files: ['src/pay.ts'], text: 'base', base: ['src/pay.ts'] }],
    });
    expect((json['ran'] as { stands: object[] }).stands[0]).not.toHaveProperty('files');
    expect(text).toContain([
      'src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 2 hours ago.',
      'Whether src/pay.test.ts ran over src/setup.ts as it is now, in a run that landed 2 hours ago, is not known: ' +
      `git could not give the text of src/setup.ts where that run stood: ${HELD_NOT}.`,
      'src/fee.test.ts ran over src/pay.ts as it is at the diff\'s base, in a run that landed 6 minutes ago.',
    ].join('\n  '));
    expect(text).not.toContain('another text of src/pay.ts and src/setup.ts');
  });

  it('says in the review reading\'s heading that the record names no commit', async () => {
    const { at } = await checkout({ recordedAt: null });
    await writeFile(join(at, 'src/pay.ts'), PAY.replace('return amount;', 'return amount + 0;'));
    const cwd = process.cwd();
    process.chdir(at);
    const { text, json } = await ask(at, '--since', 'HEAD').finally(() => process.chdir(cwd));

    expect(json).not.toHaveProperty('at');
    expect(text).toContain('Read from a record that names no commit.\n');
  });
});
