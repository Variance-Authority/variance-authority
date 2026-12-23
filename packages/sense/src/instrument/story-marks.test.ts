import { createRequire } from 'node:module';
import { createContext, runInContext } from 'node:vm';
import { expect, it } from 'vitest';
import { instrument } from './index.js';
import probeLog from './probe-log.cjs';
import probeSet from './probe-set.cjs';

/** The built tap, as a seam loads it. */
const storyTap = createRequire(import.meta.url)(
  '../../dist/instrument/story-tap.cjs',
) as typeof import('./story-tap.cjs');

it('keeps the note of a name that begins with a dollar, which is no end of a call', () => {
  const engine = probeLog.createEngine(false, probeSet.probeSet);
  engine.use(engine.open('case'));
  const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
  const context = createContext({ __VA__: tap.root });

  runInContext(instrument('const $ = 1; [2].forEach(function ($el) {});', 'dollar.js')!.code, context);

  const notes = tap.read().notes.map(([, , text]) => text);
  expect(notes).toContain('holds $=1');
  expect(notes).toContain('handed $el=2');
});
