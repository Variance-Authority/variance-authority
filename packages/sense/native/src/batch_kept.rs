//! The parses a caller keeps, read in place of the files they name: a kept
//! parse answers a file whose working bytes still name its Git identity, and
//! the rest are read fresh, every row in the order asked.

// compass: variance-authority.reach.source-index

use std::io::Read as _;
use std::path::Path;

use crate::acquire::{read_all, read_git, Answer, Outcome, TreeObjects, LARGEST_FILE};
use crate::git::{self, Oid};
use crate::parse_origin::FromBlob;

/// A parse the caller keeps for a file, by Git's name for its content and its path.
pub(crate) type Kept<'k> = &'k (dyn Fn(&str, &str) -> Option<crate::read::Read> + Sync);

/// Read `files` from Git, answering from `kept` every tracked one whose
/// content it holds, after checking the working bytes; with each answer, whether `kept` gave it.
/// `from_blob` is told of every tracked file read, and whether its bytes were the blob named.
#[allow(clippy::too_many_arguments)]
pub(super) fn read_kept(
    root: &str,
    store: &TreeObjects,
    files: &[String],
    oids: Vec<Option<Oid>>,
    largest_file: Option<u32>,
    digests: Option<bool>,
    readers: Option<u32>,
    kept: Kept,
    from_blob: &FromBlob,
) -> (Vec<Answer>, Vec<bool>) {
    let hits: Vec<Option<(crate::read::Read, String)>> = files
        .iter()
        .zip(&oids)
        .map(|(file, oid)| {
            let identity = git::spell(oid.as_ref()?);
            Some((held(root, file, &identity, largest_file, kept)?, identity))
        })
        .collect();
    let (unread, unread_oids): (Vec<String>, Vec<Option<Oid>>) = files
        .iter()
        .zip(oids)
        .zip(&hits)
        .filter(|(_, hit)| hit.is_none())
        .map(|((file, oid), _)| (file.clone(), oid))
        .unzip();
    let (fresh, named) = if unread.is_empty() {
        (Vec::new(), Vec::new())
    } else {
        read_git(store.objects(Path::new(root), unread.len()).as_deref(), root.to_owned(), unread.clone(), unread_oids.clone(), largest_file, digests, readers, true)
    };
    for ((file, oid), named) in unread.iter().zip(&unread_oids).zip(named) {
        if let Some(oid) = oid {
            from_blob.saw(oid, file, named);
        }
    }
    around(hits, fresh)
}

/// Read `files` off the disk, answering from `kept` every one `identities`
/// names content it holds for, checking working bytes for Git identities; with each answer,
/// whether `kept` gave it.
pub(super) fn read_held(
    root: &str,
    files: &[String],
    identities: &[String],
    largest_file: Option<u32>,
    digests: Option<bool>,
    readers: Option<u32>,
    kept: Kept,
) -> (Vec<Answer>, Vec<bool>) {
    let hits: Vec<Option<(crate::read::Read, String)>> = files
        .iter()
        .enumerate()
        .map(|(row, file)| {
            let identity = identities.get(row).filter(|identity| !identity.is_empty())?;
            Some((held(root, file, identity, largest_file, kept)?, identity.clone()))
        })
        .collect();
    let unread: Vec<String> = files.iter().zip(&hits).filter(|(_, hit)| hit.is_none()).map(|(file, _)| file.clone()).collect();
    let fresh = if unread.is_empty() { Vec::new() } else { read_all(root.to_owned(), unread, largest_file, digests, readers, true) };
    around(hits, fresh)
}

/// What `kept` holds for `file` under `identity`, when this scan would parse it.
fn held(root: &str, file: &str, identity: &str, largest_file: Option<u32>, kept: Kept) -> Option<crate::read::Read> {
    let read = kept(identity, file)?;
    // A parse is kept whatever limit read it, so one over this scan's is read again, to be
    // declined; a reader that measured nothing leaves the size to the file on disk, and a
    // size neither tells is read again, which declines by the bytes'. No limit is the
    // default a fresh read applies (`acquire.rs`), not none.
    let limit = u64::from(largest_file.unwrap_or(LARGEST_FILE));
    let bytes = read.size.as_ref().map(|size| u64::from(size.bytes));
    let path = Path::new(root).join(file);
    let over = bytes.or_else(|| std::fs::metadata(&path).ok().map(|entry| entry.len())).is_none_or(|bytes| bytes > limit);
    if over {
        return None;
    }
    if let Some(hex) = identity.strip_prefix("git:") {
        let oid = git::parse_oid(hex.as_bytes())?;
        let file = std::fs::File::open(path).ok()?;
        let mut source = Vec::new();
        file.take(limit + 1).read_to_end(&mut source).ok()?;
        if source.len() as u64 > limit || !crate::parse_origin::names(&oid, &source) {
            return None;
        }
    }
    Some(read)
}

/// Every row in order: a hit as `kept` gave it, a miss as `fresh` read it.
fn around(hits: Vec<Option<(crate::read::Read, String)>>, fresh: Vec<Answer>) -> (Vec<Answer>, Vec<bool>) {
    let mut fresh = fresh.into_iter();
    let mut read = Vec::with_capacity(hits.len());
    let mut answered = Vec::with_capacity(hits.len());
    for hit in hits {
        answered.push(hit.is_some());
        match hit {
            Some((held, identity)) => read.push((held, identity, Outcome::Parsed)),
            None => read.extend(fresh.next()),
        }
    }
    (read, answered)
}
