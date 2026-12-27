/**
 * What tells the daemon that a file moved: the Watchman that already watches the
 * checkout, and otherwise the operating system through `fs.watch`. No server is
 * started and no watch is added.
 */

// compass: variance-authority.reach.source-index

import { lstatSync, readdirSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { daemonPlaces, watchmanMoved } from '@variance-authority/sense/source-index';
import { questionsAt } from './daemon-files.js';

/** Past this many paths in a second, the system may be dropping events. */
const FLOOD = 1_000;
/** The file the daemon writes to learn whether it still hears. */
const EAR = 'ear';

/** Paths that moved, from the watched root, or undefined when the watcher cannot say which. */
export type Moved = (paths: readonly string[] | undefined) => void;

export interface Heard {
  readonly moved: Moved;
  /** Somebody asked, and every change made before the question has been told. Once for each question. */
  readonly asked: (question: string) => void;
}

export interface Watcher {
  readonly by: Source['by'];
  /** Called every second: finds what was missed. `again` when the folder of questions was made anew. */
  beat(again: boolean): void;
  close(): void;
}

/** What tells of the moves themselves. */
interface Source {
  readonly by: 'watchman' | 'fs.watch';
  /** Resolves once every change made before the call has been told. */
  settled(): Promise<void>;
  /** Called every second, to ask one that does not tell by itself. */
  beat(): void;
  close(): void;
}

/** Hear the checkout at `root`, and the questions beside `index`. */
export async function watchTree(root: string, index: string, heard: Heard, say: (line: string) => void): Promise<Watcher> {
  const folder = daemonPlaces(index).questions;
  const beside = `${relative(root, folder).split(sep).join('/')}/`;
  // VARIANCE_AUTHORITY_CACHE may keep the index elsewhere, where the watch of the checkout does not reach.
  const outside = beside.startsWith('../') || isAbsolute(beside);
  let source: Source | undefined;
  let ready = false;
  // `fs.watch` on macOS drops events after a flood and never says so: a file
  // written after 20,000 deletions was not heard for 15 s. So a flood leaves the
  // checkout dirty until the daemon hears a file it wrote itself.
  let burst = 0;
  let deaf = false;
  const known = new Set<string>();
  let unheard = new Set<string>();

  const hear = (question: string): void => {
    // One that comes before the watcher is ready is found among the questions once it is.
    if (!ready || known.has(question)) return;
    known.add(question);
    void (source?.settled() ?? Promise.resolve()).then(() => {
      // Two watches of the system tell nothing of each other's order, so the edits before the question are looked for.
      if (deaf || source === undefined || (outside && source.by === 'fs.watch')) heard.moved(undefined);
      heard.asked(question);
    });
  };
  const tell: Moved = (paths) => {
    burst += paths?.length ?? 1;
    if (burst > FLOOD && !outside && source?.by === 'fs.watch') deaf = true;
    if (paths === undefined) return heard.moved(undefined);
    const moved: string[] = [];
    for (const path of paths) {
      if (!path.startsWith(beside)) moved.push(path);
      else if (path.endsWith('.ask')) hear(path.slice(beside.length));
      else if (deaf && path === beside + EAR) { deaf = false; heard.moved(undefined); }
    }
    if (moved.length > 0) heard.moved(moved);
  };
  // The next beat watches again. Until it can, the checkout counts as changed.
  const broken = (): void => { source?.close(); source = undefined; heard.moved(undefined); };

  // Watchman may be told to ignore the cache, so its questions are heard here and `settled` puts the edits first.
  let asked: FSWatcher | undefined;
  const hearAsked = (): void => {
    asked?.close();
    asked = outside || source?.by === 'watchman' ? watch(folder, (_, name) => { if (name?.endsWith('.ask') === true) hear(name); }) : undefined;
    // A question this misses is found by the beat.
    asked?.on('error', () => undefined);
  };
  source = await watchman(root, index, tell, () => {
    say('Watchman is gone; the operating system says what moved from here on');
    broken();
    hearAsked();
  }) ?? watchFiles(root, tell, broken);
  hearAsked();
  ready = true;
  for (const question of questionsAt(index)) hear(question);

  return {
    by: source.by,
    beat: (again) => {
      burst = 0;
      if (source === undefined) {
        try { source = watchFiles(root, tell, broken); } catch { /* The next beat tries again. */ }
        heard.moved(undefined);
      }
      source?.beat();
      if (again) { hearAsked(); heard.moved(undefined); }
      const now = new Set(questionsAt(index));
      for (const question of known) if (!now.has(question)) known.delete(question);
      // A question that was there a second ago and was never heard: events were lost, and edits with them.
      for (const question of now) if (unheard.has(question) && !known.has(question)) { heard.moved(undefined); hear(question); }
      unheard = now;
      if (deaf) { writeFileSync(join(folder, EAR), ''); heard.moved(undefined); }
    },
    close: () => { source?.close(); asked?.close(); },
  };
}

function watchFiles(root: string, moved: Moved, broken: () => void): Source {
  // A question's file arrives in order with the edits: through the one watch, or the one inotify queue all of Node's share.
  const source = { by: 'fs.watch', settled: async () => undefined, beat: () => undefined } as const;
  if (process.platform === 'linux') return { ...source, close: watchFolders(root, moved, broken) };
  const watcher = watch(root, { recursive: true }, (_, name) => moved(name === null ? undefined : [name.split(sep).join('/')]));
  watcher.on('error', broken);
  return { ...source, close: () => watcher.close() };
}

interface Folder {
  readonly watcher: FSWatcher;
  readonly beneath: Map<string, Folder>;
}

/**
 * One watch for each folder, because Linux has no other. Node's own `recursive` there goes deaf to a folder
 * replaced by another of its name.
 */
function watchFolders(root: string, moved: Moved, broken: () => void): () => void {
  const drop = (folder: Folder | undefined): void => {
    if (folder === undefined) return;
    folder.watcher.close();
    for (const below of folder.beneath.values()) drop(below);
  };
  /** Undefined when it is no folder by now. Watched before it is listed, so what is made in it meanwhile is heard or listed. */
  const add = (path: string): Folder | undefined => {
    const beneath = new Map<string, Folder>();
    let watcher: FSWatcher | undefined;
    const replace = (name: string): void => {
      drop(beneath.get(name));
      beneath.delete(name);
      // Git's own folder is compared by its files.
      const below = name === '.git' ? undefined : add(path + name + '/');
      if (below !== undefined) beneath.set(name, below);
    };
    try {
      watcher = watch(join(root, path), (event, name) => {
        if (name === null) return moved(undefined);
        try {
          if (event === 'rename') {
            if (lstatSync(join(root, path, name), { throwIfNoEntry: false })?.isDirectory() === true) replace(name);
            else { drop(beneath.get(name)); beneath.delete(name); }
          }
          moved([path + name]);
        } catch { broken(); }
      });
      watcher.on('error', broken);
      // bound: the entries of one folder, dropped once its folders are watched.
      for (const entry of readdirSync(join(root, path), { withFileTypes: true })) if (entry.isDirectory()) replace(entry.name);
      return { watcher, beneath };
    } catch (error) {
      watcher?.close();
      for (const below of beneath.values()) drop(below);
      // Gone since it was listed; its parent tells of it. Any other, such as the system's limit of watches, is a checkout not heard.
      if (path !== '' && ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return undefined;
      throw error;
    }
  };
  const all = add('');
  return () => drop(all);
}

/** Undefined when no server runs here, or none of its watches holds all of `root`. */
async function watchman(root: string, index: string, moved: Moved, lost: () => void): Promise<Source | undefined> {
  let clock = (await watchmanMoved(root, index, undefined, false))?.clock;
  if (clock === undefined) return undefined;
  let closed = false;
  let pending = 0;
  // One at a time, because each asks from the clock the one before it was given.
  let polls = Promise.resolve();
  const poll = (synced: boolean): Promise<void> => {
    pending += 1;
    polls = polls.then(async () => {
      const told = closed ? undefined : await watchmanMoved(root, index, clock, synced);
      pending -= 1;
      if (closed) return;
      if (told === undefined) {
        closed = true;
        return lost();
      }
      clock = told.clock;
      if (told.files?.length !== 0) moved(told.files);
    });
    return polls;
  };
  return {
    by: 'watchman',
    settled: () => poll(true),
    beat: () => { if (pending === 0) void poll(false); },
    close: () => { closed = true; },
  };
}
