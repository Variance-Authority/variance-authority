import { existsSync, rmSync } from 'node:fs';
import { expect, vi } from 'vitest';

/**
 * Delete `folder`, which a running daemon may still write in, and go on once it does not exist. Fails here when it is
 * still there after `within` ms.
 *
 * On Linux `rmSync` returns without an error and leaves the folder when another process deletes a file in it
 * meanwhile, and its `maxRetries` does not count that as a failure.
 */
export async function deleteFolder(folder: string, within = 5_000): Promise<void> {
  expect(existsSync(folder), `${folder} is there to delete`).toBe(true);
  await vi.waitFor(() => {
    rmSync(folder, { recursive: true, force: true });
    expect(existsSync(folder), `${folder} is still there after it was deleted`).toBe(false);
  }, { timeout: within, interval: 5 });
}
