//! What an update opens before it reads the tree: the source index's chain,
//! each segment checked as it opens (`compact.rs`), and the parse stores the
//! caller named, with every key they hold. It reads nothing of the tree, so
//! `change_tree` starts it on its own thread as git starts listing, and the
//! first update made against the tree takes it opened rather than waiting for
//! git and then for it.

// compass: variance-authority.reach.source-index

use std::sync::Mutex;
use std::thread::JoinHandle;

use rayon::prelude::*;

use crate::compact::Layer;
use crate::index_chain::{read_chain, Chain};
use crate::parse_store::OpenStores;

type Fitting<'a> = Option<Vec<Layer<'a>>>;

self_cell::self_cell!(
    /// The chain at an index's path as read, and its layers when every segment
    /// the manifest names was read and opens: an update stands on nothing less.
    pub(crate) struct OpenIndex {
        owner: Result<Option<Chain>, String>,
        #[covariant]
        dependent: Fitting,
    }
);

impl OpenIndex {
    /// The chain at `path`; with `trusted` false, a read that panicked, no layer is opened.
    pub(crate) fn at(path: &str, trusted: bool) -> Self {
        Self::new(read_chain(path), |found| {
            let fits = |chain: &&Chain| trusted && chain.dropped == 0 && !chain.references.is_empty() && chain.references.len() == chain.segments.len();
            let chain = found.as_ref().ok()?.as_ref().filter(fits)?;
            chain.segments.par_iter().map(|bytes| Layer::open(bytes)).collect::<Result<Vec<_>, _>>().ok()
        })
    }
}

/// The source index at `index`, opened, and the parse stores at the paths beside them.
pub(crate) struct Handed {
    index: String,
    chain: OpenIndex,
    stores: Option<(Vec<String>, OpenStores)>,
}

impl Handed {
    /// The stores opened, for the tree to hold.
    pub(crate) fn stores(&mut self) -> Option<(Vec<String>, OpenStores)> {
        self.stores.take()
    }
}

/// `handed`'s chain when it was opened for `index` and the update trusts it, else the chain opened now, into `own`.
pub(crate) fn chain<'h>(handed: Option<&'h Handed>, own: &'h mut Option<OpenIndex>, index: &str, trusted: bool) -> &'h OpenIndex {
    match handed.filter(|handed| trusted && handed.index == index) {
        Some(handed) => &handed.chain,
        None => own.insert(OpenIndex::at(index, trusted)),
    }
}

/// The open a listing started, taken by the first update made against its tree.
#[derive(Default)]
pub(crate) struct Opening(Mutex<Pending>);

#[derive(Default)]
enum Pending {
    #[default]
    None,
    Running(JoinHandle<Handed>),
    #[cfg(test)]
    Done(Handed),
}

impl Opening {
    /// The chain at `index`, and the parse stores at `stores`, opening from now on its own thread.
    pub(crate) fn start(index: String, stores: Option<Vec<String>>) -> Self {
        let open = move || {
            // Timed on its own line: it runs beside the listing, so the two lines overlap.
            let stage = crate::stages::start("open beside listing", &crate::stages::NONE);
            let chain = OpenIndex::at(&index, true);
            let stores = stores.filter(|paths| !paths.is_empty()).map(|paths| {
                let opened = OpenStores::read(&paths, true);
                (paths, opened)
            });
            stage.end();
            Handed { index, chain, stores }
        };
        Opening(Mutex::new(std::thread::Builder::new().name("variance-open".into()).spawn(open).map_or(Pending::None, Pending::Running)))
    }

    /// What was opened, once: a later update reads the chain again, as a writer
    /// that lost the race does. An open that panicked hands nothing over.
    pub(crate) fn take(&self) -> Option<Handed> {
        match std::mem::take(&mut *self.0.lock().ok()?) {
            Pending::None => None,
            Pending::Running(open) => open.join().ok(),
            #[cfg(test)]
            Pending::Done(handed) => Some(handed),
        }
    }

    /// Wait until the open is done, leaving it to be taken.
    #[cfg(test)]
    pub(crate) fn wait(&self) {
        if let Some(handed) = self.take() {
            *self.0.lock().unwrap() = Pending::Done(handed);
        }
    }
}
