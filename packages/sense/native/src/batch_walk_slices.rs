//! A wave read a slice at a time, each slice resolved while the next is read.

// compass: variance-authority.reach.source-index

use crate::git::Oid;

/// Reads `wave` `slice` files at a time and resolves each slice while the next is read.
/// Reads parse on the cores and resolves wait on the file system's path lookups, so
/// neither waits for the other's whole wave. `settling` takes each slice as soon
/// as it is resolved, on the resolving thread, with where the slice starts in the
/// wave, its rows, its kept flags and its targets: what it returns is all the
/// wave keeps of the slice, one answer per slice in the wave's order, so a caller
/// that keeps less than a read holds no more than a slice of reads at a time.
pub(super) fn read_resolved<'w, R, T, S>(
    wave: &'w [String],
    slice: usize,
    oids: Vec<Option<Oid>>,
    reading: impl Fn(&'w [String], Vec<Option<Oid>>) -> (Vec<R>, Vec<bool>),
    resolving: impl Fn(&'w [String], &[R]) -> Vec<T> + Sync,
    settling: impl Fn(usize, &'w [String], Vec<R>, &[bool], Vec<T>) -> S + Sync,
) -> Vec<S>
where
    R: Send + Sync,
    T: Send,
    S: Send,
{
    let mut settled = Vec::new();
    let (mut slices, mut oids) = (wave.chunks(slice.max(1)), oids.into_iter());
    let (resolving, settling) = (&resolving, &settling);
    let mut previous: Option<(usize, &'w [String], Vec<R>, Vec<bool>)> = None;
    let mut start = 0;
    loop {
        let next = slices.next();
        if next.is_none() && previous.is_none() {
            return settled;
        }
        let (fresh, resolved) = std::thread::scope(|scope| {
            let resolved = previous.take().map(|(start, files, rows, kept)| {
                scope.spawn(move || {
                    let targets = resolving(files, &rows);
                    settling(start, files, rows, &kept, targets)
                })
            });
            let fresh = next.map(|files| (files, reading(files, oids.by_ref().take(files.len()).collect())));
            (fresh, resolved.map(|thread| thread.join().unwrap_or_else(|panic| std::panic::resume_unwind(panic))))
        });
        settled.extend(resolved);
        if let Some((files, (rows, kept))) = fresh {
            previous = Some((start, files, rows, kept));
            start += files.len();
        }
    }
}
