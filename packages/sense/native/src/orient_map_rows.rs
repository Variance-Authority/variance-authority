//! What the code map reads of one file, as a digest, and the change set the
//! working layer names.
//!
//! The fold reads each file through `requests` in `orient_map_read.rs`: its
//! record's targets, its parse's requests and the names they take, and its
//! effective lines; whether git lists it decides whether it is counted. Its
//! package and whether git marks it generated are answers about its path, and
//! the keep vouches for those with the manifests and the inputs it checks.
//! So two chains over the same base whose working layers' files read alike
//! fold into the same map, and comparing the digests of those files is the
//! whole comparison: a file outside both working layers reads from the base.

// compass: variance-authority.reach.relations

use std::collections::{BTreeSet, HashSet};

use crate::compact::Layer;
use crate::package_graph::Crossing;

/// The digest of what the fold reads of `file` in `layers`, `""` when the
/// chain holds no record of it. `listed` is whether git lists it.
pub(crate) fn row(layers: &[Layer], file: &str, listed: bool) -> String {
    let Some((spelled, at)) = crate::chain_lookup::record(layers, file) else { return String::new() };
    let (stored, records) = (&layers[at.0].stored, &layers[at.0].records);
    let parse = stored.optional(records.digest.at(at.1)).and_then(|digest| crate::chain_lookup::parse(layers, digest, &crate::index::way(file)));
    let read = crate::orient_map_read::requests(layers, &Crossing { file: spelled, owner: 0, others: Vec::new(), at, parse });
    let mut bytes: Vec<u8> = Vec::new();
    let mut put = |text: &str| {
        bytes.extend_from_slice(text.as_bytes());
        bytes.push(0);
    };
    put(if listed { "listed" } else { "unlisted" });
    put(if read.parsed { "parsed" } else { "unparsed" });
    put(&read.lines.map_or_else(String::new, |lines| lines.to_string()));
    for request in &read.requests {
        put(request.to.unwrap_or("\u{1}"));
        put(request.kind);
        put(if request.republishes { "republishes" } else { "takes" });
        put(request.value.unwrap_or("\u{1}"));
        put(&request.names.len().to_string());
        request.names.iter().for_each(|name| put(name));
    }
    crate::help_store::graph_digest(&bytes)
}

/// Every file the working layers — `layers` from `base` on — put or delete,
/// in code-unit order; `None` when a parse they put or delete is of a digest
/// some record of another file holds, so a file outside them could read
/// differently. A parse no other record holds, such as one an update pruned
/// after the file that held it changed back, is read by none of them.
pub(crate) fn working(layers: &[Layer], base: usize) -> Option<Vec<String>> {
    let mut files: BTreeSet<Key> = BTreeSet::new();
    let mut digests: BTreeSet<&str> = BTreeSet::new();
    for layer in &layers[base..] {
        let (stored, records, parsed) = (&layer.stored, &layer.records, &layer.parses);
        files.extend((0..records.file.len()).map(|row| Key(stored.text(records.file.at(row)).to_owned())));
        files.extend((0..records.deleted.len()).map(|row| Key(stored.text(records.deleted.at(row)).to_owned())));
        digests.extend((0..parsed.key.len()).map(|row| stored.text(parsed.key.at(row))));
        digests.extend((0..parsed.deleted.len()).map(|row| stored.text(parsed.deleted.at(row))));
    }
    let named: HashSet<&str> = files.iter().map(|Key(file)| file.as_str()).collect();
    // A layer whose dictionary lacks a digest holds no record of it.
    let foreign = layers.iter().any(|layer| {
        let (stored, records) = (&layer.stored, &layer.records);
        let ids: HashSet<u32> = digests.iter().filter_map(|digest| stored.id_of(digest)).collect();
        !ids.is_empty() && (0..records.digest.len()).any(|row| ids.contains(&records.digest.at(row)) && !named.contains(stored.text(records.file.at(row))))
    });
    (!foreign).then(|| files.into_iter().map(|Key(file)| file).collect())
}

/// A path in code-unit order.
#[derive(PartialEq, Eq)]
struct Key(String);

impl PartialOrd for Key {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for Key {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        crate::order::code_unit(&self.0, &other.0)
    }
}
