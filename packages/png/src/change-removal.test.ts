import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { changeImages } from './change.js';
import { CHANGE_COLOURS } from './change-draw.js';
import { BLACK, GREY, RED, WHITE, colour, image, panelPixels, regionsOf, shade, sheetOf, washed } from './change.fixture.js';

/**
 * Rows only one side has, in the change sheet: a removal stands opposite
 * filler, and a band the after page rewrote stands old beside new, so a section
 * redesigned at another height never reads as deleted.
 */

describe('the picture of a removal', () => {
  it('shows the removed rows on the before panel, outlined, opposite nothing', () => {
    // Every row its own shade, and three black rows taken out at row 10.
    const after = image(40, 30, Object.fromEntries(Array.from({ length: 30 }, (_, y) => [y, shade(y)])));
    const before = image(
      40,
      33,
      Object.fromEntries(Array.from({ length: 33 }, (_, y) => [y, y < 10 ? shade(y) : y < 13 ? BLACK : shade(y - 3)])),
    );

    const sheet = sheetOf(changeImages(PNG.sync.read(before), PNG.sync.read(after), regionsOf(before, after)).change);

    // The after rows and the removed ones: 33 rows, the removed three level with nothing.
    expect(sheet.rows).toBe(33);
    expect([10, 11, 12].map((y) => sheet.before(20, y))).toEqual(Array(3).fill(washed(BLACK, 'before')));
    expect(CHANGE_COLOURS.filler.map(colour)).toContain(sheet.after(20, 11));
    expect(sheet.before(20, 20)).toBe(colour(shade(17)));
    expect(sheet.after(20, 20)).toBe(colour(shade(17)));
    expect(panelPixels(sheet, 'before')).toContain(colour(CHANGE_COLOURS.before));
  });
});

describe('the picture of a block replaced in place', () => {
  /**
   * Ten rows of their own shades, then a band the after page rewrote, then
   * thirty more. The before band is `was` black rows over `kept` rows grey on
   * the left and white on the right; the after band is `kept` rows grey on the
   * left and red on the right. Its bottom pairs more cheaply than its top, so
   * the comparison pairs it from the bottom and the black rows are what it removed:
   * a section redesigned shorter, with the new one paired to what was under the
   * old one. `taller` swaps the two pages: a section redesigned taller.
   */
  function replaced(was: number, kept: number, taller = false) {
    const tail = 30;
    const half = (left: readonly number[], right: readonly number[]) => (x: number) => (x < 20 ? left : right);
    const page = (height: number, row: (y: number) => readonly number[] | ((x: number) => readonly number[])) => {
      const png = new PNG({ width: 40, height });
      for (let y = 0; y < height; y += 1) {
        const paint = row(y);
        for (let x = 0; x < 40; x += 1) png.data.set(typeof paint === 'function' ? paint(x) : paint, (y * 40 + x) * 4);
      }
      return PNG.sync.write(png);
    };
    const longer = page(10 + was + kept + tail, (y) =>
      y < 10 ? shade(y) : y < 10 + was ? BLACK : y < 10 + was + kept ? half(GREY, WHITE) : shade(y - was - kept + 10),
    );
    const shorter = page(10 + kept + tail, (y) => (y < 10 ? shade(y) : y < 10 + kept ? half(GREY, RED) : shade(y - kept + 10)));
    const [before, after] = taller ? [shorter, longer] : [longer, shorter];
    return sheetOf(changeImages(PNG.sync.read(before), PNG.sync.read(after), regionsOf(before, after)).change);
  }
  const filler = CHANGE_COLOURS.filler.map(colour);
  /** The black of the longer band and the red of the shorter, as the sheet washes them. */
  const dark = (pixel: string) => pixel.split(',').slice(0, 3).reduce((sum, channel) => sum + Number(channel), 0) < 150;
  const red = (pixel: string) => {
    const [r, g] = pixel.split(',').map(Number);
    return r! > 150 && g! < 60;
  };

  it('sets the new band level with the top of the old one, and filler under the shorter', () => {
    const sheet = replaced(30, 20);

    // The longer side's rows: 10, the old band's 50 and 30.
    expect(sheet.rows).toBe(90);
    for (const y of [10, 29]) expect([dark(sheet.before(30, y)), red(sheet.after(30, y))]).toEqual([true, true]);
    for (const y of [31, 45]) expect(filler).toContain(sheet.after(30, y));
    expect(sheet.before(30, 70)).toBe(colour(shade(30)));
    expect(sheet.after(30, 70)).toBe(colour(shade(30)));
  });

  it('shows the top of a band taller than a panel beside the top of the old one', () => {
    const sheet = replaced(600, 400);

    expect(sheet.rows).toBe(400);
    for (const y of [10, 100]) expect([dark(sheet.before(30, y)), red(sheet.after(30, y))]).toEqual([true, true]);
  });

  it('sets a band redesigned taller level with the top of the old one, and filler under the old', () => {
    const sheet = replaced(30, 20, true);

    expect(sheet.rows).toBe(90);
    for (const y of [10, 29]) expect([red(sheet.before(30, y)), dark(sheet.after(30, y))]).toEqual([true, true]);
    for (const y of [31, 45]) expect(filler).toContain(sheet.before(30, y));
  });
});
