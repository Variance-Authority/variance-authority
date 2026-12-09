import { PNG } from 'pngjs';
import { isolateRegions } from '@variance-authority/core/attribute';
import { CHANGE_COLOURS, changeLayout } from './change-draw.js';
import { comparePngs } from './compare.js';

/** Pages painted row by row, and a change sheet cut back into its parts, for the change sheet's tests. */

export const BLACK = [0, 0, 0, 255];
export const GREY = [0x80, 0x80, 0x80, 255];
export const RED = [255, 0, 0, 255];
export const WHITE = [255, 255, 255, 255];
/** A row of its own: no two shades are alike, so a row pairs only with its copy. */
export const shade = (y: number) => [y % 256, Math.floor(y / 256), 100, 255];

/** A white image with full-width rows painted, by row number. */
export function image(width: number, height: number, painted: Record<number, readonly number[]> = {}, base = WHITE): Buffer {
  const png = new PNG({ width, height });
  for (let index = 0; index < width * height * 4; index += 4) png.data.set(base, index);
  for (const [row, colour] of Object.entries(painted)) {
    for (let x = 0; x < width; x += 1) png.data.set(colour, (Number(row) * width + x) * 4);
  }
  return PNG.sync.write(png);
}

/** `image`, with a block painted. */
export function block(source: Buffer, left: number, top: number, size: number, colour: readonly number[]): Buffer {
  const png = PNG.sync.read(source);
  for (let y = top; y < top + size; y += 1) {
    for (let x = left; x < left + size; x += 1) png.data.set(colour, (y * png.width + x) * 4);
  }
  return PNG.sync.write(png);
}

export function regionsOf(before: Buffer, after: Buffer) {
  return isolateRegions(comparePngs(before, after).mask).regions;
}

/**
 * The sheet, cut into its parts: the two panels' columns, inside the margin,
 * and the rows from the first window's top. Each window is found by its frame,
 * down the column just left of the before panel.
 */
export function sheetOf(change: Buffer | undefined) {
  const png = PNG.sync.read(change!);
  // The margin, the gutter and the frame follow the crop's width, which is the panel's.
  const across = (panel: number) => 2 * changeLayout(panel).unit + 2 * panel + changeLayout(panel).gutter;
  let panel = 1;
  while (across(panel) < png.width) panel += 1;
  const layout = changeLayout(panel);
  const { unit, gutter, frame } = layout;
  const pixel = (x: number, y: number) => [...png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 4)].join(',');
  const framed: { top: number; bottom: number }[] = [];
  for (let y = 0; y < png.height; y += 1) {
    if (pixel(unit - frame, y) !== CHANGE_COLOURS.frame.join(',')) continue;
    const last = framed.at(-1);
    if (last !== undefined && last.bottom === y) last.bottom = y + 1;
    else framed.push({ top: y, bottom: y + 1 });
  }
  const first = framed[0]!.top + frame;
  return {
    png,
    panel,
    layout,
    /** Rows from the top of the sheet to the first window's. */
    header: first,
    /** Each window's rows, from the first window's top. */
    windows: framed.map(({ top, bottom }) => ({ top: top + frame - first, bottom: bottom - frame - first })),
    /** A pixel of the before panel, at a row from the first window's top. */
    before: (x: number, y: number) => pixel(unit + x, first + y),
    /** A pixel of the after panel. */
    after: (x: number, y: number) => pixel(unit + panel + gutter + x, first + y),
    /** A pixel of the gutter between them. */
    gutter: (x: number, y: number) => pixel(unit + panel + x, first + y),
    /** A pixel of the sheet, from its top left corner. */
    pixel,
    /** Rows from the first window's top to the last one's bottom. */
    rows: framed.at(-1)!.bottom - frame - first,
  };
}

export const colour = (rgba: readonly number[]) => rgba.join(',');

/** `pixel` under the wash a mark lays over what changed. */
export const washed = (pixel: readonly number[], side: 'before' | 'after') =>
  colour([...[0, 1, 2].map((channel) => Math.round(pixel[channel]! * 0.7 + CHANGE_COLOURS[side][channel]! * 0.3)), 255]);

/** Every pixel of one panel, as colour strings. */
export function panelPixels(sheet: ReturnType<typeof sheetOf>, side: 'before' | 'after'): string[] {
  const out: string[] = [];
  for (let y = 0; y < sheet.rows; y += 1) for (let x = 0; x < sheet.panel; x += 1) out.push(sheet[side](x, y));
  return out;
}

/** The rows of the sheet's windows from window `from` on, without the canvas between them. */
export function rowsOf(sheet: ReturnType<typeof sheetOf>, from = 0): number[] {
  return sheet.windows.slice(from).flatMap(({ top, bottom }) => Array.from({ length: bottom - top }, (_, at) => top + at));
}
