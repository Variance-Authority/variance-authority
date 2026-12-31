// compass: machinery, test. A deletion under a running daemon, finished before the test goes on.

import { existsSync, rmSync } from 'node:fs';
import { vi } from 'vitest';

/**
 * Delete `folder`, which a running daemon may still write in, and go on once it does not exist. Fails here when it
 * is still there after 5 s.
 *
 * On Linux `rmSync` returns without an error and leaves the folder when another process deletes a file in it
 * meanwhile, and its `maxRetries` does not count that as a failure.
 */
export async function deleteFolder(folder: string): Promise<void> {
  await vi.waitUntil(() => {
    // Without `force`, so a misspelt folder throws.
    rmSync(folder, { recursive: true, maxRetries: 10, retryDelay: 50 });
    return !existsSync(folder);
  }, { timeout: 5_000, interval: 5, message: `deleting ${folder}` });
}
