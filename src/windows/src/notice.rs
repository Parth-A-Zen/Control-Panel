//! Notifications of Windows. Newer kinds need a shortcut in the Start menu or something in the registry, and without
//! them WebView2 says that it showed one while nothing appears. This older kind, of an icon beside the clock, needs neither.

use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{Manager, WebviewWindow};

/// Shell_NotifyIcon calls this NOTIFYICONDATAW.
#[repr(C)]
struct Icon {
    bytes: u32,
    window: isize,
    id: u32,
    has: u32,
    message: u32,
    icon: isize,
    tip: [u16; 128],
    state: [u32; 2],
    text: [u16; 256],
    version: u32,
    title: [u16; 64],
    kind: u32,
    guid: [u32; 4],
    large: isize,
}

const MESSAGE: u32 = 0x8000 + 77;
const ADD: u32 = 0;
const DELETE: u32 = 2;
/// Of the one on screen. A new number each time, as Windows may still say something about the one before.
static LATEST: AtomicU32 = AtomicU32::new(0);

fn icon(window: isize, id: u32) -> Icon {
    Icon {
        bytes: size_of::<Icon>() as u32, window, id, has: 0, message: MESSAGE, icon: 0, tip: [0; 128], state: [0; 2], text: [0; 256], version: 0, title: [0; 64], kind: 0, guid: [0; 4], large: 0,
    }
}

/// As much as fits, with a zero at the end.
fn fill<const N: usize>(text: &str) -> [u16; N] {
    let mut all = [0; N];
    let mut at = 0;
    for c in text.chars() {
        if at + c.len_utf16() >= N {
            break;
        }
        at += c.encode_utf16(&mut all[at..]).len();
    }
    all
}

pub fn show(window: &WebviewWindow, title: &str, text: &str) {
    hide(window);
    let Ok(handle) = window.hwnd() else { return };
    let handle = handle.0 as isize;
    let mut new = icon(handle, LATEST.fetch_add(1, Ordering::Relaxed) + 1);
    new.tip = fill("Control Panel");
    new.title = fill(title);
    new.text = fill(if text.is_empty() { " " } else { text }); // without any, nothing would be shown
    new.has = 0x1 | 0x2 | 0x4 | 0x10; // message, icon, tip and text
    new.kind = 0x4 | 0x10 | 0x20; // our own icon, no sound, large
    let app = window.clone();
    let _ = window.run_on_main_thread(move || unsafe {
        new.icon = LoadIconW(GetModuleHandleW(std::ptr::null()), 32512); // the number Tauri gives the icon of the app
        new.large = new.icon;
        SetWindowSubclass(handle, heard, 1, Box::into_raw(Box::new(app)) as usize);
        Shell_NotifyIconW(ADD, &new);
    });
}

pub fn hide(window: &WebviewWindow) {
    if let Ok(handle) = window.hwnd() {
        unsafe { Shell_NotifyIconW(DELETE, &icon(handle.0 as isize, LATEST.load(Ordering::Relaxed))) };
    }
}

/// What Windows says about it.
unsafe extern "system" fn heard(window: isize, message: u32, id: usize, what: isize, _: usize, app: usize) -> isize {
    if message == MESSAGE {
        // Clicked, gone, or put away.
        if what == 0x405 {
            crate::open(unsafe { &*(app as *const WebviewWindow) }.app_handle().clone(), "main", "Control Panel");
        }
        if (0x403..=0x405).contains(&what) {
            unsafe { Shell_NotifyIconW(DELETE, &icon(window, id as u32)) };
        }
        return 0;
    }
    unsafe { DefSubclassProc(window, message, id, what) }
}

type Heard = unsafe extern "system" fn(isize, u32, usize, isize, usize, usize) -> isize;
#[link(name = "user32")]
unsafe extern "system" {
    fn LoadIconW(module: isize, id: usize) -> isize;
}
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetModuleHandleW(name: *const u16) -> isize;
}
#[link(name = "shell32")]
unsafe extern "system" {
    fn Shell_NotifyIconW(what: u32, icon: &Icon) -> i32;
}
#[link(name = "comctl32")]
unsafe extern "system" {
    fn SetWindowSubclass(window: isize, heard: Heard, id: usize, app: usize) -> i32;
    fn DefSubclassProc(window: isize, message: u32, id: usize, what: isize) -> isize;
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_long_text_is_cut_between_two_letters() {
        assert_eq!(super::fill::<4>("abc"), [97, 98, 99, 0]);
        assert_eq!(super::fill::<4>("abcd"), [97, 98, 99, 0]);
        assert_eq!(super::fill::<4>("ab😀"), [97, 98, 0, 0]);
        assert_eq!(size_of::<super::Icon>(), 976, "as Windows expects it");
    }
}
