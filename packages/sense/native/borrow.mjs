/** A native binary another worktree of this repository already built from the same inputs. */
import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Lay down `artifact` in `into` from the first worktree whose stamp is
 * `identity`, and answer that worktree, or nothing when none has it.
 *
 * The stamp is read again after the copy: a build removes it before it
 * replaces the binary, so one that is still there names the bytes taken.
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
    const names = () => existsSync(`${held}.tree`) && readFileSync(`${held}.tree`, 'utf8').trim() === identity;
    try {
      if (!names() || !existsSync(held)) continue;
      mkdirSync(into, { recursive: true });
      copyFileSync(held, staging, constants.COPYFILE_FICLONE);
      if (!names()) continue;
      rmSync(join(into, `${artifact}.tree`), { force: true });
      renameSync(staging, join(into, artifact));
      writeFileSync(join(into, `${artifact}.tree`), `${identity}\n`);
      return tree;
    } catch {
      // The worktree was removed, or rebuilt, while it was read: another may hold it.
    } finally {
      rmSync(staging, { force: true });
    }
  }
  return undefined;
}
