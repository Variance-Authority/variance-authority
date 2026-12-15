//! Inputs and results shared by source-index update callers.
// compass: variance-authority.reach.source-index

use napi_derive::napi;

/// What an update needs that only the caller knows.
#[napi(object)]
#[derive(Clone)]
pub struct UpdateOptions {
    pub root: String,
    pub index: String,
    /// `TreeShape.config`: how resolution is configured, as `reuse.ts` digests it.
    pub config: String,
    pub largest_file: Option<u32>,
    pub readers: Option<u32>,
    pub tsconfig: Option<napi::Either<String, bool>>,
    pub condition_names: Option<Vec<String>>,
    pub builtins: Vec<String>,
    pub code_extensions: Vec<String>,
    /// `READABLE`: the extensions an edge is followed for.
    pub readable: Vec<String>,
    /// The parse stores a file is looked up in before it is opened, the first
    /// the one this update adds its parses to (`parse_store.rs`). With them, an
    /// index that does not exist yet is started here.
    pub stores: Option<Vec<String>>,
    /// `false` reads every file the working tree holds off it, never out of
    /// Git's object store; a tracked file it does not hold is still its blob.
    pub packs: Option<bool>,
    /// This index as the repository's other checkouts keep it, the primary
    /// first. One this update cannot stand on — none yet, or one damaged or
    /// another release's — starts from the first of them that reads whole under
    /// the same configuration, and reads only what differs from it.
    pub others: Option<Vec<OtherIndex>>,
    /// This index as CI published it, tried after `others`: a row stands where the tree names its digest.
    pub published: Option<Vec<String>>,
}

/// This index as another checkout of the repository keeps it.
#[napi(object)]
#[derive(Clone)]
pub struct OtherIndex {
    pub index: String,
    /// The parse store that checkout fills, where this run would find it: read after
    /// `stores` and never written, it proves the records started from.
    pub store: Option<String>,
}

impl AsRef<str> for OtherIndex {
    fn as_ref(&self) -> &str {
        &self.index
    }
}

/// What an update did.
#[napi(object)]
pub struct Updated {
    /// Files the index holds after the update.
    pub files: u32,
    /// Files opened to make it.
    pub reread: u32,
    /// Modules parsed to make it: the files opened that no store answered.
    pub parsed: u32,
    /// Whether records were published; an unchanged tree publishes none, and writes only a listing it carries.
    pub published: bool,
    /// What the file system refused, when it did: the index is then as it was.
    pub refused: Option<String>,
    /// Why a chain on disk was rebuilt rather than updated: `damaged`, or `other-version` when another release wrote it.
    pub rebuilt: Option<String>,
    /// The format version that release wrote, when `rebuilt` is `other-version`.
    pub written: Option<u32>,
    /// The index of another checkout this one started from, when it had none to stand on.
    pub from: Option<String>,
}

