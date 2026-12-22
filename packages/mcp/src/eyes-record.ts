// compass: variance-authority/runtime/attention
import { readFile } from 'node:fs/promises';
import type { EyesArchive } from '@variance-authority/eyes';

/**
 * A record that reads, written by a run that did not opt into Eyes. Distinct
 * from a record that does not read, which a reload rides out.
 */
export class RecordKeepsNoEyes extends Error {
  constructor(readonly record: string) {
    super(`the record at ${record} keeps no Eyes journals: the run that wrote it did not opt into Eyes`);
  }
}

/**
 * The Eyes journals a record keeps, as the archive the attention tools read.
 *
 * Each journal is one attempt of one case, named by the case's id; the title
 * and the file are the case index's, read off the same bytes as the journals.
 * A record whose run did not opt into Eyes keeps no section, and that is
 * refused with {@link RecordKeepsNoEyes} rather than read as a run with no
 * tests, which is what an empty archive says.
 *
 * Eyes and the record reader are imported here rather than at the top: this
 * function is exported from the root entry beside pure functions, and a caller
 * that never reads a record does not pay for either.
 */
export async function readEyesRecord(record: string): Promise<EyesArchive> {
  const [
    { createEyesArchive },
    { parseJournalRow },
    { decodeExecutionTests },
    { recordedEyesOf },
    bytes,
  ] = await Promise.all([
    import('@variance-authority/eyes'),
    import('@variance-authority/eyes/archive'),
    import('@variance-authority/sense/execution'),
    import('@variance-authority/sense/cases'),
    readFile(record),
  ]);
  // The cases first: bytes that are no record at all are refused here, not
  // taken for a record that kept no Eyes. Only the case columns are read: a
  // title and a file are all a journal is named by, and the regions of a large
  // record would hold every crossing in memory.
  const cases = new Map(decodeExecutionTests(bytes).map((test) => [test.id, test]));
  const section = recordedEyesOf(bytes);
  if (section === undefined) throw new RecordKeepsNoEyes(record);
  return createEyesArchive(section.journals.map((row) => {
    const named = cases.get(row.case);
    return {
      id: row.case,
      attempt: row.attempt,
      title: named?.name ?? row.case,
      ...(named?.file === undefined ? {} : { file: named.file }),
      ...parseJournalRow(row),
    };
  }), section.watched);
}
