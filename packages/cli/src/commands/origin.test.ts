import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { widthsOf } from '@variance-authority/playwright';
import type { ObservationRecord } from '@variance-authority/report';
import { describe, expect, it } from 'vitest';
import type { Collected, Plan } from './collector.js';
import { planList, planStorybook } from './plan.js';
import {
  collectorOf,
  configOf,
  documentFor,
  painter,
  runWith,
  storeAnswering,
  VIEWPORT,
  whiteBaselineOf,
} from './run-fixture.js';

/**
 * Where a subject comes from, on the record a run leaves.
 *
 * The plan is the last place that knows a story's title or a route's address,
 * and a reader of the report cannot recover either from the id.
 */
const DARK = '<div data-va-path="0" data-paint="dark">x</div>';

const read = (id: string, html?: string): Collected => ({ ok: true, document: documentFor(id, html) });

const planned = async (): Promise<Plan> => {
  const path = join(await mkdtemp(join(tmpdir(), 'variance-origin-')), 'index.json');
  const card = { type: 'story', id: 'shop-card--sale', name: 'Sale', title: 'Shop/Card', importPath: './src/Card.stories.tsx' };
  await writeFile(path, JSON.stringify({ v: 5, entries: { [card.id]: card } }), 'utf8');

  const stories = await planStorybook(path, VIEWPORT);
  const routes: Plan = {
    subjects: [{ subject: { id: '/', kind: 'route' }, name: 'index', address: 'https://shop.example/' }],
    notObserved: [],
    warnings: [],
  };
  return { ...stories, subjects: [...stories.subjects, ...routes.subjects, ...planList(['checkout/empty']).subjects] };
};

const EXPECTED = {
  'story:shop-card--sale': { kind: 'story', title: 'Shop/Card', name: 'Sale', file: 'src/Card.stories.tsx' },
  '/': { kind: 'route', address: 'https://shop.example/' },
  'checkout/empty': undefined,
};

const originsIn = (observations: readonly ObservationRecord[]): Record<string, unknown> =>
  Object.fromEntries(observations.map((observation) => [observation.subject, observation.origin]));

describe('the origin a run puts on each record', () => {
  it('says where a story and a route come from, and nothing for a listed id', async () => {
    const { report } = await runWith(
      configOf(),
      collectorOf(await planned(), (subject) => read(subject.subject.id)),
      storeAnswering(null),
    );

    expect(originsIn(report.observations)).toEqual(EXPECTED);
    expect(report.observations.find((each) => each.subject === 'checkout/empty')).not.toHaveProperty('origin');
  });

  it('leaves the credentials and the query out of any collector\'s address, and an unreadable one out whole', async () => {
    const at = (id: string, address: string): Plan['subjects'][number] => ({ subject: { id, kind: 'route' }, address });
    const plan: Plan = {
      subjects: [
        at('cart', 'https://ci:secret@shop.example/cart?token=1#items'),
        at('local', '/about/?token=1'),
        at('bad', 'http://[bad'),
        at('blank', 'about:blank'),
        at('local file', 'file:///home/ci/site/index.html'),
      ],
      notObserved: [],
      warnings: [],
    };
    const { report } = await runWith(configOf(), collectorOf(plan, (subject) => read(subject.subject.id)), storeAnswering(null));

    expect(originsIn(report.observations)).toEqual({
      cart: { kind: 'route', address: 'https://shop.example/cart#items' },
      local: { kind: 'route', address: '/about/' },
      bad: undefined,
      blank: undefined,
      'local file': undefined,
    });
  });

  it('says it on a subject that moved', async () => {
    const { report } = await runWith(
      configOf(),
      collectorOf(await planned(), (subject) => read(subject.subject.id, DARK)),
      storeAnswering(whiteBaselineOf(documentFor('any'))),
      { renderer: painter() },
    );

    expect(report.observations.map((each) => each.verdict)).toEqual(['changed', 'changed', 'changed']);
    expect(originsIn(report.observations)).toEqual(EXPECTED);
  });

  it('says it on a comparison that keeps no baseline', async () => {
    const { report } = await runWith(
      configOf({ retention: 'ephemeral' }),
      collectorOf(await planned(), (subject) => ({
        ok: true,
        document: documentFor(subject.subject.id, DARK),
        before: documentFor(subject.subject.id),
      })),
      storeAnswering(null),
      { renderer: painter() },
    );

    expect(originsIn(report.observations)).toEqual(EXPECTED);
  });

  it('says the same of a subject at a width, and invents no file for one that has none', async () => {
    const { report } = await runWith(
      configOf(),
      collectorOf(widthsOf(await planned(), [375], VIEWPORT), (subject) => read(subject.subject.id)),
      storeAnswering(null),
    );

    expect(originsIn(report.observations)['checkout/empty@375']).toBeUndefined();
    expect(originsIn(report.observations)['/@375']).toEqual({ kind: 'route', address: 'https://shop.example/' });
  });

  it('keeps the file of a subject named after it, at a width too', async () => {
    const file = 'templates/receipt.html';
    const plan: Plan = { subjects: [{ subject: { id: file, kind: 'fixture' }, declaredIn: file }], notObserved: [], warnings: [] };

    for (const [id, each] of [[file, plan], [`${file}@375`, widthsOf(plan, [375], VIEWPORT)]] as const) {
      const { report } = await runWith(configOf(), collectorOf(each, (subject) => read(subject.subject.id)), storeAnswering(null));
      expect(originsIn(report.observations)).toEqual({ [id]: { kind: 'fixture', file } });
    }
  });
});
