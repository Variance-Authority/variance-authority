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
//!   counted from 0 in the order threads first ran; as the process exits, a `0`, then as `u64`s how many hits the
//!   limit left off, and how many hits came from
//!   threads past the [`THREADS`] it tells apart. A tape without that
//!   end is one whose process did not exit, and may have lost what it held.
//! - `$VARIANCE_AUTHORITY_TAPE/<pid>.pcs`: per image, in the order its guards were numbered,
//!   `[load base, guards, path length]` as `u64`s, its path padded to 8 bytes,
//!   then each guard's `[pc, flags]` as `u64`s, flag 1 on a function's entry.
//!
//! The addon reads both (`native/src/rust_story.rs`). One tape serves every
//! thread and says which thread wrote each hit, so each thread's order is read
//! apart from the others'. A hit takes no lock: each thread holds its own hits
//! and takes the tape's lock only to write them, a buffer at a time, so threads
//! running at once do not queue on every block. A thread writes its number as it
//! first runs a block, so the threads are told in the order they began.
//!
//! It is compiled by itself, as an object with no `std` and no panic, so it
//! links into any crate that links the platform's C library. Without the
//! variable, as a build script or a test listing runs, it writes nothing.

#![no_std]

use core::ptr::{addr_of, addr_of_mut, null, null_mut};
use core::sync::atomic::{AtomicBool, AtomicPtr, AtomicU32, AtomicU64, AtomicUsize, Ordering};

/// A key of the C library's thread-specific values, as each platform spells it.
#[cfg(target_vendor = "apple")]
type Key = usize;
#[cfg(not(target_vendor = "apple"))]
type Key = u32;

extern "C" {
    fn getenv(name: *const u8) -> *const u8;
    fn open(path: *const u8, flags: i32, ...) -> i32;
    fn write(fd: i32, buf: *const u8, n: usize) -> isize;
    fn getpid() -> i32;
    fn atexit(f: extern "C" fn()) -> i32;
    fn dladdr(addr: *const u8, info: *mut DlInfo) -> i32;
    fn snprintf(buf: *mut u8, n: usize, format: *const u8, ...) -> i32;
    fn strlen(text: *const core::ffi::c_char) -> usize;
    fn malloc(size: usize) -> *mut u8;
    fn free(held: *mut u8);
    fn pthread_key_create(key: *mut Key, destructor: Option<extern "C" fn(*mut u8)>) -> i32;
    fn pthread_getspecific(key: Key) -> *mut u8;
    fn pthread_setspecific(key: Key, value: *const u8) -> i32;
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

/// The hits a thread holds before it writes them: 64 KiB.
const HELD: usize = 1 << 14;
/// One thread's hits not yet written, and its number. Only its thread appends; the length is atomic because the
/// exit handler flushes the threads still running.
struct Held {
    words: [u32; HELD],
    length: AtomicUsize,
    /// Its hits after the limit, counted, not held.
    left: AtomicU64,
    number: u32,
}
/// What a thread past [`THREADS`] holds: its hits are counted as mixed, and it takes no number.
const OVER: *mut Held = 1 as *mut Held;
static mut TAPE: i32 = -1;
static mut TABLE: i32 = -1;
static mut LAST: usize = 0;
/// The most hits a tape keeps, a gigabyte of them: past it the story says how many it left off, not the disk full.
const LIMIT: u64 = 1 << 28;
/// Hits written, and hits the limit left off. Changed under the lock.
static mut WRITTEN_HITS: u64 = 0;
static mut LEFT: u64 = 0;
/// The limit is reached or the tape ended: a thread counts its hits and holds none.
/// The trailer is written. Changed under the lock.
static mut ENDED: bool = false;
static FULL: AtomicBool = AtomicBool::new(false);
/// The bit that marks a word as the number of the thread whose hits follow, not a guard.
const THREAD: u32 = 1 << 31;
/// The most threads a tape tells apart: the hits of any past them are counted, not written.
const THREADS: usize = 4096;
/// Each thread's held hits, by its number, and how many threads have run a block.
static HOLDERS: [AtomicPtr<Held>; THREADS] = [const { AtomicPtr::new(null_mut()) }; THREADS];
static STARTED: AtomicUsize = AtomicUsize::new(0);
/// The thread whose hits the tape wrote last. Changed under the lock.
static mut WRITER: u32 = u32::MAX;
static MIXED: AtomicU64 = AtomicU64::new(0);
static NEXT: AtomicU32 = AtomicU32::new(0);
static LOCK: AtomicBool = AtomicBool::new(false);
static REGISTERED: AtomicBool = AtomicBool::new(false);
static mut KEY: Key = 0;
static KEYED: AtomicBool = AtomicBool::new(false);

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

/// Write `n` words at `from` to the tape, opening it first. Called under the lock.
unsafe fn put(from: *const u32, n: usize) {
    if TAPE == -1 {
        TAPE = create(b"tape\0");
        // Opened once: a process without the variable tries no more.
        if TAPE == -1 {
            TAPE = -2;
        }
    }
    // A write that cannot finish ends the tape: without its trailer, the story it was is told as lost.
    if TAPE >= 0 && !whole(TAPE, from as *const u8, n * 4) {
        TAPE = -2;
    }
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

/// Say that thread `number`'s hits follow, unless its were the last written. Called under the lock.
unsafe fn marked(number: u32) {
    if WRITER != number {
        WRITER = number;
        put(&(THREAD | number), 1);
    }
}

/// Write what a thread holds, as far as the limit lets, and count the rest. Called under the lock.
unsafe fn flush(held: *mut Held) {
    LEFT += (*held).left.swap(0, Ordering::Relaxed);
    let length = (*held).length.swap(0, Ordering::Acquire);
    if length == 0 || ENDED {
        return;
    }
    let room = LIMIT.saturating_sub(WRITTEN_HITS).min(length as u64) as usize;
    LEFT += (length - room) as u64;
    if room < length {
        FULL.store(true, Ordering::Relaxed);
    }
    if room > 0 {
        WRITTEN_HITS += room as u64;
        marked((*held).number);
        put(addr_of!((*held).words) as *const u32, room);
    }
}

/// The running thread's held hits, made as it first runs a block, or [`OVER`] past [`THREADS`].
#[cold]
unsafe fn begun() -> *mut Held {
    let number = STARTED.fetch_add(1, Ordering::Relaxed);
    let held = if number < THREADS { malloc(core::mem::size_of::<Held>()) as *mut Held } else { null_mut() };
    if held.is_null() {
        pthread_setspecific(KEY, OVER as *const u8);
        return OVER;
    }
    (*held).length = AtomicUsize::new(0);
    (*held).left = AtomicU64::new(0);
    (*held).number = number as u32;
    HOLDERS[number].store(held, Ordering::Release);
    pthread_setspecific(KEY, held as *const u8);
    // Its number now, so the threads are told in the order they first ran.
    lock();
    marked(number as u32);
    unlock();
    held
}

/// A thread that ends writes what it holds, and holds no more.
extern "C" fn ended(held: *mut u8) {
    let held = held as *mut Held;
    if held == OVER {
        return;
    }
    lock();
    unsafe {
        flush(held);
        HOLDERS[(*held).number as usize].store(null_mut(), Ordering::Relaxed);
    }
    unlock();
    unsafe { free(held as *mut u8) };
}

extern "C" fn flushed() {
    lock();
    unsafe {
        // The threads still running write no more: what each holds goes to the tape now.
        for holder in &HOLDERS[..STARTED.load(Ordering::Relaxed).min(THREADS)] {
            let held = holder.load(Ordering::Acquire);
            if !held.is_null() {
                flush(held);
            }
        }
        let mixed = MIXED.load(Ordering::Relaxed);
        let trailer = [0, LEFT as u32, (LEFT >> 32) as u32, mixed as u32, (mixed >> 32) as u32];
        put(trailer.as_ptr(), trailer.len());
        // The tape is ended: a thread still running past this writes nothing after the trailer.
        ENDED = true;
        FULL.store(true, Ordering::Relaxed);
    }
    unlock();
}

#[no_mangle]
pub unsafe extern "C" fn __sanitizer_cov_trace_pc_guard_init(start: *mut u32, stop: *mut u32) {
    if !KEYED.swap(true, Ordering::AcqRel) {
        pthread_key_create(addr_of_mut!(KEY), Some(ended));
    }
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
    let mut held = pthread_getspecific(KEY) as *mut Held;
    if held.is_null() {
        held = begun();
    }
    if held == OVER {
        MIXED.fetch_add(1, Ordering::Relaxed);
        return;
    }
    if FULL.load(Ordering::Relaxed) {
        // Only this thread adds to its own count: a load and a store, no read-modify-write.
        let left = &(*held).left;
        left.store(left.load(Ordering::Relaxed) + 1, Ordering::Relaxed);
        return;
    }
    let mut length = (*held).length.load(Ordering::Relaxed);
    if length == HELD {
        lock();
        flush(held);
        unlock();
        length = 0;
    }
    *(*addr_of_mut!((*held).words)).get_unchecked_mut(length) = number;
    // Release: the exit handler that takes the length reads the word it counts.
    (*held).length.store(length + 1, Ordering::Release);
}
