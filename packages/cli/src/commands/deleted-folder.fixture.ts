// compass: machinery, test. A deletion under a running daemon, finished before the test goes on.

import { existsSync, rmSync } from 'node:fs';

/**
 * Delete `folder`, which a running daemon may still write in, and go on once it does not exist. Fails here when a
 * thousand deletions leave it.
 *
 * On Linux `rmSync` returns without an error and leaves the folder when another process deletes a file in it
 * meanwhile, and its `maxRetries` does not count that as a failure.
 */
export async function deleteFolder(folder: string): Promise<void> {
  for (let left = 1_000; left > 0; left -= 1) {
    // Without `force`, so a misspelt folder throws.
    rmSync(folder, { recursive: true, maxRetries: 10, retryDelay: 50 });
    if (!existsSync(folder)) return;
    await new Promise((resolve) => { setTimeout(resolve, 5); });
  }
  throw new Error(`${folder} is still there after it was deleted`);
}
