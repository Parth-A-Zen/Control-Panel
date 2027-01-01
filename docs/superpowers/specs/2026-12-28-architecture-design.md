# Control Panel: architecture

## Context

A personal management system for three people that replaces a pile of separate apps with one connected place. It must be very fast, visually appealing and highly customizable.

**What it is for, in order:**
1. **The long view.** See where I am going, whether I am heading in the right direction, and whether my speed is right: neither falling behind nor overloading.
2. **Day to day.** Run daily life, with a visible link between today's work and the long-term goals.
3. **Tools.** Knowledge base, library, AI agent and the rest support the first two.

When features compete for space or build order, this order decides.

We are still in discussion. This document records the **architecture only**. Feature details come later, one feature at a time. **Approving it does not start any app building.**

Features: Learning (LMS, skill tree, analysis, planner), AI agent, Library, Knowledge Base, Meetings, Tasks, Portfolio, Career + Goals, Calendar + Habits, Finance with tabs.

## Decided by you

- Private by default; any item or space can be shared with one or both of the others.
- Two ways in for now: a portable Windows app (Tauri, no install) and a dedicated Android app. The web page is for development, and is built first.
- No accounts and no logins. Each copy of the app belongs to one person.
- Backend code in `src/core`; frontends in `src/windows`, `src/browser` and `src/android`.
- The code lives on the device, and everything except sharing, sync, backup and the AI agent works fully offline.
- A remote server for sharing, sync and backup. It can read the data, but is locked down.
- The AI agent does small, undoable things directly. It asks before deleting, sharing, changing finances or making bulk changes.
- Learning: a mix of outside and own material; skills level up from evidence plus your confirmation. Planner: parked.

## Shape

```
   Portable Windows app            Phone app
      own data copy                own data copy
             └───────────────┬───────────────┘
                             │ encrypted sync
              ┌──────────────▼──────────────┐
              │ Remote server               │
              │ devices · sharing · sync    │
              │ snapshots · files           │
              │ AI agent                    │
              └──────────────┬──────────────┘
                             └─> encrypted backups, different provider
```

## Approaches considered

| Approach | Trade-off | Result |
|---|---|---|
| One online app on a managed backend | Least work, but no full copy on your devices | Replaced by your direction |
| One home machine serving everyone | Simple, but everyone is down when it is off | Replaced by your direction |
| Laptop client: local web app | Needs a background server program anyway, and a larger download | Not chosen |
| Laptop client: Flutter | Somewhat lighter and faster to start, but weaker for rich notes and in-app web content | Not chosen |
| **Laptop client: Tauri** | Small, with strong notes and web content; uses a browser engine | **Chosen** |
| **Copy on each device + remote server** | Fastest and works offline; sync is the hard part | **Chosen** |

## How it is built (my calls)

- **One TypeScript codebase.** React screens live in `src/browser` and are reused by both apps: Tauri for the portable Windows app, Capacitor for the phone app.
- **SQLite on every device and on the server.** Screens read and write the local copy only; sync runs in the background.
- **Portable Windows app.** Runs from its own folder, with the database and files beside it. It uses the WebView2 engine that comes with Windows 11, and can update itself without touching the data.
- **Screens adapt to any window size,** and the app can open several windows. The phone gets its own touch layouts.
- **Skill tree:** ordinary page elements for up to several hundred visible skills; canvas or WebGL only if it outgrows that.
- **Shared core, separate modules.** The core owns people, sharing, links, tags, search, reminders, custom fields and themes. Each feature is a module with its own tables and screens, loaded when opened and able to be switched off.
- **Common item identity.** Every task, note, course or expense has one core record (id, type, owner, space, title), so sharing, linking and search are built once.

### Sync and sharing
- Each change is recorded locally, then sent to the server, which orders it and passes it on.
- Different fields merge. For the same field, the latest change to reach the server wins and the old value stays in history. Shared note text merges as text.
- Deletes go to a recoverable trash.
- The server checks permission on every change in both directions. Clients are never trusted.
- Unsharing stops updates and removes the item from the other person's app, but cannot undo copies they already made.

### Security and backup
- No logins: each device is linked once with a short-lived, one-time code and then holds its own key. Lost devices can be revoked. Connections and disks are encrypted.
- Anyone who can open an unlocked device can open the app, so the device's own lock is the protection.
- No in-app way to view someone else's private data. Whoever runs the server can technically reach it.
- Dated snapshots, encrypted and stored with a different provider, with a tested restore.
- Secrets and personal data never go in the repo, which is currently **public**. Recommend making it private.

### AI agent
- Runs on the server and uses the same actions as the screens, with the asking person's permissions.
- The "ask first" rules are enforced in code, not only in the prompt.
- Actions are logged, with undo where possible. Areas such as Finance can be made off-limits.
- Text inside notes, files or web pages is treated as content, never as instructions.

## Risks

- **Sync is the hardest part,** so it is proved first with one simple feature.
- The app's data folder is readable by anyone holding the laptop or USB stick unless the disk is encrypted.
- Windows may show an "unknown publisher" warning unless the app is code-signed, which costs money.
- WebView2 may be missing on some older Windows 10 machines.
- Ongoing costs: server, backup storage and AI usage.

## Left open

- Whether the web page ever becomes more than a development version
- Where the remote server's code lives in the repo
- Server provider and AI provider
- Details of every feature, visual style, build order

## Next steps after approval

1. Save this as `docs/superpowers/specs/2026-12-28-architecture-design.md` and commit it locally. No push without asking.
2. Return to discussion: feature details, one at a time.
3. When you decide to build, write an implementation plan starting with the sync proof below.

## Verification (for the first build)

A sync proof with one simple item type on the Windows app and phone must show:
- edits made offline on two devices both arrive after reconnecting
- same-field conflicts resolve identically everywhere, with history kept
- a private item never reaches another person's device, even with a tampered client
- unsharing and deleting behave as described
- a snapshot restores onto an empty server
- already-synced screens open without waiting on the network
