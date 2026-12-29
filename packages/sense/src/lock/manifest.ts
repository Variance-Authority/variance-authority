/**
 * Whether a `package.json` moved anything the install comparison does not read.
 *
 * A manifest is two documents in one file. Its dependency fields are a request
 * the lockfile answers, so a diff of them is read there, by package name, and
 * counting the manifest again would widen for what was just measured. Its
 * resolution fields — `exports`, `imports`, `main`, `module`, `browser`,
 * `type`, `sideEffects`, `name` — are read by every resolver and bundler that
 * loads the package and by nothing in the lockfile, so a diff of them moves
 * which file each importer of the package loads while the install stays
 * byte-identical.
 *
 * The rule is therefore a list of what the install *does* speak for, plus what
 * no module reads, and everything else moved. An unknown field goes the
 * conservative way: a tool's config block (`jest`, `babel`, `browserslist`)
 * is read at run time by whatever owns it, and this cannot say it is inert.
 */

import { installReader } from './read.js';

export const MANIFEST = 'package.json';

/** Whether a field outside the install's request and package metadata moved. */
export function manifestMoved(before: string | undefined, after: string | undefined): boolean {
  return installReader().installedManifestMoved(before, after);
}
