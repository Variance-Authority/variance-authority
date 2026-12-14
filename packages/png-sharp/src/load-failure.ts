// compass: variance-authority.adjudication

import { fileURLToPath } from 'node:url';
import { adviceFor } from './libvips.js';

/**
 * What to do about `error`, sharp's failure to load: when it could not open
 * libvips and the libvips beside its binary is not the one sharp pins, both
 * versions and the one-sharp fix; otherwise sharp's install advice. It reads the
 * installed packages and never loads sharp.
 */
export function sharpLoadAdvice(error: unknown): string {
  return adviceFor(error, fileURLToPath(import.meta.url));
}
