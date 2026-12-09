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
   * old one.
   */
  function replaced(was: number, kept: number) {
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
    const before = page(10 + was + kept + tail, (y) =>
      y < 10 ? shade(y) : y < 10 + was ? BLACK : y < 10 + was + kept ? half(GREY, WHITE) : shade(y - was - kept + 10),
    );
    const after = page(10 + kept + tail, (y) => (y < 10 ? shade(y) : y < 10 + kept ? half(GREY, RED) : shade(y - kept + 10)));
    return sheetOf(changeImages(PNG.sync.read(before), PNG.sync.read(after), regionsOf(before, after)).change);
  }
  const filler = CHANGE_COLOURS.filler.map(colour);

  it('sets the new band level with the top of the old one, and filler under the shorter', () => {
    const sheet = replaced(30, 20);

    // The longer side's rows: 10, the old band's 50 and 30.
    expect(sheet.rows).toBe(90);
    expect([10, 20, 29].map((y) => filler.includes(sheet.after(30, y)))).toEqual([false, false, false]);
    expect([10, 20, 29].map((y) => filler.includes(sheet.before(30, y)))).toEqual([false, false, false]);
    expect(filler).toContain(sheet.after(30, 45));
    expect(sheet.before(30, 70)).toBe(colour(shade(30)));
    expect(sheet.after(30, 70)).toBe(colour(shade(30)));
  });

  it('shows the top of a new band taller than a panel, beside the top of the old one', () => {
    const sheet = replaced(600, 400);

    expect(sheet.rows).toBe(400);
    expect(filler.includes(sheet.before(30, 100))).toBe(false);
    expect(filler.includes(sheet.after(30, 100))).toBe(false);
  });
});
