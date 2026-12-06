//! What a `variance index` hands its follow-ups worker after the reservation:
//! the moment it listed at, the line it described the index with, and the tree
//! git listed, so the worker prepares the follow-ups over the tree and index
//! its parent wrote, and asks git nothing again (#2143).

// compass: variance-authority.reach.source-index

use std::io::{self, Read, Write};

use crate::git::Snapshot;
use crate::GitTree;

/// The parent's listing, as the worker reads it off its stdin.
pub(super) struct Handed {
    pub started: String,
    pub describe: String,
    /// The tree git listed; none when it could not list, and the parent read the disk.
    pub tree: Option<GitTree>,
}

pub(super) fn write(out: &mut impl Write, started: &str, describe: &str, tree: Option<&GitTree>) -> io::Result<()> {
    let mut out = io::BufWriter::with_capacity(1 << 20, out);
    bytes(&mut out, started.as_bytes())?;
    bytes(&mut out, describe.as_bytes())?;
    match tree {
        None => out.write_all(&[0])?,
        Some(tree) => {
            out.write_all(&[1])?;
            strings(&mut out, &tree.paths)?;
            bytes(&mut out, tree.oids.as_flattened())?;
            out.write_all(&tree.regular.iter().map(|regular| u8::from(*regular)).collect::<Vec<_>>())?;
            strings(&mut out, &tree.unhashed)?;
            strings(&mut out, &tree.seeds)?;
        }
    }
    out.flush()
}

pub(super) fn read(input: &mut impl Read) -> io::Result<Handed> {
    let mut input = io::BufReader::with_capacity(1 << 20, input);
    let started = text(&mut input)?;
    let describe = text(&mut input)?;
    let mut listed = [0];
    input.read_exact(&mut listed)?;
    let tree = match listed[0] {
        0 => None,
        1 => {
            let paths = read_strings(&mut input)?;
            let oids = read_bytes(&mut input)?;
            if oids.len() != paths.len() * 20 {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "the handed digests do not match the handed paths"));
            }
            let oids = oids.chunks_exact(20).map(|oid| oid.try_into().expect("a chunk of 20")).collect();
            let mut regular = vec![0; paths.len()];
            input.read_exact(&mut regular)?;
            let regular = regular.into_iter().map(|byte| byte == 1).collect();
            let unhashed = read_strings(&mut input)?;
            let seeds = read_strings(&mut input)?;
            Some(crate::git_tree::tree_from_snapshot(Snapshot { paths, oids, regular, unhashed }, seeds))
        }
        _ => return Err(io::Error::new(io::ErrorKind::InvalidData, "the handed listing is neither listed nor unlisted")),
    };
    Ok(Handed { started, describe, tree })
}

fn bytes(out: &mut impl Write, bytes: &[u8]) -> io::Result<()> {
    out.write_all(&(bytes.len() as u64).to_le_bytes())?;
    out.write_all(bytes)
}

fn strings(out: &mut impl Write, strings: &[String]) -> io::Result<()> {
    out.write_all(&(strings.len() as u64).to_le_bytes())?;
    strings.iter().try_for_each(|string| bytes(out, string.as_bytes()))
}

fn length(input: &mut impl Read) -> io::Result<usize> {
    let mut length = [0; 8];
    input.read_exact(&mut length)?;
    usize::try_from(u64::from_le_bytes(length)).map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "a handed length is too long"))
}

fn read_bytes(input: &mut impl Read) -> io::Result<Vec<u8>> {
    let mut bytes = vec![0; length(input)?];
    input.read_exact(&mut bytes)?;
    Ok(bytes)
}

fn text(input: &mut impl Read) -> io::Result<String> {
    String::from_utf8(read_bytes(input)?).map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "a handed path is not UTF-8"))
}

fn read_strings(input: &mut impl Read) -> io::Result<Vec<String>> {
    (0..length(input)?).map(|_| text(input)).collect()
}

#[cfg(test)]
#[path = "cli_index_handed_tests.rs"]
mod tests;
