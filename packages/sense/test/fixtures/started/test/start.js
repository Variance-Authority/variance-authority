import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { succeeded } from '../src/succeeded.js';

export const start = (program) => succeeded(spawnSync(process.execPath, [resolve(program)]).status);
