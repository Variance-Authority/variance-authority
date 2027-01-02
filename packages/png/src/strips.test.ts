import { describe, expect, it } from "vitest";
import type { ChangeMask } from "@variance-authority/core/attribute";
import { DEFAULT_POLICY, type RasterComparison, type RowSpan } from "@variance-authority/raster";
import { comparePixels } from "./compare.js";
import { judgeImages } from "./images.js";
import type { DecodedImage } from "./mask.js";

/**
 * A page laid out in columns moves each column on its own: rows inserted in
 * one leave the one beside it where it was. These pin that only the rows a
 * column gained count, and nothing either column kept.
 */

describe("a column that moved beside a column that stayed", () => {
  it("counts the inserted band, and none of the content either column kept", () => {
    // A still sidebar 20 pixels wide beside a main column 40 wide, into which
    // 48 rows were inserted 60 rows down. The sidebar's background reaches the
    // foot of the taller page, so the page grew by 48 whole rows and nothing else.
    const [before, after] = sidebarPair();

    const comparison = comparePixels(before, after);

    expect(comparison.changed.default).toBe(48 * SIDEBAR_PAGE);
    expect(comparison.alignment?.inserted).toEqual([
      { from: 200, to: 248, columns: { from: 0, to: 20 } },
      { from: 60, to: 108, columns: { from: 20, to: 60 } },
    ]);
  });
});

describe("a column that moved between margins that stayed", () => {
  it("counts a row drawn into the column, and none of the margins beside it", () => {
    // Margins of one colour 16 pixels wide each side of a column 28 wide, which
    // lost three rows 40 rows down and gained one row 50 rows later. The margins
    // read the same at every height, so only the column has a row to show.
    const width = 60;
    const margin = 16;
    const draw = (rows: readonly number[]): DecodedImage => {
      const data = new Uint8Array(width * rows.length * 4);
      for (const [y, value] of rows.entries()) {
        for (let x = 0; x < width; x += 1) {
          const inside = x >= margin && x < width - margin;
          data.set(
            !inside
              ? [240, 240, 240, 255]
              : value < 0
                ? [200, 0, 0, 255]
                : [(value * 7) % 256, (value * 13) % 256, 100, 255],
            (y * width + x) * 4,
          );
        }
      }
      return { width, height: rows.length, data };
    };
    const before = draw(range(0, 120));
    const after = draw([
      ...range(0, 40),
      ...range(43, 90),
      -1,
      ...range(90, 120),
    ]);

    const comparison = comparePixels(before, after);

    expect(comparison.changed.default).toBe(width - 2 * margin);
  });
});

describe("a column that grew on a page that also changed across its whole width", () => {
  it("marks a recoloured header and the rows one column gained, and nothing either column kept", () => {
    const before = page({});
    const after = page({ header: [20, 120, 60], grown: GROWN });

    const comparison = comparePixels(before, after);

    expect(marked(comparison.mask, { from: 0, to: SIDE_END }, { from: HEADER, to: before.height })).toBe(0);
    // The page is taller by the rows the main column gained, the sidebar's columns too.
    expect(comparison.changed.default).toBe((HEADER + GROWN) * PAGE);
    expect(columnsFrom(comparison)).toBeGreaterThanOrEqual(SIDE_END);
    expect(columnsFrom(comparison)).toBeLessThanOrEqual(MAIN);
    expect(comparison.alignment?.shifted).toEqual([
      expect.objectContaining({ from: INSERTED_AT + GROWN, to: after.height, by: GROWN }),
    ]);
  });

  it("marks a banner that pushed the page down and the rows one column gained, and nothing either column kept", () => {
    const before = page({});
    const after = page({ banner: BANNER, grown: GROWN });

    const comparison = comparePixels(before, after);

    const below = { from: BANNER, to: after.height - GROWN };
    expect(marked(comparison.mask, { from: 0, to: SIDE_END }, below)).toBe(0);
    expect(comparison.changed.default).toBe((BANNER + GROWN) * PAGE);
    // The banner is one run across the page, not one for each part it was cut into.
    expect(comparison.alignment?.inserted).toEqual([
      { from: 0, to: BANNER },
      expect.objectContaining({ from: after.height - GROWN, to: after.height }),
      expect.objectContaining({ from: BANNER + INSERTED_AT, to: BANNER + INSERTED_AT + GROWN }),
    ]);
    expect(comparison.alignment?.shifted).toEqual([
      expect.objectContaining({ from: BANNER, by: BANNER }),
      expect.objectContaining({ from: BANNER, to: BANNER + INSERTED_AT, by: BANNER }),
      expect.objectContaining({ from: BANNER + INSERTED_AT + GROWN, to: after.height, by: BANNER + GROWN }),
    ]);
  });

  it("marks an edit inside the column that moved in full", () => {
    const edit = { x: 120, y: 200, width: 30, height: 10 };
    const before = page({});
    const after = page({ header: [20, 120, 60], grown: GROWN, edit });

    const { mask } = comparePixels(before, after);

    const rows = { from: edit.y, to: edit.y + edit.height };
    expect(marked(mask, { from: edit.x, to: edit.x + edit.width }, rows)).toBe(edit.width * edit.height);
  });
});

describe("a gap that separates no columns", () => {
  it("marks no more than pairing the whole width does", () => {
    // The gap between the columns is there, and both moved by the same rows.
    const before = page({});
    const after = page({ header: [20, 120, 60], grown: GROWN, together: true });

    const comparison = comparePixels(before, after);

    expect(comparison.changed.default).toBe((HEADER + GROWN) * PAGE);
  });
});

describe("columns a banner pushed down together on a page one screen tall", () => {
  it("marks the banner alone, though a mostly blank column differs little where it stood", () => {
    const before = screen(0);
    const after = screen(BANNER);

    const comparison = comparePixels(before, after);

    expect(comparison.changed.default).toBe(BANNER * PAGE);
  });
});

describe("a few rows of one column that moved down beside one that stayed", () => {
  it("marks the rows that are new, and reports the others as moved in their column", () => {
    const comparison = comparePixels(pushed(false), pushed(true));

    expect(comparison.changed.default).toBe(NEW_ROWS * (PAGE - MAIN));
    expect(comparison.alignment?.shifted).toEqual([
      { from: 40 + NEW_ROWS, to: 55 + NEW_ROWS, by: NEW_ROWS, columns: { from: MAIN, to: PAGE } },
    ]);
  });
});

describe("a column whose faint shading moved by a row", () => {
  it("marks nothing, where a row paired as inserted would be marked whole", () => {
    const comparison = comparePixels(shaded(0), shaded(1));

    expect(comparison.changed.strict).toBeGreaterThan(0);
    expect(comparison.changed.default).toBe(0);
  });
});

describe("a column that grew right beside one that stayed", () => {
  it("is told from it with no gap between the two", () => {
    const comparison = comparePixels(touching(0), touching(8));

    // Eight new rows across the column that grew; the boundary may miss the
    // edge by the few columns whose marks are the same under either pairing.
    const fresh = 8 * (PAGE - TOUCH);
    expect(comparison.changed.strict).toBeGreaterThanOrEqual(fresh);
    expect(comparison.changed.strict).toBeLessThan(fresh * 1.25);
    expect(comparison.alignment?.shifted).toContainEqual(expect.objectContaining({ from: 108, by: 8 }));
  });
});

describe("three columns a few pixels apart, the middle one pushed down", () => {
  it("marks the rows the middle one gained, and nothing of the two that stayed", () => {
    const comparison = comparePixels(packed(0), packed(20));

    expect(comparison.changed.default).toBe(20 * 90);
  });
});

/** A sidebar, a white gap and a column; `moved` puts new rows in the column, which push the next 15 down over as many. */
function pushed(moved: boolean): DecodedImage {
  const height = 120;
  const data = new Uint8Array(PAGE * height * 4).fill(255);
  for (let y = 0; y < height; y += 1) {
    const fresh = moved && y >= 40 && y < 40 + NEW_ROWS;
    const below = moved && y >= 40 + NEW_ROWS && y < 55 + NEW_ROWS;
    const row = fresh ? height + y : below ? y - NEW_ROWS : y;
    for (let x = 0; x < PAGE; x += 1) {
      if (x < SIDE_END) data.set([(y * 7) % 200, (y * 13) % 200, (y * 29) % 200], (y * PAGE + x) * 4);
      else if (x >= MAIN) data.set([(row * 37) % 200, (row * 53) % 200, (row * 71) % 200], (y * PAGE + x) * 4);
    }
  }
  return { width: PAGE, height, data };
}

/** Three full columns 90 pixels wide with 8 white pixels between, the middle one with `by` rows on top. */
function packed(by: number): DecodedImage {
  const [width, height] = [3 * 90 + 2 * 8, 200];
  const data = new Uint8Array(width * height * 4).fill(255);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const column = Math.floor(x / 98);
      if (x % 98 >= 90) continue;
      const row = column === 1 ? y - by : y;
      const ink = [(row * 7 + column * 90 + x) % 200, (row * 13) % 200, (row * 29) % 200];
      data.set(row < 0 ? [250, 200, 0] : ink, (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

describe("white rows at the foot of a page whose column moved in one part", () => {
  it("marks no more than each row against the one at its own height, where white past the shorter foot is no difference", () => {
    const before = nudged(0, 0);
    const after = nudged(10, 40);
    const inPlace = judgeImages(before, after, [DEFAULT_POLICY], null, {});

    const comparison = comparePixels(before, after);

    expect(comparison.changed.default).toBeLessThanOrEqual(inPlace.changed[0]!);
  });
});

describe("a page that lost its foot while one column moved up", () => {
  it("reports the lost rows of every strip as removed, and no after pixel as changed", () => {
    const before = shortened(0, 200);
    const after = shortened(20, 150);

    const comparison = comparePixels(before, after);

    expect(comparison.dimensionsChanged).toBe(true);
    expect(comparison.changed.default).toBe(0);
    const removed = comparison.alignment?.removed ?? [];
    expect(removed.map(({ from, to, columns }) => [from, to, columns!.from === 0])).toEqual([
      [150, 200, true],
      [20, 40, false],
      [170, 200, false],
    ]);
  });
});

describe("a column of thin slanted strokes that moved by a row", () => {
  it("marks no more than each row against the one at its own height, where most of what moved is anti-aliasing", () => {
    const before = slanted(0);
    const after = slanted(1);
    const inPlace = judgeImages(before, after, [DEFAULT_POLICY], null, {});

    const comparison = comparePixels(before, after);

    expect(comparison.changed.default).toBeLessThanOrEqual(inPlace.changed[0]!);
  });
});

/** A full sidebar, a white gap, and a column with one smooth slanted stroke, moved down by `by` rows. */
function slanted(by: number): DecodedImage {
  const height = 120;
  const data = new Uint8Array(PAGE * height * 4).fill(255);
  for (let y = 0; y < height; y += 1) {
    const left = MAIN + 10 + (y - by) * 0.3;
    for (let x = 0; x < PAGE; x += 1) {
      const covered = Math.max(0, Math.min(x + 1, left + 2) - Math.max(x, left));
      const grey = Math.round(255 * (1 - covered));
      if (x < SIDE_END) data.set([(y * 7) % 200, (y * 13) % 200, (y * 29) % 200], (y * PAGE + x) * 4);
      else if (y >= by) data.set([grey, grey, grey], (y * PAGE + x) * 4);
    }
  }
  return { width: PAGE, height, data };
}

/** A sidebar, a white gap and a column whose rows 100 to 150 stand `by` lower, over `foot` white rows. */
function nudged(by: number, foot: number): DecodedImage {
  const height = 300 + foot;
  const data = new Uint8Array(PAGE * height * 4).fill(255);
  for (let y = 0; y < 300; y += 1) {
    const row = y < 100 || y >= 150 ? y : y - by;
    const inserted = y >= 100 && y < 100 + by;
    for (let x = 0; x < PAGE; x += 1) {
      if (x < SIDE_END) data.set([(y * 7) % 200, (y * 13) % 200, (y * 29) % 200], (y * PAGE + x) * 4);
      else if (x >= MAIN) {
        data.set(inserted ? [250, (y * 3) % 200, 0] : [(row * 17) % 200, (row * 31) % 200, (row * 11 + x) % 200], (y * PAGE + x) * 4);
      }
    }
  }
  return { width: PAGE, height, data };
}

/** A full sidebar, a white gap, and a column without the `lost` rows from 20 down, seen for `height` rows. */
function shortened(lost: number, height: number): DecodedImage {
  const data = new Uint8Array(PAGE * height * 4).fill(255);
  for (let y = 0; y < height; y += 1) {
    const row = y < 20 ? y : y + lost;
    for (let x = 0; x < PAGE; x += 1) {
      if (x < SIDE_END) data.set([(y * 7) % 200, (y * 13) % 200, (y * 29) % 200], (y * PAGE + x) * 4);
      else if (x >= MAIN) data.set([(row * 17) % 200, (row * 31) % 200, (row * 11 + x) % 200], (y * PAGE + x) * 4);
    }
  }
  return { width: PAGE, height, data };
}

/** A full sidebar, a white gap, and a column of greys too close to tell apart, moved down by `by` rows. */
function shaded(by: number): DecodedImage {
  const height = 120;
  const data = new Uint8Array(PAGE * height * 4).fill(255);
  for (let y = 0; y < height; y += 1) {
    const grey = 230 + ((((y - by + height) * 7) % 11) % 3);
    for (let x = 0; x < PAGE; x += 1) {
      if (x < SIDE_END) data.set([(y * 7) % 200, (y * 13) % 200, (y * 29) % 200], (y * PAGE + x) * 4);
      else if (x >= MAIN) data.set([grey, grey, grey], (y * PAGE + x) * 4);
    }
  }
  return { width: PAGE, height, data };
}

/** A screen whose foot a banner pushes out of view: a full sidebar, a white gap, and a column blank but for thin lines. */
function screen(banner: number): DecodedImage {
  const height = 300;
  const data = new Uint8Array(PAGE * height * 4).fill(255);
  for (let y = 0; y < height; y += 1) {
    const row = y - banner;
    for (let x = 0; x < PAGE; x += 1) {
      if (row < 0) data.set([250, 200, 0], (y * PAGE + x) * 4);
      else if (x < SIDE_END) data.set([(row * 7) % 200, (row * 13) % 200, (row * 29) % 200], (y * PAGE + x) * 4);
      else if (x >= MAIN && row % 40 === 0) data.set([(row * 3) % 200, 0, 90], (y * PAGE + x) * 4);
    }
  }
  return { width: PAGE, height, data };
}

/** {@link page}: its width, where its sidebar ends and its main column starts, and the height of its header. */
const PAGE = 240;
const SIDE_END = 64;
const MAIN = 96;
/** The rows `pushed` adds to its column. */
const NEW_ROWS = 3;
const HEADER = 32;
const INSERTED_AT = 100;
const GROWN = 48;
const BANNER = 24;

interface PageEdits {
  readonly header?: readonly number[];
  /** Rows of a banner above the header. */
  readonly banner?: number;
  /** Rows inserted into the main column, or into both with `together`. */
  readonly grown?: number;
  readonly together?: boolean;
  readonly edit?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** A header over a sidebar and a main column, a white gap between the two. */
function page({ header = [40, 40, 160], banner = 0, grown = 0, together = false, edit }: PageEdits): DecodedImage {
  const height = 300 + banner + grown;
  const data = new Uint8Array(PAGE * height * 4).fill(255);
  const inked = (column: number, x: number, y: number) => [(x * 31 + y * 7) % 200, (y * 13 + column * 90) % 200, (y * 29) % 200];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < PAGE; x += 1) {
      const row = y - banner;
      const colour = (): readonly number[] | undefined => {
        if (edit && x >= edit.x && x < edit.x + edit.width && y >= edit.y && y < edit.y + edit.height) return [255, 0, 0];
        if (row < 0) return [250, 200, 0];
        if (row < HEADER) return header;
        if (x >= SIDE_END && x < MAIN) return undefined;
        const moves = x >= MAIN || together;
        if (!moves) return row < 300 ? inked(0, x, row) : undefined;
        if (row >= INSERTED_AT && row < INSERTED_AT + grown) return [200, (row * 3) % 200, 0];
        return inked(x < MAIN ? 0 : 1, x, row < INSERTED_AT ? row : row - grown);
      };
      const painted = colour();
      if (painted) data.set(painted, (y * PAGE + x) * 4);
    }
  }
  return { width: PAGE, height, data };
}

/** Where the strip reaching the right edge starts. */
function columnsFrom({ alignment }: RasterComparison): number | undefined {
  return alignment?.inserted.find((span) => span.columns?.to === PAGE)?.columns?.from;
}

function marked({ width, data }: ChangeMask, columns: RowSpan, rows: RowSpan): number {
  let count = 0;
  for (let y = rows.from; y < rows.to; y += 1) {
    for (let x = columns.from; x < columns.to; x += 1) count += data[y * width + x] ? 1 : 0;
  }
  return count;
}

/** The page width of {@link sidebarPair}. */
const SIDEBAR_PAGE = 60;

function sidebarPair(): [DecodedImage, DecodedImage] {
  const side = 20;
  const height = 200;
  const sidebar = (y: number) => [(y * 11) % 256, 50, (y * 5) % 256];
  const main = (y: number) => [(y * 7) % 256, (y * 13) % 256, 100];
  const inserted = (y: number) => [200, (y * 3) % 256, 0];
  const draw = (
    rows: number,
    paint: (x: number, y: number) => number[],
  ): DecodedImage => {
    const data = new Uint8Array(SIDEBAR_PAGE * rows * 4);
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < SIDEBAR_PAGE; x += 1)
        data.set([...paint(x, y), 255], (y * SIDEBAR_PAGE + x) * 4);
    }
    return { width: SIDEBAR_PAGE, height: rows, data };
  };
  const before = draw(height, (x, y) => (x < side ? sidebar(y) : main(y)));
  const after = draw(height + 48, (x, y) =>
    x < side
      ? sidebar(Math.min(y, height - 1))
      : y < 60
        ? main(y)
        : y < 108
          ? inserted(y)
          : main(y - 48),
  );
  return [before, after];
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, index) => from + index);
}

/** Where the second of two touching columns starts. */
const TOUCH = 100;

/** Two columns of text that touch, the second with `by` rows added at row 100. */
function touching(by: number): DecodedImage {
  const height = 300;
  const data = new Uint8Array(PAGE * height * 4).fill(255);
  const speck = (x: number, y: number, column: number) => {
    let value = Math.imul(x * 7919 + y * 104729 + column * 1299709, 2654435761) >>> 0;
    value = Math.imul(value ^ (value >>> 15), 2246822519) >>> 0;
    return (value ^ (value >>> 13)) >>> 0;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < PAGE; x += 1) {
      const column = x < TOUCH ? 1 : 2;
      const row = column === 1 || y < 100 ? y : y - by;
      const ink = speck(x >> 1, row, column);
      const at = (y * PAGE + x) * 4;
      if (row < 100 && y >= 100) data.set([200, 40, 40], at);
      else if (row % 5 > 0 && ink % 4 === 0) data.set([(ink >>> 8) % 128, 20, 90], at);
    }
  }
  return { width: PAGE, height, data };
}
