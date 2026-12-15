import { describe, expect, it } from 'vitest';
import caseOwner from './case-owner.cjs';
import journals from './journal-format.cjs';

/**
 * How the scoped collector holds a throw code hands it while the file loads,
 * as the canary of `variance proves` does, and raises it at the end of each
 * case that met none of its own. Built, as a worker loads it.
 */
// Imported, not required, so the runner transforms the build and the record names the source it maps back to.
const collectors = ((await import('../../dist/test-selection/collectors.cjs')) as { default: typeof import('./collectors.cjs') }).default;

type Scope = { enter<Result>(key: string, body: () => Result): Result; hold(thrown: unknown): boolean };

const CASE_SCOPE = Symbol.for('variance-authority.test-selection.cases');
const FILE = 'file.test.js';

describe('a throw held while the file loads', () => {
  it.each([false, true])(
    'raises a throw held while the file loaded at the end of each case that met none of its own, continuations %s',
    async (continuations) => {
      const holder: Record<PropertyKey, unknown> = {};
      const collector = collectors.scoped(holder, continuations);
      const scope = holder[CASE_SCOPE] as Scope;
      const held = new Error('held');
      // Work in a describe body: the file is still loading, so the throw is held and the work goes on.
      expect(scope.hold(held)).toBe(true);
      collector.seal(FILE);
      const key = (name: string) => caseOwner.packCase(FILE, name, name);

      expect(() => scope.enter(key('reads the value'), () => {})).toThrow(held);
      await expect(scope.enter(key('awaits the value'), async () => {})).rejects.toThrow(held);
      // A case that meets the throw itself is judged by that throw alone: caught, it passes.
      expect(scope.enter(key('catches'), () => {
        try {
          if (!scope.hold(new Error('its own'))) throw new Error('its own');
        } catch {
          return 'caught';
        }
        return 'not thrown';
      })).toBe('caught');
      const frames = journals.unpackFrames(journals.packFrames(collector.finish(FILE).frames ?? []));
      const settled = frames.map((frame) => caseOwner.unpackCase(journals.decodeJournal(frame).testFile))
        .filter((unpacked) => unpacked.name !== '')
        .map((unpacked) => [unpacked.name, unpacked.stopped]);

      expect(settled).toEqual([['reads the value', true], ['awaits the value', true], ['catches', false]]);
    },
  );

  it('judges each attempt of a retried case apart: a retry that meets no throw of its own ends on the held one', () => {
    const holder: Record<PropertyKey, unknown> = {};
    const collector = collectors.scoped(holder, false);
    const scope = holder[CASE_SCOPE] as Scope;
    const held = new Error('held');
    scope.hold(held);
    collector.seal(FILE);
    const key = caseOwner.packCase(FILE, 'retried', '0');

    expect(scope.enter(key, () => scope.hold(new Error('its own')))).toBe(false);
    expect(() => scope.enter(key, () => {})).toThrow(held);
  });

  it('gives the held throw up once a throw is met where no case body runs, as in a hook that may catch it', () => {
    const holder: Record<PropertyKey, unknown> = {};
    const collector = collectors.scoped(holder, false);
    const scope = holder[CASE_SCOPE] as Scope;
    scope.hold(new Error('held'));
    collector.seal(FILE);

    // A `beforeEach` meets its own throw and catches it.
    expect(scope.hold(new Error('in a hook'))).toBe(false);
    expect(scope.enter(caseOwner.packCase(FILE, 'after the hook', '0'), () => 'passed')).toBe('passed');
  });

  it('lets a case that stops on its own error end on it, not on the held throw', async () => {
    const holder: Record<PropertyKey, unknown> = {};
    const collector = collectors.scoped(holder, false);
    const scope = holder[CASE_SCOPE] as Scope;
    scope.hold(new Error('held'));
    collector.seal(FILE);
    const key = (name: string) => caseOwner.packCase(FILE, name, name);

    expect(() => scope.enter(key('throws'), () => { throw new Error('its own'); })).toThrow('its own');
    await expect(scope.enter(key('rejects'), () => Promise.reject(new Error('its own')))).rejects.toThrow('its own');
  });

  it('holds nothing for a case once the file has loaded, and raises nothing at its end', () => {
    const holder: Record<PropertyKey, unknown> = {};
    const collector = collectors.scoped(holder, false);
    const scope = holder[CASE_SCOPE] as Scope;
    collector.seal(FILE);

    expect([scope.hold(new Error('after load')), scope.enter(caseOwner.packCase(FILE, 'passes', '0'), () => 'passed')]).toEqual([false, 'passed']);
  });
});
