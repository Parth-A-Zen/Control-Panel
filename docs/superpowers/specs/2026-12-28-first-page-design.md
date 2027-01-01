# First page: design

Status: waiting for approval. No code is written until this and the build plan are approved.

## Intent

The first working piece of the Control Panel: the frame every feature will live in, plus one small real feature (Tasks) that proves saving works. It is built in the browser first, then wrapped for Windows and Android.

## Decided by you

- Web page first, ported to Tauri afterwards.
- No accounts and no logins. You open it and you are in.
- Backend code in `src/core`; frontends in `src/windows`, `src/browser` and `src/android`.

## Goals

- **Home:** widgets (Today, Upcoming, Quick add, Clock) that can be added, removed, moved and resized, with the layout remembered.
- **Tasks:** add, edit, complete and delete, with title, due date and priority. Deleted tasks go to a trash and can be restored.
- **Ctrl+K:** jump to a page or add a task from anywhere.
- **Settings:** light or dark theme, accent colour, compact or roomy spacing.
- Works at any window size down to phone width, by keyboard, and offline once loaded.

## Not included

The other nine features, sync, sharing, the AI agent, custom fields, and the Windows and Android apps themselves. Unfinished features do not appear in the menu.

It fails if it feels slow, looks like a template, or needs its screens rewritten for Windows or Android.

## Code layout

| Folder | Holds | Rule |
|---|---|---|
| `src/core` | Data, rules and actions, such as "complete task"; the storage interface | No React, browser, Tauri or Android code |
| `src/browser` | The React screens, and browser storage | Uses core actions only, never the database directly |
| `src/windows` | Later: Tauri shell and native storage | Reuses the screens in `src/browser` |
| `src/android` | Later: Capacitor shell and native storage | Reuses the screens in `src/browser` |

`src/core` runs on the device, inside the app. It is not a separate server. The Windows and Android folders are created when that work starts, not left empty now.

## Approaches

| Approach | Trade-off | Result |
|---|---|---|
| **Screens in `src/browser`, reused by the other two** | One set of screens; Windows and Android folders stay small | **Proposed** |
| Separate screens in each frontend folder | Each can differ freely, but every screen is built three times | Not proposed |

## How it works (my calls)

- React, TypeScript and Vite, as a plain app that runs entirely on the device.
- SQLite in the browser, saved in the browser's private storage, so the same queries carry over to Windows and Android.
- Changes show immediately and save in the background. If a save fails, the change is undone on screen with a clear message.
- Items get random ids, so copies on different devices can sync later without clashing.
- Development and test data only: a browser can clear its storage. Real data waits for the Windows app.
- One tab at a time. A second tab shows a message rather than risking the data.

## Left to the builder

Library choices for the widget grid and Ctrl+K, file names, and small layout details. Visual style is settled with you through mockups before the screens are styled.

## How we will know it works

- Automated tests for core: task rules, trash and restore, saved layout and settings, and rejection of invalid input.
- A check that `src/core` imports nothing from the frontends, React or the browser.
- In a real browser: add, edit, complete, delete and restore a task; reload and find everything kept; repeat offline, at phone width, and using only the keyboard.
