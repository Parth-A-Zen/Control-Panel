//! A folder on the computer, with the promises of the `Disk` in src/storage/disk.ts.
//! Nothing outside of `Folder::root` can be reached, whatever the page asks for.

use serde::Serialize;
use std::fs::{self, File, Metadata, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write as _};
use std::os::windows::{ffi::OsStrExt, fs::OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// The name of an error, as `reason` in src/storage/sync.ts knows them.
#[derive(Debug, PartialEq, Serialize)]
pub struct Trouble(pub &'static str);
pub type Result<T> = std::result::Result<T, Trouble>;

const MISSING: Trouble = Trouble("NotFoundError");
const REFUSED: Trouble = Trouble("NotAllowedError");
const BAD_NAME: Trouble = Trouble("TypeError");
const OTHER_KIND: Trouble = Trouble("TypeMismatchError");

impl From<io::Error> for Trouble {
    fn from(e: io::Error) -> Self {
        // The numbers are those of Windows, see "System Error Codes".
        match e.raw_os_error() {
            Some(2 | 3 | 15 | 21 | 53 | 55 | 64 | 67) => MISSING,
            Some(5 | 19) => REFUSED,
            Some(32 | 33) => Trouble("NoModificationAllowedError"),
            Some(39 | 112 | 1295) => Trouble("QuotaExceededError"),
            Some(80 | 183) => Trouble("InvalidModificationError"),
            Some(123 | 161 | 206) => BAD_NAME,
            _ => Trouble("UnknownError"),
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Seen {
    name: String,
    /// Not there for a folder, as with `changed`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub changed: Option<u64>,
}

fn seen(name: String, about: &Metadata) -> Seen {
    let time = about.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).unwrap_or_default();
    let file = !about.is_dir();
    Seen { name, size: file.then_some(about.len()), changed: file.then_some(time.as_millis() as u64) }
}

/// How much is read at once.
const PIECE: u64 = 8_000_000;

/// A plain name that Windows allows, and not a way to somewhere else, a stream (":") or a device.
fn usable(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
    let numbered = |d| stem.strip_prefix(d).is_some_and(|n| n.chars().count() == 1 && "0123456789¹²³".contains(n));
    let device = ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"].contains(&stem.as_str()) || numbered("COM") || numbered("LPT");
    !name.is_empty() && !device && !name.ends_with(['.', ' ']) && !name.chars().any(|c| c < ' ' || r#"<>:"/\|?*"#.contains(c))
}

/// What Windows and Chrome keep for themselves.
fn hidden(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    name == "desktop.ini" || name == "thumbs.db" || name.ends_with(".crswap")
}

fn is_temporary(name: &str) -> bool {
    name.strip_prefix(".control-panel-").and_then(|n| n.strip_suffix(".tmp")).is_some_and(|n| n.len() == 32 && n.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// Left from a write that never ended. One that is under way may be of another copy of the app, so only old ones go.
fn clear_old(entry: &fs::DirEntry) {
    let old = entry.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|e| e > Duration::from_secs(3600)));
    if old {
        let _ = fs::remove_file(entry.path());
    }
}

/// Whether `path` is `folder` or in it. For Windows, capitals make no difference.
pub fn is_in(path: &Path, folder: &Path) -> bool {
    let lower = |p: &Path| PathBuf::from(p.to_string_lossy().to_lowercase());
    lower(path).starts_with(lower(folder))
}

pub struct Folder<'a> {
    pub root: &'a Path,
    /// The app's own, which the page may never reach.
    pub private: &'a Path,
}

pub struct Write {
    file: File,
    temporary: PathBuf,
    to: PathBuf,
}

impl Folder<'_> {
    /// Where a path leads. An error only if it may not be used, or if the folder itself is gone. What it leads to does not have to be there.
    fn place(&self, path: &[String]) -> Result<PathBuf> {
        fs::metadata(self.root)?;
        let mut at = self.root.to_path_buf();
        for name in path {
            // A link can lead out of the folder.
            if fs::symlink_metadata(&at).is_ok_and(|m| m.is_symlink()) {
                return Err(REFUSED);
            }
            if !usable(name) {
                return Err(BAD_NAME);
            }
            at.push(name);
        }
        if is_in(&at, self.private) { Err(REFUSED) } else { Ok(at) }
    }

    /// As above, for something in the folder that is no link itself.
    fn thing(&self, path: &[String]) -> Result<PathBuf> {
        let at = self.place(path)?;
        if path.is_empty() || fs::symlink_metadata(&at).is_ok_and(|m| m.is_symlink()) { Err(REFUSED) } else { Ok(at) }
    }

    pub fn list(&self, path: &[String]) -> Result<Vec<Seen>> {
        let at = if path.is_empty() { self.place(path)? } else { self.thing(path)? };
        let all = match fs::read_dir(&at).map_err(Trouble::from) {
            Err(MISSING) => return Ok(vec![]),
            all => all?,
        };
        let mut found = vec![];
        for entry in all {
            let entry = entry?;
            // What the page could not ask for is not shown either.
            let Ok(name) = entry.file_name().into_string() else { continue };
            if is_temporary(&name) {
                clear_old(&entry);
                continue;
            }
            let about = entry.metadata()?;
            if !hidden(&name) && usable(&name) && !about.is_symlink() && !is_in(&entry.path(), self.private) {
                found.push(seen(name, &about));
            }
        }
        Ok(found)
    }

    /// Also true for a link, so that nothing takes its place.
    pub fn has(&self, path: &[String]) -> Result<bool> {
        match fs::symlink_metadata(self.place(path)?).map_err(Trouble::from) {
            Err(MISSING) => Ok(false),
            about => about.map(|_| true),
        }
    }

    /// Nothing when there is no such file.
    pub fn about(&self, path: &[String]) -> Result<Option<Seen>> {
        match fs::metadata(self.thing(path)?).map_err(Trouble::from) {
            Err(MISSING) => Ok(None),
            Ok(about) if about.is_dir() => Err(OTHER_KIND),
            about => Ok(Some(seen(path.last().cloned().unwrap_or_default(), &about?))),
        }
    }

    pub fn read(&self, path: &[String], from: u64) -> Result<Vec<u8>> {
        let mut file = File::open(self.thing(path)?)?;
        file.seek(SeekFrom::Start(from))?;
        let mut piece = Vec::with_capacity(PIECE.min(file.metadata()?.len().saturating_sub(from)) as usize);
        file.take(PIECE).read_to_end(&mut piece)?;
        Ok(piece)
    }

    pub fn start(&self, path: &[String]) -> Result<Write> {
        let to = self.thing(path)?;
        let dir = to.parent().ok_or(REFUSED)?;
        match fs::metadata(&to) {
            Ok(about) if about.is_dir() => return Err(OTHER_KIND),
            // Not for new files, as there can be thousands of them in one folder.
            Ok(_) => fs::read_dir(dir)?.flatten().filter(|e| e.file_name().to_str().is_some_and(is_temporary)).for_each(|e| clear_old(&e)),
            Err(_) => {}
        }
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos() as u64;
        let temporary = dir.join(format!(".control-panel-{:016x}{now:016x}.tmp", std::process::id()));
        // Others may look at it, but not delete it.
        let file = OpenOptions::new().write(true).create_new(true).share_mode(1).open(&temporary)?;
        Ok(Write { file, temporary, to })
    }

    pub fn make(&self, path: &[String]) -> Result<()> {
        for end in 1..=path.len() {
            let at = self.thing(&path[..end])?;
            match fs::create_dir(&at) {
                Err(_) if at.is_dir() => {}
                made => made?,
            }
        }
        Ok(())
    }

    pub fn rename(&self, from: &[String], to: &[String]) -> Result<()> {
        let wide = |p: PathBuf| p.as_os_str().encode_wide().chain([0]).collect::<Vec<u16>>();
        let (from, to) = (wide(self.thing(from)?), wide(self.thing(to)?));
        // fs::rename replaces what is there. Without flags, this does not.
        if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 0) } == 0 { Err(io::Error::last_os_error().into()) } else { Ok(()) }
    }

    pub fn remove(&self, path: &[String]) -> Result<()> {
        let at = self.thing(path)?;
        // A link in it goes, and what it leads to stays.
        Ok(if fs::symlink_metadata(&at)?.is_dir() { fs::remove_dir_all(at) } else { fs::remove_file(at) }?)
    }
}

impl Write {
    pub fn add(&mut self, piece: &[u8]) -> Result<()> {
        Ok(self.file.write_all(piece)?)
    }

    /// All or nothing: only a whole file that is safely on the disk takes the place of the old one.
    pub fn end(self, size: u64) -> Result<Seen> {
        let Write { file, temporary, to } = self;
        let done = (|| {
            file.sync_all()?;
            if file.metadata()?.len() != size {
                return Err(Trouble("UnknownError"));
            }
            drop(file);
            if let Err(e) = fs::rename(&temporary, &to) {
                // "Access denied" is also said of a file that is open elsewhere. Asking for the right to delete it tells which it is.
                return Err(OpenOptions::new().access_mode(0x10000).open(&to).err().unwrap_or(e).into());
            }
            let name = to.file_name().unwrap_or_default().to_string_lossy().into_owned();
            Ok(seen(name, &fs::metadata(&to)?))
        })();
        if done.is_err() {
            let _ = fs::remove_file(&temporary);
        }
        done
    }

    pub fn stop(self) {
        drop(self.file);
        let _ = fs::remove_file(self.temporary);
    }
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn MoveFileExW(from: *const u16, to: *const u16, flags: u32) -> i32;
}
