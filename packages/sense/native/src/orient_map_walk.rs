//! One walk from many roots at once: which roots reach each node.
//!
//! A walk per root costs the roots times what each reaches, which grows with
//! the square of the checkout. Instead each block of 64 roots walks the graph
//! once as a bitset: a node holds the bits of every root that reached it, and
//! is visited again only while it carries bits it has not yet passed on, so a
//! node reached by many roots, or along many paths, is walked once per block
//! rather than once per root and path. The blocks run in parallel.

// compass: variance-authority.reach.relations

use std::collections::VecDeque;

use rayon::prelude::*;

/// Roots one walk carries at once, a bit each in a word per node.
pub(crate) const BLOCK: usize = 64;

/// Walks `total` nodes from each root's `seeds`, block by block. `outgoing`
/// names the nodes one node leads to; `enter(first, to)` is the bits of the
/// block starting at root `first` that may pass into `to`. `finish(first,
/// width, reached)` is handed every node the block reached, with the bits of
/// the roots that reached it, in the order they were first reached, and its
/// answers come back in block order.
pub(crate) fn walk<T, I>(
    total: usize,
    seeds: &[Vec<u32>],
    outgoing: impl Fn(usize) -> I + Sync,
    enter: impl Fn(usize, usize) -> u64 + Sync,
    finish: impl Fn(usize, usize, &[(u32, u64)]) -> T + Sync,
) -> Vec<T>
where
    T: Send,
    I: IntoIterator<Item = usize>,
{
    (0..seeds.len().div_ceil(BLOCK))
        .into_par_iter()
        // Each worker keeps its two words per node across its blocks, and a
        // block reads and clears only the nodes it reached: a block of roots
        // that reach little costs what they reach, not the checkout.
        .map_init(
            || (vec![0u64; total], vec![0u64; total]),
            |(reached, pending), block| {
                let first = block * BLOCK;
                let width = BLOCK.min(seeds.len() - first);
                let mut touched: Vec<u32> = Vec::new();
                let mut queue: VecDeque<u32> = VecDeque::new();
                for bit in 0..width {
                    for &start in &seeds[first + bit] {
                        let at = start as usize;
                        if reached[at] == 0 {
                            touched.push(start);
                        }
                        if pending[at] == 0 {
                            queue.push_back(start);
                        }
                        reached[at] |= 1 << bit;
                        pending[at] |= 1 << bit;
                    }
                }
                while let Some(at) = queue.pop_front() {
                    let carried = std::mem::take(&mut pending[at as usize]);
                    for to in outgoing(at as usize) {
                        let new = carried & !reached[to] & enter(first, to);
                        if new != 0 {
                            if reached[to] == 0 {
                                touched.push(to as u32);
                            }
                            reached[to] |= new;
                            if pending[to] == 0 {
                                queue.push_back(to as u32);
                            }
                            pending[to] |= new;
                        }
                    }
                }
                let found: Vec<(u32, u64)> = touched.iter().map(|&at| (at, std::mem::take(&mut reached[at as usize]))).collect();
                finish(first, width, &found)
            },
        )
        .collect()
}
