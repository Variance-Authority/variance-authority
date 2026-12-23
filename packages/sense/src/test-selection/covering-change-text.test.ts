import { describe, expect, it } from 'vitest';
import type { CoveringChange } from './covering-change.js';
import type { CoveringTest } from './reverse.js';
import { formatCoveringChange } from './covering-change-text.js';

const witness = (name: string): CoveringTest => ({
  id: `test/cart.test.ts > ${name}`,
  file: 'test/cart.test.ts',
  name,
  distance: 0,
});

const region = (over: Partial<CoveringChange['regions'][number]> = {}) => ({
  kind: 'function',
  name: 'priceOf',
  startLine: 1,
  endLine: 6,
  tests: [],
  passengers: [],
  ...over,
});

const file = (over: Partial<CoveringChange> = {}): CoveringChange => ({
  file: 'src/total.ts',
  recorded: true,
  regions: [],
  cases: [],
  ...over,
});

describe('formatCoveringChange', () => {
  it('leads with the two counts a reviewer acts on, before any region', () => {
    const text = formatCoveringChange([
      file({ regions: [region(), region({ startLine: 8, endLine: 10, tests: [witness('guest')] })] }),
    ]);

    expect(text.split('\n')[0]).toBe(
      '1 changed file, 2 changed regions: 1 nothing covered, 1 covered by one case.',
    );
  });

  it('says it read a record and the commit the record names, or that it names none, naming no path, and nothing when the caller cannot honestly say', () => {
    const changed = [file()];

    expect(formatCoveringChange(changed, { since: 'main', from: '.variance/index', at: 'abc1234' }))
      .toContain('Read from the record, recorded at abc1234.');
    expect(formatCoveringChange(changed, { from: '.variance/index' }))
      .toContain('Read from a record that names no commit.');
    expect(formatCoveringChange(changed, { from: '.variance/index' })).not.toContain('.variance/index');
    expect(formatCoveringChange(changed)).not.toContain('Read from');
  });

  it('separates a file the run never loaded from a file nothing covered', () => {
    expect(formatCoveringChange([file({ recorded: false })]))
      .toContain('no row — the recorded run never loaded this file');
    expect(formatCoveringChange([file()]))
      .toContain('in the index, and the change landed on no recorded region of it');
  });

  it('says a path the record\'s commit did not hold is no statement about the run', () => {
    const said = formatCoveringChange([file({ recorded: false, absentAt: 'abc1234567890def' })]);

    expect(said).toContain('no row — abc123456789, the commit the record was made at, held no file by this name.');
    expect(said).not.toContain('never loaded');
  });

  it('calls a single witness what it is, rather than reporting a count of one', () => {
    expect(formatCoveringChange([file({ regions: [region({ tests: [witness('guest')] })] })]))
      .toContain('1-6 function priceOf — 1 case, and it is the only witness');
  });

  it('counts a case that was only present while the module evaluated apart from one that went there', () => {
    const text = formatCoveringChange([
      file({ regions: [region({ tests: [witness('guest')], passengers: [witness('staff')] })] }),
    ]);

    expect(text).toContain('1 case, and it is the only witness (+1 carried in while the module evaluated)');
    expect(text).toContain('    test/cart.test.ts > guest');
    // The passenger is counted, not named as a witness: it was present, it did
    // not go there, and a reader picking a test to run must not pick it.
    expect(text).not.toContain('    staff —');
  });

  it('says why the cases evaluation carried in are not counted, rather than printing none', () => {
    const loaded = { ...region({ kind: 'module', name: '', stopped: [], passengers: undefined }), loaded: true as const };
    const text = formatCoveringChange([file({ regions: [loaded, { ...loaded, startLine: 8, endLine: 9, tests: [witness('guest')] }] })]);

    expect(text.split('\n')[0]).toContain(': 0 nothing covered, 1 run only while the module loaded, 1 covered by one case.');
    expect(text).toContain('1-6 module — run only while the module loaded, and no file graph this reading held names who loaded it\n');
    expect(text).toContain('(also ran while the module evaluated; no file graph this reading held names who loaded it)');
    expect(text).not.toContain('no case covered');
  });

  it('prints no call-stack depth beside a witness, because nothing here records one', () => {
    expect(formatCoveringChange([file({ regions: [region({ tests: [witness('guest')] })] })]))
      .not.toMatch(/depth \d/);
  });

  it('reports a changed test file as what it declares, not as uncovered source', () => {
    const text = formatCoveringChange([
      file({ file: 'test/cart.test.ts', recorded: false, cases: [witness('guest'), witness('staff')] }),
    ]);

    expect(text).toContain('a test file — 2 named cases declared here');
    expect(text).not.toContain('no row');
  });

  it('says how much of the diff the reading is not about', () => {
    const text = formatCoveringChange([
      file({ regions: [region()] }),
      file({ file: 'src/tax.ts', recorded: false }),
    ]);

    expect(text).toContain('1 changed path has no row here at all.');
  });

  it('tells a hole from a region every case finished without reaching', () => {
    const stopped = { id: 'refund', file: 'test/cart.test.ts', name: 'refunds' };
    const text = formatCoveringChange([file({
      regions: [
        region({ stopped: [stopped] }),
        region({ startLine: 8, endLine: 10, stopped: [] }),
        region({ startLine: 12, endLine: 14, tests: [witness('guest')], stopped: [stopped] }),
      ],
    })]);

    expect(text.split('\n')[0]).toBe(
      '1 changed file, 3 changed regions: 2 nothing covered (1 of them a hole), 1 covered by one case.',
    );
    expect(text).toContain(
      '1-6 function priceOf — a hole: no case covered this region, and 1 case that could have reached it stopped first',
    );
    expect(text).toContain('    stopped first: test/cart.test.ts > refunds [refund]');
    expect(text).toContain(
      '8-10 function priceOf — no case covered this region, and every case that could have reached it finished',
    );
    expect(text).toContain('12-14 function priceOf — 1 case, and 1 case that could have reached it stopped first');
  });

  it('words a region from the state its caller read, when the listed cases are fewer than the ones that covered it', () => {
    const text = formatCoveringChange([file({
      regions: [
        { ...region({ stopped: [] }), state: 'walked' as const },
        { ...region({ startLine: 8, endLine: 10, tests: [witness('guest')], stopped: [] }), state: 'walked' as const },
        { ...region({ startLine: 12, endLine: 14, stopped: [] }), state: 'unwalked' as const },
      ],
    })]);

    expect(text.split('\n')[0]).toBe(
      '1 changed file, 3 changed regions: 1 nothing covered, 0 covered by one case.',
    );
    expect(text).toContain('1-6 function priceOf — covered only by cases not listed here');
    expect(text).toContain('8-10 function priceOf — 1 case listed, and cases not listed here also covered it');
    expect(text).toContain(
      '12-14 function priceOf — no case covered this region, and every case that could have reached it finished',
    );
  });

  it('names the cases that ran a region only while its module loaded, and counts it as no gap', () => {
    const text = formatCoveringChange([file({
      regions: [region({ kind: 'module', name: '', stopped: [], passengers: [{ id: 'guest', file: 'test/cart.test.ts', name: 'guest' }] })],
    })]);
    expect(text.split('\n')[0]).toBe('1 changed file, 1 changed region: 0 nothing covered, 1 run only while the module loaded, 0 covered by one case.');
    expect(text).toContain('1-6 module — run only while the module loaded, by 1 case\n');
    expect(text).toContain('test/cart.test.ts');
    expect(text).not.toContain('no case covered');
  });

  it('says a region its caller read as loaded is no gap when the cases that loaded it are not listed', () => {
    const text = formatCoveringChange([file({ regions: [{ ...region({ kind: 'module', name: '', stopped: [] }), state: 'loaded' as const }] })]);

    expect(text.split('\n')[0]).toBe('1 changed file, 1 changed region: 0 nothing covered, 1 run only while the module loaded, 0 covered by one case.');
    expect(text).toContain('1-6 module — run only while the module loaded, by cases not listed here');
  });

  it('says a region a case ran in another text is neither covered nor unwalked, and its one case not alone', () => {
    const other = { id: 'refund', file: 'test/cart.test.ts', name: 'refunds' };
    const text = formatCoveringChange([file({
      regions: [
        region({ stopped: [], overwritten: [other] }),
        region({ startLine: 8, endLine: 10, tests: [witness('guest')], stopped: [], overwritten: [other] }),
      ],
    })]);

    expect(text.split('\n')[0]).toBe(
      '1 changed file, 2 changed regions: 0 nothing covered, 1 covered only in another text, 0 covered by one case.',
    );
    expect(text).toContain(
      "1-6 function priceOf — in a text a case ran over, but a run over another text has landed there since, so which case ran it is not known\n",
    );
    expect(text).toContain(
      "8-10 function priceOf — 1 case; it is also in a text a case ran over, but a run over another text has landed there since, so which other case ran it is not known\n",
    );
    expect(text).not.toMatch(/no case covered|finished|only witness/);
  });

  it('carries what each listed case said on its line, and nothing under it', () => {
    const said = (name: string): CoveringTest => ({ ...witness(name), said: JSON.stringify({ said: [['fixture:flag', '"ff-on"', 'test/cart.test.ts:3', 1]] }) });
    const text = formatCoveringChange(
      [file({ regions: [region({ tests: [said('guest')] })] }), file({ file: 'test/cart.test.ts', cases: [said('member')] })],
    );

    expect(text).toContain('    test/cart.test.ts > guest — fixture:flag=ff-on (test/cart.test.ts:3)\n\n');
    expect(text).toContain('    test/cart.test.ts > member — fixture:flag=ff-on (test/cart.test.ts:3)\n');
  });

  it('lists a changed region that more cases entered than a call takes as arguments', () => {
    const many = Array.from({ length: 200_000 }, (_, case_) => witness(`renders ${case_}`));

    const text = formatCoveringChange([file({ regions: [region({ tests: many })] })]);

    expect(text).toContain('renders 199999');
  });
});
