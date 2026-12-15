import { describe, expect, it } from 'vitest';
import { directoriesOf, movedDirectories } from './witness.js';

describe('naming a directory by what it holds', () => {
  it('names every directory on the way down, root included', () => {
    const directories = directoriesOf(['package.json', 'src/panel/Panel.tsx']);

    expect([...directories.keys()].sort()).toEqual(['', '\0package', '\0src', 'src', 'src\0panel', 'src/panel', 'src/panel\0panel']);
  });

  it('moves only the directory a path appeared in', () => {
    const before = directoriesOf(['src/a.ts', 'docs/b.md']);
    const after = directoriesOf(['src/a.ts', 'src/c.ts', 'docs/b.md']);

    // One file added moves its directory and its own stem there: a record
    // that asked `src` for `a` keeps its edges, and only one asking for `c` or
    // reading `src` whole does not.
    expect([...movedDirectories(before, after)].sort()).toEqual(['src', 'src\0c']);
  });

  it('moves the parent as well when a directory itself appears', () => {
    const before = directoriesOf(['src/a.ts']);
    const after = directoriesOf(['src/a.ts', 'src/panel/b.ts']);

    expect([...movedDirectories(before, after)].sort()).toEqual(['src', 'src\0panel', 'src/panel', 'src/panel\0b']);
  });

  it('moves a directory that went away', () => {
    const before = directoriesOf(['src/panel/b.ts', 'src/a.ts']);
    const after = directoriesOf(['src/a.ts']);

    expect([...movedDirectories(before, after)].sort()).toEqual(['src', 'src\0panel', 'src/panel', 'src/panel\0b']);
  });

  it('moves a stem for every name it shares, in any case', () => {
    const before = directoriesOf(['src/Button.tsx', 'src/card.ts']);
    const after = directoriesOf(['src/Button.tsx', 'src/button.module.css', 'src/card.ts']);

    expect([...movedDirectories(before, after)].sort()).toEqual(['src', 'src\0button']);
  });

  it('holds still when a file is edited, because it names no contents', () => {
    expect([...movedDirectories(
      directoriesOf(['src/a.ts', 'src/b.ts']),
      directoriesOf(['src/b.ts', 'src/a.ts']),
    )]).toEqual([]);
  });
});
