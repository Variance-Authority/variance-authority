//! The digest a record holds of each region, cut again from a text.

// compass: variance-authority.reach

use oxc_span::Span;
use sha2::{Digest, Sha256};
use variance_sense_instrument::native::{Cut, Lines};

/// Each region of `cut` as a record of `text` has it: digested from its own
/// lines, with the lines inside each region it owns left to that region, as
/// `digested` in `coverage-rows.ts` does for every seam that writes one. A region
/// without source of its own keeps the cut's digest.
pub(crate) fn line_digests(text: &str, cut: &Cut) -> Vec<String> {
    let lines: Vec<&str> = text.split('\n').collect();
    let starts = Lines::in_units(text);
    let source = |at: usize| cut.blocks[at].end > cut.blocks[at].start;
    let extent: Vec<(usize, usize)> = cut
        .blocks
        .iter()
        .map(|block| (starts.at(block.start) as usize, starts.last(Span::new(block.start, block.end)) as usize))
        .collect();
    let mut owned: Vec<Vec<usize>> = vec![Vec::new(); cut.blocks.len()];
    for (at, block) in cut.blocks.iter().enumerate() {
        if let Some(owner) = block.owner.filter(|_| source(at)) {
            owned[owner as usize].push(at);
        }
    }
    extent
        .iter()
        .enumerate()
        .map(|(at, &(start, end))| {
            if !source(at) {
                return cut.digests[at].clone();
            }
            owned[at].sort_by_key(|&child| extent[child].0);
            let mut own: Vec<&str> = Vec::new();
            let mut line = start;
            for &child in &owned[at] {
                let from = line.max(extent[child].0 + 1);
                let to = end.min(extent[child].1 - 1);
                if from <= to {
                    own.extend(&lines[line - 1..from - 1]);
                    own.push("\0");
                    line = to + 1;
                }
            }
            own.extend(&lines[line - 1..end.min(lines.len())]);
            crate::digest::of_sha256(Sha256::digest(own.join("\n")).as_slice())
        })
        .collect()
}
