import { describe, it } from 'vitest';
import { selectedByCli } from './__fixtures__/carry-contract.js';
import { lastCasesByCli } from './__fixtures__/carry-last-run.js';
import { CONTRACT_SEED, generated, seedsOr } from './__fixtures__/carry-histories.js';
import {
  branchDeletedThenRun,
  branchDeletedThenRunElsewhere,
  commentThenRunElsewhere,
  lackedCallbackThenComment,
  lastRunAfterCarry,
  pathsThenRunElsewhere,
  reexportWrittenThenRunElsewhere,
  typeWrittenThenRunElsewhere,
} from './__fixtures__/carry-stories.js';
import { endpointsThenRunElsewhere, endpointsByCli } from './__fixtures__/carry-endpoints.js';
import { pathsByCli } from './__fixtures__/carry-visits.js';
import { oneProjectThenRunElsewhere } from './__fixtures__/carry-projects.js';
import { everyTestSkippedThenRunElsewhere } from './__fixtures__/carry-skipped.js';
import { ranOverAnEdit, ranOverThenCommittedThenRunInPart, ranOverThenCommittedThenTakenBack, treeByCli } from './__fixtures__/carry-stands.js';
import { partialRunAfterCarry, timesByCli } from './__fixtures__/carry-times.js';

// The same histories, each last selection asked of `variance select --execution`
// in a process of its own: the record is opened cold, by the native reader. What
// `variance covering` and `variance coverage` answer is a file of its own.
describe('a record carried through a history, asked by the CLI after a restart', () => {
  it('keeps compact last-run membership through a carry and a later partial run', async () => {
    await lastRunAfterCarry(selectedByCli, lastCasesByCli);
  });

  it('keeps the page paths each region ran on when a run of other tests carries the record, and none for a region held by inheritance', async () => {
    await pathsThenRunElsewhere(pathsByCli);
  });

  it('keeps the endpoints a case asked until it runs again, then its newest run\'s alone, and selects the same tests with and without them', async () => {
    await endpointsThenRunElsewhere(endpointsByCli);
  });

  it('lays the time of a part over the time a file\'s whole run took, after a carry, until the file runs whole again', async () => {
    await partialRunAfterCarry(timesByCli);
  });

  it('keeps what a project entered when a run of another project of the same file lands, and owes the file until both run', async () => {
    await oneProjectThenRunElsewhere(selectedByCli);
  });

  it('keeps what a file\'s cases entered when a run that skipped its every test lands, and names that run the last', async () => {
    await everyTestSkippedThenRunElsewhere(selectedByCli, lastCasesByCli);
  });

  it('selects an edit in each effect by the test that ran it after a comment and a run of other tests', async () => {
    await commentThenRunElsewhere(selectedByCli);
  });

  it('gives a callback its cut lacked the cases around it, never its same-named sibling\'s', async () => {
    await lackedCallbackThenComment(selectedByCli);
  });

  it('keeps the top level\'s load evidence when a run lands over a deleted branch that renumbered its sibling', async () => {
    await branchDeletedThenRun(selectedByCli);
  });

  it('keeps the top level\'s load evidence when a run of other tests carries the record over that deletion', async () => {
    await branchDeletedThenRunElsewhere(selectedByCli);
  });

  it('keeps every case and the load evidence when a run of other tests carries the record over a type written at the top', async () => {
    await typeWrittenThenRunElsewhere(selectedByCli);
  });

  it('owes every test that loaded a file a named re-export was written in, and keeps each branch\'s case, when a run of other tests carries the record over it', async () => {
    await reexportWrittenThenRunElsewhere(selectedByCli);
  });

  it('leaves the commits\' record as it was when a run lands over an uncommitted edit, and skips that run\'s test until a region it entered moves', async () => {
    await ranOverAnEdit(treeByCli);
  });

  it('compares a test with the text it ran over once that text is committed: nothing for the commit, nor for the edit taken back to the text it ran at a commit', async () => {
    await ranOverThenCommittedThenTakenBack(treeByCli);
  });

  it('runs a file a commit ran only in part, whose pass over the edit that run took away', async () => {
    await ranOverThenCommittedThenRunInPart(treeByCli);
  });
});

// The contract's seed, the last selection asked of the CLI for the labels the
// three faults move: the callbacks and the top level. A replay here is a
// process per selection, so a failing one is not shrunk: the in-process run
// plays the same seed and shrinks it.
describe('a record carried through a generated history, asked by the CLI after a restart', () => {
  it.each(seedsOr([CONTRACT_SEED]))('stays within the fixture\'s bounds for seed %i', async (seed) => {
    await generated(seed, selectedByCli, { asked: ['top', 'first', 'second'], replays: 0 });
  });
});
