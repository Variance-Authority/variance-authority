import { codeUnitOrder } from '@variance-authority/core/segment';
import type { TestDistance } from '@variance-authority/sense/narrowing';
import { recutSelection } from '@variance-authority/sense/suites';
import { OperatorError } from '../exit.js';
import type { Leg } from './select-leg.js';
import type { SelectInput } from './select-reading.fixture.js';
import type { TestSelection } from './select.js';

/** Encode a supplied reading in the same form that a shard hands to the native cutter. */
export function inLeg(selection: TestSelection, input: SelectInput, leg: Leg | undefined): TestSelection {
  if (leg === undefined) return selection;
  if (input.given === true) throw new OperatorError('a journey file records no imports to count');
  const ground = input.ground.kind === 'read' ? input.ground : undefined;
  const held = {
    whole: ground?.narrowing.whole ?? [],
    mainline: ground?.mainline?.tests ?? [],
    added: ground?.mainline?.added ?? [],
    placed: [] as string[],
    unrunAtHead: ground?.unrunAtHead ?? [],
    legNotes: 1,
    staleIndex: ground?.stale,
  };
  let distances: TestDistance[] | undefined;
  if (ground !== undefined && ground.stale === undefined && selection.widened === undefined && selection.fell === undefined) {
    const entered = new Set(ground.narrowing.entered);
    const measured = new Map(ground.distances?.map((row) => [row.test, row]));
    distances = [...entered].map((test) => measured.get(test) ?? { test, bearing: 'unexplained' });
    for (const test of ground.narrowing.incomplete ?? []) {
      const row = measured.get(test);
      if (entered.has(test) || row?.hops === undefined) continue;
      distances.push(row);
      held.placed.push(test);
    }
    distances.sort((left, right) => codeUnitOrder(left.test, right.test));
  }
  const answer = recutSelection(JSON.stringify({
    ...selection, leg: { from: 0 }, left: [], notes: ['', ...selection.notes], held, distances,
  }), {
    atDistance: `${leg.from}-${leg.to === Number.MAX_SAFE_INTEGER ? '' : leg.to}`,
    environment: leg.by === 'environment',
    partition: leg.partition === true,
  });
  if (answer === undefined) throw new Error('the supplied reading could not be cut');
  const { held: _, ...cut } = JSON.parse(answer) as TestSelection & { readonly held: typeof held };
  return cut;
}
