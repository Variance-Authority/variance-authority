//! What an update opens before it reads the tree: the source index's chain,
//! each segment checked as it opens (`compact.rs`), and the parse stores the
//! caller named, with every key they hold. It reads nothing of the tree, so
//! `change_tree` starts it on its own thread as git starts listing, and the
//! first update made against the tree takes it opened rather than waiting for
//! git and then for it.

// compass: variance-authority.reach.source-index

use std::sync::Mutex;
use std::thread::JoinHandle;

use crate::index_chain::{read_chain, Chain, OpenedChain};
use crate::parse_store::OpenStores;

/// The chain at an index's path as read: opened whole when the update trusts
/// it and every segment opens, else as it was read.
pub(crate) type Read = Result<Option<Result<OpenedChain, Chain>>, String>;

/// The chain at `path`; with `trusted` false, after a read that panicked, none is opened.
pub(crate) fn read(path: &str, trusted: bool) -> Read {
    read_chain(path).map(|found| found.map(|chain| if trusted { OpenedChain::whole(chain) } else { Err(chain) }))
}

/// The source index at `index`, opened, and the parse stores at the paths beside them.
pub(crate) struct Handed {
    index: String,
    chain: Read,
    stores: Option<(Vec<String>, OpenStores)>,
}

impl Handed {
    /// The stores opened, for the tree to hold.
    pub(crate) fn stores(&mut self) -> Option<(Vec<String>, OpenStores)> {
        self.stores.take()
    }
}

/// `handed`'s chain when it was opened for `index` and the update trusts it, else the chain opened now, into `own`.
pub(crate) fn chain<'h>(handed: Option<&'h Handed>, own: &'h mut Option<Read>, index: &str, trusted: bool) -> &'h Read {
    match handed.filter(|handed| trusted && handed.index == index) {
        Some(handed) => &handed.chain,
        None => own.insert(read(index, trusted)),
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
    Done(Result<Handed, String>),
}

impl Opening {
    /// The chain at `index`, and the parse stores at `stores`, opening from now on its own thread.
    pub(crate) fn start(index: String, stores: Option<Vec<String>>) -> Self {
        let open = move || {
            // Timed on its own line: it runs beside the listing, so the two lines overlap.
            let stage = crate::stages::start("open beside listing", &crate::stages::NONE);
            let chain = read(&index, true);
            let stores = stores.filter(|paths| !paths.is_empty()).map(|paths| {
                let opened = OpenStores::read(&paths, true);
                (paths, opened)
            });
            stage.end();
            Handed { index, chain, stores }
        };
        Self::running(open)
    }

    /// `open`, running on its own thread; one that could not start opens nothing.
    pub(crate) fn running(open: impl FnOnce() -> Handed + Send + 'static) -> Self {
        Opening(Mutex::new(std::thread::Builder::new().name("variance-open".into()).spawn(open).map_or(Pending::None, Pending::Running)))
    }

    /// What was opened, once: a later update reads the chain again, as a writer
    /// that lost the race does. An open that panicked hands over what it said.
    pub(crate) fn take(&self) -> Option<Result<Handed, String>> {
        match std::mem::take(&mut *self.0.lock().ok()?) {
            Pending::None => None,
            Pending::Running(open) => Some(open.join().map_err(|panic| said(&*panic))),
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

/// What a panic said, when it said it as text.
pub(crate) fn said(panic: &(dyn std::any::Any + Send)) -> String {
    panic.downcast_ref::<&str>().map(|text| text.to_string()).or_else(|| panic.downcast_ref::<String>().cloned()).unwrap_or_default()
}
