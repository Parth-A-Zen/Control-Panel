# Final plan: one list of features, one folder each, three contracts

I checked every challenge by reading the code. I ran nothing.

## Folders

```
src/
  feature.ts        the contracts, types only
  features.ts       THE list
  imports.test.ts   who may import whom
  core/             dates.ts, look.ts (package 5), state.ts (State, parseState, stateText, BLANK)
  features/<id>/
    feature.ts      facts and data piece; no JSX, so Node tests can load it
    rules.ts        rules and types, no browser code
    shared.tsx      only if another feature draws it (goals: Path, now in GoalPath.tsx)
    screens.tsx     pages, panels, settings
    …               components, css, tests
  themes/           index.ts (the list), <id>.css, Scene.tsx
  ui/               nav.tsx, icons.tsx, Panel, TileMenu, followPointer, moves, format, style.css; later Choice, dress
  storage/          folder.ts, stateStore, disk, sync, fileStore, StorageParts, StorageSettings; later ownFile
  app/              the shell: index.html, main, App, Side, Dock, Scene, mock; later screens.ts, ToolTab
```

- Features, in this order: home, goals, today, tasks, habits, calendar, files, tools, lms, tree, settings, whiteboard, notes. Goals was taken out for now on 2026-12-30, at the user's request; saved goals stay in the data.
- `toggled` and `deleted` move to `tasks/rules.ts`, `paceText` to `goals/rules.ts`.
- A large feature may have one level of folders inside, as the calendar has `views` and `items`.
- What `StorageParts` and `StorageSettings` use from `FileRow` and `Preview` moves to `ui`.

## Contracts

**1. Feature: known without drawing**
```ts
export type Piece<D> = {
  first: D
  read: (saved: Partial<D>) => D      // fills in, repairs, throws on real damage
  about?: (data: D) => string         // "3 goals", for the "Which data?" question; '' says nothing
  later?: Record<keyof D, true>       // every piece added after package 3: all its keys, absent until used
}
export type Feature<D = {}> = {
  id: string
  page?: { path: string; name: string; icon: string; side?: 'main' | 'foot'
           enters?: 'push' | 'window'; parts?: readonly string[] }   // calendar: month, week, day
  panels?: { id: string; name: string; on: boolean; wide: boolean }[]
  data?: Piece<D>
  tab?: { name: string; load: () => Promise<ComponentType> }         // internal tool
}
export const goals: Feature<GoalsData> = { … }     // the annotation avoids circular types
export const FEATURES = [home, goals, …] as const  // features.ts
```
- After package 3 a feature has only `id` and `data`, and only the eight that save something are on the list. Package 4a adds `page` and the other five.
- `State` is every `D` joined, plus `Look`, `styles` and `damaged`, which are in `core/state.ts`. A feature's part has a name in its `rules.ts`, such as `GoalsData`.
- `read` gets only what was saved. It gives the same for the same data, and for what it gave: tabs and the folder compare the text. Rules keep their form `(state: State, …) => State`.
- Rules that need the list (`levelsOf`, `moveTool`, `movePanel`) get the known ids as an argument.
- Number keys stay by page position. `N` stays in the shell.
- Only the calendar uses `parts`; it keeps the key `control-panel-view`.

**2. Screens: what is drawn**
```ts
export type Screens = {
  page?: (app: App, part: string) => ReactNode
  panels?: Record<string, (app: App) => ReactNode>
  settings?: { name: string; icon: string; draw: (app: App) => ReactNode }
  views?: Record<string, { name: string; picture?: ReactNode }>   // the first is the default
  root?: (state: State) => Record<string, string>                 // css values needed before the page opens
  picture?: ReactNode                                             // on the Tools page
}
export type App = {
  state: State; now: Date; today: string; day: string
  update: Update; change: Change; look: Update; arrive: Update; tell: (problem: string) => void
  pick: (day: string) => void; openDay: (day: string) => void
  time: string; setTime: (time: string) => void
  addTask: () => void; titleInput: RefObject<HTMLInputElement | null>
  screens: Record<string, Screens>
}
```
- `app/screens.ts` collects them with an eager `import.meta.glob('../features/*/screens.tsx')`. It throws at start if a listed page or panel has no screen.
- A tool's `screens.tsx` never imports its editor or store, as stores open channels on import.
- The root effect depends on the joined text of `root(state)`, not on its object.
- Settings shows General, the features' sections, then Storage. The ids after `#` stay. A feature with two or more views gets a "Style" choice; without a section, Settings builds one from the page's name and icon.

**3. Views: private to their feature**
```ts
// features/tree/views.ts
export type TreeView<S extends Spot, O> = {
  name: string; picture?: ReactNode
  options: (state: State) => O
  start: (o: O) => { x: number; y: number }   // scroll, margins, card place and page push follow from it
  arrange: (skills: Skills, focus: string, o: O) => S[]
  paint: (canvas: HTMLCanvasElement, stage: HTMLElement) => {
    open(spots: S[], o: O): void; zoom(spots: S[], focus: string): void
    point(id: string | null): void; scrolled(): void; stop(): void }
  Options?: ComponentType<{ app: App }>
}
export const TREE_VIEWS: Record<string, TreeView<any, any>> = { tree }

// features/lms/views.ts
export type LmsView = { name: string; picture?: ReactNode; Draw: ComponentType<{
  courses: Course[]; progress: Progress; course?: Course; at: number; toggle: () => void }> }  // draws one focusable h1
```
- `screens.tsx` passes `views: TREE_VIEWS` and `views: LMS_VIEWS`, so styles are listed once.
- `Spot` is `id, name, skill, depth, x, y, along`, in the present 1600 × 900 space.
- `Skills` (names, levels, children, parent) moves from `branches.ts` to `tree/rules.ts`.
- `Tree.tsx` keeps buttons, keys, wheel, trail, card and `.skills`. `Lms.tsx` keeps address, progress and focus. Both redraw with `key={view}`.
- `Tree.tsx` memoises the options by their text, so unrelated changes do not redraw.

**4. Theme: one css file and one list entry**
```ts
export type Theme = { id: string; name: string; scheme: 'light' | 'dark'; Scene?: () => ReactNode }
export const THEMES: Theme[]             // night and day first, without a css file
export function dress(look: Look): void  // ui/dress.ts, the only place that dresses a page
```
- Selector: `:is(:root, svg)[data-theme='x']`. It wins whatever the load order.
- In `style.css`, `.choice svg[style]` becomes `:where(.choice svg[style])`. Otherwise it outweighs the theme on its own picture.
- A theme may set colours, `--font`, `--font-title`, `--round-roomy`, `--round-compact`, depth, the diamond's turn and the whiteboard inks. It never sets `--round`, `--gap`, `--pad` or `--lamp`; those are the user's Spacing and Glow.
- The page fade also compares the theme id.
- `control-panel-look` becomes `[scheme, lamp, id]`; older tabs read the first two.
- The whiteboard's text font stays fixed, as another would rewrap notes.

**5. Own file: large data of a tool.** It replaces two copies of code that guards against data loss.
```ts
export function ownFile<T>(o: {
  id: string; path: string[]; blank: T
  text: (data: T) => string; parse: (text: string) => T; about: (data: T) => string
  wait: (firstChange: number) => number; restart: boolean; skipSame: boolean
  merge?: (here: T, theirs: T) => T
  words: { full: string; damaged: string; blocked: string; away: string }
}): { save: (data: T) => void; take: (on: On<T>) => () => void }
```

## Who may import whom

| From | May import |
|---|---|
| `core` | `core`, `features.ts` |
| `feature.ts`, `rules.ts` | `core/dates.ts`, any `rules.ts`; types from anywhere; `feature.ts` also `import()` of its own folder |
| `themes` | types only |
| `ui` | `ui`, `core`, `features.ts`, `themes` |
| `storage` | `storage`, `core`, `ui`, any `rules.ts` |
| other files of a feature | own folder, `core`, `ui`, `storage`, `themes`; another feature only through `rules.ts` or `shared.tsx` |
| `app` | everything |

`imports.test.ts` reads files with `node:fs`, finds imports with a regular expression and checks this table. Package 3 has the rows for `core`, `feature.ts`, `rules.ts` and `ui`, and a loose one for the other files of a feature; 4b makes that one strict and adds `app`, `storage` and `themes`. It also checks:
- ids and paths are unique, and own-file paths are unique and not `link`;
- every feature with a page or panel has a `screens.tsx`, and no `screens.tsx` imports a tab's editor or store;
- `rules.ts` never mentions `document`, `window` or `localStorage`.

## Saved data

- **Flat JSON, same keys.** A sample saved before the work must give the same `stateText`, byte for byte.
- **One new optional key**, `styles?: Record<string, string>`: `{ theme: 'x', tree: 'rune', 'tree/rune/ink': … }`. Choosing a default removes its entry; an empty `styles` is removed.
- **`theme` stays `night` or `day`**, holding the scheme. The id in `styles.theme` counts only if that theme exists and its scheme matches. Older tabs, copies and computers then load the data safely and keep `styles`.
- **Unknown styles** are kept and shown as the default. `theme`, `lamp`, `leaves`, `growth` and `origin` stay as strict as today; new values for them go in `styles`.
- **Unknown panels and pins** are kept and hidden; moving steps over them. Deleting a shortcut still removes its pin.
- **Panels:** loading adds only today's four, as now. Later ones are added for display and saved with the first panel change.
- **Later features:** `first` is `{}` and keys are absent until used. Otherwise `BLANK` changes and people get a false "Which data?".
- **Damage:** today's pieces still throw. A piece with `later`, and `styles`, is left out instead, and its saved keys go as they were into a saved `damaged` list, such as `[{ finance: … }]`, each once. Nothing empties that list yet.
  - The shell says so when one is found, but not through `load().problem`, because `loadSaved` throws on that, and other tabs and the folder would stop. Opening alone saves nothing in the browser (the folder does get the new text), so it is said again at each opening until the next change. A newer version opened before that finds its data untouched.
  - **Two tabs:** `parseState` alone sets pieces aside, never a change function, so two tabs that find the same damage save the same. A tab takes over what another one saved even if a piece in it is damaged. Keeping its own would leave it different from what is saved, and the folder would then compare them without end.
  - **Folder:** a piece that arrives damaged does not replace a sound one here (`takeOver`). The sound one goes back to the folder with the next save. The other way round, the folder's version is copied to Backups before one that lost a piece replaces it (`loses`).
- Storage keys, lock and channel names and folder paths do not change.

## Challenges rejected

- **Compare `known` through `doc.check`:** loading no longer adds later panels, so the text does not change.
- **Finish other files before asking:** each tab registers one document. Only Files wait for the answer, and nothing is lost. The draft's "one failing file" fix goes too.
- **Ink defaults in `style.css`:** the heavier theme selector already wins.
- **Exclude the theme tile from the svg rule:** it would inherit gaps from the theme in use. `:where` fixes both.
- **Drop `time`/`setTime`:** the typed time would clear on leaving Today, a change in behaviour.
- **Drop `storage/`:** Files, Whiteboard and Notes use it and may not import the shell.

## Left out on purpose

- Plugin loader, manifest, permissions. Later, a plugin is a sandboxed iframe shown through `tab` and saved through `ownFile`; the tab posts it the colours. It never sees `State`.
- Lazy pages, a theme editor, a key registry, open-ended calendar item types.
- Linking courses to skills by id, and trees with childless or no skills: the sample data needs neither. Do both with real skills.
- Dock and the Goals alert stay in the shell.
- New attributes on existing elements for `moves.ts`. It only gains `[data-box]`, `[data-picture]` and `[data-scroller]` in its selectors, for new features.

## Work packages

**Start** when `FileRow.tsx` and `fileStore.ts` are committed; they were not when I looked. First save the data sample, and the pictures and computed styles of every page at three widths in both themes.

**Every package** is one commit (4 is three) and passes `npm test`, `npm run build` and the picture comparison. Parallel packages each use their own git worktree and are merged one by one.

| # | Goal | Owns | Extra check | Runs |
|---|---|---|---|---|
| 1 | **Safe loading.** Keep unknown panels and pins, hidden. Change the two tests that expect them dropped. | `core/panel.ts`, `core/tools.ts`, tests, `App`, `Settings`, `Tools` | sample unchanged | alone |
| 2 | **Folders.** Moves only; shared pieces to `ui`; `core/dates.ts`. Keep css import order. | everything | built css has the same rules in the same order | alone |
| 3 | **Data pieces.** Split `core/state.ts`, which package 2 left with the panels, the choices of each feature and all of `parseState`; add `feature.ts`, `features.ts`, `styles`, `damaged`, `about`; first import test. | `core`, `features.ts`, every `feature.ts` and `rules.ts`, imports elsewhere | old and new `parseState` agree on the same samples | alone |
| 4a | **Shell: navigation and pages.** | `app`, `ui/nav.tsx`, every `feature.ts` and `screens.tsx` | computed styles, as the glob changes css order; action time, memory | alone |
| 4b | **Shell: Today, panels, Settings, tool tabs.** Full import table on. | same, plus `today`, `settings`, `Choice` | action time, memory | after 4a |
| 4c | **Feature css out of `style.css`.** Moved rules now load earlier and can lose ties; restore them with the feature's root class, never `!important`. `PEN` and `BIN` can then go from `TileMenu.tsx` to `icons.tsx`; until then importing them is what loads `tileMenu.css` first. | `ui/style.css`, feature css | computed styles | after 4b |
| 5 | **Themes.** `themes/`, `dress`, tokens, theme choice with names, `moves.ts` selectors. | `themes`, `ui`, `core/look.ts`, `app/App.tsx`, `settings`, look code in `Notes.tsx` and `Whiteboard.tsx` | throwaway third theme, including between two dark themes | alone |
| 6a | **Tree views.** Read the font token; repaint when `data-theme` changes. | `features/tree` | throwaway rune view with its own option and start; action time, memory | with 6b–6e |
| 6b | **LMS views**, plus its fonts, colours and corners. | `features/lms` | throwaway second look | with 6a–6e |
| 6c | **Own files.** First test both old stores with fakes: timing, damage, handover. Then `ownFile`. The board still blurs its field before handing over. | `storage/*.ts`, `whiteboard`, `notes` | the same tests pass on old and new | with 6a–6e |
| 6d | **Fonts, colours, corners, depth as tokens**, same values. | css of goals, home, today, tasks, habits, calendar | computed styles | with 6a–6e |
| 6e | **The same.** | css of files, tools, settings, storage | computed styles | with 6a–6e |
| 7 | **The same for whiteboard and notes.** The board reads inks and wall from css, watches `data-theme`, and finishes running fades before reading. | `whiteboard`, `notes` | exported picture unchanged; memory | after 6c |
| 8 | **Proof and README.** In a throwaway copy, add a theme with its own font and backdrop, a rune tree, a second LMS look, and a dummy feature with page, panel, data and tab. | `README.md` | below | last |

**Package 8 passes if** each addition touches only its new files and one list (an import and an entry). Then remove the dummy, and separately Habits, from the list and folders. The app must run and keep their saved data.

**Not proven by this plan:** a tree style built from page elements instead of canvas. The contract gives it `stage`; try that when one is wanted.

## Decision for the user

**The sentence in Settings, Storage** names Files and Whiteboard, but not Notes, and would be wrong again with each new tool. I recommend "Each tool has its own folder" there. It is the only visible change; without a yes, leave the sentence as it is.

---
Not checked, as I only read code: browser behaviour, real css ties, speed and memory. The biggest risks are 3 (saved data), 4c (looks) and 6c (saving); do not skip their extra checks.
