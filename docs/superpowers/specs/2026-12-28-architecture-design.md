# Control Panel: architecture

## Context

A personal management system for three people that replaces a pile of separate apps with one connected place. It must be very fast, visually appealing and highly customizable.

We are still in discussion. This document records the **architecture only**. Feature details come later, one feature at a time. **Approving it does not start any app building.**

Features: Learning (LMS, skill tree, analysis, planner), AI agent, Library, Knowledge Base, Meetings, Tasks, Portfolio, Career + Goals, Calendar + Habits, Finance with tabs.

## Decided by you

- Private by default; any item or space can be shared with one or both of the others.
- The main code lives on each person's machine: a lightweight portable app, no install. Also usable as a web page.
- A dedicated phone app.
- A remote server for sharing, sync and backup. It can read the data, but is locked down.
- The AI agent does small, undoable things directly. It asks before deleting, sharing, changing finances or making bulk changes.
- Learning: a mix of outside and own material; skills level up from evidence plus your confirmation. Planner: parked.

## Shape

```
 Portable laptop app     Phone app        Web page
 own data copy           own data copy    own data copy in the browser
        └────────────────────┼────────────────┘
                             │ encrypted sync
              ┌──────────────▼──────────────┐
              │ Remote server               │
              │ logins · sharing · sync     │
              │ snapshots · files · web page│
              │ AI agent                    │
              └──────────────┬──────────────┘
                             └─> encrypted backups, different provider
```

## Approaches considered

| Approach | Trade-off | Result |
|---|---|---|
| One online app on a managed backend | Least work, but nothing lives on your machine | Replaced by your direction |
| One home machine serving everyone | Simple, but everyone is down when it is off | Replaced by your direction |
| **Copy on each device + remote server** | Fastest and works offline; sync is the hard part | **Chosen** |

## How it is built (my calls)

- **One TypeScript codebase.** React screens shared by all three clients: Tauri for the portable app, Capacitor for the phone, a normal browser for the web page.
- **SQLite on every device and on the server.** Screens read and write the local copy only; sync runs in the background.
- **The web page is served by the remote server,** and keeps its own local copy too. This replaces the "local web page" I mentioned in chat: it avoids running a second server program on each laptop.
- **Shared core, separate modules.** The core owns people, sharing, links, tags, search, reminders, custom fields and themes. Each feature is a module with its own tables and screens, loaded when opened and able to be switched off.
- **Common item identity.** Every task, note, course or expense has one core record (id, type, owner, space, title), so sharing, linking and search are built once.

### Sync and sharing
- Each change is recorded locally, then sent to the server, which orders it and passes it on.
- Different fields merge. For the same field, the latest change to reach the server wins and the old value stays in history. Shared note text merges as text.
- Deletes go to a recoverable trash.
- The server checks permission on every change in both directions. Clients are never trusted.
- Unsharing stops updates and removes the item from the other person's app, but cannot undo copies they already made.

### Security and backup
- Two-step login, revocable devices, encrypted connections and disks.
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
- The portable app's data folder is readable by anyone holding the laptop or USB stick unless the disk is encrypted.
- Browsers can clear stored data, so the web page must sync promptly.
- Long-term iPhone installation generally needs a paid Apple developer account; Android can install directly.
- Ongoing costs: server, backup storage and AI usage.

## Left open

- Phone types (Android, iPhone or both) and laptop systems other than Windows
- Server provider and AI provider
- Details of every feature, visual style, build order

## Next steps after approval

1. Save this as `docs/superpowers/specs/2026-12-28-architecture-design.md` and commit it locally. No push without asking.
2. Return to discussion: feature details, one at a time.
3. When you decide to build, write an implementation plan starting with the sync proof below.

## Verification (for the first build)

A sync proof with one simple item type on laptop, phone and web must show:
- edits made offline on two devices both arrive after reconnecting
- same-field conflicts resolve identically everywhere, with history kept
- a private item never reaches another person's device, even with a tampered client
- unsharing and deleting behave as described
- a snapshot restores onto an empty server
- already-synced screens open without waiting on the network
