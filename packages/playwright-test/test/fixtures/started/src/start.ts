import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const start = (program: string): void => {
  const { status } = spawnSync(process.execPath, [fileURLToPath(new URL(`../programs/${program}.mjs`, import.meta.url))]);
  if (status !== 0) throw new Error(`${program} exited ${status}`);
};
