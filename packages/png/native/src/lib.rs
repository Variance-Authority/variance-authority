//! The comparison of two images: which rows pair (`pairing.rs`), and every
//! policy's verdict, in one scan. The verdict is `pixelmatch` 7's colour
//! delta, anti-aliasing detector and drawing, in its own `f64` arithmetic so
//! that counts and masks are equal and not close. `judge.test.ts` holds the
//! parity, against the compiled module. Two departures are deliberate: across a
//! seam, a before pixel's anti-aliasing is read from the rows around the one it
//! came from, not the rows the alignment set beside it; and a faint changed
//! pixel is drawn paler than red. `judge.ts` and `rows.ts` are the callers:
//! they lay out the images, and only the pairing allocates past them.

#![no_std]

extern crate alloc;

mod edits;
mod heap;
mod in_place;
mod pairing;
mod straddle;
mod strips;

use alloc::vec;
use alloc::vec::Vec;
use core::cell::OnceCell;
use core::ops::Range;
use core::slice::{from_raw_parts, from_raw_parts_mut};

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

/// What `judge.ts` writes before a call, word for word. A pointer is an offset
/// in memory, and never 0, not even to an output nobody asked for.
#[repr(C)]
pub struct Job {
    width: usize,
    before: *const u32,
    before_height: usize,
    after: *const u32,
    height: usize,
    /// Per strip: first column, column past the last, then `height` source rows.
    strips: *const i32,
    strip_count: usize,
    /// Per policy: its limit, then 1 when it counts anti-aliased pixels.
    policies: *const f64,
    policy_count: usize,
    /// The limit each severity grade starts past.
    grades: *const f64,
    grade_count: usize,
    /// One count per policy, zeroed by the caller.
    changed: *mut u32,
    /// The policy whose grades go to `mask`, or -1.
    mask_policy: i32,
    mask: *mut u8,
    /// The policy `picture` is drawn for, or -1.
    picture_policy: i32,
    picture: *mut u32,
    /// 1 to leave unchanged pixels transparent, 0 to draw them greyed.
    diff_mask: u32,
    /// Per grade: the colour `picture` draws a changed pixel of it in.
    colours: *const u32,
}

const YELLOW: u32 = u32::from_le_bytes([255, 255, 0, 255]);
const WHITE: u32 = u32::MAX;
/// The colour `pixelmatch` marks a difference in, used for rows it never compared.
const RED: u32 = u32::from_le_bytes([255, 0, 0, 255]);

/// How many rows each way telling anti-aliasing apart reads.
const REACH: usize = 2;

#[derive(Clone, Copy)]
struct Image<'a> {
    width: usize,
    height: usize,
    /// Its rows, and the white ones below them where its canvas is taller.
    pixels: &'a [u32],
}

impl<'a> Image<'a> {
    fn row(&self, y: usize) -> &'a [u32] {
        &self.pixels[y * self.width..(y + 1) * self.width]
    }

    /// The rows [`REACH`] each way around `y`, `None` past the image's edge.
    fn around(&self, y: usize) -> Window<'a> {
        core::array::from_fn(|d| {
            let at = (y + d).checked_sub(REACH)?;
            (at < self.height).then(|| self.row(at))
        })
    }
}

type Window<'a> = [Option<&'a [u32]>; 2 * REACH + 1];

/// # Safety
/// `job` and every pointer in it address memory laid out as [`Job`] says, with
/// no output overlapping an input.
#[no_mangle]
pub unsafe extern "C" fn judge(job: *const Job) {
    let job = &*job;
    let (width, height) = (job.width, job.height);
    let before = Image {
        width,
        height: job.before_height,
        pixels: from_raw_parts(job.before, width * job.before_height),
    };
    let after = Image {
        width,
        height,
        pixels: from_raw_parts(job.after, width * height),
    };
    let policies = from_raw_parts(job.policies.cast::<[f64; 2]>(), job.policy_count);
    let grades = from_raw_parts(job.grades, job.grade_count);
    let colours = from_raw_parts(job.colours, job.grade_count);
    let changed = from_raw_parts_mut(job.changed, job.policy_count);
    let size = width * height;
    let mask = from_raw_parts_mut(job.mask, if job.mask_policy < 0 { 0 } else { size });
    let picture = from_raw_parts_mut(job.picture, if job.picture_policy < 0 { 0 } else { size });
    let greyed = job.picture_policy >= 0 && job.diff_mask == 0;

    for strip in from_raw_parts(job.strips, job.strip_count * (height + 2)).chunks_exact(height + 2)
    {
        let (from, to) = (strip[0] as usize, strip[1] as usize);
        for (y, &source) in strip[2..].iter().enumerate() {
            // A row with no partner has nothing to be compared with: it is marked
            // in full, under every policy, rather than against an invented background.
            let Ok(partner) = usize::try_from(source) else {
                changed.iter_mut().for_each(|count| *count += (to - from) as u32);
                let row = y * width + from..y * width + to;
                if job.mask_policy >= 0 {
                    mask[row.clone()].fill(job.grade_count as u8);
                }
                if greyed {
                    grey(&after.row(y)[from..to], &mut picture[row.clone()]);
                    picture[row].iter_mut().for_each(|pixel| *pixel = tinted(*pixel));
                } else if job.picture_policy >= 0 {
                    picture[row].fill(RED);
                }
                continue;
            };
            if greyed {
                grey(&before.row(partner)[from..to], &mut picture[y * width + from..]);
            }
            let paired = Paired::new(before, partner, after, y);
            paired.differing(from..to, |x, size| {
                let at = y * width + x;
                // Anti-aliasing is a fact about the two images, asked once
                // and shared by every policy that forgives it.
                let mut excused: Option<bool> = None;
                for (index, &[limit, counts_aa]) in policies.iter().enumerate() {
                    let drawn = index as i32 == job.picture_policy;
                    match paired.verdict(x, size, limit, counts_aa != 0.0, &mut excused) {
                        // It keeps the grey drawn above.
                        Verdict::Within => continue,
                        Verdict::Excused => {
                            if drawn && greyed {
                                picture[at] = YELLOW;
                            }
                            continue;
                        }
                        Verdict::Marked => {}
                    }
                    changed[index] += 1;
                    let graded = index as i32 == job.mask_policy;
                    if !graded && !drawn {
                        continue;
                    }
                    let past = grades
                        .iter()
                        .skip(1)
                        .take_while(|&&grade| size > grade)
                        .count();
                    if graded {
                        mask[at] = 1 + past as u8;
                    }
                    if drawn {
                        picture[at] = colours[past];
                    }
                }
            });
        }
    }
}

/// What a policy says of a pixel that differs.
enum Verdict {
    /// By no more than it forgives.
    Within,
    /// By more, as anti-aliasing it leaves out.
    Excused,
    Marked,
}

/// A before row and the after row it is paired with.
struct Paired<'a> {
    before: Image<'a>,
    source: usize,
    after: Image<'a>,
    y: usize,
    /// The rows around each, once a pixel asks.
    windows: OnceCell<(Window<'a>, Window<'a>)>,
}

impl<'a> Paired<'a> {
    fn new(before: Image<'a>, source: usize, after: Image<'a>, y: usize) -> Self {
        Paired { before, source, after, y, windows: OnceCell::new() }
    }

    /// Calls `found` with the column of each pixel that differs, and how far apart the two are.
    #[inline]
    fn differing(&self, columns: Range<usize>, mut found: impl FnMut(usize, f64)) {
        let (first, second) = (self.before.row(self.source), self.after.row(self.y));
        let mut block = columns.start;
        while block < columns.end {
            let end = (block + 16).min(columns.end);
            // Most blocks are equal, and asking 16 pixels at once is one
            // question the compiler answers with vector instructions.
            if !equal(&first[block..end], &second[block..end]) {
                for x in block..end {
                    if first[x] != second[x] {
                        found(x, color_delta(first[x], second[x], self.byte(x)));
                    }
                }
            }
            block = end;
        }
    }

    /// The verdict of the policy forgiving `limit` on the pixel in column `x`,
    /// `distance` apart. `excused` keeps the pixel's [`Self::smoothed`] for the next policy.
    #[inline]
    fn verdict(&self, x: usize, distance: f64, limit: f64, counts_aa: bool, excused: &mut Option<bool>) -> Verdict {
        let over = distance > limit;
        if !over {
            Verdict::Within
        } else if !counts_aa && *excused.get_or_insert_with(|| self.smoothed(x)) {
            Verdict::Excused
        } else {
            Verdict::Marked
        }
    }

    /// Whether either image's pixel in column `x` is anti-aliasing.
    fn smoothed(&self, x: usize) -> bool {
        let around = || (self.before.around(self.source), self.after.around(self.y));
        let (own, other) = self.windows.get_or_init(around);
        let (pos, width) = (self.byte(x), self.after.width);
        antialiased(own, x, pos, width, other) || antialiased(other, x, pos, width, own)
    }

    /// The pixel's byte offset on the canvas, where the checkerboard is read.
    fn byte(&self, x: usize) -> usize {
        (self.y * self.after.width + x) * 4
    }
}

/// `pixelmatch`'s anti-aliasing detector (Vysniauskas, 2009): `own` is the
/// image whose pixel, at the centre row, is asked about, and `other` the other
/// image's rows at the same places. `pos` is the pixel's byte offset on the
/// canvas, where the checkerboard is read.
fn antialiased(own: &Window, x1: usize, pos: usize, width: usize, other: &Window) -> bool {
    let Some(centre) = own[2] else { return false };
    let x0 = x1.saturating_sub(1);
    let x2 = (x1 + 1).min(width - 1);
    let pixel = centre[x1];
    let (mut min, mut max) = (0.0, 0.0);
    let (mut darkest, mut brightest) = ((0, 0), (0, 0));

    // A pixel of the same colour is as bright, and most are settled by those.
    let mut zeroes = siblings(own, (x1, 2), width);
    if zeroes > 2 {
        return false;
    }

    for x in x0..=x2 {
        for y in 1..=3 {
            let Some(row) = own[y] else { continue };
            if row[x] == pixel {
                continue;
            }
            let delta = brightness_delta(pixel, row[x], pos);
            if delta == 0.0 {
                zeroes += 1;
                if zeroes > 2 {
                    return false;
                }
            } else if delta < min {
                min = delta;
                darkest = (x, y);
            } else if delta > max {
                max = delta;
                brightest = (x, y);
            }
        }
    }

    if min == 0.0 || max == 0.0 {
        return false;
    }
    let flat = |at| siblings(own, at, width) > 2 && siblings(other, at, width) > 2;
    flat(darkest) || flat(brightest)
}

/// How many of a pixel's neighbours are the same colour as it, the image's edge counted as one more.
fn siblings(rows: &Window, (x1, y1): (usize, usize), width: usize) -> u32 {
    let Some(centre) = rows[y1] else { return 0 };
    let x0 = x1.saturating_sub(1);
    let x2 = (x1 + 1).min(width - 1);
    let edge = x1 == x0 || x1 == x2 || rows[y1 - 1].is_none() || rows[y1 + 1].is_none();
    let mut same = u32::from(edge);
    for row in [rows[y1 - 1], rows[y1], rows[y1 + 1]].into_iter().flatten() {
        same += row[x0..=x2].iter().map(|&other| u32::from(other == centre[x1])).sum::<u32>();
    }
    // The pixel itself was among them.
    same - 1
}

/// Whether a few pixels are equal, asked of all of them at once.
fn equal(first: &[u32], second: &[u32]) -> bool {
    let pairs = first.iter().zip(second);
    pairs.fold(0, |any, (a, b)| any | (a ^ b)) == 0
}

/// Whether two rows are equal, read up to the first block that differs.
fn alike(first: &[u32], second: &[u32]) -> bool {
    first.chunks(16).zip(second.chunks(16)).all(|(a, b)| equal(a, b))
}

/// Whether two images of `count` pixels are equal, read up to the first block that differs.
///
/// # Safety
/// `before` and `after` each hold `count` pixels, and nothing is writing them.
#[no_mangle]
pub unsafe extern "C" fn identical(before: *const u32, after: *const u32, count: usize) -> bool {
    alike(from_raw_parts(before, count), from_raw_parts(after, count))
}

/// Writes 0 over every fully transparent pixel, and says whether one carried a colour.
///
/// # Safety
/// `pixels` holds `count` of them, and nothing else is reading it.
#[no_mangle]
pub unsafe extern "C" fn clear(pixels: *mut u32, count: usize) -> bool {
    let mut hidden = 0;
    for pixel in from_raw_parts_mut(pixels, count) {
        let seen = if *pixel >> 24 == 0 { 0 } else { *pixel };
        hidden |= *pixel ^ seen;
        *pixel = seen;
    }
    hidden != 0
}

/// The pairing of two images of one width, as `rows.ts` reads it: how many
/// strips, then each: its columns, how many spans of each kind, the source of
/// each after row and the spans, as [`pairing::Rows`] has them.
///
/// # Safety
/// `before` and `after` hold `width` pixels a row, as many rows as the taller
/// has, the shorter ending in white ones. Nothing lies at or past `free`. The
/// answer lies there, until the next call into the module.
#[no_mangle]
pub unsafe extern "C" fn align(
    before: *const u32,
    before_height: usize,
    after: *const u32,
    after_height: usize,
    width: usize,
    limit: f64,
    forgiven: f64,
    counts_aa: bool,
    free: usize,
) -> *const i32 {
    heap::start(free);
    let size = before_height.max(after_height) * width;
    let images = pairing::Images {
        was: Image { width, height: before_height, pixels: from_raw_parts(before, size) },
        now: Image { width, height: after_height, pixels: from_raw_parts(after, size) },
        from: 0,
        width,
        forgiven,
        counts_aa,
    };
    let strips = strips::align(&images, limit);
    let mut out: Vec<i32> = vec![strips.len() as i32];
    for strip in &strips {
        let rows = &strip.rows;
        out.extend([strip.from, strip.to].map(|column| column as i32));
        out.extend([rows.inserted.len(), rows.removed.len(), rows.shifted.len()].map(|count| count as i32));
        out.extend([rows.grown.len(), rows.shrunk.len(), rows.rewritten.len()].map(|count| count as i32));
        out.extend(&rows.source);
        out.extend(rows.inserted.iter().flatten());
        out.extend(rows.removed.iter().flatten());
        out.extend(rows.shifted.iter().flatten());
        out.extend(rows.grown.iter().flatten());
        out.extend(rows.shrunk.iter().flatten());
        for (band, differing) in rows.rewritten.iter().zip(strip.differing(&images)) {
            out.extend(band);
            out.extend(differing.map(|count| count as i32));
        }
    }
    // Nothing is freed, so it outlives the call.
    core::mem::ManuallyDrop::new(out).as_ptr()
}

/// How far apart each pair of pixels is, for an edge inside one image.
/// `positions` is each pair's byte offset on its canvas.
///
/// # Safety
/// The three inputs and `out` each hold `count` elements, `out` overlapping none.
#[no_mangle]
pub unsafe extern "C" fn distances(
    first: *const u32,
    second: *const u32,
    positions: *const u32,
    count: usize,
    out: *mut f64,
) {
    let pairs = from_raw_parts(first, count)
        .iter()
        .zip(from_raw_parts(second, count))
        .zip(from_raw_parts(positions, count));
    for (((&a, &b), &pos), out) in pairs.zip(from_raw_parts_mut(out, count)) {
        *out = color_delta(a, b, pos as usize);
    }
}

/// The squared YIQ distance (Kotsarenko and Ramos).
fn color_delta(first: u32, second: u32, pos: usize) -> f64 {
    let [r, g, b] = rgb_delta(first, second, pos);
    let y = luminance(r, g, b);
    let i = r * 0.59597799 - g * 0.2741761 - b * 0.32180189;
    let q = r * 0.21147017 - g * 0.52261711 + b * 0.31114694;
    0.5053 * y * y + 0.299 * i * i + 0.1957 * q * q
}

fn brightness_delta(first: u32, second: u32, pos: usize) -> f64 {
    let [r, g, b] = rgb_delta(first, second, pos);
    luminance(r, g, b)
}

fn luminance(r: f64, g: f64, b: f64) -> f64 {
    r * 0.29889531 + g * 0.58662247 + b * 0.11448223
}

/// One pixel's channels less another's, blended onto the checkerboard where either is translucent.
fn rgb_delta(first: u32, second: u32, pos: usize) -> [f64; 3] {
    let [r1, g1, b1, a1] = first.to_le_bytes().map(f64::from);
    let [r2, g2, b2, a2] = second.to_le_bytes().map(f64::from);
    if a1 == 255.0 && a2 == 255.0 {
        return [r1 - r2, g1 - g2, b1 - b2];
    }
    let da = a1 - a2;
    let square = |at: u32| 48.0 + 159.0 * f64::from(at % 2);
    let [rb, gb, bb] = [
        square(pos as u32),
        square((pos as f64 / core::f64::consts::GOLDEN_RATIO) as u32),
        square((pos as f64 / 2.618033988749895) as u32),
    ];
    [
        (r1 * a1 - r2 * a2 - rb * da) / 255.0,
        (g1 * a1 - g2 * a2 - gb * da) / 255.0,
        (b1 * a1 - b2 * a2 - bb * da) / 255.0,
    ]
}

/// The first image, dimmed to a tenth over white: `pixelmatch`'s background. A
/// page is mostly runs of one colour, so each is dimmed once a run.
fn grey(row: &[u32], picture: &mut [u32]) {
    let (mut last, mut dimmed) = (0, WHITE);
    for (&pixel, out) in row.iter().zip(picture) {
        if pixel != last {
            let [r, g, b, a] = pixel.to_le_bytes().map(f64::from);
            let value = (255.0 + (luminance(r, g, b) - 255.0) * 0.1 * a / 255.0) as u8;
            (last, dimmed) = (pixel, u32::from_le_bytes([value, value, value, 255]));
        }
        *out = dimmed;
    }
}

/// A dimmed pixel, two fifths of the way to red: what is inserted stays legible.
fn tinted(pixel: u32) -> u32 {
    let [r, g, b, a] = pixel.to_le_bytes();
    let mix = |from: u8, to: f64| (f64::from(from) * 0.6 + to * 0.4 + 0.5) as u8;
    u32::from_le_bytes([mix(r, 255.0), mix(g, 0.0), mix(b, 0.0), a])
}
