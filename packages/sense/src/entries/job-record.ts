/**
 * `@variance-authority/sense/job-record` — the record one CI job writes, and moving a
 * milestone onto it.
 */

// compass: variance-authority.reach

export { readJobWrites, type JobWrites } from '../test-selection/job-record.js';
export { recordJob, started, type JobRun } from '../test-selection/job-recording.js';
export { repinOwnLayer, type Repin, type RepinRefusal } from '../test-selection/milestone-repin.js';
