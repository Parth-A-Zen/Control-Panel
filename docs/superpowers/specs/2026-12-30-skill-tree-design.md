# Skill tree

The tree used to show made-up skills, to design with. Now it holds the user's own. It starts empty.

## What it does

- **Add.** A field on the card adds a skill at the top, or inside the skill being looked at. Enter adds and leaves the field ready for the next one.
- **Three types**, decided by the user, and told by place alone: at the top a branch (Tech), inside it a skill set (Robotics), inside that a skill, and anything inside a skill is a skill. Nothing to choose and nothing saved. Moving one changes its type, and the Move list says so.
- **Progress.** Branches and sets have no level of their own, and say how many skills are in them, at any depth. A set also shows the average level of those. A branch does not: it is an open field that is never finished, decided by the user. A skill with skills inside keeps its own level, and it and those inside count as one each. A level saved on what is now a branch or a set stays in the data, unseen and uncounted, until it is a skill again.
- **Level**, for skills only. Five pips. Choosing one sets the level, and choosing the current one takes it one down.
- **"…" on the card**: earlier or later among its neighbours, Rename, Note, Courses, Move, Delete. Each opens in the card, one at a time.
- **Note.** Saved as it is typed. Choosing the note on the card opens it again.
- **Move** takes everything inside along, to another skill or the top, and never into itself.
- **Delete** takes everything inside along, says how many, and can be undone.

Decided by the user: skills level up from evidence plus the user's confirmation. So linked courses show how far they are and open when chosen, and never change a level.

## Data

`skills?: { id, parent?, name, level, note?, courses? }[]`, a piece of its own next to the look of the tree. It is absent until the first skill, so older data stays the same, byte for byte.

- Order in the list is the order among neighbours.
- `courses` holds ids from the LMS. One that was deleted there is not shown, and stays in the data, as an undo can bring it back.
- When reading: an id that is missing or there twice gets another, always the same one. A skill whose parent is missing comes to the top, and a circle is cut open at one place. Anything written that cannot be read sets only the skills aside, as with courses.

## The drawing

- Three levels show at a time, and any depth can be entered.
- The width is shared out by tips, and a skill with nothing in it is one tip.
- Many side by side stand in more than two rows, and are drawn smaller where they would touch. Names go where there is room. The rest show on pointing, and the card has the full name.
- A change to the skills moves the tree in place (`travel` with the same view before and after): new ones grow from their parent, removed ones draw back into it, the others glide. A new name or level fades in.
- Branches are round and largest, in the plain colour of the wood, sets rounded squares, skills diamonds. The order in size holds in a crowded tree too. Sets and skills fill from the bottom up. A new type fades in over the old one.
- Types and progress are worked out in `treeOf`, once per change, in one pass over the skills.
- Only ids, parents, names, levels and order reach the canvas, so a note or a course redraws nothing.
- If the skill being looked at is gone, the nearest one above it that remains takes over.

## Not in it

Search, history of levels, templates, sharing, levels that change by themselves, links to tasks.
