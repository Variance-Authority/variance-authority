/// <depends path="./fixtures/perf-script/script.txt" />

import { createReadStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { foldStacks, kernelShares } from '../scripts/perf-shares.mjs';

/**
 * The kernel functions that hold the most of a Linux `perf script`, which
 * `corpus-sweep.mjs` prints. The fixture is four samples in perf's text form:
 * two identical opens, one read, and one sample with no kernel frame.
 */

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'perf-script', 'script.txt');

const fold = () => foldStacks(createInterface({ input: createReadStream(SCRIPT) }));

describe('foldStacks', () => {
  it('folds each sample root first, marks kernel frames and drops offsets', async () => {
    expect(Object.fromEntries(await fold())).toEqual({
      'node;open64;entry_SYSCALL_64_[k];do_sys_openat2_[k];_raw_spin_unlock_[k]': 2,
      'node;read;entry_SYSCALL_64_[k];filemap_read_[k]': 1,
      'tokio-runtime-w;start_thread;scan_batch': 1,
    });
  });
});

describe('kernelShares', () => {
  it('counts a kernel leaf as self and each kernel frame once per stack as inclusive, of all samples', async () => {
    const { total, kernel, self, inclusive } = kernelShares(await fold());

    expect({ total, kernel }).toEqual({ total: 4, kernel: 3 });
    expect(Object.fromEntries(self)).toEqual({ _raw_spin_unlock: 2, filemap_read: 1 });
    expect(Object.fromEntries(inclusive)).toEqual({
      entry_SYSCALL_64: 3,
      do_sys_openat2: 2,
      _raw_spin_unlock: 2,
      filemap_read: 1,
    });
  });
});
