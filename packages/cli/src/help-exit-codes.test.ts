import { describe, expect, it } from 'vitest';
import './bin.fixture.js';
import { main } from './bin.js';
import { COMMANDS, helpFor } from './usage.js';

/**
 * The codes a command's own help offers, against the codes it can return.
 *
 * Its own file rather than a section of `bin.test.ts`, which is at the size gate.
 * The question is narrow enough to name: per-command help printed the global
 * footer, so `variance accept --help` described a `1` that command has no path to
 * — a reader gating on it waits for a code that never arrives.
 */

/** The three that end in a verdict about the UI, and can therefore answer `1`. */
const VERDICT = ['run', 'report', 'adjudicate'] as const;

/** The commands that answer more than `0` or `2`, each with the line its help gives it. */
const OWN_ONE = {
  review: 'exit codes: 0 done, 1 --fail-on-uncovered counted a changed function no case ran or --fail-on-lost counted a region no longer run, 2 operator error.',
  grow: 'exit codes: 0 done, 1 --closes rejected the test, 2 operator error.',
  restrictions: 'exit codes: 0 done, 1 a rule is broken, 2 operator error.',
  job: "exit codes: the command's own, 2 operator error.",
  janus: "exit codes: the command's own, 1 when it passed without reading a file it was served, 2 operator error.",
  cargo: 'exit codes: 0 every test passed, 101 a test failed, 2 operator error.',
  python: 'exit codes: 0 every test passed, 1 a test failed, 2 operator error.',
} as const;

describe('per-command exit codes', () => {
  it('offers `1` to the commands that reach a verdict', () => {
    // `run` compares, `report` re-reads what a comparison wrote, and `adjudicate`
    // holds one against a declaration; each ends in `exitFor` or its sibling.
    for (const command of VERDICT) {
      expect(helpFor(command)).toContain(
        'exit codes: 0 nothing needs review, 1 changes need review, 2 operator error.',
      );
    }
  });

  it('tells every other command it answers 0 or 2, and never 1', () => {
    // `accept` promotes or refuses, `push` delivers or cannot, `doctor` can do the
    // work or cannot. None of them has a "changes need review" outcome.
    for (const command of COMMANDS.filter(
      (name) => !(VERDICT as readonly string[]).includes(name) && !Object.hasOwn(OWN_ONE, name),
    )) {
      expect(helpFor(command)).toContain('exit codes: 0 done, 2 operator error.');
      expect(helpFor(command)).not.toContain('1 changes need review');
    }
  });

  it('offers `review` its `1` only under the flag that asks for it', () => {
    expect(helpFor('review')).toContain(OWN_ONE.review);
  });

  it('offers each command the codes it answers beyond 0 and 2', () => {
    // `grow --closes` exits 1 on a rejected test, `restrictions` on a rule broken, and
    // the commands that run another exit with its code: a help that offers only 0 and 2
    // sends a script gating on any of them to read the wrong code.
    for (const command of ['grow', 'restrictions', 'job', 'janus', 'cargo', 'python'] as const) {
      expect(helpFor(command)).toContain(OWN_ONE[command]);
    }
  });

  it('names both reasons `--fail-on-uncovered` refuses a review', () => {
    expect(helpFor('review')).toContain('2 when the record does not hold the change, or source changed and nothing shows a run of it.');
  });

  it('prints the narrowed line through the program, not only the helper', async () => {
    // The helper is what a test can read; the reader gets what `main` writes.
    let out = '';
    const code = await main(['accept', '--help'], {
      out: (text) => {
        out += text;
      },
      err: () => undefined,
    });

    expect(code).toBe(0);
    expect(out).toContain('exit codes: 0 done, 2 operator error.');
    expect(out).not.toContain('1 changes need review');
  });
});
