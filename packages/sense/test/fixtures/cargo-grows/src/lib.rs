/// Each item once, in the order first seen: every item is looked for in what was kept before it.
pub fn dedupe(items: &[u32]) -> Vec<u32> {
    let mut seen = Vec::new();
    for item in items {
        if !contains(&seen, *item) {
            seen.push(*item);
        }
    }
    seen
}

fn contains(seen: &[u32], item: u32) -> bool {
    for each in seen {
        if *each == item {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    // One function of the test file run at three sizes: one family, as one `it.each` body is.
    fn grows(n: u32) {
        assert_eq!(super::dedupe(&(0..n).collect::<Vec<_>>()).len(), n as usize);
    }

    #[test]
    fn at_8() {
        grows(8)
    }

    #[test]
    fn at_16() {
        grows(16)
    }

    #[test]
    fn at_32() {
        grows(32)
    }
}
