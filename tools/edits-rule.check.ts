import { describe, expect, it } from 'vitest';
import { fromInputs, mayAdd } from '../.github/actions/variance/edits-rule.mjs';

/**
 * The rule of `comment-on-edits` over every combination it can meet. The steps
 * that carry it out are run in `variance-action-edits.check.ts`, a few cases at
 * a second each.
 */

const PREFIX = 'refs/variance/project';
const AGAINST = 'origin/main';

describe('whether the edited files are commented on', () => {
  it.each([
    // written, prefix, against, reports: on, what is said to be missing
    ['', PREFIX, AGAINST, '', true, []],
    ['', PREFIX, '', '', false, ['against']],
    ['', PREFIX, AGAINST, 'one.json', false, ['against']],
    ['', PREFIX, '', 'one.json', false, ['against']],
    ['', '', AGAINST, '', false, ['image-ref-prefix']],
    ['', '', '', '', false, ['image-ref-prefix', 'against']],
    ['true', PREFIX, AGAINST, '', true, []],
    ['true', PREFIX, '', '', true, ['against']],
    ['true', PREFIX, AGAINST, 'one.json', true, ['against']],
    ['true', '', AGAINST, '', false, ['image-ref-prefix']],
    ['true', '', '', '', false, ['image-ref-prefix', 'against']],
    ['false', PREFIX, AGAINST, '', false, []],
    ['false', '', '', '', false, []],
  ])('%j with image-ref-prefix %j, against %j and reports %j: %j', (commentOnEdits, imageRefPrefix, against, reports, on, missing) => {
    const answer = fromInputs({ commentOnEdits, imageRefPrefix, against, reports });

    expect(answer.on).toBe(on);
    expect(answer.asked).toBe(commentOnEdits === 'true');
    expect(answer.lacks.map((line: string) => /; set ([a-z-]+)/.exec(line)?.[1])).toEqual(missing);
  });
});

describe('whether a comment may be added, by what GitHub answers of the branch', () => {
  const branch = (protection: boolean | undefined, ruleset: boolean | undefined) => ({
    repository: {
      ref: {
        refUpdateRule: protection === undefined ? null : { requiresConversationResolution: protection },
        rules: { nodes: ruleset === undefined ? [] : [{ parameters: null }, { parameters: { requiredReviewThreadResolution: ruleset } }] },
      },
    },
  });
  const refused = [{ message: 'Resource not accessible' }];

  it.each([
    ['no rule', { data: branch(undefined, undefined) }, true, undefined],
    ['rules that hold no merge', { data: branch(false, false) }, true, undefined],
    ['branch protection', { data: branch(true, undefined) }, false, /requires every conversation/],
    ['a ruleset', { data: branch(false, true) }, false, /requires every conversation/],
    ['one source, and an error for the other', { data: branch(undefined, true), errors: refused }, false, /requires every conversation/],
    ['no rule, and an error', { data: branch(undefined, undefined), errors: refused }, true, /did not say.*Resource not accessible/],
    ['only an error', { errors: refused }, true, /did not say.*Resource not accessible/],
    ['no such branch', { data: { repository: { ref: null } } }, true, /did not say.*no such branch/],
  ])('%s', (_, answer, add, said) => {
    const unasked = mayAdd(false, 'main', answer);

    expect(unasked.add).toBe(add);
    if (said === undefined) expect(unasked.say).toBeUndefined();
    else expect(unasked.say).toMatch(said);
    expect(mayAdd(true, 'main', answer)).toEqual({ add: true });
  });
});
