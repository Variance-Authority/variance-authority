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
  const hear = seen.heard;
  let whole = 0;
  let checking: ReturnType<typeof tracked.look> | undefined;
  let answer: string | undefined;
  let said = 'nothing';
  let asks = false;
  const look = (asked?: typeof question, told = seen.since()): void => {
    asks = asked !== undefined;
    const looked = tracked.look(asked, withRules(told), 0);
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
    const { names } = checking!;
    checking = undefined;
    const list = tracked.checked(changed && { changed, gone: [] }, names, 0);
    if (!asks) return;
    answer = list;
    said = list === undefined ? 'none' : 'list';
  };
  const take: Readonly<Record<string, () => void>> = {
    'heard-a': () => hear([files.a]),
    'heard-b': () => hear([files.b]),
    'heard-rule': () => hear([files.rule]),
    commit: () => hear(undefined),
    // The answer that git just gave is not the one the run gets.
    'found-a': () => { said = 'nothing'; look(question, [files.a]); },
    look: () => look(),
    asked: () => look(question),
    checked,
    failed: () => { changed = undefined; checked(); },
    'differs-': () => read([]),
    'differs-a': () => read([files.a]),
    'differs-b': () => read([files.b]),
    'differs-ab': () => read([files.a, files.b]),
  };
  for (const step of steps.split(' ')) {
    // The answer is the last thing in a history, but for a file found moved while git read.
    if (said !== 'nothing' && step !== 'found-a') throw new Error(`answered before ${step}`);
    take[step]!();
  }
  const listed = answer === undefined ? [] : (JSON.parse(answer) as { changed: string[] }).changed;
  return { said, list: distinct(listed.map((path) => named[path])), whole };
});
