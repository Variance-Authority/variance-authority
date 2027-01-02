/**
 * How far apart two colours are, for the alignment: an edge inside one image,
 * and what a shifted row would cost. Counting differences is the judge's, in
 * `native/src/lib.rs`, and `delta.test.ts` holds its arithmetic equal to this.
 */

/** The squared YIQ distance past which a pixel differs under `threshold`: `pixelmatch`'s `35215 · threshold²`. */
export function limitOf(threshold: number): number {
  return 35215 * threshold * threshold;
}

/**
 * The squared YIQ distance (Kotsarenko and Ramos), negative where the second
 * pixel is darker. `pos` is the pixel's offset on the canvas, which is where
 * `pixelmatch`'s checkerboard is read, whichever row the first pixel came from.
 */
export function colorDelta(first: Uint8Array, second: Uint8Array, at: number, pos: number): number {
  return colorDeltaAt(first, at, second, at, pos);
}

/** {@link colorDelta} between pixels at different offsets, such as two neighbours in one image. */
export function colorDeltaAt(first: Uint8Array, at: number, second: Uint8Array, from: number, pos: number): number {
  rgbDelta(first[at]!, first[at + 1]!, first[at + 2]!, first[at + 3]!, second, from, pos);
  const dr = DELTA[0]!;
  const dg = DELTA[1]!;
  const db = DELTA[2]!;
  const y = dr * 0.29889531 + dg * 0.58662247 + db * 0.11448223;
  const i = dr * 0.59597799 - dg * 0.2741761 - db * 0.32180189;
  const q = dr * 0.21147017 - dg * 0.52261711 + db * 0.31114694;
  const delta = 0.5053 * y * y + 0.299 * i * i + 0.1957 * q * q;
  return y > 0 ? -delta : delta;
}

/** The channel differences {@link rgbDelta} writes, reused so a pixel allocates nothing. */
const DELTA = new Float64Array(3);

/** One pixel's difference from another's, blended onto the checkerboard where either is translucent. */
function rgbDelta(r1: number, g1: number, b1: number, a1: number, row: Uint8Array, at: number, pos: number): void {
  const r2 = row[at]!;
  const g2 = row[at + 1]!;
  const b2 = row[at + 2]!;
  const a2 = row[at + 3]!;
  if (a1 < 255 || a2 < 255) {
    const da = a1 - a2;
    const [rb, gb, bb] = checkerboard(pos);
    DELTA[0] = (r1 * a1 - r2 * a2 - rb * da) / 255;
    DELTA[1] = (g1 * a1 - g2 * a2 - gb * da) / 255;
    DELTA[2] = (b1 * a1 - b2 * a2 - bb * da) / 255;
  } else {
    DELTA[0] = r1 - r2;
    DELTA[1] = g1 - g2;
    DELTA[2] = b1 - b2;
  }
}

/** The background `pixelmatch` blends a translucent pixel onto, by offset. */
function checkerboard(pos: number): readonly [number, number, number] {
  return [
    48 + 159 * (pos % 2),
    48 + 159 * (((pos / 1.618033988749895) | 0) % 2),
    48 + 159 * (((pos / 2.618033988749895) | 0) % 2),
  ];
}
