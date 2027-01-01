import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Help } from '@variance-authority/package/help';
import { barrels } from './barrels.js';

// compass: variance-authority.report.agent-surface

const NO_HELP = undefined as unknown as Help;
let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'va-no-index-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(root, 'cache'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

it('refuses a host that named no checkout', () => {
  expect(() => barrels.run(NO_HELP, {}, undefined)).toThrow('`docs_barrels` reads the source index of a checkout, and this host named none');
});

it('says a checkout with no source index has none, and the command that writes it', () => {
  expect(() => barrels.run(NO_HELP, {}, { root })).toThrow('`docs_barrels` reads the source index, and no source index is published; run `variance index`');
});
