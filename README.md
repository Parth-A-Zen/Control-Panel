# Control Panel

A personal management system. So far, in the browser: Home (the day: its date and hours, where a click on an hour adds a task, over widgets you arrange yourself), Tasks (N adds one from any page, in plain words such as "Pay rent tomorrow 5pm"), Habits (one streak for all of them, with yes or no, amounts, times a week and things to avoid), Finance (what came in, went out and is left each month), Calendar (month, week and day, with types of events in their own colours), Files (real files in a folder on your computer), Tools (a whiteboard, notes and shortcuts to websites), Analytics (how it all goes, by week, month or year), Achievements (a wall for your posters and texts, which you can zoom), LMS (your courses with links to YouTube and other sites, notes, review questions and files on each lecture, and how far each one is, with space for lectures you do not have yet) and the Tree (branches such as Tech with the directions they grow in, skill sets, and skills to learn, put in each other as you like, each skill with a level, a learning path with a timeline, whose steps can be added to Tasks, skills to learn first, proof of the level, and history; each of them opens a panel with its tasks, its links, files, courses and note, and how it goes).

```
npm install
npm run dev      # open the address it prints
npm test         # data rules
npm run build    # type check and production build
```

## The Windows app

```
npm run app      # makes dist-app/Control Panel
```

It takes some minutes the first time, and needs [Rust](https://rustup.rs) and the C++ part of the Visual Studio Build Tools. Making it again does not touch the `Data` in there.

Put the folder anywhere you can write to and start `Control Panel.exe`. Everything is kept in `Data` beside it, so copying the whole folder, with the app closed, takes everything along. To bring data over from the browser, save it to a folder there, and then choose that folder in the app in Settings, Storage. Or copy what is in it into `Data` before the first start.

## The command line, for you or an AI

Everyday things in one short command, on the folder your data is kept in:

```
node src/agent/data.ts "<folder>" today
node src/agent/data.ts "<folder>" add task "Pay rent tomorrow 5pm"
node src/agent/data.ts "<folder>" done task "pay rent"
```

Without a command it lists them all. Each change first puts a copy of the data in `Backups`, and the app shows it when its window is looked at again. `guide` puts an `AGENTS.md` in the folder, which tells an AI how to use all this. Run it again after an update of the code.

## Where things are in `src`

- `app/`: the frame around every page: start, page switching, side panel, dock, backdrop
- `features/`: one folder for each page or tool, with its screens, styles, rules (`rules.ts`) and tests together
- `ui/`: what several features draw with: icons, menus, page links, animations, date texts, shared styles
- `storage/`: saving in this browser and in your folder. `disk.ts` is all that touches the folder, `sync.ts` keeps it up to date
- `windows/`: the Windows app around it all, in Rust with Tauri. `storage/windows.ts` is the only place that talks to it
- `widgets.ts`: the list of widgets that Home can show
- `core/`: what everything shares: all the saved data as one (`state.ts`) and days (`dates.ts`)
- `agent/`: the command line. `commands.ts` has the short commands, and `data.ts` reads and writes the folder
- `features.ts`: the list of features that save something. `feature.ts` says what each can bring along

To change something, start in its folder in `features/`. A new page also needs a line in `ui/nav.tsx` and in `app/App.tsx`, and if it saves something, a `feature.ts` in its folder and a line in `features.ts`. The saved data follows from that list.

To add a section to Analytics, put an `insight.tsx` in the feature's folder, with its sums in `rules.ts`, and one line in `features/analytics/insights.ts`. The charts to draw with are in `features/analytics/shared.tsx`.

## A new widget for Home

1. In the feature's folder, add `widget.tsx` with a `Widget` (see `features/home/widget.ts`): an id, a name, an icon, its sizes with the usual one first, and `draw`, which gets the app and the size it has.
2. Add it to the list in `widgets.ts`.

Sizes are columns (of 4) by rows. Home does the rest: the place in the gallery, docking, resizing, keyboard and phone. Do not change an id later, as it is in people's saved data. The date and hours above the widgets are not one of them, and always stay (`features/today/DayHead.tsx`).

## Where data is kept

Everything is in this browser, and in a folder on your computer once you choose one in Settings, Storage (Chrome and Edge only):

- `control-panel.json`: everything except files
- `Files/`: your files and folders, under their own names
- `Whiteboard/board.json`: the whiteboard
- `Notes/notes.json`: the notes
- `Backups/`: a copy of the data for each of the last 14 days, and any version that was not chosen when two differed
- `Trash/`: what was deleted, until you empty it in Settings

Nothing else in that folder is read or changed. Do not choose this code folder, or your data could be published with the code. Without a folder, clearing the browser's data deletes everything.
