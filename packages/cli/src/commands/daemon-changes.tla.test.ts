import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/daemon-changes.cases.json' with { type: 'json' };
import { moves, tracking } from './daemon.js';
import { withRules } from './daemon-watch.js';

/** The model's names, as files: `b` is in a folder with an ignore rule of its own. */
const files = { a: 'a.ts', b: 'folder/b.ts', rule: 'folder/.gitignore' };
const named = { [files.a]: 'a', [files.b]: 'b' };

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/DaemonChanges.tla */
replays('gives a list of what changed only when git read it after the question: $steps', cases, ({ steps }) => {
  const question = { kind: 'selection', name: 'q' } as const;
  const seen = moves();
  const tracked = tracking(false);
  const hear = (paths: readonly string[] | undefined): void => {
    seen.heard(paths);
    tracked.moved(withRules(paths));
  };
  let silent: readonly string[] = [];
  let whole = 0;
  let checking: ReturnType<typeof tracked.look> | undefined;
  let answer: string | undefined;
  let said = 'nothing';
  const give = (): void => {
    answer = tracked.answered(question);
    said = answer === undefined ? 'none' : 'list';
  };
  const look = (asked?: string): void => {
    const told = seen.since();
    const looked = tracked.look(asked, withRules(told && [...told, ...silent]), 0);
    silent = [];
    if (looked.names === null) whole += 1;
    checking = looked.names === undefined ? undefined : looked;
  };
  let changed: string[] | undefined;
  const read = (differs: readonly string[]): void => {
    if (checking === undefined) throw new Error('git reads, and nobody asked it');
    const { names } = checking;
    // Git tells only of what it is asked about.
    changed = differs.filter((path) => names === null || names?.some((name) => path === name || path.startsWith(`${name}/`)));
  };
  const checked = (): void => {
    const { names, reply } = checking!;
    checking = undefined;
    tracked.checked(changed && { changed, gone: [] }, names, 0, reply);
  };
  const take: Readonly<Record<string, () => void>> = {
    'heard-a': () => hear([files.a]),
    'heard-b': () => hear([files.b]),
    'heard-rule': () => hear([files.rule]),
    commit: () => hear(undefined),
    'stat-a': () => { silent = [files.a]; tracked.moved(withRules(silent)); },
    look: () => look(),
    asked: () => look(question),
    checked,
    failed: () => { changed = undefined; checked(); },
    'differs-': () => read([]),
    'differs-a': () => read([files.a]),
    'differs-b': () => read([files.b]),
    'differs-ab': () => read([files.a, files.b]),
    indexed: give,
  };
  for (const step of steps.split(' ')) {
    // The answer is the last thing in a history.
    if (said !== 'nothing') throw new Error(`answered before ${step}`);
    take[step]!();
  }
  const listed = answer === undefined ? [] : (JSON.parse(answer) as { changed: string[] }).changed;
  return { said, list: distinct(listed.map((path) => named[path])), whole };
});
