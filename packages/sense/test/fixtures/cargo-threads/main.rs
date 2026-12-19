//! Four threads run the same loop at once, each a hundred thousand rounds, so a tape that queued them on every
//! block would hand the tape from one to another throughout.
use std::sync::{Arc, Barrier};
use std::thread;

#[inline(never)]
fn step(at: u64) -> u64 {
    at.wrapping_mul(31).wrapping_add(7)
}

fn main() {
    let start = Arc::new(Barrier::new(4));
    let workers: Vec<_> = (0..4)
        .map(|_| {
            let start = Arc::clone(&start);
            thread::spawn(move || {
                start.wait();
                let mut sum = 0u64;
                for at in 0..100_000u64 {
                    sum = sum.wrapping_add(step(at));
                }
                sum
            })
        })
        .collect();
    let sums: Vec<u64> = workers.into_iter().map(|worker| worker.join().unwrap()).collect();
    assert!(sums.windows(2).all(|pair| pair[0] == pair[1]));
}
