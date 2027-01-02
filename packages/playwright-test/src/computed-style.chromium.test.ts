import { walkCaptured } from '@variance-authority/core/format';
import type { RawNode } from '@variance-authority/core/format';
import { isAllowedProperty } from '@variance-authority/core/rules';
import { ENGINE_TYPES, declaredEngines, installCommand, requireEngines } from '@variance-authority/playwright/engines';
import type { Browser } from '@playwright/test';
import { afterAll, describe, expect, it } from 'vitest';
import { acquireFrom } from './acquire.js';
import { bundlePageAgent } from './bundle.js';

// An engine lists every custom property in scope on every element, so a page
// with a token sheet would carry the whole sheet once per element. The tokens
// reach a capture through the rules that matched, and nowhere else.
const ENGINES = requireEngines(declaredEngines());

if (ENGINES.length === 0) {
  console.warn(
    `\npackages/playwright-test (computed style): skipped, this machine has no browser.\n  ${installCommand(declaredEngines())}\n`,
  );
}

const PAGE = `<!doctype html>
<style>
  :root { --brand: rgb(1, 2, 3); --gap: 4px; }
  #subject { --local: 7px; }
  .badge { color: var(--brand); padding: var(--gap); display: grid; }
  .badge::before { content: "New"; color: rgb(4, 5, 6); }
  .badge::after { content: "!"; margin-left: var(--gap); }
</style>
<main id="subject">
  <p class="badge">Plan <b>Pro</b></p>
  <svg><circle r="4" /></svg>
  <table><tbody><tr><td>1</td></tr></tbody></table>
  <p hidden>gone</p>
  <section><i>unslotted</i></section>
</main>`;

const browsers: Browser[] = [];
afterAll(async () => {
  await Promise.all(browsers.map((browser) => browser.close()));
});

function elementsOf(node: RawNode): RawNode[] {
  const found: RawNode[] = [];
  walkCaptured(node, (each) => {
    if (each.tag !== '#text') found.push(each);
  });
  return found;
}

describe.each(ENGINES)('computed style read in %s', (engine) => {
  it('carries what the engine resolved for each box, and no custom property', async () => {
    // Each engine is a browser of its own, with one page, because which names an engine lists is what is measured.
    const browser = await ENGINE_TYPES[engine].launch();
    browsers.push(browser);
    const page = await browser.newPage();
    await page.setContent(PAGE);
    await page.evaluate(await bundlePageAgent());
    await page.evaluate(() => {
      document.querySelector('section')!.attachShadow({ mode: 'open' }).innerHTML = '<em>shadow</em>';
    });

    const { capture } = await acquireFrom(page, page.locator('#subject'), {
      subject: { id: 'computed-style', kind: 'fixture' },
      engine: `${engine}@test`,
    });

    // What the engine answers when each element is asked for its own list.
    const asked = await page.evaluate(() => {
      const read = (element: Element, pseudo?: string): Record<string, string> => {
        const computed = getComputedStyle(element, pseudo);
        return Object.fromEntries(Array.from(computed, (name) => [name, computed.getPropertyValue(name)]));
      };
      const walk = (element: Element): Record<string, string>[] => {
        const boxed = element.className === 'badge';
        return [
          read(element),
          ...(boxed ? [read(element, '::before')] : []),
          ...[...element.children].flatMap(walk),
          ...(boxed ? [read(element, '::after')] : []),
          ...[...(element.shadowRoot?.children ?? [])].flatMap(walk),
        ];
      };
      return walk(document.querySelector('#subject')!);
    });
    const allowed = asked.map((style) =>
      Object.fromEntries(Object.entries(style).filter(([name]) => isAllowedProperty(name))),
    );

    const nodes = elementsOf(capture.root);
    expect(nodes.map((node) => node.tag)).toEqual(expect.arrayContaining(['::before', '::after', 'circle', 'em', 'i']));
    expect(nodes.map((node) => node.computedStyle)).toEqual(allowed);

    const badge = nodes.find((node) => node.attributes['class'] === 'badge')!;
    expect(badge.computedStyle!['color']).toBe('rgb(1, 2, 3)');
    expect(badge.matchedRules.flatMap((rule) => rule.declarations)).toContainEqual(
      expect.objectContaining({ property: 'color', value: 'var(--brand)' }),
    );
  }, 60_000);
});
