import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function runProgram() {
  return spawnSync(process.execPath, [fileURLToPath(new URL('../src/program.mjs', import.meta.url))]).status;
}
