//! Control Panel as a portable Windows app: its windows, and the few things the page may ask for.
#![windows_subsystem = "windows"]

mod folder;
mod notice;

use folder::{Folder, Result, Seen, Trouble, Write, is_in};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::webview::{Color, NewWindowResponse, PageLoadEvent, PermissionKind, PermissionResponse};
use tauri::{AppHandle, http, Manager, PhysicalPosition, PhysicalSize, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::DialogExt;

struct Here {
    /// Data, beside the app. The page only knows it as "", so that a copy of the app uses its own.
    data: PathBuf,
    /// In Data: what WebView2 keeps, where the windows were, and the folders that were chosen.
    private: PathBuf,
    /// Only what was picked in the dialog of Windows can be used, whatever the page asks for.
    picked: Mutex<Vec<PathBuf>>,
    // shortcut: a write whose window closed stays open until the app ends. Its temporary file is cleared later.
    writes: Mutex<HashMap<u32, Write>>,
}

impl Here {
    fn with<T>(&self, root: &str, work: impl FnOnce(Folder) -> Result<T>) -> Result<T> {
        let root = if root.is_empty() { self.data.clone() } else { PathBuf::from(root) };
        if root != self.data && !self.picked.lock().unwrap().contains(&root) {
            return Err(Trouble("NotAllowedError"));
        }
        work(Folder { root: &root, private: &self.private })
    }
    fn write(&self, id: u32) -> Result<Write> {
        self.writes.lock().unwrap().remove(&id).ok_or(Trouble("InvalidStateError"))
    }
}

type Names = Vec<String>;

#[tauri::command(async)]
fn disk_list(here: State<Here>, root: &str, path: Names) -> Result<Vec<Seen>> {
    here.with(root, |f| f.list(&path))
}
#[tauri::command(async)]
fn disk_has(here: State<Here>, root: &str, path: Names) -> Result<bool> {
    here.with(root, |f| f.has(&path))
}
#[tauri::command(async)]
fn disk_about(here: State<Here>, root: &str, path: Names) -> Result<Option<Seen>> {
    here.with(root, |f| f.about(&path))
}
#[tauri::command(async)]
fn disk_read(here: State<Here>, root: &str, path: Names, from: u64) -> Result<Response> {
    here.with(root, |f| f.read(&path, from)).map(Response::new)
}
#[tauri::command(async)]
fn disk_make(here: State<Here>, root: &str, path: Names) -> Result<()> {
    here.with(root, |f| f.make(&path))
}
#[tauri::command(async)]
fn disk_move(here: State<Here>, root: &str, path: Names, to: Names) -> Result<()> {
    here.with(root, |f| f.rename(&path, &to))
}
#[tauri::command(async)]
fn disk_remove(here: State<Here>, root: &str, path: Names) -> Result<()> {
    here.with(root, |f| f.remove(&path))
}
/// Gives back the number to go on with.
#[tauri::command(async)]
fn disk_start(here: State<Here>, root: &str, path: Names) -> Result<u32> {
    let write = here.with(root, |f| f.start(&path))?;
    let mut writes = here.writes.lock().unwrap();
    let id = (0..).find(|n| !writes.contains_key(n)).unwrap();
    writes.insert(id, write);
    Ok(id)
}
/// The piece comes as it is, as JSON would be several times larger.
#[tauri::command(async)]
fn disk_add(here: State<Here>, request: Request) -> Result<()> {
    let id = request.headers().get("write").and_then(|h| h.to_str().ok()?.parse().ok());
    let (Some(id), InvokeBody::Raw(piece)) = (id, request.body()) else { return Err(Trouble("InvalidStateError")) };
    let mut write = here.write(id)?;
    let done = write.add(piece);
    here.writes.lock().unwrap().insert(id, write);
    done
}
#[tauri::command(async)]
fn disk_end(here: State<Here>, id: u32, size: u64) -> Result<Seen> {
    here.write(id)?.end(size)
}
#[tauri::command(async)]
fn disk_stop(here: State<Here>, id: u32) -> Result<()> {
    here.write(id).map(Write::stop)
}

/// Nothing when none was chosen, and "" for Data.
#[tauri::command]
async fn pick(window: WebviewWindow, here: State<'_, Here>) -> Result<Option<String>> {
    let beside = std::env::current_exe()?;
    let chosen = window.dialog().file().set_parent(&window).set_directory(beside.parent().unwrap_or(&beside)).blocking_pick_folder();
    let Some(chosen) = chosen.and_then(|c| c.into_path().ok()) else { return Ok(None) };
    let chosen = fs::canonicalize(chosen)?;
    if chosen == here.data {
        return Ok(Some(String::new()));
    }
    if is_in(&chosen, &here.private) {
        return Err(Trouble("NotAllowedError"));
    }
    let name = chosen.to_str().ok_or(Trouble("TypeError"))?.to_string();
    let mut picked = here.picked.lock().unwrap();
    if !picked.contains(&chosen) {
        picked.push(chosen);
        fs::write(here.private.join("folders.json"), serde_json::to_vec(&*picked).unwrap_or_default())?;
    }
    Ok(Some(name))
}

/// The page has saved everything.
#[tauri::command]
fn close(window: WebviewWindow, day: bool) {
    notice::hide(&window);
    remember(&window, Some(day));
    let _ = window.destroy();
}
#[tauri::command(async)]
fn tell(window: WebviewWindow, title: &str, text: &str) {
    notice::show(&window, title, text);
}
#[tauri::command(async)]
fn untell(window: WebviewWindow) {
    notice::hide(&window);
}

/// A piece of a sound or video, as the player asks for it, so that a large one is never in memory as a whole.
fn play(here: &Here, request: &http::Request<Vec<u8>>) -> Result<http::Response<Vec<u8>>> {
    let said = |name: &str| request.headers().get(name).and_then(|h| h.to_str().ok()).unwrap_or_default();
    // Not for a site in a frame.
    if said("referer") != "http://tauri.localhost/" {
        return Err(Trouble("NotAllowedError"));
    }
    let from: u64 = said("range").trim_start_matches("bytes=").split('-').next().and_then(|n| n.parse().ok()).unwrap_or(0);
    let asked = Url::parse(&request.uri().to_string()).map_err(|_| Trouble("TypeError"))?;
    let mut names = asked.query_pairs().map(|(_, name)| name.into_owned());
    let (root, path) = (names.next().unwrap_or_default(), names.collect::<Names>());
    let (size, piece) = here.with(&root, |f| {
        let size = f.about(&path)?.and_then(|seen| seen.size).ok_or(Trouble("NotFoundError"))?;
        Ok((size, f.read(&path, from)?))
    })?;
    let answer = if piece.is_empty() {
        http::Response::builder().status(416).header("Content-Range", format!("bytes */{size}"))
    } else {
        http::Response::builder().status(206).header("Content-Range", format!("bytes {from}-{}/{size}", from + piece.len() as u64 - 1))
    };
    // A kind that is never shown as a page.
    answer.header("Accept-Ranges", "bytes").header("Content-Type", "application/octet-stream").body(piece).map_err(|_| Trouble("UnknownError"))
}

fn to_front(window: &WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

#[derive(Default, Serialize, Deserialize)]
struct Place {
    at: Option<(i32, i32)>,
    size: Option<(u32, u32)>,
    maximized: bool,
    /// The theme, for a background without a flash until the page is there.
    day: bool,
}

fn place_file(window: &AppHandle, label: &str) -> PathBuf {
    window.state::<Here>().private.join(format!("window {label}.json"))
}
fn place_of(app: &AppHandle, label: &str) -> Place {
    fs::read(place_file(app, label)).ok().and_then(|text| serde_json::from_slice(&text).ok()).unwrap_or_default()
}

fn remember(window: &WebviewWindow, day: Option<bool>) {
    let mut place = place_of(window.app_handle(), window.label());
    place.day = day.unwrap_or(place.day);
    // Otherwise the last normal place stays.
    if !window.is_minimized().unwrap_or(true) {
        place.maximized = window.is_maximized().unwrap_or(false);
        if let (false, Ok(at), Ok(size)) = (place.maximized, window.outer_position(), window.inner_size()) {
            place.at = Some(at.into());
            place.size = Some(size.into());
        }
    }
    let _ = fs::write(place_file(window.app_handle(), window.label()), serde_json::to_vec(&place).unwrap_or_default());
}

/// Opens a window, or brings it to the front if it is open. "main" is the app, any other the tool of that name.
fn open(app: AppHandle, label: &'static str, title: &'static str) {
    // Not in the handler of an event, where Windows cannot make a window.
    std::thread::spawn(move || {
        if let Some(window) = app.get_webview_window(label) {
            return to_front(&window);
        }
        if let Err(e) = make_window(&app, label, title) {
            say(&format!("The window could not be opened. {e}"));
        }
    });
}

fn is_ours(url: &Url) -> bool {
    url.scheme() == "http" && url.host_str() == Some("tauri.localhost")
}

fn make_window(app: &AppHandle, label: &'static str, title: &'static str) -> tauri::Result<()> {
    let place = place_of(app, label);
    let page = if label == "main" { "index.html".into() } else { format!("tools/{label}") };
    let from = app.clone();
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::App(page.into()))
        .title(title)
        .data_directory(std::env::current_exe()?.with_file_name("Data").join("Browser"))
        .background_color(if place.day { Color(0xdc, 0xcd, 0xaa, 255) } else { Color(0x10, 0x12, 0x1a, 255) })
        .inner_size(1280.0, 800.0)
        .min_inner_size(360.0, 560.0)
        .center()
        .visible(false) // it would be white until the page is there
        .on_page_load(|window, page| {
            if page.event() == PageLoadEvent::Finished {
                let _ = window.show();
            }
        })
        .disable_drag_drop_handler() // or no file could be dropped on the page
        .on_navigation(is_ours)
        .on_new_window(move |url, _| {
            match url.path() {
                "/tools/whiteboard" if is_ours(&url) => open(from.clone(), "whiteboard", "Whiteboard"),
                "/tools/notes" if is_ours(&url) => open(from.clone(), "notes", "Notes"),
                _ if !is_ours(&url) && ["http", "https"].contains(&url.scheme()) => {
                    let _ = tauri_plugin_opener::open_url(url, None::<&str>);
                }
                _ => {}
            }
            NewWindowResponse::Deny
        })
        .on_permission_request(|_, kind| match kind {
            PermissionKind::AutomaticDownloads | PermissionKind::Autoplay => PermissionResponse::Allow,
            _ => PermissionResponse::Deny,
        })
        .build()?;

    if let (Some(at), Some(size)) = (place.at, place.size) {
        let (at, size) = (PhysicalPosition::<i32>::from(at), PhysicalSize::<u32>::from(size));
        // Enough of the title has to be on a screen that is still there.
        let reachable = window.available_monitors()?.iter().any(|m| {
            let (left, top) = (m.position().x, m.position().y);
            let (right, bottom) = (left + m.size().width as i32, top + m.size().height as i32);
            at.x + size.width as i32 > left + 100 && at.x < right - 100 && at.y >= top - 10 && at.y < bottom - 60
        });
        if reachable {
            window.set_position(at)?; // first, as another screen can have another scale
            window.set_size(size)?;
        }
    }
    if place.maximized {
        window.maximize()?;
    }
    // Never unseen for long, whatever holds up the page.
    let late = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(4));
        let _ = late.show();
    });

    let asked = Mutex::new(None::<Instant>);
    let closing = window.clone();
    window.on_window_event(move |event| {
        let WindowEvent::CloseRequested { api, .. } = event else { return };
        let mut asked = asked.lock().unwrap();
        // A page that hangs never answers. Then closing once more is enough.
        if asked.is_some_and(|a| a.elapsed() > Duration::from_secs(2)) {
            return remember(&closing, None);
        }
        api.prevent_close();
        if asked.is_none() {
            *asked = Some(Instant::now());
            let _ = closing.eval("dispatchEvent(new Event('app-close'))");
        }
    });
    Ok(())
}

/// Makes Data at the first start, and makes sure that everything can be saved there.
fn data_beside(app: &Path) -> std::io::Result<(PathBuf, PathBuf)> {
    let data = app.join("Data");
    let private = data.join("Browser");
    fs::create_dir_all(&private)?;
    for dir in [&data, &private] {
        let test = dir.join(format!(".control-panel-{}", std::process::id()));
        fs::write(&test, "test")?;
        fs::remove_file(test)?;
    }
    Ok((fs::canonicalize(data)?, fs::canonicalize(private)?))
}

fn say(text: &str) {
    let wide = |t: &str| t.encode_utf16().chain([0]).collect::<Vec<u16>>();
    unsafe { MessageBoxW(0, wide(text).as_ptr(), wide("Control Panel").as_ptr(), 0x30) };
}
#[link(name = "user32")]
unsafe extern "system" {
    fn MessageBoxW(window: isize, text: *const u16, title: *const u16, kind: u32) -> i32;
}

fn main() {
    let beside = std::env::current_exe().ok().and_then(|exe| Some(exe.parent()?.to_path_buf())).unwrap_or_default();
    let Ok((data, private)) = data_beside(&beside) else {
        return say("Control Panel cannot save here, so it did not start.\n\nMove its folder to a place of your own, such as Documents.");
    };
    let mut context = tauri::generate_context!();
    // Two copies in different folders are two apps, which can both be open.
    let mut hash = DefaultHasher::new();
    data.to_string_lossy().to_lowercase().hash(&mut hash);
    context.config_mut().identifier += &format!(".{:x}", hash.finish());

    let picked = fs::read(private.join("folders.json")).ok().and_then(|text| serde_json::from_slice(&text).ok()).unwrap_or_default();
    let started = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| open(app.clone(), "main", "Control Panel")))
        .plugin(tauri_plugin_dialog::init())
        .manage(Here { data, private, picked: Mutex::new(picked), writes: Mutex::default() })
        .invoke_handler(tauri::generate_handler![
            disk_list, disk_has, disk_about, disk_read, disk_make, disk_move, disk_remove, disk_start, disk_add, disk_end, disk_stop, pick, close, tell, untell
        ])
        .register_asynchronous_uri_scheme_protocol("disk", |context, request, answer| {
            let app = context.app_handle().clone();
            std::thread::spawn(move || {
                answer.respond(play(&app.state::<Here>(), &request).unwrap_or_else(|_| http::Response::builder().status(404).body(vec![]).unwrap()));
            });
        })
        .setup(|app| Ok(make_window(app.handle(), "main", "Control Panel")?))
        .run(context);
    if let Err(e) = started {
        say(&format!("Control Panel could not start. {e}"));
    }
}
