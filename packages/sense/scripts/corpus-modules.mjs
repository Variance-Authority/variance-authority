import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { MODULE_EXTENSIONS } from '../dist/read.js';

/** The tracked modules of the repository at `root`, without those deleted from its working tree. */
export const corpusModules = (root) =>
  execFileSync('git', ['ls-files', '-z', '--', ...MODULE_EXTENSIONS.map((end) => `*${end}`)], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\0')
    .filter((file) => file !== '' && existsSync(join(root, file)));
