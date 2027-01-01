import { describe, expect, it } from 'vitest';
import { failed, fromInputs, mayAdd } from '../.github/actions/variance/edits-rule.mjs';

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
    expect(answer.lacks.map(({ text }: { text: string }) => /; set ([a-z-]+)/.exec(text)?.[1])).toEqual(missing);
    for (const { level } of answer.lacks) expect(level).toBe(commentOnEdits === 'true' ? 'warn' : 'note');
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
    else expect(unasked.say).toEqual({ level: 'note', text: expect.stringMatching(said) });
    expect(mayAdd(true, 'main', answer)).toEqual({ add: true });
  });
});

describe('how a failure is said to a workflow that did not ask', () => {
  it.each([
    ['a list the token may not read', { method: 'GET', status: 403 }, 'note', false],
    ['a list GitHub hides from the token', { method: 'GET', status: 404 }, 'note', false],
    ['a comment the token may not add', { method: 'POST', status: 403 }, 'note', true],
    ['a comment the token may not edit', { method: 'PATCH', status: 403 }, 'note', false],
    ['a comment deleted since it was listed', { method: 'PATCH', status: 404 }, 'warn', false],
    ['a comment GitHub hides the pull request of', { method: 'POST', status: 404 }, 'note', true],
    ['a place GitHub takes no comment on', { method: 'POST', status: 422 }, 'warn', false],
    ['GitHub down', { method: 'GET', status: 502 }, 'warn', false],
    ['a list cut short', {}, 'warn', false],
    ['a CLI older than the action', { help: 'variance comment [--body-file <path>]' }, 'note', false],
    ['a CLI that has the flag and failed', { help: 'variance comment [--edits-file <path> --diff <path>]' }, 'warn', false],
    ['a CLI that cannot print its help', { help: '' }, 'warn', false],
  ])('%s', (_, facts, level, ends) => {
    const error = { ...facts, message: 'the reason' };

    expect(failed(false, 'nothing was written', error)).toMatchObject({ level, ends });
    expect(failed(true, 'nothing was written', error)).toMatchObject({ level: 'warn', ends });
  });
});
