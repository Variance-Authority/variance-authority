import { layAttempts } from '../attempts-kept.js';
import type { RecordedAttempt } from '../attempts-record.js';
import { encodeAsSetExecutionIndex } from '../execution-set-format.js';

/**
 * The attempts section a run that ran every one of `cases` lays of `rows`,
 * written by the addon against an index of `cases` in row order — the only
 * writer the record has. A section names a case by its row alone, so it reads
 * beside any index whose ids are `cases` in that order.
 */
export function attemptsSection(rows: readonly RecordedAttempt[], cases: readonly string[]): Uint8Array {
  const beside = encodeAsSetExecutionIndex({ tests: cases.map((id) => ({ id, file: 'a.test.ts', name: id, stopped: false })), modules: [] });
  const section = layAttempts(undefined, undefined, [{ attempts: rows, ran: cases }], beside);
  if (section === undefined) throw new Error('the addon laid no attempts section');
  return section;
}
