import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { deleteFolder } from './deleted-folder.fixture.js';

vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();
  return { ...fs, rmSync: vi.fn(fs.rmSync) };
});

/** What `rmSync` does on Linux when another process deletes a file it was about to: no error, and the folder stays. */
const leavesIt = (): void => undefined;

let folder: string;

beforeEach(() => {
  folder = join(mkdtempSync(join(tmpdir(), 'variance-deleted-folder-')), 'checkout');
  mkdirSync(folder);
  writeFileSync(join(folder, 'a.ts'), '');
});

afterEach(() => {
  vi.mocked(rmSync).mockReset();
  rmSync(join(folder, '..'), { recursive: true, force: true });
});

it('goes on only once the folder is gone, when a deletion returned and left it', async () => {
  vi.mocked(rmSync).mockImplementationOnce(leavesIt).mockImplementationOnce(leavesIt);
  await deleteFolder(folder);
  expect(existsSync(folder)).toBe(false);
});

it('deletes again after a deletion that failed because a file was written meanwhile', async () => {
  vi.mocked(rmSync).mockImplementationOnce(() => { throw Object.assign(new Error('not empty'), { code: 'ENOTEMPTY' }); });
  await deleteFolder(folder);
  expect(existsSync(folder)).toBe(false);
});

it('fails, and names the folder, when no deletion takes it away', async () => {
  vi.mocked(rmSync).mockImplementation(leavesIt);
  await expect(deleteFolder(folder, 50)).rejects.toThrow(`${folder} is still there after it was deleted`);
});

it('fails when there is no folder to delete', async () => {
  await expect(deleteFolder(join(folder, 'misspelt'))).rejects.toThrow('is there to delete');
});
