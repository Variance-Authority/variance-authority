//! Memory for one pairing: a pointer that only moves up, started over by every
//! call, so nothing is freed one piece at a time and nothing outlives a call.
//! The judge needs none of it: `judge.ts` lays its memory out.

use core::alloc::{GlobalAlloc, Layout};
use core::arch::wasm32::{memory_grow, memory_size};
use core::ptr::{addr_of_mut, null_mut};

const PAGE: usize = 65536;

struct Bump;

#[global_allocator]
static HEAP: Bump = Bump;

/// The first free byte. A module without threads has one caller at a time.
static mut NEXT: usize = 0;

/// # Safety
/// Nothing allocated before the call is used after it, and nothing else lies at or past `at`.
pub unsafe fn start(at: usize) {
    *addr_of_mut!(NEXT) = at;
}

unsafe impl GlobalAlloc for Bump {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let next = addr_of_mut!(NEXT);
        let at = (*next).next_multiple_of(layout.align());
        let Some(end) = at.checked_add(layout.size()) else { return null_mut() };
        let missing = end.div_ceil(PAGE).saturating_sub(memory_size(0));
        if missing > 0 && memory_grow(0, missing) == usize::MAX {
            return null_mut();
        }
        *next = end;
        at as *mut u8
    }

    unsafe fn dealloc(&self, _: *mut u8, _: Layout) {}
}
