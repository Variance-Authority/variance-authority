import { describe, it } from 'vitest';
import { comparedInProcess } from './__fixtures__/carry-comparison.js';
import { selected } from './__fixtures__/carry-contract.js';
import { lastCases } from './__fixtures__/carry-last-run.js';
import { CONTRACT_SEED, generated, seedsOr } from './__fixtures__/carry-histories.js';
import { ranInProcess } from './__fixtures__/carry-ran.js';
import { sinceInProcess } from './__fixtures__/carry-since.js';
import {
  branchDeletedThenRun,
  branchDeletedThenRunElsewhere,
  changeRecordedThenAsked,
  commentThenRunElsewhere,
  importEditedThenRunElsewhere,
  lackedCallbackThenComment,
  lastRunAfterCarry,
  ranThenCommittedElsewhere,
  renamedThenEdited,
  partOfAFileThenMoved,
  pathsThenRunElsewhere,
  reexportWrittenThenRunElsewhere,
  typeWrittenThenRunElsewhere,
} from './__fixtures__/carry-stories.js';
import { endpointsThenRunElsewhere, endpointsInProcess } from './__fixtures__/carry-endpoints.js';
import { pathsInProcess } from './__fixtures__/carry-visits.js';
import { oneProjectThenRunElsewhere } from './__fixtures__/carry-projects.js';
import { everyTestSkippedThenRunElsewhere } from './__fixtures__/carry-skipped.js';
import { ranOverAnEdit, ranOverThenCommittedThenRunInPart, ranOverThenCommittedThenTakenBack, treeInProcess } from './__fixtures__/carry-stands.js';
import { startedThenPartialRun } from './__fixtures__/carry-started.js';
import { partialRunAfterCarry, timesInProcess } from './__fixtures__/carry-times.js';
import { lineWrittenAgainstThenRunElsewhere } from './__fixtures__/carry-written-against.js';

describe('a record carried through a history, asked in-process', () => {
  it('keeps compact last-run membership through a carry and a later partial run', async () => {
    await lastRunAfterCarry(selected, lastCases);
  });

  it('keeps the page paths each region ran on when a run of other tests carries the record, and none for a region held by inheritance', async () => {
    await pathsThenRunElsewhere(pathsInProcess);
  });

  it('keeps the endpoints a case asked until it runs again, then its newest run\'s alone, and selects the same tests with and without them', async () => {
    await endpointsThenRunElsewhere(endpointsInProcess);
  });

  it('lays the time of a part over the time a file\'s whole run took, after a carry, until the file runs whole again', async () => {
    await partialRunAfterCarry(timesInProcess);
  });

  it('keeps the programs a file started through a carry, adds a part\'s to them, and never reads an unwatched file as one that started none', async () => {
    await startedThenPartialRun();
  });

  it('selects nothing for a comment and, after a run of other tests, selects an edit in each effect by the test that ran it', async () => {
    await commentThenRunElsewhere(selected);
  });

  it('gives a callback its cut lacked the cases around it, never its same-named sibling\'s', async () => {
    await lackedCallbackThenComment(selected);
  });

  it('keeps the top level\'s cases and load evidence when a run lands over a deleted branch that renumbered its sibling', async () => {
    await branchDeletedThenRun(selected);
  });

  it('keeps the top level\'s cases and load evidence when a run of other tests carries the record over that deletion', async () => {
    await branchDeletedThenRunElsewhere(selected);
  });

  it('keeps every case and the load evidence when a run of other tests carries the record over a type written at the top', async () => {
    await typeWrittenThenRunElsewhere(selected);
  });

  it('owes every test that loaded a file a named re-export was written in, and keeps each branch\'s case, when a run of other tests carries the record over it', async () => {
    await reexportWrittenThenRunElsewhere(selected);
  });

  it('dates a test file by the landing it last ran in, never by a later one that carried it', async () => {
    await ranThenCommittedElsewhere(ranInProcess);
  });

  it('leaves the commits\' record as it was when a run lands over an uncommitted edit, and skips that run\'s test until a region it entered moves', async () => {
    await ranOverAnEdit(treeInProcess);
  });

  it('compares a test with the text it ran over once that text is committed: nothing for the commit, nor for the edit taken back to the text it ran at a commit', async () => {
    await ranOverThenCommittedThenTakenBack(treeInProcess);
  });

  it('runs a file a commit ran only in part, whose pass over the edit that run took away', async () => {
    await ranOverThenCommittedThenRunInPart(treeInProcess);
  });

  it('answers for a change the record already holds by the test that entered it, and for what it does not hold beside it', async () => {
    await changeRecordedThenAsked(sinceInProcess);
  });

  it('holds nothing of a file the mainline renamed, the record having run it under the old path', async () => {
    await renamedThenEdited(sinceInProcess);
  });

  it('compares a top level whose carried cases an import edit dropped as unmeasured, never as no longer run', async () => {
    await importEditedThenRunElsewhere(comparedInProcess);
  });

  it('compares a region an edit only wrote a line against as the same region, unmeasured until its case runs again', async () => {
    await lineWrittenAgainstThenRunElsewhere(comparedInProcess);
  });

  it('keeps what a project entered when a run of another project of the same file lands, and owes the file until both run', async () => {
    await oneProjectThenRunElsewhere(selected);
  });

  it('keeps what a file\'s cases entered when a run that skipped its every test lands, and names that run the last', async () => {
    await everyTestSkippedThenRunElsewhere(selected, lastCases);
  });

  it.each([['after', false], ['before', true]] as const)('gives a case a partial run left out the newer mainline record\'s evidence and date, and selects the file by it, that record read %s the run', async (_, readFirst) => {
    await partOfAFileThenMoved(readFirst);
  });
});

describe('a record carried through a generated history, asked in-process', () => {
  it.each(seedsOr([CONTRACT_SEED]))('stays within the fixture\'s bounds for seed %i', async (seed) => {
    await generated(seed, selected, { replays: 3 });
  });
});
