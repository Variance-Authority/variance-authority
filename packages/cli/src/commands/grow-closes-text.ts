// compass: variance-authority.reach
/**
 * `variance grow --closes` as text or JSON: the verdict on one line, its one
 * reason or what was accepted under it, then `grow`'s counts on the base the
 * change was laid on, when one is at hand, and after it. A cited line is the agent's claim, and the text says so.
 */

import type { GrowRejection } from '@variance-authority/sense/test-selection';
import type { GrowClosed } from './grow-closes.js';
import { plural } from '@variance-authority/help/tools';
import { UNREPORTED, unpassedAttempt } from '@variance-authority/sense';
import { countLine, exposing, place } from './grow-text.js';

/** Say the verdict as asked. */
export function formatGrowClosed(answer: GrowClosed, format: 'text' | 'json'): string {
  if (format === 'json') return `${JSON.stringify(answer, undefined, 2)}\n`;
  const { region, test } = answer;
  const named = `${place(region)} ${region.region}${region.name === '' ? '' : ` ${region.name}`}${region.move === undefined ? '' : `, ${region.move}`}`;
  const lines = [
    `Read the record${answer.read.length === 1 ? '' : 's'} of ${answer.read.join(', ')}. Lines are as recorded. Nothing ran: this reads what the recorded runs left.`,
    '',
    answer.verdict === 'accepted' ? `accepted: ${test.file} ${test.name} closes ${answer.id}` : `rejected: ${test.file} ${test.name} does not close ${answer.id}`,
    `  ${named}: ${answer.reason === undefined ? accepted(answer) : because(answer.reason, answer)}`,
  ];
  if (answer.verdict === 'accepted' && answer.cites !== undefined) {
    lines.push(`  It cites ${answer.cites.file}:${answer.cites.line}. That the line reads what the region produces is the claim; nothing checked it.`);
  }
  lines.push('', ...(answer.before === undefined ? [] : [`before: ${countLine(answer.before)}`]), `after:  ${countLine(answer.after)}`);
  for (const refused of answer.refused) lines.push('', `Not read: ${refused.suite}: ${refused.reason}`);
  return `${lines.join('\n')}\n`;
}

function accepted(answer: GrowClosed): string {
  return answer.region.move === 'red'
    ? 'it entered the region and failed on the code as it is, as a red test does.'
    : `it entered the region and every attempt passed: ${ran(answer, 'read')}.`;
}

/** The one reason, in words, for an agent deciding to delete the test or change it. */
function because(reason: GrowRejection, answer: GrowClosed): string {
  const { body, cites, test } = answer;
  switch (reason) {
    case 'unrecorded': {
      const near = answer.near ?? [];
      return near.length === 0
        ? `the record holds no case \`${test.name}\` in ${test.file}, nor one named close to it. Run it so the record holds it, named as the record names a case inside a \`describe\`: \`<describe> > <title>\`.`
        : `the record holds no case \`${test.name}\` in ${test.file}. It holds ${near.map((name) => `\`${name}\``).join(', ')}: a case inside a \`describe\` is named \`<describe> > <title>\`.`;
    }
    case 'guarded': return 'an own test of its package already entered it on the record this change was laid on, so it was guarded before the change and no test closes it.';
    case 'uncited':
      return cites === undefined
        ? 'it cites no line. `--cites <file>:<line>` names the assertion that reads what the region produces.'
        : body !== undefined && 'unread' in body
          ? `its file is not read (${body.unread}), so the cited line cannot be checked.`
          : 'its body cannot be placed (a data-driven case), so the cited line cannot be checked.';
    case 'outside': {
      const placed = body as { readonly line: number; readonly end: number };
      return `${cites!.file}:${cites!.line} is outside the test, which is ${test.file}:${placed.line}-${placed.end}.`;
    }
    case 'missed': return 'the record does not show it entering the region.';
    case 'foreign': return 'it is a test of another package, and `grow` counts only the region\'s own package\'s tests.';
    case 'stale':
      return `it ran over another text of ${answer.over !== undefined && 'other' in answer.over ? answer.over.other.join(', ') : 'its files'} than the checkout holds, so how it ended says nothing of the code as it is. Run it again so the record holds a run over this text.`;
    case 'unknown': {
      if (answer.over !== undefined && 'unknown' in answer.over) return `whether its run ran over the text the checkout holds is not known: ${answer.over.unknown}. Run it again so the record says.`;
      const last = answer.attempts?.at(-1);
      if (answer.region.move !== 'red') return 'the record kept no end of it: no section was kept, or the runner reported nothing for the case, so whether it passes every time is not known.';
      return last === undefined ? 'the record does not say it failed.' : `the record does not say it failed: its last attempt ended \`${last}\`.`;
    }
    case 'unstable': {
      const attempts = answer.attempts ?? [];
      const unreported = attempts.filter((ended) => ended === UNREPORTED).length;
      const failed = `${attempts.filter(unpassedAttempt).length} of the attempts did not pass${unreported === 0 ? '' : `, ${unreported} of them retried by its runner after leaving no row`}.`;
      return `${failed} ${ran(answer, 'Read')}, the runner's retries; no other run is read.`;
    }
    case 'unexposed': {
      const moves = [...new Set((answer.region.unobserved ?? []).map(exposing))];
      return `no test can see what the region does until it is exposed: ${moves.join('; ')}. Expose it, then write the test.`;
    }
    case 'passing': return 'a red test fails on the code as it is, and this one passed, so it pins nothing the change does.';
  }
}

/** The runs the ends were read from and their attempts, opening on `verb` as its sentence needs. */
function ran(answer: GrowClosed, verb: 'read' | 'Read'): string {
  return `${verb} ${plural(answer.runs, 'run')} that showed it entering, ${plural(answer.attempts?.length ?? 0, 'attempt')}`;
}
