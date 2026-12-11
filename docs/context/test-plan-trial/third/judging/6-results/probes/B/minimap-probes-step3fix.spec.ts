// STEP 3 COPY of minimap-probes.spec.ts with B07 and B22 corrected (see results.txt and open.txt). Only B07 and B22 are run from this file.
// Small tests for the B (xyflow/xyflow, React) edits listed in lists.txt.
// In a work copy of ../xyflow: copy fixtures/*.ts to examples/react/src/generic-tests/components/,
// copy this file to tests/playwright/e2e/minimap-probes.spec.ts, then run one probe with
//   cd tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/minimap-probes.spec.ts -g "^<ID> "
// Each test must pass on the unedited source and fail with its edit in.
import { test, expect, type Page } from './fixtures';

import { FRAMEWORK } from './constants';

const FLOW = `.${FRAMEWORK}-flow`;
const PANE = `.${FRAMEWORK}-flow__pane`;
const NODE = `.${FRAMEWORK}-flow__node`;
const VIEWPORT = `.${FRAMEWORK}-flow__viewport`;
const MINIMAP = `.${FRAMEWORK}-flow__minimap`;
const MINIMAP_SVG = `${MINIMAP}-svg`;
const MINIMAP_NODE = `${MINIMAP}-node`;
const MINIMAP_MASK = `${MINIMAP}-mask`;

type Rect = { x: number; y: number; width: number; height: number };

async function open(page: Page, fixture: string, waitForNodes = true) {
  await page.goto(`/tests/generic/components/${fixture}`);
  if (waitForNodes) {
    await expect(page.locator(NODE).first()).toBeVisible();
  }
  await expect(page.locator(MINIMAP_SVG)).toBeVisible();
}

async function getTransform(page: Page) {
  const style = (await page.locator(VIEWPORT).getAttribute('style')) ?? '';
  const match = /translate\(\s*(-?[\d.e+-]+)px\s*,\s*(-?[\d.e+-]+)px\s*\)\s*scale\(\s*(-?[\d.e+-]+)\s*\)/.exec(style);
  if (!match) throw new Error(`no viewport transform in "${style}"`);
  return { x: Number(match[1]), y: Number(match[2]), zoom: Number(match[3]) };
}

async function getInnerRect(page: Page): Promise<Rect> {
  const d = (await page.locator(MINIMAP_MASK).getAttribute('d')) ?? '';
  const matches = [...d.matchAll(/M\s*(-?[\d.e+-]+)\s*,\s*(-?[\d.e+-]+)\s*h\s*(-?[\d.e+-]+)\s*v\s*(-?[\d.e+-]+)/g)];
  if (matches.length < 2) throw new Error(`no inner rectangle in mask "${d}"`);
  const [, x, y, width, height] = matches[1];
  return { x: Number(x), y: Number(y), width: Number(width), height: Number(height) };
}

async function getViewBox(page: Page) {
  return (await page.locator(MINIMAP_SVG).getAttribute('viewBox'))!.split(/\s+/).map(Number);
}

async function getFlowSize(page: Page) {
  const box = (await page.locator(FLOW).first().boundingBox())!;
  return { width: box.width, height: box.height };
}

async function getViewRect(page: Page): Promise<Rect> {
  const { width, height } = await getFlowSize(page);
  const t = await getTransform(page);
  return { x: -t.x / t.zoom, y: -t.y / t.zoom, width: width / t.zoom, height: height / t.zoom };
}

// node rects in flow coordinates, read from the rendered flow nodes
async function getNodeRects(page: Page, ids: string[]): Promise<Rect[]> {
  const t = await getTransform(page);
  const flow = (await page.locator(FLOW).first().boundingBox())!;
  const rects: Rect[] = [];
  for (const id of ids) {
    const box = (await page.locator(`${NODE}[data-id="${id}"]`).boundingBox())!;
    rects.push({
      x: (box.x - flow.x - t.x) / t.zoom,
      y: (box.y - flow.y - t.y) / t.zoom,
      width: box.width / t.zoom,
      height: box.height / t.zoom,
    });
  }
  return rects;
}

function union(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const x2 = Math.max(...rects.map((r) => r.x + r.width));
  const y2 = Math.max(...rects.map((r) => r.y + r.height));
  return { x, y, width: x2 - x, height: y2 - y };
}

function expectedViewBox(bounds: Rect, elementWidth: number, elementHeight: number, offsetScale: number) {
  const viewScale = Math.max(bounds.width / elementWidth, bounds.height / elementHeight);
  const viewWidth = viewScale * elementWidth;
  const viewHeight = viewScale * elementHeight;
  const offset = offsetScale * viewScale;
  return [
    bounds.x - (viewWidth - bounds.width) / 2 - offset,
    bounds.y - (viewHeight - bounds.height) / 2 - offset,
    viewWidth + offset * 2,
    viewHeight + offset * 2,
  ];
}

async function expectExactViewBox(
  page: Page,
  { nodes, elementWidth, elementHeight, offsetScale }: { nodes: string[]; elementWidth: number; elementHeight: number; offsetScale: number }
) {
  const bounds = union([await getViewRect(page), ...(await getNodeRects(page, nodes))]);
  const expected = expectedViewBox(bounds, elementWidth, elementHeight, offsetScale);
  const actual = await getViewBox(page);
  expect(actual).toHaveLength(4);
  actual.forEach((value, i) => expect(Math.abs(value - expected[i])).toBeLessThan(2));
}

async function drag(page: Page, from: { x: number; y: number }, delta: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + delta.x, from.y + delta.y, { steps: 10 });
  await page.mouse.up();
}

async function getEmptySpot(page: Page) {
  const pane = (await page.locator(PANE).boundingBox())!;
  return { x: pane.x + 700, y: pane.y + 500 };
}

async function minimapCenter(page: Page) {
  const box = (await page.locator(MINIMAP_SVG).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function zoomPane(page: Page) {
  const spot = await getEmptySpot(page);
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await getTransform(page)).zoom).toBeGreaterThan(1);
}

async function computed(page: Page, selector: string, property: string) {
  return page.locator(selector).first().evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property);
}

async function panelVar(page: Page, name: string) {
  return page.locator(MINIMAP).evaluate((el, n) => (el as HTMLElement).style.getPropertyValue(n), name);
}

test.describe('MiniMap probes', () => {
  test('KB known break: minimap nodes sit at their flow position', async ({ page }) => {
    await open(page, 'minimap');
    await expect(page.locator(MINIMAP_NODE).first()).toHaveAttribute('x', '100');
  });

  test('B01 after a pane drag the mask rectangle is where the viewport is', async ({ page }) => {
    await open(page, 'minimap');
    await drag(page, await getEmptySpot(page), { x: 100, y: 50 });
    await expect.poll(async () => (await getTransform(page)).x).toBeGreaterThan(50);
    const view = await getViewRect(page);
    const inner = await getInnerRect(page);
    expect(view.x).toBeLessThan(0);
    expect(Math.abs(inner.x - view.x)).toBeLessThan(1);
    expect(Math.abs(inner.y - view.y)).toBeLessThan(1);
  });

  test('B02 after a pane drag the mask rectangle moves by the drag amount', async ({ page }) => {
    await open(page, 'minimap');
    await drag(page, await getEmptySpot(page), { x: 100, y: 50 });
    await expect.poll(async () => (await getTransform(page)).x).toBeGreaterThan(50);
    const view = await getViewRect(page);
    const inner = await getInnerRect(page);
    expect(Math.abs(inner.x - view.x)).toBeLessThan(1);
    expect(Math.abs(inner.y - view.y)).toBeLessThan(1);
  });

  // B01p and B02p: a pane drag alone (pan; the zoom stays 1). B01z and B02z: a wheel zoom alone.
  test('B01p after a pane drag the mask rectangle is where the viewport is', async ({ page }) => {
    await open(page, 'minimap');
    await drag(page, await getEmptySpot(page), { x: 100, y: 50 });
    await expect.poll(async () => (await getTransform(page)).x).toBeGreaterThan(50);
    expect((await getTransform(page)).zoom).toBe(1);
    const view = await getViewRect(page);
    const inner = await getInnerRect(page);
    expect(view.x).toBeLessThan(0);
    expect(Math.abs(inner.x - view.x)).toBeLessThan(1);
    expect(Math.abs(inner.y - view.y)).toBeLessThan(1);
  });

  test('B02p after a pane drag the mask rectangle moves by the drag amount', async ({ page }) => {
    await open(page, 'minimap');
    await drag(page, await getEmptySpot(page), { x: 100, y: 50 });
    await expect.poll(async () => (await getTransform(page)).x).toBeGreaterThan(50);
    expect((await getTransform(page)).zoom).toBe(1);
    const view = await getViewRect(page);
    const inner = await getInnerRect(page);
    expect(Math.abs(inner.x - view.x)).toBeLessThan(1);
    expect(Math.abs(inner.y - view.y)).toBeLessThan(1);
  });

  async function expectMaskPositionAfterZoom(page: Page) {
    await open(page, 'minimap');
    await zoomPane(page);
    const view = await getViewRect(page);
    // zooming in around a point right of and below the origin moves the viewport's flow position away from 0
    expect(view.x).toBeGreaterThan(1);
    expect(view.y).toBeGreaterThan(1);
    await expect
      .poll(async () => {
        const v = await getViewRect(page);
        const inner = await getInnerRect(page);
        return Math.max(Math.abs(inner.x - v.x), Math.abs(inner.y - v.y));
      })
      .toBeLessThan(1);
  }

  test('B01z after a wheel zoom the mask rectangle is where the viewport is', async ({ page }) => {
    await expectMaskPositionAfterZoom(page);
  });

  test('B02z after a wheel zoom the mask rectangle moves by the viewport amount', async ({ page }) => {
    await expectMaskPositionAfterZoom(page);
  });

  test('B03 zooming in shrinks the mask rectangle', async ({ page }) => {
    await open(page, 'minimap');
    const before = await getInnerRect(page);
    await zoomPane(page);
    await expect.poll(async () => (await getInnerRect(page)).width).toBeLessThan(before.width);
  });

  test('B04 after a zoom the mask rectangle has the viewport size', async ({ page }) => {
    await open(page, 'minimap');
    await zoomPane(page);
    const view = await getViewRect(page);
    const inner = await getInnerRect(page);
    expect(Math.abs(inner.width - view.width)).toBeLessThan(1);
    expect(Math.abs(inner.height - view.height)).toBeLessThan(1);
  });

  test('B05 the starting mask rectangle matches the starting viewport', async ({ page }) => {
    await open(page, 'minimap');
    const view = await getViewRect(page);
    const inner = await getInnerRect(page);
    expect(Math.abs(inner.x - view.x)).toBeLessThan(1);
    expect(Math.abs(inner.y - view.y)).toBeLessThan(1);
    expect(Math.abs(inner.width - view.width)).toBeLessThan(1);
    expect(Math.abs(inner.height - view.height)).toBeLessThan(1);
  });

  test('B06 a hidden node does not stretch the minimap bounds', async ({ page }) => {
    await open(page, 'probe-minimap-hidden-far');
    await expectExactViewBox(page, { nodes: ['a', 'b'], elementWidth: 200, elementHeight: 150, offsetScale: 5 });
  });

  test('B07 the viewBox keeps the minimap aspect ratio', async ({ page }) => {
    await open(page, 'minimap-size');
    // step 3 fix: the padding (offset) is added to width and height alike, so the padded viewBox does not keep
    // 240:180 exactly; the unpadded box does. expectExactViewBox below checks the whole computation.
    const [, , width, height] = await getViewBox(page);
    const bounds = union([await getViewRect(page), ...(await getNodeRects(page, ['a', 'b']))]);
    const viewScale = Math.max(bounds.width / 240, bounds.height / 180);
    const offset = 5 * viewScale;
    expect(Math.abs((width - 2 * offset) / (height - 2 * offset) - 240 / 180)).toBeLessThan(0.01);
    await expectExactViewBox(page, { nodes: ['a', 'b'], elementWidth: 240, elementHeight: 180, offsetScale: 5 });
  });

  test('B08 the viewBox is padded by offsetScale', async ({ page }) => {
    await open(page, 'minimap');
    await expectExactViewBox(page, { nodes: ['a', 'b'], elementWidth: 200, elementHeight: 150, offsetScale: 5 });
  });

  test('B09 the viewBox contains the nodes bounds', async ({ page }) => {
    await open(page, 'minimap-size');
    const [x, y, width, height] = await getViewBox(page);
    for (const node of await getNodeRects(page, ['a', 'b'])) {
      expect(node.x).toBeGreaterThanOrEqual(x);
      expect(node.y).toBeGreaterThanOrEqual(y);
      expect(node.x + node.width).toBeLessThanOrEqual(x + width);
      expect(node.y + node.height).toBeLessThanOrEqual(y + height);
    }
  });

  test('B10 the viewBox has the computed values', async ({ page }) => {
    await open(page, 'minimap-size');
    await expectExactViewBox(page, { nodes: ['a', 'b'], elementWidth: 240, elementHeight: 180, offsetScale: 5 });
  });

  test('B11 with every node hidden the bounds are the viewport', async ({ page }) => {
    await open(page, 'probe-minimap-allhidden', false);
    await expectExactViewBox(page, { nodes: [], elementWidth: 200, elementHeight: 150, offsetScale: 5 });
  });

  test('B12 with no size the minimap is 200x150', async ({ page }) => {
    await open(page, 'minimap');
    await expect(page.locator(MINIMAP_SVG)).toHaveAttribute('width', '200');
    await expect(page.locator(MINIMAP_SVG)).toHaveAttribute('height', '150');
  });

  test('B13 a style size that is not in pixels gives 200x150', async ({ page }) => {
    await open(page, 'probe-minimap-pct');
    await expect(page.locator(MINIMAP_SVG)).toHaveAttribute('width', '200');
    await expect(page.locator(MINIMAP_SVG)).toHaveAttribute('height', '150');
  });

  test('B14 the width and height props beat the style size', async ({ page }) => {
    await open(page, 'probe-minimap-prop-and-style');
    await expect(page.locator(MINIMAP_SVG)).toHaveAttribute('width', '240');
    await expect(page.locator(MINIMAP_SVG)).toHaveAttribute('height', '180');
  });

  test('B15 a numeric style size is used', async ({ page }) => {
    await open(page, 'probe-minimap-numeric-style');
    await expect(page.locator(MINIMAP_SVG)).toHaveAttribute('width', '240');
    await expect(page.locator(MINIMAP_SVG)).toHaveAttribute('height', '180');
  });

  test('B16 pannable: dragging on the minimap moves the viewport', async ({ page }) => {
    await open(page, 'probe-minimap-interactive');
    const before = await getTransform(page);
    await drag(page, await minimapCenter(page), { x: 20, y: 0 });
    await expect.poll(async () => (await getTransform(page)).x).not.toBe(before.x);
  });

  test('B17 zoomable: scrolling on the minimap zooms', async ({ page }) => {
    await open(page, 'probe-minimap-interactive');
    const center = await minimapCenter(page);
    await page.mouse.move(center.x, center.y);
    await page.mouse.wheel(0, -100);
    await expect.poll(async () => (await getTransform(page)).zoom).toBeGreaterThan(1);
  });

  test('B18 inversePan flips the pan direction', async ({ page }) => {
    await open(page, 'probe-minimap-inverse');
    const before = await getTransform(page);
    await drag(page, await minimapCenter(page), { x: 20, y: 0 });
    await expect.poll(async () => (await getTransform(page)).x).toBeGreaterThan(before.x);
  });

  test('B19 zoomStep scales the minimap zoom', async ({ page }) => {
    await open(page, 'probe-minimap-zoomstep');
    const center = await minimapCenter(page);
    await page.mouse.move(center.x, center.y);
    await page.mouse.wheel(0, -100);
    await expect.poll(async () => (await getTransform(page)).zoom).toBeGreaterThan(1.5);
  });

  test('B20 by default dragging on the minimap does not move the viewport', async ({ page }) => {
    await open(page, 'minimap');
    const before = await getTransform(page);
    await drag(page, await minimapCenter(page), { x: 20, y: 0 });
    await page.waitForTimeout(300);
    expect(await getTransform(page)).toEqual(before);
  });

  test('B21 by default scrolling on the minimap does not zoom', async ({ page }) => {
    await open(page, 'minimap');
    const before = await getTransform(page);
    const center = await minimapCenter(page);
    await page.mouse.move(center.x, center.y);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(300);
    expect(await getTransform(page)).toEqual(before);
  });

  test('B22 onClick gets the clicked point in flow coordinates', async ({ page }) => {
    await open(page, 'probe-minimap-click');
    const svg = (await page.locator(MINIMAP_SVG).boundingBox())!;
    const [vx, vy, vw, vh] = await getViewBox(page);
    // the svg keeps the viewBox aspect ratio (xMidYMid meet); the viewBox already has the element's ratio
    const point = { x: 10, y: 10 };
    await page.mouse.click(svg.x + point.x, svg.y + point.y);
    const clicked = await page.evaluate(() => (window as any).__probeClick);
    expect(clicked).toBeTruthy();
    // step 3 fix: the svg letterboxes the viewBox (xMidYMid meet), so map the client point through the svg's own
    // screen transform instead of a plain width/height scale.
    const expected = await page.evaluate(({ cx, cy, sel }) => {
      const el = document.querySelector(sel) as SVGSVGElement;
      const p = el.createSVGPoint();
      p.x = cx;
      p.y = cy;
      const q = p.matrixTransform(el.getScreenCTM()!.inverse());
      return { x: q.x, y: q.y };
    }, { cx: svg.x + point.x, cy: svg.y + point.y, sel: MINIMAP_SVG });
    expect(Math.abs(clicked.x - expected.x)).toBeLessThan(1);
    expect(Math.abs(clicked.y - expected.y)).toBeLessThan(1);
    void vx; void vy; void vw; void vh;
  });

  test("B23 onNodeClick gets the clicked node", async ({ page }) => {
    await open(page, 'probe-minimap-click');
    await page.locator(MINIMAP_NODE).first().click();
    expect(await page.evaluate(() => (window as any).__probeNodeClick)).toBe('a');
  });

  test('B24 a node with zero size is not drawn', async ({ page }) => {
    await open(page, 'probe-minimap-zero');
    await expect(page.locator(MINIMAP_NODE)).toHaveCount(2);
  });

  test('B25 nodeColor colours the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    expect(await computed(page, MINIMAP_NODE, 'fill')).toBe('rgb(255, 0, 0)');
  });

  test('B26 nodeColor given as a string colours the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    expect(await computed(page, MINIMAP_NODE, 'fill')).toBe('rgb(255, 0, 0)');
  });

  test('B27 nodeColor given as a function colours the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-fn');
    expect(await computed(page, MINIMAP_NODE, 'fill')).toBe('rgb(255, 0, 0)');
  });

  test('B28 nodeStrokeColor strokes the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    expect(await computed(page, MINIMAP_NODE, 'stroke')).toBe('rgb(0, 255, 0)');
  });

  test('B29 nodeStrokeColor given as a string strokes the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    expect(await computed(page, MINIMAP_NODE, 'stroke')).toBe('rgb(0, 255, 0)');
  });

  test('B30 nodeStrokeColor given as a function strokes the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-fn');
    expect(await computed(page, MINIMAP_NODE, 'stroke')).toBe('rgb(0, 255, 0)');
  });

  test('B31 nodeClassName is set on the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    await expect(page.locator(MINIMAP_NODE).first()).toHaveClass(/probe-node-class/);
  });

  test('B32 nodeClassName given as a string is set on the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    await expect(page.locator(MINIMAP_NODE).first()).toHaveClass(/probe-node-class/);
  });

  test('B33 nodeClassName given as a function is set on the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-fn');
    await expect(page.locator(MINIMAP_NODE).first()).toHaveClass(/probe-fn-a/);
  });

  test('B34 nodeBorderRadius rounds the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    await expect(page.locator(MINIMAP_NODE).first()).toHaveAttribute('rx', '2');
  });

  test('B35 bgColor sets the minimap background variable', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    expect((await panelVar(page, '--xy-minimap-background-color-props')).trim()).toBe('#111111');
  });

  test('B36 maskColor sets the mask colour variable', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    expect((await panelVar(page, '--xy-minimap-mask-background-color-props')).trim()).toBe('#222222');
  });

  test('B37 maskStrokeColor sets the mask stroke colour variable', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    expect((await panelVar(page, '--xy-minimap-mask-stroke-color-props')).trim()).toBe('#333333');
  });

  test('B38 maskStrokeWidth sets the mask stroke width variable', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    expect((await panelVar(page, '--xy-minimap-mask-stroke-width-props')).trim()).not.toBe('');
  });

  test('B39 maskStrokeWidth is scaled by the view scale', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    const [, , vw] = await getViewBox(page);
    const viewScale = vw / (200 + 2 * 5); // viewBox width = viewScale * (elementWidth + 2 * offsetScale)
    const value = Number((await panelVar(page, '--xy-minimap-mask-stroke-width-props')).trim());
    expect(Math.abs(value - 2 * viewScale)).toBeLessThan(0.01 * viewScale + 0.01);
    expect(value).not.toBe(2);
  });

  test('B40 position places the minimap panel', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    await expect(page.locator(MINIMAP)).toHaveClass(/\btop\b/);
    await expect(page.locator(MINIMAP)).toHaveClass(/\bleft\b/);
  });

  test('B41 className is set on the minimap panel', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    await expect(page.locator(MINIMAP)).toHaveClass(/probe-minimap-class/);
  });

  test('B42 a custom nodeComponent draws the minimap nodes', async ({ page }) => {
    await open(page, 'probe-minimap-component');
    await expect(page.locator(`${MINIMAP_SVG} .probe-custom-node`)).toHaveCount(2);
  });

  test('B43 ariaLabel sets the minimap title', async ({ page }) => {
    await open(page, 'probe-minimap-props');
    await expect(page.locator(`${MINIMAP_SVG} title`)).toHaveText('Probe minimap label');
  });

  test('B44 offsetScale sets the viewBox padding', async ({ page }) => {
    await open(page, 'probe-minimap-offset');
    await expectExactViewBox(page, { nodes: ['a', 'b'], elementWidth: 200, elementHeight: 150, offsetScale: 20 });
  });
});
