//! The font families installed on this Mac, for Settings' font pickers (interface font and
//! reading font). Asked of Core Text once and kept for the rest of the run.
//!
//! No new crate: Core Text is linked as a system framework and the Core Foundation helpers
//! come from `core-foundation-sys`, which the app already uses (`tray.rs`).

use std::sync::OnceLock;

use serde::Serialize;

/// One family as the picker shows it.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Family {
    pub name: String,
    /// Every character is the same width (a `mono` chip in the picker).
    pub mono: bool,
}

static FAMILIES: OnceLock<Vec<Family>> = OnceLock::new();

/// Installed families, sorted for display, hidden system families (".SF…") left out.
#[tauri::command]
pub fn font_families() -> Vec<Family> {
    FAMILIES.get_or_init(read).clone()
}

#[cfg(target_os = "macos")]
fn read() -> Vec<Family> {
    use core_foundation_sys::array::{CFArrayGetCount, CFArrayGetValueAtIndex, CFArrayRef};
    use core_foundation_sys::base::{CFRelease, CFTypeRef};
    use core_foundation_sys::string::{
        CFStringGetCString, CFStringGetLength, CFStringRef, kCFStringEncodingUTF8,
    };
    use std::ffi::{CStr, c_void};

    #[link(name = "CoreText", kind = "framework")]
    unsafe extern "C" {
        fn CTFontManagerCopyAvailableFontFamilyNames() -> CFArrayRef;
        fn CTFontCreateWithName(name: CFStringRef, size: f64, matrix: *const c_void) -> CFTypeRef;
        fn CTFontGetSymbolicTraits(font: CFTypeRef) -> u32;
    }
    const MONO_SPACE: u32 = 1 << 10; // kCTFontTraitMonoSpace

    let mut out = Vec::new();
    // SAFETY: Core Text returns a retained CFArray of CFStrings (released below); each string
    // is only borrowed from the array, and each font made here is released after use.
    unsafe {
        let names = CTFontManagerCopyAvailableFontFamilyNames();
        if names.is_null() {
            return out;
        }
        for i in 0..CFArrayGetCount(names) {
            let s = CFArrayGetValueAtIndex(names, i) as CFStringRef;
            if s.is_null() {
                continue;
            }
            let mut buf = vec![0u8; (CFStringGetLength(s) as usize) * 4 + 1];
            if CFStringGetCString(
                s,
                buf.as_mut_ptr().cast(),
                buf.len() as _,
                kCFStringEncodingUTF8,
            ) == 0
            {
                continue;
            }
            let Ok(name) =
                CStr::from_bytes_until_nul(&buf).map(|c| c.to_string_lossy().into_owned())
            else {
                continue;
            };
            if name.starts_with('.') || name.is_empty() {
                continue;
            }
            let font = CTFontCreateWithName(s, 12.0, std::ptr::null());
            let mono = !font.is_null() && CTFontGetSymbolicTraits(font) & MONO_SPACE != 0;
            if !font.is_null() {
                CFRelease(font);
            }
            out.push(Family { name, mono });
        }
        CFRelease(names as CFTypeRef);
    }
    out.dedup_by(|a, b| a.name == b.name);
    out
}

#[cfg(not(target_os = "macos"))]
fn read() -> Vec<Family> {
    Vec::new()
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    /// Every Mac has Helvetica and Menlo; Menlo is monospaced, Helvetica isn't.
    #[test]
    fn lists_installed_families() {
        let list = font_families();
        let find = |n: &str| list.iter().find(|f| f.name == n).cloned();
        assert_eq!(find("Menlo").map(|f| f.mono), Some(true));
        assert_eq!(find("Helvetica").map(|f| f.mono), Some(false));
        assert!(list.iter().all(|f| !f.name.starts_with('.')));
    }
}
