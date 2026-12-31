import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashComponents } from '@variance-authority/core/attribute';
import {
  CHROMIUM_PROFILE,
  documentDigest,
  environmentKey,
  type Raster,
  type RenderDocument,
  type RenderIdentity,
  type SemanticNode,
  type SemanticSnapshot,
  type Viewport,
} from '@variance-authority/core/format';
import { createDurableStore } from '@variance-authority/store/durable';
import { keptRaster } from '@variance-authority/store/keep';
import { observeAgainstBaseline, observeRasters } from './observe.js';
import { packSnapshot } from './packed.js';

/**
 * An element deleted from a page, or added to it, is named in the answer.
 *
 * The bands say `Profile` changed in four senses and never that its heading is
 * gone. The baseline goes through a durable store, so what is named is read
 * from the snapshot the sidecar kept.
 */

const MACHINE: RenderIdentity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@131.0.0',
  platform: 'darwin/arm64',
  deviceScaleFactor: 1,
  fonts: [],
};
const VIEWPORT: Viewport = { width: 40, height: 40, deviceScaleFactor: 1, colorScheme: 'light' };

function element(tag: string, role: string, name: string, y: number, component = 'Profile'): SemanticNode {
  return {
    path: `0/${y}`,
    tag,
    role,
    name,
    attributes: {},
    style: {},
    rect: { x: 0, y, width: 40, height: 8 },
    children: [],
    provenance: { owners: [{ name: component, propsDigest: 'v1:a' }], createdBy: component },
  };
}

const HEADING = element('h1', 'heading', 'Your profile', 0);
const button = (y: number) => element('button', 'button', 'Save', y, 'Button');
const LINK = element('a', 'link', 'Help', 30);

function snapshotOf(...children: SemanticNode[]): SemanticSnapshot {
  return {
    formatVersion: 1,
    subject: { id: 's', kind: 'fixture' },
    profile: CHROMIUM_PROFILE,
    environment: environmentKey({
      profile: 'chromium',
      engine: 'chromium',
      ruleset: 'r',
      allowlist: 'a',
      viewport: VIEWPORT,
      fonts: [],
      conditions: {},
      assets: {},
    }),
    renderHash: 'v1:r',
    structureHash: 'v1:s',
    styleHash: 'v1:t',
    root: { ...element('main', 'main', '', 0), rect: { x: 0, y: 0, width: 40, height: 40 }, children },
    styleProvenance: [],
    diagnostics: [],
  };
}

const DOCUMENT: RenderDocument = {
  documentVersion: 1,
  subject: { id: 's', kind: 'fixture' },
  html: '<main data-va-path="0"></main>',
  frame: { html: {}, body: {}, ancestors: [] },
  css: [],
  viewport: VIEWPORT,
  inherited: {},
  fonts: [],
  diagnostics: [],
};

/** 40×40 of one shade: what differs is beside the point, only that it does. */
function raster(shade: number, digest: string): Raster {
  const png = new PNG({ width: 40, height: 40 });
  png.data.fill(shade);
  const bytes = PNG.sync.write(png).toString('base64');
  return { documentDigest: digest, identity: MACHINE, width: 40, height: 40, bytes, missingFonts: [] };
}

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'va-elements-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function decided(before: SemanticSnapshot, after: SemanticSnapshot, kept: Partial<Raster>) {
  const store = createDurableStore(root);
  await store.put(
    { subject: 's' },
    await keptRaster({ ...raster(0xff, 'v1:before'), components: hashComponents(before), ...kept }),
  );
  return await observeAgainstBaseline(DOCUMENT, { subject: 's' }, {
    renderer: {
      identity: MACHINE,
      identityFor: () => MACHINE,
      render: async (document) => raster(0x80, documentDigest(document)),
      close: async () => undefined,
    },
    store,
    snapshot: after,
  });
}

/** What each moved component gained or lost, against a baseline that kept its snapshot. */
async function elementsOf(before: SemanticSnapshot, after: SemanticSnapshot) {
  const observation = await decided(before, after, { snapshot: packSnapshot(before) });
  return observation.moved?.map((entry) => [entry.component, entry.elements]);
}

describe('an element that is on one side of a comparison', () => {
  it('is named as gone under its component when it was deleted', async () => {
    expect(await elementsOf(snapshotOf(HEADING, button(10)), snapshotOf(button(0)))).toEqual([
      // Pushed up by the heading that left, and named as neither.
      ['Button', undefined],
      ['Profile', [{ presence: 'removed', kind: 'heading', label: 'Your profile' }]],
    ]);
  });

  it('is named as new under its component when it was added', async () => {
    expect(await elementsOf(snapshotOf(HEADING), snapshotOf(HEADING, LINK))).toEqual([
      ['Profile', [{ presence: 'added', kind: 'link', label: 'Help' }]],
    ]);
  });

  it('is named where neither side has a picture', async () => {
    const side = (snapshot: SemanticSnapshot): Raster => ({
      documentDigest: snapshot === before ? 'v1:before' : 'v1:after',
      identity: MACHINE,
      missingFonts: [],
      components: hashComponents(snapshot),
      snapshot: packSnapshot(snapshot),
    });
    const before = snapshotOf(HEADING);
    const after = snapshotOf();
    const observation = await observeRasters('s', side(before), side(after), { snapshot: after });

    expect(observation.signals.pixels).toBe('unobservable');
    expect(observation.moved?.[0]?.elements).toEqual([
      { presence: 'removed', kind: 'heading', label: 'Your profile' },
    ]);
  });

  it('is not guessed at when the baseline kept no snapshot', async () => {
    const observation = await decided(snapshotOf(HEADING), snapshotOf(), {});

    expect(observation.moved?.map((entry) => entry.component)).toEqual(['Profile']);
    expect(observation.moved?.[0]).not.toHaveProperty('elements');
  });
});
