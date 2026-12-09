// Build with rustc --edition 2021 -O project.rs. Commands are in the target guides.
use std::{env, fs, hint::black_box, time::Instant};

type Scan = fn(&[u8], &mut dyn FnMut(usize));

fn scalar(input: &[u8], hit: &mut dyn FnMut(usize)) {
    for (i, &byte) in input.iter().enumerate() {
        if byte == b'\n' {
            hit(i);
        }
    }
}

#[cfg(target_arch = "aarch64")]
mod neon {
    use std::arch::aarch64::*;

    // One bit group per input byte. This mapping is for little-endian lanes.
    #[target_feature(enable = "neon")]
    unsafe fn emit(mask: uint8x16_t, base: usize, hit: &mut dyn FnMut(usize)) {
        let nibbles = vshrn_n_u16::<4>(vreinterpretq_u16_u8(mask));
        let mut bits = vget_lane_u64::<0>(vreinterpret_u64_u8(nibbles));
        while bits != 0 {
            let bit = bits.trailing_zeros();
            hit(base + (bit / 4) as usize);
            bits &= !(0xf_u64 << bit);
        }
    }

    #[target_feature(enable = "neon")]
    pub unsafe fn scan<const GROUP: bool>(input: &[u8], hit: &mut dyn FnMut(usize)) {
        let nl = vdupq_n_u8(b'\n');
        let mut i = 0;
        if GROUP {
            while input.len() - i >= 32 {
                // Both full loads lie in input[i..i+32].
                let p = input.as_ptr().add(i);
                let a = vceqq_u8(vld1q_u8(p), nl);
                let b = vceqq_u8(vld1q_u8(p.add(16)), nl);
                if vmaxvq_u8(vorrq_u8(a, b)) != 0 {
                    emit(a, i, hit);
                    emit(b, i + 16, hit);
                }
                i += 32;
            }
        }
        while input.len() - i >= 16 {
            // The loop guard covers all 16 initialized bytes.
            emit(vceqq_u8(vld1q_u8(input.as_ptr().add(i)), nl), i, hit);
            i += 16;
        }
        super::scalar(&input[i..], &mut |j| hit(i + j));
    }
}

#[cfg(target_arch = "x86_64")]
#[target_feature(enable = "avx2")]
unsafe fn avx2(input: &[u8], hit: &mut dyn FnMut(usize)) {
    use std::arch::x86_64::*;
    let nl = _mm256_set1_epi8(b'\n' as i8);
    let mut i = 0;
    while input.len() - i >= 32 {
        // Unaligned load of one complete initialized block.
        let v = _mm256_loadu_si256(input.as_ptr().add(i).cast());
        let mut bits = _mm256_movemask_epi8(_mm256_cmpeq_epi8(v, nl)) as u32;
        while bits != 0 {
            hit(i + bits.trailing_zeros() as usize);
            bits &= bits - 1;
        }
        i += 32;
    }
    scalar(&input[i..], &mut |j| hit(i + j));
}

fn scanner(name: &str) -> Scan {
    match name {
        "scalar" => scalar,
        #[cfg(all(target_arch = "aarch64", target_endian = "little"))]
        "neon" | "group" if std::arch::is_aarch64_feature_detected!("neon") => {
            // Both function pointers are reachable only after the NEON check.
            if name == "group" {
                |x, f| unsafe { neon::scan::<true>(x, f) }
            } else {
                |x, f| unsafe { neon::scan::<false>(x, f) }
            }
        }
        #[cfg(target_arch = "x86_64")]
        "avx2" if std::arch::is_x86_feature_detected!("avx2") => |x, f| unsafe { avx2(x, f) },
        _ => panic!("scanner {name} unavailable on this process"),
    }
}

// Forward the payload of each K-tab record including its original terminator.
fn emit(row: &[u8], out: &mut Vec<u8>) {
    if let Some(payload) = row.strip_prefix(b"K\t") {
        out.extend_from_slice(payload);
    }
}

fn project(input: &[u8], scan: Scan, offsets: bool, out: &mut Vec<u8>, ends: &mut Vec<usize>) {
    let mut start = 0;
    let mut row = |end: usize| {
        emit(&input[start..=end], out);
        start = end + 1;
    };
    if offsets {
        ends.clear();
        scan(input, &mut |i| ends.push(i));
        ends.iter().copied().for_each(&mut row);
    } else {
        scan(input, &mut row);
    }
    emit(&input[start..], out);
}

fn oracle(input: &[u8]) -> Vec<u8> {
    input
        .split_inclusive(|&b| b == b'\n')
        .filter_map(|line| line.strip_prefix(b"K\t"))
        .flatten()
        .copied()
        .collect()
}

// Deterministic record widths and selection. Input generation is outside timing.
fn fixture(width: usize, keep: usize) -> Vec<u8> {
    assert!(width >= 3 && keep > 0);
    let mut data = Vec::new();
    for index in 0..(16 * 1024 * 1024 / width).max(1) {
        data.extend_from_slice(if index % keep == 0 { b"K\t" } else { b"D\t" });
        data.resize(data.len() + width - 3, b'x');
        data.push(b'\n');
    }
    data
}

fn main() {
    let args: Vec<_> = env::args().skip(1).collect();
    let [engine, mode, repetitions, source @ ..] = args.as_slice() else {
        panic!("ENGINE fused|offsets REPS WIDTH KEEP_EVERY or ENGINE fused|offsets REPS FILE");
    };
    let data = match source {
        [file] => fs::read(file).expect("read corpus"),
        [width, keep] => fixture(width.parse().unwrap(), keep.parse().unwrap()),
        _ => panic!("supply FILE or WIDTH KEEP_EVERY"),
    };
    let scan = scanner(engine);
    let offsets = match mode.as_str() {
        "offsets" => true,
        "fused" => false,
        _ => panic!("use offsets or fused"),
    };
    let reps: usize = repetitions.parse().unwrap();
    assert!(reps > 0 && !data.is_empty());
    let mut out = Vec::new();
    let mut ends = Vec::new();
    project(&data, scan, offsets, &mut out, &mut ends);
    assert_eq!(out.as_slice(), oracle(&data).as_slice(), "wrong projection");

    let start = Instant::now();
    for _ in 0..reps {
        out.clear();
        project(black_box(&data), scan, offsets, &mut out, &mut ends);
        black_box(out.as_slice());
    }
    let ns_byte = start.elapsed().as_secs_f64() * 1e9 / (reps as f64 * data.len() as f64);
    println!("engine={engine} mode={mode} input={} output={} scratch_capacity_bytes={} ns/input_byte={ns_byte:.3}",
        data.len(), out.len(), ends.capacity() * size_of::<usize>());
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn positions_and_projection_match_across_lanes_and_tails() {
        let mut engines = vec!["scalar"];
        #[cfg(all(target_arch = "aarch64", target_endian = "little"))]
        if std::arch::is_aarch64_feature_detected!("neon") {
            engines.extend(["neon", "group"]);
        }
        #[cfg(target_arch = "x86_64")]
        if std::arch::is_x86_feature_detected!("avx2") {
            engines.push("avx2");
        }
        let text = b"K\t\xff\0\nD\tx\r\n\nK\tlonger\nK\tlast".repeat(6);
        for engine in engines {
            let scan = scanner(engine);
            for offset in 0..32 {
                for len in 0..=96 {
                    let bytes = &text[offset..offset + len];
                    let expected: Vec<_> = bytes
                        .iter()
                        .enumerate()
                        .filter_map(|(i, &b)| (b == b'\n').then_some(i))
                        .collect();
                    let mut hits = Vec::new();
                    scan(bytes, &mut |i| hits.push(i));
                    assert_eq!(hits, expected);
                    for offsets in [true, false] {
                        let mut out = Vec::new();
                        project(bytes, scan, offsets, &mut out, &mut Vec::new());
                        assert_eq!(out, oracle(bytes));
                    }
                }
            }
        }
    }
}
