//! One source index's heavy work at a time in a repository.
//!
//! An update and its follow-ups each spread over every core, so two of them at
//! once — two checkouts, or a worktree beside its primary — do not finish
//! twice as late but later still, each starving the other of the cache and the
//! memory bandwidth it was sized for. So the work takes a turn: an exclusive
//! lock on one file every index of the repository names, which the
//! kernel lets go when its process ends however it ends, so a crashed holder
//! never strands the next one. `index-turn.ts` waits for it, and says whom it
//! waits on.

// compass: variance-authority.reach.source-index

use std::fs::{self, File, TryLockError};
use std::io::Write;
use std::path::Path;

use napi_derive::napi;

/// A turn held; it ends when released, or when this process does.
#[napi]
pub struct IndexTurn {
    lock: Option<File>,
}

impl IndexTurn {
    /// The file at `path`, waited for. Only for a file nobody holds longer than a look at it takes.
    pub(crate) fn waited(path: &str) -> std::io::Result<Self> {
        let lock = File::options().create(true).truncate(false).write(true).open(path)?;
        lock.lock()?;
        Ok(Self { lock: Some(lock) })
    }
}

#[napi]
impl IndexTurn {
    #[napi]
    pub fn release(&mut self) {
        self.lock = None;
    }
}

/// The turn at `path` when no process holds it, with `holder` written beside
/// it at `<path>.holder` for a process that waits to name; `None` while
/// another holds it. The holder is a file of its own because a locked range
/// cannot be read on every platform. A refusal opens `<path>: `, which is how
/// `index-turn.ts` tells it from a panic.
#[napi(catch_unwind)]
pub fn take_index_turn(path: String, holder: String) -> napi::Result<Option<IndexTurn>> {
    let fail = |error: std::io::Error| napi::Error::from_reason(format!("{path}: {error}"));
    let unnamed = |error: std::io::Error| napi::Error::from_reason(format!("{path}: writing its .holder: {error}"));
    if let Some(parent) = Path::new(&path).parent() {
        crate::cache_folder::made(parent).map_err(fail)?;
    }
    let lock = File::options().create(true).truncate(false).write(true).open(&path).map_err(fail)?;
    match lock.try_lock() {
        Ok(()) => {}
        Err(TryLockError::WouldBlock) => return Ok(None),
        Err(TryLockError::Error(error)) => return Err(fail(error)),
    }
    // A crashed process with this id may have left its file behind; a new one
    // is created rather than an existing path opened, so nothing is followed.
    let written = format!("{path}.holder.{}.tmp", std::process::id());
    match fs::remove_file(&written) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(unnamed(error)),
        _ => {}
    }
    let named = File::options().write(true).create_new(true).open(&written)
        .and_then(|mut file| file.write_all(holder.as_bytes()))
        .and_then(|()| fs::rename(&written, format!("{path}.holder")));
    if let Err(error) = named {
        let _ = fs::remove_file(&written);
        return Err(unnamed(error));
    }
    Ok(Some(IndexTurn { lock: Some(lock) }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::channel;
    use std::time::Duration;

    #[test]
    fn a_look_at_the_file_delays_the_one_that_waits_for_it_and_never_refuses_it() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("runs").to_str().unwrap().to_owned();
        let look = File::create(&path).unwrap();
        look.lock_shared().unwrap();
        let (says, taken) = channel();
        let waits = std::thread::spawn({
            let path = path.clone();
            move || says.send(IndexTurn::waited(&path).unwrap()).unwrap()
        });
        assert!(taken.recv_timeout(Duration::from_millis(100)).is_err());
        drop(look);
        let held = taken.recv_timeout(Duration::from_secs(10)).unwrap();
        waits.join().unwrap();
        assert!(matches!(File::open(&path).unwrap().try_lock_shared(), Err(TryLockError::WouldBlock)));
        drop(held);
    }
}
