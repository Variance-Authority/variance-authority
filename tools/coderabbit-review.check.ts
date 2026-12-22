import { describe, expect, it } from 'vitest';
import { alignmentOf, inlineOf, report, unfurnished } from './coderabbit-review.mjs';

/** The summary comment as CodeRabbit writes it on a push it skipped: the skip, a failed pre-merge check, and the spans it marks as furniture. */
const SKIPPED = `<!-- This is an auto-generated comment: summarize by coderabbit.ai -->
> [!IMPORTANT]
> This repository does not receive automatic reviews because it has fewer than 10 stars.
<!-- pre_merge_checks_walkthrough_start -->
| Check name |      Status      | Explanation |
|  Alignment | ![Error](https://storage.googleapis.com/error.svg) | A second reader beside the first… |
<!-- pre_merge_checks_walkthrough_end -->
<!-- autopilot:start -->
- [ ] <strong title="Keep fixing">Autofix</strong> · Keep fixing CodeRabbit findings
<!-- autopilot:end -->
<!-- tips_start -->
Thanks for using [CodeRabbit](https://coderabbit.ai)!
<!-- tips_end -->`;

const HEAD = '10a293940aaaaaaa';

const icon = (name: string) => `https://storage.googleapis.com/coderabbit_public_assets/pre-merge-checks-${name}.svg`;
/** The two shapes CodeRabbit writes the row in, both copied from its comments on this repository. */
const named = (alt: string) => `|  Alignment | ![${alt}](${icon(alt.toLowerCase())}) | Its Title row says Alignment too. |`;
const iconFirst = `| ![Error](${icon('error')})&nbsp;Alignment | The diff breaks "One implementation". |`;

describe("CodeRabbit's Alignment verdict on the head", () => {
  const check = { status: 'completed', conclusion: 'neutral', title: 'Review skipped', startedAt: '2026-12-16T12:13:38Z' };
  const wrote = (...edits: [string, string][]) => [
    { at: edits.at(-1)![0], body: edits.at(-1)![1], edits: edits.map(([time, body]) => ({ at: `2026-12-16T${time}Z`, body })) },
  ];
  const of = (...edits: [string, string][]) => alignmentOf({ check, comments: wrote(...edits) })?.state;
  const marked = (doing: string, body: string) => `<!-- This is an auto-generated comment: ${doing} by coderabbit.ai -->\n${body}`;

  it('is the row of the summary comment, in either shape it writes', () => {
    expect(of(['12:15:36', named('Error')])).toBe('failed');
    expect(of(['12:15:36', iconFirst])).toBe('failed');
    expect(of(['12:15:36', named('Passed')])).toBe('passed');
    expect(of(['12:15:36', named('Inconclusive')])).toBe('inconclusive');
  });

  it("is not another check's row that mentions Alignment", () => {
    expect(of(['12:15:36', `| ![Passed](${icon('passed')})&nbsp;Title check | Alignment is fine. |`])).toBeUndefined();
  });

  it("is not the last push's row, kept in the comment under a marker and after the marker is gone", () => {
    const old: [string, string] = ['11:00:00', named('Passed')];
    expect(of(old, ['12:13:39', marked('skip review', named('Passed'))])).toBeUndefined();
    expect(of(old, ['12:13:39', marked('review paused', named('Passed'))], ['12:15:00', named('Passed')])).toBeUndefined();
    expect(of(old, ['12:15:00', named('Passed')], ['12:20:00', named('Error')])).toBe('failed');
  });

  it('stands when a marker is put back over a head already judged', () => {
    expect(of(['12:15:36', named('Passed')], ['14:00:00', marked('skip review', named('Passed'))])).toBe('passed');
  });

  it("is not the placeholder it writes when it lost the last push's explanation", () => {
    const lost = `|  Alignment | ![Error](${icon('error')}) (previously flagged, unaddressed) | Details from the previous assessment are unavailable. | |`;
    expect(of(['11:00:00', named('Error')], ['12:15:36', lost])).toBeUndefined();
    expect(of(['12:15:36', named('Error')], ['12:40:00', lost])).toBe('failed');
  });

  it('is the state as written when its icon is not one known here', () => {
    expect(of(['12:15:36', named('Passed').replace('checks-passed', 'checks-warning')])).toBe('warning');
  });

  it('says which comment holds it', () => {
    const [comment] = wrote(['12:15:36', named('Error')]);
    expect(alignmentOf({ check, comments: [{ ...wrote(['12:20:00', 'a reply'])[0], url: 'reply' }, { ...comment, url: 'summary' }] })).toEqual({ state: 'failed', url: 'summary' });
  });

  it('is absent while the head has no CodeRabbit check', () => {
    expect(alignmentOf({ check: undefined, comments: wrote(['12:15:36', named('Passed')]) })).toBeUndefined();
  });

  it('opens the report, above a check that reads skipped', () => {
    const said = (body: string) =>
      report({ number: 9, head: HEAD, check, comments: wrote(['12:15:36', body]), reviews: [], inline: [] }).split('\n')[0];
    const postmortem = 'Edit nothing yet: a red alignment is a postmortem, in .agents/references/outer-loop.md';
    expect(said(named('Error'))).toBe(`Alignment on #9: failed on the head. ${postmortem}.`);
    expect(said(named('Inconclusive'))).toBe(`Alignment on #9: inconclusive on the head. ${postmortem}.`);
    expect(said('nothing yet')).toBe("Alignment on #9: no verdict on the head yet: it is due, whatever the code review did, until `DRY_RUN=1 yarn handover <n>` says it is missing. Any table below is an older push's, so read again.");
  });
});

describe('yarn review:coderabbit', () => {
  it("names a skipped or rate-limited check by its own title and still prints the summary's failed pre-merge check", () => {
    const text = report({
      number: 1,
      head: HEAD,
      check: { status: 'completed', conclusion: 'neutral', title: 'Review rate limited' },
      comments: [{ at: '2026-11-21T09:05:00Z', body: SKIPPED, edits: [] }],
      reviews: [],
      inline: [],
    });
    expect(text).toContain('Code review on #1: its check reads neutral (Review rate limited).');
    expect(text).toContain('fewer than 10 stars');
    expect(text).toContain('|  Alignment | ![Error](https://storage.googleapis.com/error.svg) | A second reader beside the first… |');
    for (const furniture of ['Autofix', 'Thanks for using']) expect(text).not.toContain(furniture);
  });

  it('prints review bodies and inline comments as written, and says which commit an older one judged', () => {
    const suggestion = '```suggestion\n<div className="x"><a href="/y">Go</a>  |  {/* <!-- c --> */}</div>\n```';
    const text = report({
      number: 2,
      head: HEAD,
      check: { status: 'in_progress' },
      comments: [],
      reviews: [
        { at: '2026-11-21T08:00:00Z', state: 'COMMENTED', commit: '8bd85d64e000', body: '**Actionable comments posted: 1**' },
        { at: '2026-11-21T08:00:01Z', state: 'COMMENTED', commit: HEAD, body: '' },
      ],
      inline: [
        { path: 'site/app/a.tsx', line: null, originalLine: 7, at: '2026-11-21T08:00:00Z', commit: '8bd85d64e000', body: suggestion },
        { path: 'src/b.ts', line: 3, originalLine: 3, at: '2026-11-21T09:01:00Z', commit: HEAD, body: 'A null is not empty.' },
      ],
    });
    expect(text.split('\n\n')).toEqual([
      "Alignment on #2: no verdict on the head yet: it is due, whatever the code review did, until `DRY_RUN=1 yarn handover <n>` says it is missing. Any table below is an older push's, so read again.",
      'Code review on #2: its check is in_progress: what it wrote so far follows, read again once it completes.',
      '== review COMMENTED, 2026-11-21T08:00:00Z — judged 8bd85d64e, not the head 10a293940\n**Actionable comments posted: 1**',
      `== inline site/app/a.tsx, outdated, was line 7, 2026-11-21T08:00:00Z — judged 8bd85d64e, not the head 10a293940\n${suggestion}`,
      '== inline src/b.ts, line 3, 2026-11-21T09:01:00Z\nA null is not empty.',
    ]);
  });

  it('says so when it wrote nothing and has no check', () => {
    expect(report({ number: 3, head: HEAD, check: undefined, comments: [], reviews: [], inline: [] })).toBe(
      "Alignment on #3: no verdict on the head yet: it is due, whatever the code review did, until `DRY_RUN=1 yarn handover <n>` says it is missing. Any table below is an older push's, so read again.\n\n" +
        'Code review on #3: no CodeRabbit check on the head.\n\nIt wrote nothing on this pull request.',
    );
  });

  it('removes only the spans CodeRabbit marks as its furniture', () => {
    expect(unfurnished('<details>\n<summary>Review details</summary>\nup to 8ecd9\n</details>\n<!-- tips_start -->x<!-- tips_end -->')).toBe(
      '<details>\n<summary>Review details</summary>\nup to 8ecd9\n</details>',
    );
  });

  it('reads an inline comment as judging the commit it was written against, though GitHub moved it to the head', () => {
    const moved = { path: 'a.ts', line: 283, original_line: 274, updated_at: 't', commit_id: HEAD, original_commit_id: '4942169d7000', body: 'b' };
    expect(report({ number: 4, head: HEAD, check: undefined, comments: [], reviews: [], inline: [inlineOf(moved)] })).toContain(
      '== inline a.ts, line 283, t — judged 4942169d7, not the head 10a293940',
    );
  });
});
