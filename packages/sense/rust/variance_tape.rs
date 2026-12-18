//! The tape a Rust test's story is read from: SanitizerCoverage's callbacks,
//! linked into every executable `variance cargo` builds for stories.
//!
//! rustc places a guard on every basic block of the workspace's crates
//! (`-C passes=sancov-module` with `trace-pc-guard` and `pc-table`, on stable)
//! and calls `__sanitizer_cov_trace_pc_guard` each time one runs. This file
//! numbers the guards, appends each one hit to the process's tape in the order
//! hit, and writes the table that says where each guard is:
//!
//! - `$VARIANCE_AUTHORITY_TAPE/<pid>.tape`: each guard hit, a little-endian `u32`, numbered from 1, up to [`LIMIT`]
//!   of them, and before the hits of each thread that writes after another, [`THREAD`] with the thread's number,
//!   counted from 0 in the order threads first wrote; as the process exits, a `0`, then as `u64`s how many hits the
//!   limit left off and how many were written by threads past the [`THREADS`] it tells apart. A tape without that
//!   end is one whose process did not exit, and may have lost what it held.
//! - `$VARIANCE_AUTHORITY_TAPE/<pid>.pcs`: per image, in the order its guards were numbered,
//!   `[load base, guards, path length]` as `u64`s, its path padded to 8 bytes,
//!   then each guard's `[pc, flags]` as `u64`s, flag 1 on a function's entry.
//!
//! The addon reads both (`native/src/rust_story.rs`). One tape serves every
//! thread, under one lock, and says which thread wrote each hit, so each
//! thread's order is read apart from the others'.
//!
//! It is compiled by itself, as an object with no `std` and no panic, so it
//! links into any crate that links the platform's C library. Without the
//! variable, as a build script or a test listing runs, it writes nothing.

#![no_std]

use core::ptr::{addr_of, addr_of_mut, null};
use core::sync::atomic::{AtomicBool, AtomicU32, Ordering};

extern "C" {
    fn getenv(name: *const u8) -> *const u8;
    fn open(path: *const u8, flags: i32, ...) -> i32;
    fn write(fd: i32, buf: *const u8, n: usize) -> isize;
    fn getpid() -> i32;
    fn atexit(f: extern "C" fn()) -> i32;
    fn dladdr(addr: *const u8, info: *mut DlInfo) -> i32;
    fn snprintf(buf: *mut u8, n: usize, format: *const u8, ...) -> i32;
    fn strlen(text: *const core::ffi::c_char) -> usize;
    fn pthread_self() -> usize;
}

#[repr(C)]
struct DlInfo {
    fname: *const u8,
    fbase: *const u8,
    sname: *const u8,
    saddr: *const u8,
}

/// `O_WRONLY | O_CREAT | O_TRUNC`, as each platform spells it.
#[cfg(target_vendor = "apple")]
const CREATE: i32 = 0x0601;
#[cfg(not(target_vendor = "apple"))]
const CREATE: i32 = 0x0241;

const HELD: usize = 1 << 16;
static mut HOLD: [u32; HELD] = [0; HELD];
static mut LENGTH: usize = 0;
static mut TAPE: i32 = -1;
static mut TABLE: i32 = -1;
static mut LAST: usize = 0;
/// The most hits a tape keeps, a gigabyte of them: past it the story says how many it left off, not the disk full.
const LIMIT: u64 = 1 << 28;
static mut HITS: u64 = 0;
/// The bit that marks a word as the number of the thread whose hits follow, not a guard.
const THREAD: u32 = 1 << 31;
/// The most threads a tape tells apart: the hits of any past them are written as the last one's, and counted.
const THREADS: usize = 4096;
/// Each thread that has written, by its number, and the number of the one that wrote last.
static mut WRITERS: [usize; THREADS] = [0; THREADS];
static mut WRITTEN: usize = 0;
static mut WRITER: usize = usize::MAX;
static mut MIXED: u64 = 0;
static NEXT: AtomicU32 = AtomicU32::new(0);
static LOCK: AtomicBool = AtomicBool::new(false);
static REGISTERED: AtomicBool = AtomicBool::new(false);

fn lock() {
    while LOCK.swap(true, Ordering::Acquire) {
        core::hint::spin_loop();
    }
}

fn unlock() {
    LOCK.store(false, Ordering::Release);
}

/// `$VARIANCE_AUTHORITY_TAPE/<pid>.<suffix>`, opened for writing, or -1 without the variable.
unsafe fn create(suffix: &[u8]) -> i32 {
    let directory = getenv(b"VARIANCE_AUTHORITY_TAPE\0".as_ptr());
    if directory.is_null() {
        return -1;
    }
    let mut path = [0u8; 4096];
    snprintf(path.as_mut_ptr(), path.len(), b"%s/%d.%s\0".as_ptr(), directory, getpid(), suffix.as_ptr());
    open(path.as_ptr(), CREATE, 0o644)
}

/// Write what the tape holds. Called under the lock.
unsafe fn flush() {
    if TAPE == -1 {
        TAPE = create(b"tape\0");
        // Opened once: a process without the variable tries no more.
        if TAPE == -1 {
            TAPE = -2;
        }
    }
    // A write that cannot finish ends the tape: without its trailer, the story it was is told as lost.
    if TAPE >= 0 && !whole(TAPE, addr_of!(HOLD) as *const u8, LENGTH * 4) {
        TAPE = -2;
    }
    LENGTH = 0;
}

/// Write all `n` bytes at `from`, a short write continued, or say it could not.
unsafe fn whole(fd: i32, from: *const u8, n: usize) -> bool {
    let mut done = 0;
    while done < n {
        let wrote = write(fd, from.add(done), n - done);
        if wrote <= 0 {
            return false;
        }
        done += wrote as usize;
    }
    true
}

/// Append a word. Called under the lock.
unsafe fn held(word: u32) {
    if LENGTH == HELD {
        flush();
    }
    *(*addr_of_mut!(HOLD)).get_unchecked_mut(LENGTH) = word;
    LENGTH += 1;
}

/// The number of the thread running, given it when it first writes.
unsafe fn numbered() -> usize {
    let thread = pthread_self();
    let writers = &mut *addr_of_mut!(WRITERS);
    match writers[..WRITTEN].iter().position(|writer| *writer == thread) {
        Some(number) => number,
        None if WRITTEN < THREADS => {
            writers[WRITTEN] = thread;
            WRITTEN += 1;
            WRITTEN - 1
        }
        None => THREADS - 1,
    }
}

extern "C" fn flushed() {
    lock();
    unsafe {
        let left = HITS.saturating_sub(LIMIT);
        for word in [0, left as u32, (left >> 32) as u32, MIXED as u32, (MIXED >> 32) as u32] {
            held(word);
        }
        flush();
    }
    unlock();
}

#[no_mangle]
pub unsafe extern "C" fn __sanitizer_cov_trace_pc_guard_init(start: *mut u32, stop: *mut u32) {
    if start == stop || *start != 0 {
        return;
    }
    let mut at = start;
    while at < stop {
        *at = NEXT.fetch_add(1, Ordering::Relaxed) + 1;
        at = at.add(1);
    }
    if !REGISTERED.swap(true, Ordering::Relaxed) {
        atexit(flushed);
    }
}

#[no_mangle]
pub unsafe extern "C" fn __sanitizer_cov_pcs_init(start: *const usize, stop: *const usize) {
    if start as usize == LAST {
        return;
    }
    LAST = start as usize;
    if TABLE == -1 {
        TABLE = create(b"pcs\0");
    }
    if TABLE < 0 {
        return;
    }
    let mut info = DlInfo { fname: null(), fbase: null(), sname: null(), saddr: null() };
    dladdr(start as *const u8, &mut info);
    let path = if info.fname.is_null() { 0 } else { strlen(info.fname as *const core::ffi::c_char) };
    let bytes = stop as usize - start as usize;
    let head = [info.fbase as u64, (bytes / 16) as u64, path as u64];
    let pad = [0u8; 8];
    let written = whole(TABLE, head.as_ptr() as *const u8, 24)
        && whole(TABLE, info.fname, path)
        && whole(TABLE, pad.as_ptr(), (8 - path % 8) % 8)
        && whole(TABLE, start as *const u8, bytes);
    // A table cut short places no guard rightly: the tape it was for ends too, and its story is told as lost.
    if !written {
        TABLE = -2;
        lock();
        TAPE = -2;
        unlock();
    }
}

#[no_mangle]
pub unsafe extern "C" fn __sanitizer_cov_trace_pc_guard(guard: *mut u32) {
    let number = *guard;
    if number == 0 {
        return;
    }
    lock();
    HITS += 1;
    if HITS <= LIMIT {
        let thread = pthread_self();
        let writers = &*addr_of!(WRITERS);
        let writer = if WRITER != usize::MAX && writers[WRITER] == thread { WRITER } else { numbered() };
        if writers[writer] != thread {
            MIXED += 1;
        }
        if writer != WRITER {
            WRITER = writer;
            held(THREAD | writer as u32);
        }
        held(number);
    }
    unlock();
}
