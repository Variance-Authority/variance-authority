import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { invalid } from './format-validation.js';
import { readableFormat } from './format-layout.js';
import { openTestCoverage, type TestCoverageView } from './format-view.js';
import type { Bytes } from './columns.js';

/**
 * A snapshot read where it lies, instead of read into memory first.
 *
 * A selection is a sparse read. It asks for the regions of the modules a diff
 * named, the sets those regions carry, and the names of the tests that come
 * back — measured at a repository's scale, between a half and five percent of
 * the file. The other ninety-five percent is resident only because the caller
 * handed the reader a buffer, and a buffer is the one thing a reader cannot
 * decline: at 77 MB the snapshot is the largest single allocation a `select`
 * makes, larger than everything the query itself decompresses.
 *
 * So the columns were taught to read through a door ({@link Bytes}) rather than
 * to index a resident array, and this is the other side of that door: `pread`
 * against an open descriptor, one read per run, each read its own small array.
 * Nothing about a column changes — a run still decompresses when something in
 * it is asked for, and the cache still holds the last few.
 */
export interface CoverageFile {
  /** The snapshot, with every column reading through the descriptor. */
  readonly view: TestCoverageView;
  /**
   * The bytes the view reads through, for a section the view does not carry —
   * a record's case sections — read off the same open file as the view.
   */
  readonly bytes: Bytes;
  /**
   * Release the descriptor.
   *
   * After this the view answers nothing — a column that has not been read will
   * throw when it is. Everything a query returns is already decoded by the time
   * it returns, so the close belongs in the `finally` of the call that opened.
   */
  close(): void;
}

/**
 * Open a snapshot on disk, reading only what is asked for.
 *
 * The counterpart to handing {@link openTestCoverage} a buffer, and the one the
 * file-taking entry points use. A caller that already holds the bytes — a run
 * that just encoded them, a merge about to fold them — still passes them
 * straight to `openTestCoverage`, which is unchanged.
 */
export function openCoverageFile(file: string): CoverageFile {
  const fd = openSync(file, 'r');
  try {
    const bytes = descriptor(fd);
    return { view: openTestCoverage(bytes), bytes, close: () => closeSync(fd) };
  } catch (error) {
    closeSync(fd);
    throw error;
  }
}

/**
 * Open it, ask it, close it — for the caller whose whole business with the
 * snapshot is one query.
 *
 * The close is the reason this exists rather than being spelled out at each of
 * the five call sites: an answer that escaped an open descriptor would leak one
 * per query, and a `finally` written once cannot be the one that was forgotten.
 *
 * A question that is still being answered holds the file open until it is. A
 * plain `finally` would close on the way out of `ask`, which for a reader that
 * awaits anything — `deviationOfTests` reads the working tree between two
 * columns — is while the answer is still reading; the descriptor would be shut
 * under a query that had not finished asking.
 *
 * `ask` gets the bytes too, so a question that also reads a case section reads
 * it off the same file as the view, and both are one run's even when a landing
 * replaces the file between two opens of it.
 */
export function askCoverageFile<T>(file: string, ask: (view: TestCoverageView, bytes: Bytes) => T): T {
  const held = openCoverageFile(file);
  let answer: T;
  try {
    answer = ask(held.view, held.bytes);
  } catch (error) {
    held.close();
    throw error;
  }
  if (!awaited(answer)) {
    held.close();
    return answer;
  }
  return Promise.resolve(answer).finally(() => held.close()) as T;
}

/** Whether the answer is one the caller will await, and so is not finished yet. */
function awaited(answer: unknown): answer is PromiseLike<unknown> {
  return (
    typeof answer === 'object' &&
    answer !== null &&
    typeof (answer as PromiseLike<unknown>).then === 'function'
  );
}

/**
 * The descriptor as a range of bytes, answering the door a column reads through.
 *
 * Each read is its own array rather than a slice of a shared one, which is what
 * lets the read be positional: two runs of two columns are two reads at two
 * offsets, with nothing between them held. The array is freshly allocated, so
 * its `byteOffset` is zero and a plain section can be cast to `Uint32Array`
 * without the copy an unaligned buffer would force.
 */
export function descriptor(fd: number): Bytes {
  const length = fstatSync(fd).size;
  return {
    length,
    read: (from, to) => {
      if (from < 0 || to < from || to > length) throw invalid();
      const bytes = new Uint8Array(to - from);
      let filled = 0;
      while (filled < bytes.length) {
        const got = readSync(fd, bytes, filled, bytes.length - filled, from + filled);
        // A short read before the end of the range means the file is no longer
        // the one the index describes, which is the same thing as a bad index.
        if (got === 0) throw invalid();
        filled += got;
      }
      return bytes;
    },
  };
}

/**
 * Whether a file is a snapshot, told from its header alone.
 *
 * A snapshot and an execution index open the same way, on the length of a JSON
 * header, and differ in the version it names. A recorder in another runtime —
 * the JVM agent's `coverage.va` — writes a snapshot, and a caller handed a path
 * has to know which of the two readers to give it before either one throws.
 */
export function isTestCoverageFile(file: string): boolean {
  const fd = openSync(file, 'r');
  try {
    const length = fstatSync(fd).size;
    if (length < 4) return false;
    const at = descriptor(fd);
    const headerLength = Buffer.from(at.read(0, 4)).readUInt32LE(0);
    if (headerLength > length - 4) return false;
    const header = JSON.parse(Buffer.from(at.read(4, 4 + headerLength)).toString('utf8').replace(/\0+$/, '')) as {
      readonly version?: unknown;
    };
    return readableFormat(header.version);
  } catch {
    return false;
  } finally {
    closeSync(fd);
  }
}

/**
 * Where a snapshot was recorded, without decoding it.
 *
 * The one field a caller asking "what has changed since the index was written"
 * needs, and the whole of what it needs. Reading it through
 * `readTestCoverage` builds every module and region in the file to reach
 * forty hex characters at the head of it — most of a second at a repository's
 * scale, on a command an operator is waiting at a prompt for. Opening parses the
 * section index and the one string.
 *
 * `undefined` for an index recorded outside a checkout, which has no position,
 * and for a file this build cannot read — the caller's next move is the same
 * either way, and it is not to explain a format to somebody asking about a diff.
 */
export async function recordedCommit(file: string): Promise<string | undefined> {
  try {
    return askCoverageFile(file, (coverage) => coverage.commit);
  } catch {
    return undefined;
  }
}
