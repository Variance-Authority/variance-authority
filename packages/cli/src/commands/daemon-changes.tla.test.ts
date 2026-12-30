import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/daemon-changes.cases.json' with { type: 'json' };
import { moves, tracking, type Look, type Looked } from './daemon.js';
import { withRules } from './daemon-watch.js';

/** The model's names, as files: `b` is in a folder with an ignore rule of its own. */
const files = { a: 'a.ts', b: 'folder/b.ts', rule: 'folder/.gitignore' };
const named = { [files.a]: 'a', [files.b]: 'b' };

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/DaemonChanges.tla */
replays('gives a list of what changed only when git read it after the question: $steps', cases, ({ steps }) => {
  const question = { kind: 'selection', name: 'q' } as const;
  const seen = moves();
  const tracked = tracking();
  const hear = seen.heard;
  let whole = 0;
  let checking: Look | undefined;
  let looked: Looked | undefined;
  let said = 'nothing';
  const start = (look: Look): void => {
    if (look.names === null) whole += 1;
    checking = look.names === undefined ? undefined : look;
  };
  const look = (asked?: typeof question): void => start(tracked.look(asked, withRules(seen.since()), false, 0));
  let changed: string[] | undefined;
  const read = (differs: readonly string[]): void => {
    if (checking === undefined) throw new Error('git reads, and nobody asked it');
    const { names } = checking;
    // Git tells only of what it is asked about.
    changed = differs.filter((path) => names === null || names?.some((name) => path === name || path.startsWith(`${name}/`)));
  };
  const checked = (found: readonly string[]): void => {
    looked = tracked.checked(checking!, { changes: changed && { changed, gone: [] }, moved: [], found: withRules(found) }, 0);
    checking = undefined;
    if (looked.lists.length > 0) said = 'list';
    if (looked.without.length > 0) said = 'none';
  };
  const take: Readonly<Record<string, (found: readonly string[]) => void>> = {
    'heard-a': () => hear([files.a]),
    'heard-b': () => hear([files.b]),
    'heard-rule': () => hear([files.rule]),
    commit: () => hear(undefined),
    // The answer that git just gave is not the one the run gets.
    'found-a': () => start(looked!.again!),
    look: () => look(),
    asked: () => look(question),
    checked: (found) => checked(found),
    failed: (found) => { changed = undefined; checked(found); },
    'differs-': () => read([]),
    'differs-a': () => read([files.a]),
    'differs-b': () => read([files.b]),
    'differs-ab': () => read([files.a, files.b]),
  };
  const all = steps.split(' ');
  for (const [at, step] of all.entries()) {
    // The answer is the last thing in a history.
    if (said !== 'nothing') throw new Error(`answered before ${step}`);
    take[step]!(all[at + 1] === 'found-a' ? [files.a] : []);
  }
  const [given] = looked?.lists ?? [];
  const listed = given === undefined ? [] : (JSON.parse(given.list) as { changed: string[] }).changed;
  return { said, list: distinct(listed.map((path) => named[path])), whole };
});
