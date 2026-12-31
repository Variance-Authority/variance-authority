import { describe, expect, it } from 'vitest';
import type { ObservationRecord } from '@variance-authority/report';
import { renderComment } from './comment.js';
import type { CliRunReport } from './run-report.js';

/** The elements a change added or removed, in the comment a reviewer reads first. */

type Moved = NonNullable<ObservationRecord['moved']>[number];

function changed(subject: string, ...moved: Moved[]): ObservationRecord {
  return {
    subject,
    verdict: 'changed',
    because: '1 region differs',
    changedPixels: 90,
    regions: [{ x: 0, y: 0, width: 9, height: 10, pixels: 90, component: 'Profile', cause: true }],
    ...(moved.length === 0 ? {} : { moved }),
  };
}

function comment(...observations: ObservationRecord[]): string {
  const report: CliRunReport = {
    runVersion: 1,
    at: '2026-08-01T10:00:00.000Z',
    identity: {
      renderer: 'playwright-chromium',
      engine: 'chromium@131',
      platform: 'linux/x64',
      deviceScaleFactor: 1,
      fonts: [],
    },
    retention: 'durable',
    observations,
    notObserved: [],
  };
  return renderComment({ project: 'p', report });
}

const entry = (component: string, label: string, kind = 'heading'): Moved => ({
  component,
  bands: ['geometry'],
  cause: true,
  elements: [{ presence: 'removed', kind, label }],
});

describe('the elements a cause added or removed', () => {
  it('names one once, however many subjects lost it', () => {
    const profile = entry('Profile', 'Your profile');
    const body = comment(changed('a', profile), changed('b', profile));

    expect(body.split('`Profile: heading "Your profile" removed`')).toHaveLength(2);
  });

  it('leads with the component the cause names, and counts the rest', () => {
    const body = comment(changed('a', entry('Button', 'Save', 'button'), entry('Profile', 'Your profile')));

    expect(body).toContain('`Profile: heading "Your profile" removed` and 1 other element');
  });

  it('leads with that component when only a later subject lost one of its own', () => {
    const body = comment(
      changed('a', entry('Button', 'Save', 'button')),
      changed('b', entry('Profile', 'Your profile')),
    );

    expect(body).toContain('`Profile: heading "Your profile" removed` and 1 other element');
  });

  it('puts each under its own cause when one subject has several, and the rest under the first', () => {
    const both = changed(
      'a',
      entry('Button', 'Save', 'button'),
      entry('Profile', 'Your profile'),
      entry('Footer', 'Contact'),
    );
    const button = { ...both.regions[0]!, component: 'Button', pixels: 20 };
    const body = comment({ ...both, regions: [...both.regions, button] });

    expect(body).toContain('`Profile: heading "Your profile" removed` and 1 other element');
    expect(body).toContain('    `Button: button "Save" removed`\n');
  });

  it('counts two whose long names differ only after the cut as two', () => {
    const long = 'word '.repeat(30);
    const body = comment(changed('a', entry('Profile', `${long}one`)), changed('b', entry('Profile', `${long}two`)));

    expect(body).toContain('…" removed` and 1 other element');
  });

  it('says nothing where no component gained or lost one', () => {
    expect(comment(changed('a', { component: 'Profile', bands: ['token'], cause: true }))).toBe(
      comment(changed('a')),
    );
  });
});
