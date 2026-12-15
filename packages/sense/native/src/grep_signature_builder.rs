//! The same per-file trigrams, accumulated across bounded input buffers.
use super::{place, probes, BITS_PER_RUN, BREAK, KEPT, PLACES, RUNS};

pub(crate) struct Signature {
    held: [u64; RUNS.div_ceil(64)],
    distinct: usize,
    key: usize,
    length: usize,
}

impl Signature {
    pub(crate) fn new() -> Self { Self { held: [0; RUNS.div_ceil(64)], distinct: 0, key: 0, length: 0 } }

    pub(crate) fn saw(&mut self, bytes: &[u8]) {
        for &byte in bytes {
            match KEPT[byte as usize] {
                0 => {},
                b'\n' | BREAK => self.length = 0,
                kept => {
                    self.key = (self.key * PLACES + place(kept)) % RUNS;
                    self.length += 1;
                    if self.length >= 3 {
                        let (word, bit) = (self.key / 64, 1u64 << (self.key % 64));
                        self.distinct += usize::from(self.held[word] & bit == 0);
                        self.held[word] |= bit;
                    }
                }
            }
        }
    }

    pub(crate) fn finish(self) -> Vec<u32> {
        let mut words = vec![0u32; (self.distinct * BITS_PER_RUN).div_ceil(32)];
        let bits = words.len() * 32;
        for (at, &each) in self.held.iter().enumerate() {
            let mut rest = each;
            while rest != 0 {
                let key = at * 64 + rest.trailing_zeros() as usize;
                rest &= rest - 1;
                for bit in probes(key as u32, bits) { words[bit / 32] |= 1 << (bit % 32); }
            }
        }
        words
    }
}
