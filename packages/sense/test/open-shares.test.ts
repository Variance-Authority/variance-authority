/// <depends path="./fixtures/spindump-open/spin.txt" />

import { createReadStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sharesOfOpen } from '../scripts/open-shares.mjs';

/**
 * The share of `open` each part of the kernel holds in a `spindump`, which
 * `open-profile.mjs` prints. The fixture is a small dump in spindump's text
 * form: 40 samples inside `__open`, 20 in a `read` beside it that no share
 * counts, a walk frame nested inside another, and the dump ending on a leaf.
 */

const DUMP = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'spindump-open', 'spin.txt');

describe('sharesOfOpen', () => {
  it('counts each part once per stack, under `__open` only, with the unnamed and on-core leaves', async () => {
    const { total, inside } = await sharesOfOpen(createInterface({ input: createReadStream(DUMP) }));

    expect(total).toBe(40);
    expect(Object.fromEntries(inside)).toEqual({
      'MAC policy check': 30,
      'Sandbox evaluation': 20,
      '  app-bundle match': 12,
      '  home-directory match': 8,
      'Endpoint Security': 10,
      'entitlement checks': 0,
      APFS: 10,
      'parent directory walk': 8,
      'shared lock release': 6,
      'unnamed leaf frames': 6,
      'running on a core': 38,
    });
  });
});
