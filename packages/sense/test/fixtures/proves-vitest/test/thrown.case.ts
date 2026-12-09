import assert from 'node:assert';
import { it } from 'vitest';
import { doubled } from '../src/thrown.js';

// The case judges by throwing, as node:assert, fast-check and oracle laws do, and calls no `expect`.
it('doubles', () => { assert.strictEqual(doubled(2), 4); });
