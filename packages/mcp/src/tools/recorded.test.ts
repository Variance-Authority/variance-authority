import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packSnapshot } from '@variance-authority/observe';
import { CHROMIUM_PROFILE, environmentKey, type SemanticNode, type SemanticSnapshot } from '@variance-authority/core/format';
import type { RunReport } from '@variance-authority/report';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recordedFor } from './recorded.js';
import { observabilityToolByName, toolByName } from '../tools.js';

// What the two records of a changed screen hold, paired element by element and
// printed as they were kept. The rows say nothing about why.

const SUBJECT = 'story:checkout';
const tool = toolByName('variance_describe')!;

function node(path: string, tag: string, rest: Partial<SemanticNode> = {}): SemanticNode {
  return { path, tag, attributes: {}, style: {}, children: [], ...rest };
}

const button = (path: string, style: Record<string, string>): SemanticNode =>
  node(path, 'button', {
    role: 'button',
    name: 'Pay',
    text: 'Pay',
    attributes: { type: 'submit' },
    style,
    provenance: { createdBy: 'PayForm', owners: [{ name: 'PayButton', propsDigest: 'p1' }, { name: 'Checkout', propsDigest: 'c1' }] },
  });

function snapshotOf(children: SemanticNode[], selector: string, at: string): SemanticSnapshot {
  return {
    formatVersion: 1,
    subject: { id: SUBJECT, kind: 'story' },
    profile: CHROMIUM_PROFILE,
    environment: environmentKey({
      profile: 'chromium',
      engine: 'chromium@131.0.0',
      ruleset: 'r1',
      allowlist: 'a1',
      viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
      fonts: [],
      conditions: {},
      assets: {},
    }),
    renderHash: `render-${selector}`,
    structureHash: 'structure',
    styleHash: 'style',
    root: node('0', 'main', { children }),
    styleProvenance: [
      { path: at, property: 'padding-top', sheet: 'pay.css', selector },
      { path: at, property: 'background-color', sheet: 'pay.css', selector },
      { path: '0/9', property: 'color', sheet: 'lost.css', selector: '.gone' },
    ],
    ignoreSites: [{ path: at, rule: 'clock' }],
    diagnostics: [],
  };
}

const BEFORE = snapshotOf([button('0/0', { 'padding-top': '8px', 'background-color': '#0055cc', color: '#ffffff' })], '.pay', '0/0');
const AFTER = snapshotOf(
  [
    node('0/0', 'p', { text: 'New terms' }),
    button('0/1', { 'padding-top': '12px', 'background-color': '#00aa55', color: '#ffffff' }),
  ],
  '.pay--wide',
  '0/1',
);

function reportWith(images: Record<string, string> | undefined, regions: readonly unknown[] = [], verdict = 'changed'): RunReport {
  return {
    runVersion: 1,
    at: '2026-08-06T10:00:00.000Z',
    identity: { renderer: 'playwright-chromium', engine: 'chromium@131.0.0', platform: 'darwin/arm64', deviceScaleFactor: 1, fonts: [] },
    retention: 'durable',
    observations: [{ subject: SUBJECT, verdict, because: 'pixels differ', regions, ...(images === undefined ? {} : { images }) }],
    notObserved: [],
  } as unknown as RunReport;
}

const IMAGES = { beforeRecord: 'a.before.json', record: 'a.after.json' };

let directory = '';

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'variance-recorded-'));
  await writeFile(join(directory, IMAGES.beforeRecord), JSON.stringify({ snapshot: packSnapshot(BEFORE) }));
  await writeFile(join(directory, IMAGES.record), JSON.stringify({ snapshot: packSnapshot(AFTER) }));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function ask(input: Record<string, unknown> = {}, report = reportWith(IMAGES)): Promise<string> {
  const asked = { subject: SUBJECT, ...input };
  const records = await recordedFor(tool, report, asked, directory);
  return tool.run(report, asked, { shell: 'variance ask', ...(records === undefined ? {} : { records }) });
}

describe('the recorded rows of one element', () => {
  it('pairs the button over a sibling inserted before it, with both values and the rule recorded for each', async () => {
    const rows = (await ask({ element: 'PayButton' })).split('\n\n').at(-1)!;
    expect(rows).toContain('element: before 0/0, after 0/1');
    expect(rows).toContain('style.padding-top: before "8px", after "12px"');
    expect(rows).toContain('style.background-color: before "#0055cc", after "#00aa55"');
    expect(rows).toContain(
      'styleProvenance.padding-top: before {"sheet":"pay.css","selector":".pay"}, after {"sheet":"pay.css","selector":".pay--wide"}',
    );
    expect(rows).toContain('styleProvenance.background-color: before {"sheet":"pay.css","selector":".pay"}');
    expect(rows).toContain('style.color: "#ffffff"');
    expect(rows.match(/element: /g)).toHaveLength(1);
  });

  it.each(['PayForm', 'button', 'Pay', 'submit', '0/0', '0/1'])('finds it by `%s`, as either side recorded it', async (element) => {
    expect(await ask({ element })).toContain('element: before 0/0, after 0/1');
  });

  it('answers the same behind the connection that combines every domain', async () => {
    const lifted = observabilityToolByName('variance_describe')!;
    const input = { subject: SUBJECT, element: 'PayButton' };
    const combined = { report: reportWith(IMAGES) };
    const records = (await recordedFor(lifted, combined, input, directory))!;
    expect(lifted.run(combined, input, { shell: 'variance ask', records })).toBe(await ask({ element: 'PayButton' }));
    expect(await recordedFor(lifted, {}, input, directory)).toBeUndefined();
  });

  it('says so when neither side recorded such an element', async () => {
    const answer = await ask({ element: 'Nothing' });
    expect(answer).toContain('No recorded element matches `Nothing`');
    expect(answer).not.toContain('element: ');
  });

  it('prints an element only one side recorded as that side’s alone', async () => {
    const answer = await ask({ element: 'p' });
    expect(answer).toContain('element: before none, after 0/0');
    expect(answer).toContain('text: after "New terms"');
  });
});

describe('an element this run no longer has', () => {
  it('is a row after this run’s own, with the baseline’s values alone', async () => {
    await writeFile(join(directory, IMAGES.record), JSON.stringify({ snapshot: packSnapshot(snapshotOf([], '.pay', '0')) }));
    const answer = await ask({ element: 'PayButton' });
    expect(answer).toContain('element: before 0/0, after none');
    expect(answer).toContain('style.padding-top: before "8px"');
  });
});

it('refuses an empty element rather than answering that nothing matches', async () => {
  await expect(ask({ element: '' })).rejects.toThrow('must be a non-empty string');
});

describe('a question that names no element', () => {
  it('counts both sides, and says how to narrow and how to read every row', async () => {
    const answer = await ask();
    expect(answer).toContain('2 elements before; 3 elements after');
    expect(answer).toContain('--element');
    expect(answer).toContain('--limit 10');
    expect(answer).not.toContain('element: ');
  });

  it('is counted under a region list as well', async () => {
    const answer = await ask({}, reportWith(IMAGES, [{ x: 0, y: 0, width: 1, height: 1, pixels: 1, cause: true }]));
    expect(answer).toContain('2 elements before; 3 elements after');
  });

  it('reaches every field either snapshot holds', async () => {
    const answer = await ask({ limit: 4 });
    expect(answer.match(/element: /g)).toHaveLength(3);
    for (const text of ['renderHash: before "render-.pay", after "render-.pay--wide"', 'diagnostics: []', 'formatVersion: 1', 'subject.id: ', 'lost.css', 'ignoreSites: {"rule":"clock"}', 'provenance.owners: [{"name":"PayButton"']) {
      expect(answer).toContain(text);
    }
  });

  it('pages, and names the next page as a command', async () => {
    const answer = await ask({ limit: 1, offset: 1 });
    expect(answer).toContain('Rows 2–2 of 4.');
    expect(answer).toContain('--offset 2');
  });
});

describe('a side whose record is missing or unreadable', () => {
  const unread = (path: string): string => `not recorded: \`${path}\` is missing or holds no snapshot this version reads`;

  it('is reported as not recorded with the file to look at, and the other side still answers', async () => {
    await writeFile(join(directory, IMAGES.beforeRecord), '{"snapshot":"v0:older"}');
    expect(await ask()).toContain(`before ${unread('a.before.json')}; 3 elements after`);
    const named = await ask({ element: 'PayButton' });
    expect(named).toContain('element: before not recorded, after 0/1');
    expect(named).toContain('style.padding-top: after "12px"');
  });

  it('is reported the same way when its file is gone', async () => {
    await rm(join(directory, IMAGES.record));
    expect(await ask()).toContain(`2 elements before; after ${unread('a.after.json')}`);
  });

  it('says the run left none where the report names none', async () => {
    expect(await ask({ element: 'PayButton' }, reportWith(undefined))).toContain(
      'before not recorded: the report names no record; after not recorded: the report names no record',
    );
  });
});

describe.each(['new', 'unchanged', 'ignored'])('a subject that is `%s`', (verdict) => {
  const report = reportWith({ record: IMAGES.record }, [], verdict);

  it('says nothing of records', async () => {
    expect(await ask({}, report)).not.toContain('RECORDED');
  });

  it('refuses an element, and says which subjects have both records', async () => {
    await expect(ask({ element: 'button' }, report)).rejects.toThrow(`\`${SUBJECT}\` is \`${verdict}\``);
  });
});

it('refuses an element where the host read no records, and is unchanged when none is named', () => {
  const report = reportWith(IMAGES);
  expect(() => tool.run(report, { subject: SUBJECT, element: 'p' })).toThrow(/records/);
  expect(tool.run(report, { subject: SUBJECT })).not.toContain('recorded');
});
