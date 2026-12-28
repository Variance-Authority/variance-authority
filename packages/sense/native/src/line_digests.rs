//! The digest a record holds of each region, cut from the lines of a text. Every writer and reader
//! of one asks here.

// compass: variance-authority.reach

use napi_derive::napi;
use oxc_span::Span;
use sha2::{Digest, Sha256};
use variance_sense_instrument::native::{Cut, Lines};

/// A region's lines, counted from 1, and the place in the list of the region that owns it. A region
/// with no source of its own starts at line 0.
struct Region {
    start: usize,
    end: usize,
    owner: Option<usize>,
}

/// Each region digested from its own lines of `text`, with the lines inside each region it owns
/// left to that region. `None` for a region without source of its own.
fn digests(text: &str, regions: &[Region]) -> Vec<Option<String>> {
    let lines: Vec<&str> = text.split('\n').collect();
    let mut owned: Vec<Vec<usize>> = vec![Vec::new(); regions.len()];
    for (at, region) in regions.iter().enumerate() {
        if let Some(owner) = region.owner.filter(|&owner| region.start > 0 && owner < regions.len()) {
            owned[owner].push(at);
        }
    }
    regions.iter().zip(owned).map(|(region, mut inner)| {
        if region.start == 0 {
            return None;
        }
        inner.sort_by_key(|&child| regions[child].start);
        let mut own: Vec<&str> = Vec::new();
        let mut line = region.start;
        for child in inner {
            let from = line.max(regions[child].start + 1);
            let to = region.end.min(regions[child].end.saturating_sub(1));
            if from <= to {
                own.extend(lines.iter().take(from - 1).skip(line - 1));
                own.push("\0");
                line = to + 1;
            }
        }
        own.extend(lines.iter().take(region.end).skip(line - 1));
        Some(crate::digest::of_sha256(Sha256::digest(own.join("\n")).as_slice()))
    }).collect()
}

/// Each region of `cut` as a record of `text` has it. A region without source keeps the cut's digest.
pub(crate) fn line_digests(text: &str, cut: &Cut) -> Vec<String> {
    let starts = Lines::in_units(text);
    let regions: Vec<Region> = cut.blocks.iter().map(|block| {
        let source = block.end > block.start;
        Region {
            start: if source { starts.at(block.start) as usize } else { 0 },
            end: if source { starts.last(Span::new(block.start, block.end)) as usize } else { 0 },
            owner: block.owner.map(|owner| owner as usize),
        }
    }).collect();
    digests(text, &regions).into_iter().zip(&cut.digests).map(|(digest, held)| digest.unwrap_or_else(|| held.clone())).collect()
}

/// [`digests`] for the writer in TypeScript: `regions` is three numbers each, the first line, the last
/// and the owner's place in the list, `u32::MAX` for none. A region without source starts at 0 and
/// is answered `null`.
/// bound: the regions of one module
#[napi(catch_unwind)]
#[allow(clippy::needless_pass_by_value)]
pub fn region_digests(text: String, regions: Vec<u32>) -> Vec<Option<String>> {
    let regions: Vec<Region> = regions.chunks_exact(3)
        .map(|row| Region { start: row[0] as usize, end: row[1] as usize, owner: (row[2] != u32::MAX).then_some(row[2] as usize) })
        .collect();
    digests(&text, &regions)
}
