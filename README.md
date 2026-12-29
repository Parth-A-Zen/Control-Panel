# Control Panel

A personal management system. So far, in the browser: Home (direction and next step), Goals, Today, Tasks, Habits, Calendar (month, week and day), Files (real files in a folder on your computer), Tools (a whiteboard, notes and shortcuts to websites), LMS (courses, sample content for now) and the Tree.

```
npm install
npm run dev      # open the address it prints
npm test         # data rules
npm run build    # type check and production build
```

- `src/core`: data and rules, with no screens or browser code
- `src/browser`: the screens and storage. `disk.ts` is all that touches the folder, `sync.ts` keeps it up to date

## Where data is kept

Everything is in this browser, and in a folder on your computer once you choose one in Settings, Storage (Chrome and Edge only):

- `control-panel.json`: everything except files
- `Files/`: your files and folders, under their own names
- `Whiteboard/board.json`: the whiteboard
- `Notes/notes.json`: the notes
- `Backups/`: a copy of the data for each of the last 14 days, and any version that was not chosen when two differed
- `Trash/`: what was deleted, until you empty it in Settings

Nothing else in that folder is read or changed. Do not choose this code folder, or your data could be published with the code. Without a folder, clearing the browser's data deletes everything.
