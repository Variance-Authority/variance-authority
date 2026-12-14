//! The memory a variance process may hold: it warns past half its limit and
//! stops itself at the limit, so a defect that grows without bound fails one
//! command instead of taking the machine with it.
//!
//! Each process starts this at its entry: the standalone binary's `main`, which
//! is also the index worker's, and `bin.ts` through the addon. Not when the
//! addon loads, because the instrument loads it inside an adopter's test
//! workers, whose memory is theirs.
//!
//! A thread samples the process's own footprint, because only that counts every
//! allocator in it: Rust's, the system `malloc` the C grammars use, and V8's
//! heap. macOS reports `phys_footprint`, which counts compressed pages as held;
//! resident size does not, and a runaway compresses long before it is resident.
//! Linux reports resident plus swapped. A thread rather than a timer in Node,
//! because a synchronous addon call holds Node's only thread for as long as it
//! runs. `setrlimit` is no answer: macOS enforces neither `RLIMIT_AS` nor
//! `RLIMIT_RSS`, and a refused allocation deep in native code aborts without
//! saying what limit it met.
//!
//! Windows is not measured: its footprint needs a Win32 call this crate does
//! not link, so there the guard reads the limit and watches nothing.

// compass: variance-authority.report.agent-surface

use std::time::Duration;

use napi_derive::napi;

/// The limit unless `VARIANCE_AUTHORITY_MEMORY_LIMIT` names another: 20 GiB.
/// Up to about 5 GiB is what a large checkout needs, and 10 GiB, where the
/// warning starts, is already a defect.
const LIMIT_MIB: u64 = 20 * 1024;

/// The variable that moves the limit, in MiB; the warning moves with it, at half.
const VARIABLE: &str = "VARIANCE_AUTHORITY_MEMORY_LIMIT";

/// How often the thread looks. A runaway measured at 0.5 GiB a second overshoots
/// the limit by about a tenth of a GiB, and one look costs microseconds.
const EVERY: Duration = Duration::from_millis(200);

/// The exit code of a stop: the CLI's code for a run that did not happen as
/// configured, which it gives every defect of its own.
const STOPPED: i32 = 2;

const MIB: u64 = 1024 * 1024;

/// What one look at the footprint says.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Said {
    Nothing,
    Warn(String),
    Stop(String),
}

/// What a process holding `held` bytes, under `limit` MiB, says about it; a
/// process that `warned` already says nothing until it reaches the limit.
pub(crate) fn said(command: &str, held: u64, limit: u64, warned: bool) -> Said {
    let mib = held / MIB;
    if held >= limit * MIB {
        return Said::Stop(format!(
            "{command}: stopped itself holding {mib} MiB of memory, past its limit of {limit} MiB ({VARIABLE}). \
             This is a defect in variance, not in your project.\n"
        ));
    }
    if !warned && held >= limit * MIB / 2 {
        return Said::Warn(format!(
            "{command}: holds {mib} MiB of memory, past half its limit of {limit} MiB; \
             it stops itself at the limit ({VARIABLE}). This is a defect in variance, not in your project.\n"
        ));
    }
    Said::Nothing
}

/// The limit in MiB: the variable's, when it names a whole number above 0.
pub(crate) fn limit(set: Option<&str>) -> Result<u64, String> {
    let Some(set) = set else { return Ok(LIMIT_MIB) };
    match set.parse::<u64>() {
        Ok(mib) if mib > 0 && mib.checked_mul(MIB).is_some() => Ok(mib),
        _ => Err(format!("{VARIABLE} is `{set}`, not a whole number of MiB above 0.")),
    }
}

/// Watch this process for the rest of its life, as `command`: one look now, so
/// a process already past its limit stops before it answers, then one every
/// [`EVERY`] on a thread of its own. Started once; a second call adds nothing.
/// Refuses a limit it cannot read, and the caller ends the process with it.
pub fn guard(command: &str) -> Result<(), String> {
    use std::sync::atomic::{AtomicBool, Ordering};
    static STARTED: AtomicBool = AtomicBool::new(false);
    let limit = limit(std::env::var(VARIABLE).ok().as_deref())?;
    if STARTED.swap(true, Ordering::SeqCst) || footprint().is_none() {
        return Ok(());
    }
    let command = command.to_owned();
    let warned = look(&command, limit, false);
    let started = std::thread::Builder::new().name("memory-ceiling".into()).spawn(move || {
        let mut warned = warned;
        loop {
            std::thread::sleep(EVERY);
            warned = look(&command, limit, warned);
        }
    });
    started.map(drop).map_err(|error| format!("the memory guard could not start: {error}"))
}

/// One look: warns or stops as [`said`] says, and whether it has warned.
fn look(command: &str, limit: u64, warned: bool) -> bool {
    let Some(held) = footprint() else { return warned };
    match said(command, held, limit, warned) {
        Said::Nothing => warned,
        Said::Warn(line) => {
            write_stderr(&line);
            true
        }
        Said::Stop(line) => {
            write_stderr(&line);
            stop()
        }
    }
}

/// Straight to the descriptor: another thread may hold the standard library's
/// lock on stderr for as long as it likes.
#[cfg(any(target_os = "macos", target_os = "linux"))]
fn write_stderr(line: &str) {
    let mut left = line.as_bytes();
    while !left.is_empty() {
        // SAFETY: `left` is a live slice, and descriptor 2 is written, never closed, here.
        let wrote = unsafe { libc::write(2, left.as_ptr().cast(), left.len()) };
        if wrote <= 0 {
            return;
        }
        left = &left[wrote as usize..];
    }
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn write_stderr(line: &str) {
    eprint!("{line}");
}

/// Ends the process at once, from whichever thread looked: no destructor and no
/// exit handler runs, since the threads they would wait on are the runaway.
#[cfg(any(target_os = "macos", target_os = "linux"))]
fn stop() -> ! {
    // SAFETY: `_exit` takes no pointer and returns nothing; it is async-signal-safe.
    unsafe { libc::_exit(STOPPED) }
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn stop() -> ! {
    std::process::exit(STOPPED)
}

/// The bytes this process holds, compressed pages included.
#[cfg(target_os = "macos")]
fn footprint() -> Option<u64> {
    let mut info = std::mem::MaybeUninit::<libc::rusage_info_v2>::zeroed();
    // SAFETY: `info` is large enough for the flavor asked, and written by the call alone.
    let read = unsafe { libc::proc_pid_rusage(libc::getpid(), libc::RUSAGE_INFO_V2, info.as_mut_ptr().cast()) };
    // SAFETY: a call that returned 0 filled `info`.
    (read == 0).then(|| unsafe { info.assume_init() }.ri_phys_footprint)
}

/// The bytes this process holds, resident or swapped.
#[cfg(target_os = "linux")]
fn footprint() -> Option<u64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let kib = |field: &str| -> Option<u64> {
        let line = status.lines().find(|line| line.starts_with(field))?;
        line[field.len()..].trim().trim_end_matches("kB").trim().parse().ok()
    };
    Some((kib("VmRSS:")? + kib("VmSwap:").unwrap_or(0)) * 1024)
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn footprint() -> Option<u64> {
    None
}

/// Watch this Node process as `command`; throws the refusal of a limit it cannot read.
/// bound: one look at this process's footprint
#[napi(js_name = "guardMemory", catch_unwind)]
pub fn guard_napi(command: String) -> napi::Result<()> {
    guard(&command).map_err(napi::Error::from_reason)
}

#[cfg(test)]
#[path = "memory_ceiling_tests.rs"]
mod tests;
