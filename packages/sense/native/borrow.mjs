/** The stamp beside a native binary, and the binary another worktree of this repository already built. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** What is written beside `file`: what it was built from, and the bytes that claim is about. */
export function stampOf(file, identity) {
  return `${identity} sha256 ${createHash('sha256').update(readFileSync(file)).digest('hex')}`;
}

/** Whether `file` is the binary its stamp was written for, built from `identity`. */
export function holds(file, identity) {
  if (!existsSync(file) || !existsSync(`${file}.tree`)) return false;
  const claim = readFileSync(`${file}.tree`, 'utf8').trim();
  return claim.startsWith(`${identity} sha256 `) && claim === stampOf(file, identity);
}

/**
 * Lay down `artifact` in `into` from the first worktree whose stamp is
 * `identity`, and answer that worktree, or nothing when none has it.
 *
 * The copy is what the stamp is held against: a build may replace the binary
 * at any moment, and its stamp only after.
 */
export function borrowed(root, into, artifact, identity) {
  // `worktree-list.ts` is the parser of this list; a build that runs before any
  // `dist/` exists, and in a release before any install, cannot load it.
  const listed = spawnSync('git', ['worktree', 'list', '--porcelain', '-z'], { cwd: root, encoding: 'utf8' });
  if (listed.status !== 0) return undefined;

  const trees = listed.stdout.split('\0').filter((line) => line.startsWith('worktree ')).map((line) => line.slice('worktree '.length));
  const staging = join(into, `${artifact}.${process.pid}`);
  for (const tree of trees) {
    const held = join(tree, relative(root, into), artifact);
    try {
      const claim = readFileSync(`${held}.tree`, 'utf8').trim();
      if (!claim.startsWith(`${identity} sha256 `)) continue;
      mkdirSync(into, { recursive: true });
      copyFileSync(held, staging, constants.COPYFILE_FICLONE);
      if (claim !== stampOf(staging, identity)) continue;
      renameSync(staging, join(into, artifact));
      writeFileSync(join(into, `${artifact}.tree`), `${claim}\n`);
      return tree;
    } catch {
      // The worktree has no stamp, or was removed while it was read: another may hold it.
    } finally {
      rmSync(staging, { force: true });
    }
  }
  return undefined;
}
