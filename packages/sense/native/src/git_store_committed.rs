//! What git holds of one file a sparse checkout leaves out, and the one
//! mapping from it to why the file is not read.

// compass: variance-authority.reach.source-index

use std::path::Path;

use super::{Objects, Rewrites};

/// What git holds of a file the checkout leaves out of the working tree.
pub(crate) enum Committed {
    /// The blob's bytes, as committed.
    Blob(Vec<u8>),
    /// No blob: the store does not hold it, as a `blob:none` clone leaves it.
    NotHeld,
    /// A blob checkout would not write as committed, and why.
    Rewritten(String),
    /// A git-LFS pointer, whose bytes checkout would have smudged.
    Pointer,
    /// A blob larger than the caller reads, and its size.
    Large(u64),
}

impl Committed {
    /// The blob's bytes, or why `file` is not read, in the scan's words; a blob
    /// over `largest` is declined as the scan declines it. The one mapping from
    /// what git holds to its reason: every reader of a left-out file goes
    /// through it.
    pub(crate) fn bytes(self, file: &str, largest: u64) -> Result<Vec<u8>, Declined> {
        match self {
            Committed::Blob(bytes) => Ok(bytes),
            Committed::NotHeld => Err(Declined::NotHeld(not_held(file))),
            Committed::Rewritten(why) => Err(Declined::Rewritten(why)),
            // Checkout would have smudged the pointer, as the scan says.
            Committed::Pointer => Err(Declined::Rewritten(crate::lfs::checked_out(file))),
            Committed::Large(size) => Err(Declined::Large(crate::acquire::too_large(file, size, largest))),
        }
    }
}

/// Why a left-out file's blob is not read, by what the record makes of it.
pub(crate) enum Declined {
    /// The store holds no blob for it, which the record carries as `notHeld`.
    NotHeld(String),
    /// Checkout would write it other than as committed, a git-LFS pointer
    /// among them.
    Rewritten(String),
    /// Its blob is over the size the caller reads.
    Large(String),
}

impl Declined {
    pub(crate) fn why(self) -> String {
        match self {
            Declined::NotHeld(why) | Declined::Rewritten(why) | Declined::Large(why) => why,
        }
    }
}

/// Why [`Lazy::file`] did not read a file, with the reason.
pub(crate) enum Unread {
    /// The checkout leaves the file out, and git's blob is not the file
    /// checkout writes: not held, rewritten, or a git-LFS pointer.
    LeftOut(String),
    /// The disk holds the file and it is not read: the system refuses it, or
    /// it is a git-LFS pointer a checkout made without git-lfs left there.
    Refused(String),
}

impl Unread {
    pub(crate) fn why(self) -> String {
        match self {
            Unread::LeftOut(why) | Unread::Refused(why) => why,
        }
    }
}

/// The one read of files the checkout leaves out, each by the blob id its
/// caller holds — the listing's, or the index's ([`LeftOut::read_all`]): declined
/// where checkout would rewrite it, not held where the store lacks it, and
/// otherwise its bytes, up to `largest`.
pub(crate) fn committed(objects: &Objects, rewrites: &Rewrites, root: &Path, asked: &[(&str, gix_hash::ObjectId)], largest: u64) -> Vec<Committed> {
    let files: Vec<&str> = asked.iter().map(|(file, _)| *file).collect();
    let mut reader = objects.reader();
    asked.iter().zip(rewrites.of(root, &files)).map(|((_, id), why)| committed_by(&mut reader, why, id, largest)).collect()
}

/// [`committed`] of one blob, through `reader`, which checkout rewrites as
/// `rewritten` says.
pub(crate) fn committed_by(reader: &mut super::Reader, rewritten: Option<String>, id: &gix_hash::ObjectId, largest: u64) -> Committed {
    if let Some(why) = rewritten {
        return Committed::Rewritten(why);
    }
    match reader.held(id) {
        None => Committed::NotHeld,
        Some(bytes) if bytes.len() as u64 > largest => Committed::Large(bytes.len() as u64),
        Some(bytes) if crate::lfs::pointer(bytes) => Committed::Pointer,
        Some(bytes) => Committed::Blob(bytes.to_vec()),
    }
}

/// Why a file the checkout leaves out is not read: git holds no blob for it.
pub(crate) fn not_held(file: &str) -> String {
    format!("{file} is not held: the checkout leaves it out of the working tree, and git's objects hold no blob for it")
}
