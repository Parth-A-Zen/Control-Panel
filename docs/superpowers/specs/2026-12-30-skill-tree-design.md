# Skill tree

The tree used to show made-up skills, to design with. Now it holds the user's own. It starts with eight branches (`FIRST` in `rules.ts`), which are saved with the first change, so what is deleted stays away.

## What it does

- **The panel.** At the start of the tree there is a small card, to add a branch and to search. Entering anything opens a panel in its place, always on the right, whatever "Where it grows from" says. At its top are the way back, adding inside, the search and the menu, then the name, the type and how far it is, the level of a skill, and what to learn first. Below are three parts, and the one chosen last stays from one to the next:
  - **Tasks.** Its open tasks by day, the late ones marked, and the closed ones folded away. A field adds one in plain words, as N does, and links it. One that is in Tasks already is found by name. Each can be ticked, opened in Tasks and unlinked. Tasks of steps are among them, once. Open tasks of what is inside stand apart, more quietly, with the name of their place.
  - **Material**, for all three types. Links, files, courses and the note. Files are picked from Files, or added from the computer with a button or by dropping them anywhere on the page. Those are saved at the top of Files like any other, and open in its preview.
  - **Progress.** One part unfolded at a time. A skill has its completion, learning path, what to learn first, proof and history. A set has its average, each skill in it with how far it is, and its history. A branch has its directions, how many skills are at each level, and its history, and never a percentage.
- **Add.** The plus on the panel, or the field on the card, adds something inside what is looked at, or at the top. Enter adds and leaves the field ready for the next one.
- **Three types**, chosen by the user: branch (Tech), skill set (Robotics) and skill. A branch can hold all three, a skill set holds skill sets and skills, and a skill holds skills. The top takes any. So nothing sits inside a smaller type.
- **Choosing the type.** The field has the types that fit there beside it, with a branch chosen at the top, a skill set in a branch and a skill elsewhere. What was chosen last stays for the next one in the same place. "Type" in the menu changes it later, to one that fits what it is in and what is in it.
- **Progress.** Branches and sets have no level of their own, and say how many skills are in them, at any depth. A set also shows how far those are on average. A branch does not: it is an open field that is never finished, decided by the user. A skill with skills inside keeps its own level, and it and those inside count as one each. A level saved on what is now a branch or a set stays in the data, unseen and uncounted, until it is a skill again.
- **Level**, for skills only. Five pips. Choosing one sets the level, and choosing the current one takes it one down. It says how good the user is, and is only set by hand.
- **Learning path**, for skills only. All of it is optional:
  - Difficulty: easy, medium or hard.
  - A learning path: steps in order, each with a tick and a day to be done by, if wanted. They are dragged, or moved with buttons. The skill can have a start and a finish day.
  - A timeline of the same plan, once it has two different days, with today in it.
- **Add to Tasks**, on each step that is not done. It makes a task with the name, the day and the skill of the step, which is in the Inbox without a day. From then on the button opens that task, and the tick and the day are one in both places. The names stay separate. A cancelled task leaves its step open. Of a task that repeats, the step belongs to the one that was open, not to the next. A deleted task leaves the step, which can be added again, and a deleted step or skill leaves the task.
- **Completion** is how much of the path is done. It shows only with a path, beside the level. The node on the tree and the average of a set use the completion, or without a path the level, 20% each.
- **Directions**, for branches only. Where a branch is to grow, such as "Build real robots", as many as wanted. Each has milestones in order, with a day they are planned for, if wanted, and a mark for reached, which keeps the day. Decided by the user: this shows progress in a direction and never completion, so there is no percentage, no count and no end. In words it is the last one reached and the next one. One line for each direction shows what was reached, today and what is planned, all on the same days, once there are two different ones.
- **"…" on the panel**: earlier or later among its neighbours, Rename, Type, Move, Delete. Escape closes what is open first, and then steps out.
- **Search**, with a button or the key /. It finds anything in the tree by the words in its name or note, names first, without regard to capitals and accents. Each result says where it is, and choosing it goes there.
- **Learn first.** A skill can need others from anywhere in the tree, found by name. A circle is never offered. One counts as learned at level 3 or 100%, and the panel names those that are not. Nothing is locked. A skill that is not started and still waits is drawn hollow, also said in words to a screen reader. Thin arrows go from what is learned first to what needs it, only for the skill that is pointed at or looked at. The start of the tree says how many skills are ready to start, and lists them.
- **Levels with proof.** Each level has a meaning: 1 Trying it out, 2 With help, 3 On my own, 4 Hard cases too, 5 Could teach it. The panel shows the one that is chosen. A proof is a link, or a file from Files, with a name and the day it was added. A file opens over the page.
- **History.** What was done in each month, for at most a year, and for a skill also each change of level, step and proof with its day. A set or a branch adds up its skills, and says what happened this month. A skill with a level that nothing happened to for 90 days says so ("Not touched since 2 Oct"), but only when a day is known, as nothing is made up for the time before.
- **Note.** Saved as it is typed.
- **Move** takes everything inside along, to a place that can hold it, and never into itself. All of it stays the type it was.
- **Delete** takes everything inside along, says how many, and can be undone.

Decided by the user: skills level up from evidence plus the user's confirmation. So linked courses show how far they are and open when chosen, and never change a level.

## Data

`skills?: { id, parent?, name, kind?, level, note?, courses?, files?, tasks?, difficulty?, steps?, links?, start?, finish?, directions? }[]`, with `steps: { id, name, done?, day?, task? }[]` and `links: { id, name, url }[]` and `directions: { id, name, steps? }[]`, where the steps are the milestones. It is a piece of its own next to the look of the tree, and absent until the first skill, so older data stays the same, byte for byte.

- Order in the list is the order among neighbours.
- `kind` is `branch`, `set` or `skill`. One saved before there was a choice has none, and shows as what is usual in its place: a branch at the top, a set in a branch, a skill elsewhere. Loading does not write that down. Moving it or changing its type does, for it and all in it, so that nothing changes type by itself.
- A kind that is not one of the three is left out, as if it had none. One too large for its place, such as a branch in a skill, becomes the type of what it is in. Nothing else about it changes.
- `courses` holds ids from the LMS. One that was deleted there is not shown, and stays in the data, as an undo can bring it back.
- `tasks` and `files` are ids from Tasks and Files, on all three types. Only the tree knows of the link, so nothing changes there. One that was deleted is not shown, and its id stays, as an undo can bring it back. Deleting a node leaves both. What is no text in these lists is left out.
- A task that repeats goes on under another id with the same root (`rootOf`), and all with that root belong to the node. One of them stands for the row in `tasks`. A task is shown once, where it is nearest.
- Unlinking a task of a step takes it off the step too. Both stay.
- What only a skill or only a branch has stays saved, unseen, while it is something else.
- `needs` of a skill has the ids of those to learn first. Deleting one drops it from the others. On loading, ids that lead nowhere and the need that closes a circle are left out. On a branch or a set it waits, as the other details do.
- `proof` is `{ id, name, day?, url?, file? }[]`, where `file` is an id from Files. Files is only read, never changed. When the file is gone, the proof stays and says so. Fields that are not known yet are kept, so another kind, such as a poster from Achievements, can be added.
- `levels` is `{ day, from, to }[]`, one for each day on which the level changed, and none for a day that ends where it began. Steps and proof keep their own day, so the history of those is not saved twice: unticking a step or deleting a proof also takes it out of the history.
- `task` of a step is the id of its task, and only the tree knows of it. While that task is there, it has the tick and the day, and the step shows them. A change to the step in the tree changes the task (`editSkills`). The step keeps a copy for when the task is gone, brought up to date whenever the tree is open. So a task that is ticked and then deleted before the tree is opened again leaves its step as it was. An id that leads nowhere does nothing, and stays, as an undo can bring the task back.
- `done` of a step is the day it was ticked, or `true` where a damaged file does not say.
- A damaged detail is repaired or left out by itself, and never costs the skill. A step and a link have an id of their own that is used nowhere else in the tree.
- When reading: an id that is missing or there twice gets another, always the same one. A skill whose parent is missing comes to the top, and a circle is cut open at one place. Anything written that cannot be read sets only the skills aside, as with courses.

## The drawing

- Three levels show at a time, and any depth can be entered.
- The width is shared out by tips, and a skill with nothing in it is one tip.
- Many side by side stand in more than two rows, and are drawn smaller where they would touch. What is near always shows its name, and so do branches a step further where they can: below it, or else above, beside or a little to one side, then over something faint, and only then cut short. Names further out are left out where there is no room, and show on pointing. The panel has the full name.
- Beside the panel the tree takes the shape of the space that is left (`roomIn`), and is laid out for that, so nothing is under the panel. Where that is small, things stand closer but are not drawn smaller than on a small laptop.
- In a narrow window the panel comes from the foot and the tree has the part above it. Its handle makes it nearly as high as the window, with a click or by pulling, and the tree then stays as it is behind it.
- At the start, on a narrow screen, the tree is lifted by the height of the card, so that nothing near is under it.
- A change to the skills moves the tree in place (`travel` with the same view before and after): new ones grow from their parent, removed ones draw back into it, the others glide. A new name or level fades in.
- Branches are round and largest, in one plain leaf green, sets rounded squares, skills diamonds. The order in size holds in a crowded tree too, and nothing is larger than what it is in. Sets and skills fill from the bottom up. A new type fades in over the old one.
- What each one is and its progress are worked out in `treeOf`, once per change, in one pass over the skills.
- Only ids, parents, names, types, progress and order reach the canvas, so a note, a task or a file redraws nothing.
- If the skill being looked at is gone, the nearest one above it that remains takes over.

## Not in it

Templates, sharing, levels that change by themselves.
