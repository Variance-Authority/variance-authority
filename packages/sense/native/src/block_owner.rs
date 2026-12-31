//! Which function a block of a cut is code of, by the owners the cut chains
//! each block to: the one question every reader of a cut asks of a block or an
//! offset, answered by one walk.

// compass: variance-authority.reach

use variance_sense_instrument::native::{Block, Kind};

/// The function region holding offset `at` most closely: the function the innermost block around it is code of.
pub(crate) fn innermost_function(blocks: &[Block], at: u32) -> Option<usize> {
    written_in(blocks, innermost_block(blocks, at)?).map(|(function, _)| function as usize)
}

/// The innermost block around offset `at`: blocks are in pre-order, so the last one around a point is the innermost.
pub(crate) fn innermost_block(blocks: &[Block], at: u32) -> Option<u32> {
    blocks.iter().rposition(|block| block.start <= at && at < block.end).map(|ordinal| ordinal as u32)
}

/// The function or closure block `at` is code of, itself when it is one, and the innermost loop between them: the
/// cut's owners chain a block to those it is written in, so this walks as deep as the block is, not across the file.
pub(crate) fn written_in(blocks: &[Block], at: u32) -> Option<(u32, Option<u32>)> {
    let mut body = None;
    for around in around(blocks, at) {
        match blocks[around as usize].kind {
            Kind::Function => return Some((around, body)),
            Kind::Loop if body.is_none() => body = Some(around),
            _ => {}
        }
    }
    None
}

/// Block `at` and each block around it, up to its function or closure, or else the module.
pub(crate) fn around(blocks: &[Block], at: u32) -> impl Iterator<Item = u32> + '_ {
    std::iter::successors(blocks.get(at as usize).map(|_| at), |&at| match blocks[at as usize].kind {
        Kind::Function => None,
        _ => blocks[at as usize].owner,
    })
}
