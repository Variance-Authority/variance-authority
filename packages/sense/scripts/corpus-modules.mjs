import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { MODULE_EXTENSIONS } from '../dist/read.js';

/**
 * The module files git tracks in the checkout at `root`, as the scanner names
 * them: the list a measurement script hands the read pool.
 *
 * @param {string} root
 * @returns {Promise<string[]>}
 */
export async function corpusModules(root) {
  const { stdout } = await promisify(execFile)('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 1 << 28 });
  return stdout.split('\0').filter((path) => MODULE_EXTENSIONS.some((end) => path.endsWith(end)));
}
