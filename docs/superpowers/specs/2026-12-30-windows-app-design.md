# Windows app

## Why

The user wants Control Panel as a standalone, portable desktop app. The browser stays for development only: it needs a server, a folder has to be connected again after a restart, and Firefox cannot save to a folder at all.

## Decided by the user (2026-12-30)

- A portable Windows app, built with Tauri.
- At most 400 MB of memory in most cases, fast, and every change on screen moves smoothly.

## What it is

```
Control Panel\
  Control Panel.exe
  Data\
```

- Nothing to install. The whole folder can be copied elsewhere, and carries on from there.
- The same screens and animations as in the browser, from the same code.
- It saves straight into `Data`, without asking for a folder or for permission. Another folder can still be chosen in Settings, and it stays chosen.
- Notes and Whiteboard open in windows of their own. Websites open in the normal browser.
- Reminders are Windows notifications while the app is open.
- Opening it a second time brings the open one to the front.
- The window remembers its size and place.

## Approaches

| | Trade-off | |
|---|---|---|
| **Tauri** | Small, uses the WebView2 of Windows. Needs Rust and C++ build tools on the computer it is built on | Chosen by the user |
| Electron | No extra build tools, but far larger and hard to keep under 400 MB of memory | Not chosen |
| Installed from Edge | Works today, but is not portable and needs the server | Not chosen |

## How (our calls)

- **Where the code goes.** `src/windows` holds the Tauri project, as the architecture says. The rest stays free of Tauri except one small place that picks between the browser and Windows.
- **Storage.** A second `Disk` beside the one in `src/storage/disk.ts`, over a few Rust commands. Nothing above that layer changes its rules. The same promises hold: a write is all or nothing, a move never replaces anything, "not there" is never mixed up with other trouble.
- **`Data` is remembered as "beside the app"**, never as a full path. Otherwise a copied folder would go on saving into the old one.
- **The browser's own storage** (the working copy) is kept in `Data\Browser`, so that it travels along. It is not shown in Files and not part of a backup.
- **Safety.** The Rust side reaches only the chosen folder. It refuses absolute paths, `..`, links leading out, and names Windows does not allow. Only our own pages may call it: not websites, embedded players or previews. A strict content policy, and only the permissions that are used.
- **If the place cannot be written to**, such as `Program Files`, the app says so in a few words instead of losing anything.
- **The browser version keeps working** exactly as now, with the same saved data.

## Moving data over

Save to a folder from Edge or Chrome, then choose that folder in the app, or copy what is in it into `Data` before the first start. Data in Firefox needs a separate step, not part of this.

## Not now

Starting with Windows, running in the background, reminders while closed, updating itself, signing, the phone app, sync, the agent.

## Steps

1. The window: the built app opens from one exe, with its storage in `Data\Browser`, links and own windows as above.
2. The folder: the Rust commands and the second `Disk`, with tests in Rust and the existing folder tests run against it.
3. `Data` used from the first start, and Settings that fit.
4. Notifications, one instance, size and place of the window.
5. Checks: all tests, every page, files up to several hundred MB, closing in the middle of a write, copying the folder elsewhere, and memory and start time measured.
