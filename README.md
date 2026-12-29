# Control Panel

A personal management system. So far, in the browser: Home (direction and next step), Goals, Today, Tasks, Habits, Calendar (month, week and day), Files (real files in a folder on your computer), Tools (a whiteboard, notes and shortcuts to websites), Analytics (how it all goes, by week, month or year), LMS (courses, sample content for now) and the Tree.

```
npm install
npm run dev      # open the address it prints
npm test         # data rules
npm run build    # type check and production build
```

## Where things are in `src`

- `app/`: the frame around every page: start, page switching, side panel, dock, backdrop
- `features/`: one folder for each page or tool, with its screens, styles, rules (`rules.ts`) and tests together
- `ui/`: what several features draw with: icons, menus, page links, animations, date texts, shared styles
- `storage/`: saving in this browser and in your folder. `disk.ts` is all that touches the folder, `sync.ts` keeps it up to date
- `core/`: what everything shares: all the saved data as one (`state.ts`) and days (`dates.ts`)
- `features.ts`: the list of features that save something. `feature.ts` says what each can bring along

To change something, start in its folder in `features/`. A new page also needs a line in `ui/nav.tsx` and in `app/App.tsx`, and if it saves something, a `feature.ts` in its folder and a line in `features.ts`. The saved data follows from that list.

To add a section to Analytics, put an `insight.tsx` in the feature's folder, with its sums in `rules.ts`, and one line in `features/analytics/insights.ts`. The charts to draw with are in `features/analytics/shared.tsx`.

## Where data is kept

Everything is in this browser, and in a folder on your computer once you choose one in Settings, Storage (Chrome and Edge only):

- `control-panel.json`: everything except files
- `Files/`: your files and folders, under their own names
- `Whiteboard/board.json`: the whiteboard
- `Notes/notes.json`: the notes
- `Backups/`: a copy of the data for each of the last 14 days, and any version that was not chosen when two differed
- `Trash/`: what was deleted, until you empty it in Settings

Nothing else in that folder is read or changed. Do not choose this code folder, or your data could be published with the code. Without a folder, clearing the browser's data deletes everything.
