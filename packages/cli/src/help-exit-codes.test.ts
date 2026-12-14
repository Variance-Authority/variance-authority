import { describe, expect, it } from 'vitest';
import './bin.fixture.js';
import { main } from './bin.js';
import { CARGO_FAILED, EXIT_OPERATOR, EXIT_REVIEW, PYTEST_FAILED } from './exit.js';
import { COMMANDS, helpFor, OWN_EXIT } from './usage.js';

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

/**
 * The codes each command returns beyond `0` and `2`, read from the constants the
 * commands themselves return, so a help line that drifts from them fails here.
 */
const OWN_CODES = {
  grow: [EXIT_REVIEW, '--closes rejected the test'],
  restrictions: [EXIT_REVIEW, 'a rule is broken'],
  janus: [EXIT_REVIEW, 'when it passed without reading a file it was served'],
  cargo: [CARGO_FAILED, 'a test or the build failed'],
  python: [PYTEST_FAILED, 'pytest did not pass'],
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
      (name) => !(VERDICT as readonly string[]).includes(name) && !Object.hasOwn(OWN_EXIT, name),
    )) {
      expect(helpFor(command)).toContain('exit codes: 0 done, 2 operator error.');
      expect(helpFor(command)).not.toContain('1 changes need review');
    }
  });

  it('offers `review` its `1` only under the flag that asks for it', () => {
    expect(helpFor('review')).toContain(`${EXIT_REVIEW} --fail-on-uncovered counted a changed function no case ran`);
  });

  it('offers each command the codes it answers beyond 0 and 2', () => {
    // `grow --closes` exits 1 on a rejected test, `restrictions` on a rule broken, and
    // the commands that run another exit with its code: a help that offers only 0 and 2
    // sends a script gating on any of them to read the wrong code.
    for (const [command, [code, why]] of Object.entries(OWN_CODES)) {
      expect(helpFor(command as keyof typeof OWN_CODES)).toContain(`${code} ${why}, ${EXIT_OPERATOR} operator error.`);
    }
    expect(helpFor('job')).toContain(`exit codes: the command's own, ${EXIT_OPERATOR} operator error.`);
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
