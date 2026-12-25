/**
 * `yarn handover <n>`: puts `agent:done` on a pull request in place of
 * `agent:debugging`, or says what is in the way and exits 1.
 *
 * With `DRY_RUN` set it says which and changes nothing.
 */

import { ask, awaitsAlignment, DONE, handover, LABEL, relabel } from './agent-label.mjs';
import { alignmentOf, read } from './coderabbit-review.mjs';
import { everyPage } from './github.mjs';

const n = Number(process.argv[2]);
// Asked first, so the head the verdict was read for is the one every check before it was read on.
const asked = ask(n);
const awaited = awaitsAlignment(everyPage(`repos/{owner}/{repo}/pulls/${n}/files`));
const said = read(n);
const wrote = [said.check?.startedAt ?? '', ...said.comments.map((comment) => comment.at)].toSorted().at(-1);
const { done, reason } = handover(...asked, { head: said.head, alignment: alignmentOf(said)?.state, awaited, wrote }, Date.now());
console.log(reason);
if (done) relabel(n, '--remove-label', LABEL, '--add-label', DONE);
else process.exitCode = 1;
