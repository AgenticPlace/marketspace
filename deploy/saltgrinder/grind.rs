// SPDX-License-Identifier: MIT
//! grind.rs: finds salts whose contract address has a chosen beginning or end. One source, built twice by build.sh:
//! for the gated page (WebAssembly, one copy per core) and as a command (`grind`). It only computes; it holds no key.
//!
//! Two kinds of salt, because the launches use two factories:
//!   create3d  salt = keccak(label), label = stem + counter in base 36. ns = keccak(deployer ++ salt);
//!             proxy = keccak(ff ++ factory ++ ns ++ keccak(proxy code))[12..]; address = keccak(d6 94 ++ proxy ++ 01)[12..]
//!             (contracts/create3d/src/Create3d.sol). The address does not depend on the contract's code or arguments.
//!   registry  salt = keccak(keccak("UserRegistry") ++ node ++ version), version = the counter. outer = keccak(deployer
//!             ++ salt, both as 32-byte words); address = keccak(ff ++ factory ++ outer ++ keccak(clone code ++ logic ++
//!             outer))[12..] (ENS's VerifiableFactory.sol, published at 0x6b9bcaad92b05ed24d3e01950048b73e8633053f).
#![cfg_attr(target_arch = "wasm32", no_std)]

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

const RC: [u64; 24] = [
    0x0000000000000001, 0x0000000000008082, 0x800000000000808a, 0x8000000080008000, 0x000000000000808b, 0x0000000080000001,
    0x8000000080008081, 0x8000000000008009, 0x000000000000008a, 0x0000000000000088, 0x0000000080008009, 0x000000008000000a,
    0x000000008000808b, 0x800000000000008b, 0x8000000000008089, 0x8000000000008003, 0x8000000000008002, 0x8000000000000080,
    0x000000000000800a, 0x800000008000000a, 0x8000000080008081, 0x8000000000008080, 0x0000000080000001, 0x8000000080008008,
];

/// keccak-f[1600], each round written out.
#[inline(always)]
fn permute(s: &mut [u64; 25]) {
    let [mut a0, mut a1, mut a2, mut a3, mut a4, mut a5, mut a6, mut a7, mut a8, mut a9, mut a10, mut a11, mut a12, mut a13, mut a14, mut a15, mut a16, mut a17, mut a18, mut a19, mut a20, mut a21, mut a22, mut a23, mut a24] = *s;
    for rc in RC {
        let c0 = a0 ^ a5 ^ a10 ^ a15 ^ a20;
        let c1 = a1 ^ a6 ^ a11 ^ a16 ^ a21;
        let c2 = a2 ^ a7 ^ a12 ^ a17 ^ a22;
        let c3 = a3 ^ a8 ^ a13 ^ a18 ^ a23;
        let c4 = a4 ^ a9 ^ a14 ^ a19 ^ a24;
        let d0 = c4 ^ c1.rotate_left(1);
        let d1 = c0 ^ c2.rotate_left(1);
        let d2 = c1 ^ c3.rotate_left(1);
        let d3 = c2 ^ c4.rotate_left(1);
        let d4 = c3 ^ c0.rotate_left(1);
        let b0 = (a0 ^ d0).rotate_left(0); let b16 = (a5 ^ d0).rotate_left(36); let b7 = (a10 ^ d0).rotate_left(3); let b23 = (a15 ^ d0).rotate_left(41); let b14 = (a20 ^ d0).rotate_left(18);
        let b10 = (a1 ^ d1).rotate_left(1); let b1 = (a6 ^ d1).rotate_left(44); let b17 = (a11 ^ d1).rotate_left(10); let b8 = (a16 ^ d1).rotate_left(45); let b24 = (a21 ^ d1).rotate_left(2);
        let b20 = (a2 ^ d2).rotate_left(62); let b11 = (a7 ^ d2).rotate_left(6); let b2 = (a12 ^ d2).rotate_left(43); let b18 = (a17 ^ d2).rotate_left(15); let b9 = (a22 ^ d2).rotate_left(61);
        let b5 = (a3 ^ d3).rotate_left(28); let b21 = (a8 ^ d3).rotate_left(55); let b12 = (a13 ^ d3).rotate_left(25); let b3 = (a18 ^ d3).rotate_left(21); let b19 = (a23 ^ d3).rotate_left(56);
        let b15 = (a4 ^ d4).rotate_left(27); let b6 = (a9 ^ d4).rotate_left(20); let b22 = (a14 ^ d4).rotate_left(39); let b13 = (a19 ^ d4).rotate_left(8); let b4 = (a24 ^ d4).rotate_left(14);
        a0 = b0 ^ (!b1 & b2); a1 = b1 ^ (!b2 & b3); a2 = b2 ^ (!b3 & b4); a3 = b3 ^ (!b4 & b0); a4 = b4 ^ (!b0 & b1);
        a5 = b5 ^ (!b6 & b7); a6 = b6 ^ (!b7 & b8); a7 = b7 ^ (!b8 & b9); a8 = b8 ^ (!b9 & b5); a9 = b9 ^ (!b5 & b6);
        a10 = b10 ^ (!b11 & b12); a11 = b11 ^ (!b12 & b13); a12 = b12 ^ (!b13 & b14); a13 = b13 ^ (!b14 & b10); a14 = b14 ^ (!b10 & b11);
        a15 = b15 ^ (!b16 & b17); a16 = b16 ^ (!b17 & b18); a17 = b17 ^ (!b18 & b19); a18 = b18 ^ (!b19 & b15); a19 = b19 ^ (!b15 & b16);
        a20 = b20 ^ (!b21 & b22); a21 = b21 ^ (!b22 & b23); a22 = b22 ^ (!b23 & b24); a23 = b23 ^ (!b24 & b20); a24 = b24 ^ (!b20 & b21);
        a0 ^= rc;
    }
    *s = [a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15, a16, a17, a18, a19, a20, a21, a22, a23, a24];
}
/// keccak-256 of at most 135 bytes: one block, which is all an address needs.
fn keccak(m: &[u8]) -> [u8; 32] {
    let mut b = [0u8; 136]; b[..m.len()].copy_from_slice(m); b[m.len()] = 1; b[135] |= 0x80;
    let mut a = [0u64; 25];
    for i in 0..17 { let mut w = [0u8; 8]; w.copy_from_slice(&b[i * 8..i * 8 + 8]); a[i] = u64::from_le_bytes(w); }
    permute(&mut a);
    let mut o = [0u8; 32]; for i in 0..4 { o[i * 8..i * 8 + 8].copy_from_slice(&a[i].to_le_bytes()); } o
}

#[derive(Clone, Copy)]
#[repr(C)]
pub struct Job {
    pub deployer: [u8; 20], pub factory: [u8; 20],
    pub fixed: [u8; 32],              // create3d: keccak(proxy code). registry: the node
    pub logic: [u8; 20],              // registry: the factory's proxyLogic
    pub stem: [u8; 64],
    pub want: [u8; 40], pub care: [u8; 40], // one nibble each, and whether it matters
    pub kind: u8, pub stem_len: u8,
}
pub const EMPTY: Job = Job { deployer: [0; 20], factory: [0; 20], fixed: [0; 32], logic: [0; 20], stem: [0; 64], want: [0; 40], care: [0; 40], kind: 0, stem_len: 0 };

pub fn address(j: &Job, i: u64) -> [u8; 20] {
    let mut c2 = [0u8; 85]; c2[0] = 0xff; c2[1..21].copy_from_slice(&j.factory);
    let mut out = [0u8; 20];
    if j.kind == 0 {
        let mut l = [0u8; 80]; let mut n = (j.stem_len as usize).min(64); l[..n].copy_from_slice(&j.stem[..n]);
        let mut d = [0u8; 13]; let mut k = 0; let mut v = i;
        loop { let r = (v % 36) as u8; d[k] = if r < 10 { b'0' + r } else { b'a' + r - 10 }; k += 1; v /= 36; if v == 0 { break; } }
        while k > 0 { k -= 1; l[n] = d[k]; n += 1; }
        let mut ns = [0u8; 52]; ns[..20].copy_from_slice(&j.deployer); ns[20..].copy_from_slice(&keccak(&l[..n]));
        c2[21..53].copy_from_slice(&keccak(&ns)); c2[53..].copy_from_slice(&j.fixed);
        let mut r = [0u8; 23]; r[0] = 0xd6; r[1] = 0x94; r[2..22].copy_from_slice(&keccak(&c2)[12..]); r[22] = 1;
        out.copy_from_slice(&keccak(&r)[12..]);
    } else {
        // keccak("UserRegistry")
        const USER_REGISTRY: [u8; 32] = USER_REGISTRY_HASH;
        let mut s = [0u8; 96]; s[..32].copy_from_slice(&USER_REGISTRY); s[32..64].copy_from_slice(&j.fixed); s[88..].copy_from_slice(&i.to_be_bytes());
        let mut o = [0u8; 64]; o[12..32].copy_from_slice(&j.deployer); o[32..].copy_from_slice(&keccak(&s)); let outer = keccak(&o);
        let mut p = [0u8; 87]; p[..20].copy_from_slice(&[0x3d, 0x60, 0x4d, 0x80, 0x60, 0x0a, 0x3d, 0x39, 0x81, 0xf3, 0x36, 0x3d, 0x3d, 0x37, 0x3d, 0x3d, 0x3d, 0x36, 0x3d, 0x73]);
        p[20..40].copy_from_slice(&j.logic); p[40..55].copy_from_slice(&[0x5a, 0xf4, 0x3d, 0x82, 0x80, 0x3e, 0x90, 0x3d, 0x91, 0x60, 0x2b, 0x57, 0xfd, 0x5b, 0xf3]); p[55..].copy_from_slice(&outer);
        c2[21..53].copy_from_slice(&outer); c2[53..].copy_from_slice(&keccak(&p));
        out.copy_from_slice(&keccak(&c2)[12..]);
    }
    out
}
const USER_REGISTRY_HASH: [u8; 32] = *include_bytes!("user_registry.hash");

/// The first counter in start..start+count whose address fits, or u64::MAX.
pub fn search(j: &Job, start: u64, count: u64) -> u64 {
    let (mut w, mut m) = ([0u8; 20], [0u8; 20]);
    for n in 0..40 { if j.care[n] != 0 { let s = if n & 1 == 0 { 4 } else { 0 }; w[n >> 1] |= (j.want[n] & 15) << s; m[n >> 1] |= 15 << s; } }
    let mut i = start;
    while i < start + count { let a = address(j, i); if (0..20).all(|k| a[k] & m[k] == w[k]) { return i; } i += 1; }
    u64::MAX
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    static mut JOB: Job = EMPTY;
    static mut OUT: [u8; 20] = [0; 20];
    #[no_mangle] pub extern "C" fn job() -> *mut u8 { core::ptr::addr_of_mut!(JOB) as *mut u8 }
    #[no_mangle] pub extern "C" fn out() -> *const u8 { core::ptr::addr_of!(OUT) as *const u8 }
    /// Fills OUT with the address at counter i.
    #[no_mangle] pub extern "C" fn at(i: f64) { unsafe { let j = *core::ptr::addr_of!(JOB); *core::ptr::addr_of_mut!(OUT) = address(&j, i as u64); } }
    /// The first hit in i..i+n, or -1. Counters stay far below 2^53.
    #[no_mangle] pub extern "C" fn find(i: f64, n: f64) -> f64 { let j = unsafe { *core::ptr::addr_of!(JOB) }; let r = search(&j, i as u64, n as u64); if r == u64::MAX { -1.0 } else { r as f64 } }
}

#[cfg(not(target_arch = "wasm32"))]
fn main() {
    use std::sync::{atomic::{AtomicU64, AtomicUsize, Ordering::Relaxed}, Arc, Mutex};
    let a: Vec<String> = std::env::args().skip(1).collect();
    let flag = |n: &str| a.iter().position(|x| x == n).and_then(|i| a.get(i + 1)).cloned();
    let hex = |s: &str| -> Vec<u8> { let s = s.trim_start_matches("0x").to_lowercase(); assert!(s.len() % 2 == 0, "odd hex"); (0..s.len() / 2).map(|i| u8::from_str_radix(&s[2 * i..2 * i + 2], 16).expect("hex")).collect() };
    let need = |n: &str| flag(n).unwrap_or_else(|| { eprintln!("grind --kind create3d|registry --deployer 0x --factory 0x (--stem label. | --node 0x --logic 0x) [--start hex] [--end hex] [--hits n] [--threads n] [--from n]\n  use deploy/saltgrinder/grind.py, which fills these in from the launch plan\nmissing {n}"); std::process::exit(2) });
    let mut j = EMPTY;
    j.deployer.copy_from_slice(&hex(&need("--deployer"))); j.factory.copy_from_slice(&hex(&need("--factory")));
    if need("--kind") == "registry" { j.kind = 1; j.fixed.copy_from_slice(&hex(&need("--node"))); j.logic.copy_from_slice(&hex(&need("--logic"))); }
    else { let s = need("--stem"); assert!(s.len() <= 64, "stem too long"); j.stem_len = s.len() as u8; j.stem[..s.len()].copy_from_slice(s.as_bytes());
        j.fixed = keccak(&hex("67363d3d37363d34f03d5260086018f3")); }
    let show = move |i: u64| { let ad: String = address(&j, i).iter().map(|b| format!("{b:02x}")).collect();
        let mut v = i; let mut d = vec![]; loop { d.push(b"0123456789abcdefghijklmnopqrstuvwxyz"[(v % 36) as usize]); v /= 36; if v == 0 { break; } } d.reverse();
        let l = if j.kind == 1 { i.to_string() } else { String::from_utf8_lossy(&j.stem[..j.stem_len as usize]).into_owned() + &String::from_utf8(d).unwrap() }; format!("{{\"salt\":\"{l}\",\"address\":\"0x{ad}\"}}") };
    if let Some(i) = flag("--at") { println!("{}", show(i.parse().unwrap())); return; }
    let nib = |c: char| c.to_digit(16).expect("hex digit") as u8; let (st, en) = (flag("--start").unwrap_or_default(), flag("--end").unwrap_or_default());
    assert!(!st.is_empty() || !en.is_empty(), "give --start or --end"); assert!(st.len() + en.len() <= 40, "too long");
    let mut job = j; for (k, c) in st.chars().enumerate() { job.want[k] = nib(c); job.care[k] = 1; } for (k, c) in en.chars().enumerate() { let p = 40 - en.len() + k; job.want[p] = nib(c); job.care[p] = 1; }
    let hits: usize = flag("--hits").map_or(3, |x| x.parse().unwrap()); let threads = flag("--threads").map_or_else(|| std::thread::available_parallelism().map_or(1, |n| n.get()), |x| x.parse().unwrap());
    let next = Arc::new(AtomicU64::new(flag("--from").map_or(0, |x| x.parse().unwrap()))); let first = next.load(Relaxed); let (found, lock, t0) = (Arc::new(AtomicUsize::new(0)), Arc::new(Mutex::new(())), std::time::Instant::now());
    let hs: Vec<_> = (0..threads).map(|_| { let (next, found, lock) = (next.clone(), found.clone(), lock.clone()); std::thread::spawn(move || { const N: u64 = 1 << 16;
        while found.load(Relaxed) < hits { let s = next.fetch_add(N, Relaxed); let mut i = s; while i < s + N { let r = search(&job, i, s + N - i); if r == u64::MAX { break; } let _g = lock.lock(); if found.fetch_add(1, Relaxed) < hits { println!("{}", show(r)); } i = r + 1; } } }) }).collect();
    for h in hs { h.join().unwrap(); }
    let n = next.load(Relaxed) - first; eprintln!("{} tried in {:.1} s, {:.2} million a second", n, t0.elapsed().as_secs_f64(), n as f64 / 1e6 / t0.elapsed().as_secs_f64());
}
