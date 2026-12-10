//! The bytes a value is kept as on disk when it is not JSON: little-endian
//! integers, length-prefixed UTF-8, a presence byte before anything optional,
//! and a count before any list. The dependency lexicon keeps its entries in
//! it, the code map its state, and `variance index` the listing it hands its
//! follow-ups process.

// compass: variance-authority.reach.relations

#[derive(Default)]
pub(crate) struct Out {
    pub bytes: Vec<u8>,
}

impl Out {
    pub fn u8(&mut self, value: u8) { self.bytes.push(value); }

    pub fn u32(&mut self, value: u32) { self.bytes.extend_from_slice(&value.to_le_bytes()); }

    pub fn u64(&mut self, value: u64) { self.bytes.extend_from_slice(&value.to_le_bytes()); }

    pub fn str(&mut self, value: &str) {
        self.u32(value.len() as u32);
        self.bytes.extend_from_slice(value.as_bytes());
    }

    pub fn opt<T>(&mut self, value: Option<T>, write: impl FnOnce(&mut Self, T)) {
        match value {
            None => self.u8(0),
            Some(value) => { self.u8(1); write(self, value); }
        }
    }

    pub fn list<T>(&mut self, values: &[T], mut write: impl FnMut(&mut Self, &T)) {
        self.u32(values.len() as u32);
        for value in values { write(self, value); }
    }
}

pub(crate) struct In<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> In<'a> {
    pub fn new(bytes: &'a [u8]) -> Self { Self { bytes, at: 0 } }

    pub fn at(&self) -> usize { self.at }

    pub fn done(&self) -> bool { self.at == self.bytes.len() }

    fn take(&mut self, length: usize) -> Option<&'a [u8]> {
        let taken = self.bytes.get(self.at..self.at.checked_add(length)?)?;
        self.at += length;
        Some(taken)
    }

    pub fn u8(&mut self) -> Option<u8> { self.take(1).map(|bytes| bytes[0]) }

    pub fn u32(&mut self) -> Option<u32> {
        self.take(4).map(|bytes| u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]))
    }

    pub fn u64(&mut self) -> Option<u64> { self.take(8).map(|bytes| u64::from_le_bytes(bytes.try_into().expect("eight bytes"))) }

    pub fn str(&mut self) -> Option<&'a str> {
        let length = self.u32()? as usize;
        std::str::from_utf8(self.take(length)?).ok()
    }

    pub fn string(&mut self) -> Option<String> { self.str().map(str::to_owned) }

    /// `Some(None)` is a value written absent; `None` is bytes that do not read.
    pub fn opt<T>(&mut self, read: impl FnOnce(&mut Self) -> Option<T>) -> Option<Option<T>> {
        match self.u8()? {
            0 => Some(None),
            1 => read(self).map(Some),
            _ => None,
        }
    }

    pub fn list<T>(&mut self, mut read: impl FnMut(&mut Self) -> Option<T>) -> Option<Vec<T>> {
        let count = self.u32()? as usize;
        // A count no byte could back is a torn or foreign blob, not a reason to reserve gigabytes.
        let mut values = Vec::with_capacity(count.min(self.bytes.len() - self.at));
        for _ in 0..count { values.push(read(self)?); }
        Some(values)
    }
}
