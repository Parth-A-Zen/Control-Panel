//! On real folders in the temporary folder of Windows.
#![allow(dead_code)]
#[path = "../src/folder.rs"]
mod folder;

use folder::{Folder, Result, Trouble, is_in};
use std::fs::{self, File, OpenOptions};
use std::os::windows::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime};

fn p(path: &str) -> Vec<String> {
    path.split('/').filter(|n| !n.is_empty()).map(String::from).collect()
}
fn no<T>(name: &'static str) -> Result<T> {
    Err(Trouble(name))
}

/// `Data` with a `Browser` in it, beside an `outside` that nothing may reach.
struct Place(PathBuf);
impl Place {
    fn new(name: &str) -> Self {
        let at = std::env::temp_dir().join(format!("control-panel-test-{}-{name}", std::process::id()));
        fs::create_dir_all(at.join("Data/Browser")).unwrap();
        fs::create_dir_all(at.join("outside")).unwrap();
        fs::write(at.join("outside/secret.txt"), "secret").unwrap();
        fs::write(at.join("Data/Browser/own.txt"), "own").unwrap();
        Place(fs::canonicalize(at).unwrap())
    }
    fn data(&self) -> PathBuf {
        self.0.join("Data")
    }
    fn try_with<T>(&self, work: impl FnOnce(Folder) -> T) -> T {
        work(Folder { root: &self.data(), private: &self.data().join("Browser") })
    }
    fn write(&self, path: &str, text: &str) -> Result<()> {
        self.try_with(|f| {
            let mut write = f.start(&p(path))?;
            write.add(text.as_bytes())?;
            write.end(text.len() as u64).map(|_| ())
        })
    }
    fn text(&self, path: &str) -> String {
        fs::read_to_string(self.data().join(path)).unwrap()
    }
    fn names(&self, path: &str) -> Vec<String> {
        let mut all: Vec<String> = fs::read_dir(self.data().join(path)).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
        all.sort();
        all
    }
    fn listed(&self, path: &str) -> String {
        let mut all: Vec<String> = self.try_with(|f| f.list(&p(path))).unwrap().iter().map(|s| serde_json::to_value(s).unwrap()["name"].as_str().unwrap().to_string()).collect();
        all.sort();
        all.join(" ")
    }
    fn junction(&self, at: &str, to: &Path) {
        let plain = |p: &Path| p.to_string_lossy().trim_start_matches(r"\\?\").replace('/', r"\");
        assert!(Command::new("cmd").args(["/c", "mklink", "/J", &plain(&self.data().join(at)), &plain(to)]).output().unwrap().status.success());
    }
}
impl Drop for Place {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn names_that_lead_elsewhere_are_refused_by_everything() {
    let at = Place::new("names");
    let bad = [
        "..", ".", "", "a/b", r"a\b", r"..\outside", "C:", "C:x", r"C:\Windows", "/etc", "a:b", "a.txt::$DATA", "NUL", "nul.txt", "Con", "aux .txt", "COM1", "lpt9.log", "COM¹", "CONIN$", "a.", "a ", "a?", "a*", "a|b",
        "a\"", "<a", "a\n", "a\0",
    ];
    for name in bad {
        for path in [vec![name.to_string()], vec!["ok".into(), name.into()], vec![name.to_string(), "secret.txt".into()]] {
            at.try_with(|f| {
                assert_eq!(f.list(&path), no("TypeError"), "{path:?}");
                assert_eq!(f.has(&path), no("TypeError"), "{path:?}");
                assert_eq!(f.about(&path), no("TypeError"), "{path:?}");
                assert_eq!(f.read(&path, 0), no("TypeError"), "{path:?}");
                assert_eq!(f.start(&path).map(|_| ()), no("TypeError"), "{path:?}");
                assert_eq!(f.rename(&path, &p("x")), no("TypeError"), "{path:?}");
                assert_eq!(f.rename(&p("x"), &path), no("TypeError"), "{path:?}");
                assert_eq!(f.remove(&path), no("TypeError"), "{path:?}");
                assert_eq!(f.make(&path), no("TypeError"), "{path:?}");
            });
        }
    }
    for name in ["a.b.c", ".git", "comet", "COM10", "console", "Ünï 日本", "a (2).txt", "con-a"] {
        assert_eq!(at.write(name, "x"), Ok(()), "{name}");
    }
}

#[test]
fn what_belongs_to_the_app_cannot_be_reached() {
    let at = Place::new("private");
    for path in ["Browser", "browser/own.txt", "BROWSER/new.txt"] {
        at.try_with(|f| {
            assert_eq!(f.has(&p(path)), no("NotAllowedError"));
            assert_eq!(f.about(&p(path)), no("NotAllowedError"));
            assert_eq!(f.remove(&p(path)), no("NotAllowedError"));
            assert_eq!(f.make(&p(path)), no("NotAllowedError"));
            assert_eq!(f.start(&p(path)).map(|_| ()), no("NotAllowedError"));
        });
    }
    // Also not from a folder around it.
    let around = Folder { root: &at.0, private: &at.data().join("Browser") };
    assert_eq!(around.about(&p("Data/Browser/own.txt")), no("NotAllowedError"));
    assert!(around.about(&p("outside/secret.txt")).unwrap().is_some());
    // The chosen folder itself stays too.
    at.try_with(|f| {
        assert_eq!(f.remove(&[]), no("NotAllowedError"));
        assert_eq!(f.rename(&[], &p("x")), no("NotAllowedError"));
    });
    at.write("Files", "x").unwrap();
    assert_eq!(at.listed(""), "Files");
    assert!(is_in(Path::new(r"C:\A\b"), Path::new(r"c:\a")) && !is_in(Path::new(r"C:\ab"), Path::new(r"C:\a")));
}

#[test]
fn a_link_is_never_followed_and_never_replaced() {
    let at = Place::new("links");
    let outside = at.0.join("outside");
    fs::create_dir(at.data().join("in")).unwrap();
    at.junction("in/out", &outside);
    // Files can only be linked to with special rights, so that is tested only where it can be made.
    let file = std::os::windows::fs::symlink_file(outside.join("secret.txt"), at.data().join("in/file")).is_ok();
    println!("link to a file tested: {file}");
    for path in ["in/out/secret.txt", "in/out", "in/file"] {
        if path == "in/file" && !file {
            continue;
        }
        at.try_with(|f| {
            assert_eq!(f.about(&p(path)), no("NotAllowedError"));
            assert_eq!(f.read(&p(path), 0), no("NotAllowedError"));
            assert_eq!(f.start(&p(path)).map(|_| ()), no("NotAllowedError"));
            assert_eq!(f.remove(&p(path)), no("NotAllowedError"));
            assert_eq!(f.make(&p(path)), no("NotAllowedError"));
            assert_eq!(f.rename(&p(path), &p("x")), no("NotAllowedError"));
        });
    }
    assert_eq!(at.try_with(|f| f.list(&p("in/out"))), no("NotAllowedError"));
    assert_eq!(at.listed("in"), "", "not shown");
    assert_eq!(at.try_with(|f| f.has(&p("in/out"))), Ok(true), "the name is taken");
    // Deleting the folder around it takes the link, and leaves what it leads to.
    at.try_with(|f| f.remove(&p("in"))).unwrap();
    assert_eq!(fs::read_to_string(outside.join("secret.txt")).unwrap(), "secret");
}

#[test]
fn not_there_is_not_the_same_as_trouble() {
    let at = Place::new("missing");
    at.try_with(|f| {
        assert_eq!(f.list(&p("no/such")), Ok(vec![]));
        assert_eq!(f.has(&p("no/such")), Ok(false));
        assert_eq!(f.about(&p("no/such")), Ok(None));
        assert_eq!(f.start(&p("no/such")).map(|_| ()), no("NotFoundError"));
        assert_eq!(f.rename(&p("no"), &p("yes")), no("NotFoundError"));
        assert_eq!(f.make(&p("a/b/c")), Ok(()));
        assert_eq!(f.make(&p("a/b/c")), Ok(()));
        assert_eq!(f.about(&p("a/b")), no("TypeMismatchError"));
        assert_eq!(f.start(&p("a/b")).map(|_| ()), no("TypeMismatchError"));
    });
    // With the folder itself gone, nothing may look empty.
    let gone = at.0.join("gone");
    let f = Folder { root: &gone, private: &gone.join("Browser") };
    assert_eq!(f.list(&[]), no("NotFoundError"));
    assert_eq!(f.has(&p("a")), no("NotFoundError"));
    assert_eq!(f.about(&p("a")), no("NotFoundError"));
    assert_eq!(f.make(&p("a")), no("NotFoundError"));
    assert!(!gone.exists());
}

#[test]
fn a_write_is_all_or_nothing() {
    let at = Place::new("write");
    at.write("a.txt", "old").unwrap();
    at.try_with(|f| {
        let mut write = f.start(&p("a.txt")).unwrap();
        write.add(b"ne").unwrap();
        assert_eq!(at.text("a.txt"), "old");
        assert_eq!(at.listed(""), "a.txt", "what is on its way is not shown");
        write.add(b"w").unwrap();
        assert_eq!(write.end(4), no("UnknownError"), "a piece is missing");
        assert_eq!(at.text("a.txt"), "old");
        f.start(&p("a.txt")).unwrap().stop();
        let mut write = f.start(&p("a.txt")).unwrap();
        write.add(b"new").unwrap();
        assert_eq!(write.end(3).unwrap().size, Some(3));
    });
    assert_eq!(at.text("a.txt"), "new");
    at.write("empty", "").unwrap();
    assert_eq!(at.names(""), ["Browser", "a.txt", "empty"], "nothing is left behind");
}

#[test]
fn what_a_crash_left_is_cleared_once_it_is_old() {
    let at = Place::new("crash");
    at.write("a.txt", "old").unwrap();
    let left = |n: u8, hours: u64| {
        let file = File::create(at.data().join(format!(".control-panel-{n:032x}.tmp"))).unwrap();
        file.set_modified(SystemTime::now() - Duration::from_secs(hours * 3600)).unwrap();
    };
    left(1, 2);
    left(2, 0);
    fs::write(at.data().join(".control-panel-mine.tmp"), "").unwrap();
    assert_eq!(at.listed(""), ".control-panel-mine.tmp a.txt");
    assert_eq!(at.names("").len(), 4, "only the old one is gone");
    left(3, 2);
    at.write("a.txt", "new").unwrap();
    assert_eq!(at.names("").len(), 4, "also when a file is replaced");
}

#[test]
fn a_move_never_replaces_anything() {
    let at = Place::new("move");
    for name in ["a.txt", "b.txt"] {
        at.write(name, name).unwrap();
    }
    at.try_with(|f| {
        f.make(&p("Dir/in")).unwrap();
        f.make(&p("other")).unwrap();
        assert_eq!(f.rename(&p("a.txt"), &p("b.txt")), no("InvalidModificationError"));
        assert_eq!(f.rename(&p("a.txt"), &p("B.TXT")), no("InvalidModificationError"));
        assert_eq!(f.rename(&p("Dir"), &p("other")), no("InvalidModificationError"));
        assert_eq!(f.rename(&p("a.txt"), &p("other")), no("InvalidModificationError"));
        assert!(f.rename(&p("Dir"), &p("Dir/in/Dir")).is_err());
        assert_eq!(f.rename(&p("a.txt"), &p("no/a.txt")), no("NotFoundError"));
        // Only capitals.
        assert_eq!(f.rename(&p("a.txt"), &p("A.txt")), Ok(()));
        assert_eq!(f.rename(&p("Dir"), &p("DIR")), Ok(()));
        assert_eq!(f.rename(&p("A.txt"), &p("DIR/in/c.txt")), Ok(()));
    });
    assert_eq!(at.names(""), ["Browser", "DIR", "b.txt", "other"]);
    assert_eq!(at.text("b.txt"), "b.txt");
    assert_eq!(at.text("DIR/in/c.txt"), "a.txt");
}

#[test]
fn a_file_in_use_or_locked_stays_whole() {
    let at = Place::new("use");
    at.write("a.txt", "old").unwrap();
    let file = at.data().join("a.txt");
    let open = OpenOptions::new().read(true).share_mode(1).open(&file).unwrap();
    assert_eq!(at.write("a.txt", "new"), no("NoModificationAllowedError"));
    at.try_with(|f| {
        assert_eq!(f.rename(&p("a.txt"), &p("b.txt")), no("NoModificationAllowedError"));
        assert_eq!(f.remove(&p("a.txt")), no("NoModificationAllowedError"));
        assert_eq!(f.read(&p("a.txt"), 0), Ok(b"old".to_vec()));
    });
    drop(open);
    let closed = OpenOptions::new().read(true).share_mode(0).open(&file).unwrap();
    assert_eq!(at.try_with(|f| f.read(&p("a.txt"), 0)), no("NoModificationAllowedError"));
    drop(closed);
    assert_eq!(at.names(""), ["Browser", "a.txt"]);
    assert_eq!(at.text("a.txt"), "old");
}

#[test]
fn a_place_without_rights_says_so() {
    let at = Place::new("rights");
    at.try_with(|f| f.make(&p("shut"))).unwrap();
    at.write("shut/a.txt", "old").unwrap();
    let shut = at.data().join("shut").to_string_lossy().trim_start_matches(r"\\?\").to_string();
    let rights = |args: &[&str]| assert!(Command::new("icacls").arg(&shut).args(args).output().unwrap().status.success());
    rights(&["/deny", "*S-1-1-0:(OI)(CI)(W,D,DC)"]);
    let (new, old) = (at.write("shut/b.txt", "x"), at.write("shut/a.txt", "new"));
    let made = at.try_with(|f| f.make(&p("shut/c")));
    rights(&["/remove:d", "*S-1-1-0"]);
    assert_eq!((new, old, made), (no("NotAllowedError"), no("NotAllowedError"), no("NotAllowedError")));
    assert_eq!(at.text("shut/a.txt"), "old");
}

#[test]
fn a_large_file_is_read_in_pieces() {
    let at = Place::new("pieces");
    let all: Vec<u8> = (0..20_000_000u32).map(|i| (i % 251) as u8).collect();
    fs::write(at.data().join("big"), &all).unwrap();
    let mut read = vec![];
    at.try_with(|f| {
        loop {
            let piece = f.read(&p("big"), read.len() as u64).unwrap();
            assert!(piece.len() <= 8_000_000);
            if piece.is_empty() {
                break;
            }
            read.extend(piece);
        }
    });
    assert!(read == all);
}
