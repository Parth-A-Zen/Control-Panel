# Task manager

The first module of short term management. It should be the one place trusted with everything there is to do, without old tasks piling up unseen.

## Layout

The list is in the middle. The panel on the right has New task on top, then all the books. The matrix is put away for now, and its areas stay in the data.

## Parts, in the order they are built

1. **New task and reminders** (done). Book, important, urgent, day, time, reminders: as many as wanted, see below.
2. **Left over** (done). See below.
3. **Inbox** (done). Tasks without a day are in one visible place until they get one. See below.
4. **Task details** (done). Notes, length, day, repeat, book and the steps inside, in the panel on the right.
5. **Repeating** (done). Daily, chosen weekdays, weekly, monthly, or some days after finishing. Finishing one brings the next. Missed ones never pile up.
6. **Search and filters** (done). By words, book, day and length.
7. **Several at once** (done). Move, reschedule, finish or cancel, with one undo.
8. **Quick add in plain words** (done). "Pay rent tomorrow 5pm 15m", showing what was understood before it is added. See below.

## Reminders

Asked for by the user: any number of them. The choices below are ours.

- One field adds a reminder (at the time, 10 minutes, 1 hour or 1 day before, or an own number of minutes, hours or days, up to a year). Each is a line below it, the first to come first, with the moment it comes and a way to remove it. The same in New task, the details and the day panel.
- Each comes by itself, once. Dismiss and In 10 minutes deal with what is due now; later ones still come. Several due at once are one card. Two that are put off come back as one.
- A dismissed one stays in the list as "Has come". So another day or time, or the next one of a repeating task, brings all of them again. One that is past by then shows at once.
- Saved as `remind`: a number for one, as before, and a list for several. `told` lists those dismissed or put off, and `again` is still when what was put off comes back. What is damaged is dropped; when in doubt a reminder comes once too often, not never.
- They only come while the app is open, and the field says so.

## Left over

Decided by the user: a task not finished on its day stays in Left over, and needs rescheduling, cancelling or completing. It never moves to today by itself.

- A task is left over when its day is before today and it is neither finished nor cancelled. This follows from the data, so nothing has to run at midnight.
- Left over is the first group in All, and a group of its own on Today and Home. These tasks no longer count among today's, also not in the calendar, where they stay on their own day.
- Each has three choices in the row: **Reschedule** (today, tomorrow, another day, no day), **Cancel**, **Done**. Each can be undone.
- Nothing pops up and nothing is blocked. The group is simply there until it is empty.

Proposed, not decided by the user:

- Cancelling keeps the task: out of the lists, with the finished ones, marked as cancelled. So a review can later tell it from finished and from deleted. It can be reopened. Cancelling a task cancels what is open inside it.
- A cancelled task does not count as finished, in rings, on goals or in Analytics.
- Rescheduling keeps the time of day. A reminder moves along.

## Parts 4 to 7

The user asked for these four on 2026-12-29, ahead of Inbox and Quick add. The choices below are ours unless marked otherwise.

**Fields**, all optional and absent until used, repaired when damaged, never making older saved data look different: `length` (whole minutes, 1 to 1440), `notes` (plain text), `repeat` (below).

**Task details**
- "…" on a task opens its details in the panel on the right, in place of New task and the books, with a way back. It holds everything the small "…" panel holds now, so that one goes.
- In it: title, notes, book, day, time, length, reminder, important, urgent, the steps inside (tick, add, open), cancel, delete. Changes are saved as they are made.
- Clicking a title still edits it in place. A row shows a small mark for notes, and the length.
- On a narrow screen the details open where the small panel did, or cover the page: whatever stays usable with one thumb.
- New task gets the length too.
- In the calendar a task with a time and a length takes up that length, and pulling its edge changes it, as with events.

**Repeating**
- `repeat`: every day, chosen weekdays, every week, every month, or a number of days after finishing. Needs a day.
- Finishing one keeps it as finished and brings the next, with its book, notes, length, time, reminder, importance and steps (open again). Cancelling one skips it and also brings the next.
- The next day is always today or later than today, never one that was missed. So missed ones never pile up: there is one open task per repeating task.
- Every month on the 31st means the last day of shorter months, and goes back to the 31st after.
- Reopening a finished one gives back just that one, without repeating. Undo takes back both.
- Only the next one is in the calendar, not all later ones.

**Search and filters**
- A field above the list, reached with "/". It looks in titles and notes of every book, finished ones last.
- Filters beside it: book, day (left over, today, next seven days, no day), length (up to 15, 30, 60 minutes, longer, none). They work together and are not saved. One press clears them.

**Several at once**
- Select puts a tick for choosing on every row; Shift chooses a range, also Ctrl-click without Select. A bar then offers Done, Reschedule, Move, Cancel and Delete.
- Each is one change with one undo. Choosing a task and something inside it counts once.

## Inbox

- A group in All, between Today and Coming up, with its count. It follows from the data: every open task without a day, of every book, that is not a step inside another task.
- So a task that rightly has no day, in a book of ideas, is there too. That is the simple honest rule: nothing is hidden, and no field says that a task was "sorted". To keep it calm only the first ten show, and the rest with Show more.
- The day button is always visible there, so giving a day takes two presses. That offers an undo, and with the keyboard the focus goes on to the next one.

## Quick add

- N on any page, or the plus in the dock, opens one small box over the page. Enter saves and leaves it open for the next one, Escape or a press beside it closes it. What was typed and not saved is still there next time, selected. The plus on Home opens it too. The full form stays on the Tasks page, behind New task.
- It goes to the first book, on top, unless `#book` names another one. Without a day it is in the Inbox.
- Understood: days (today, tomorrow, monday, mon, next monday, in 3 days, in 2 weeks, 5 jan, jan 5), times (5pm, 5:30pm, 17:30, at 5pm), lengths (15m, 1h, 1h30, 30 min), repeating (every day, week, month, weekday, monday and thursday; daily, weekly, monthly), `!` important, `!!` important and urgent, `#book`, and "remind 1h, 1d".
- Each is shown below the field before saving. Pressing one turns it back into text.
- When unsure it stays text. Most only count at the end or start, or behind a word such as "on" or "at"; nothing counts behind words such as "for", "until" or "the". "sun" alone, "100m", "3:16" and a reminder with no day or time to come before are text. If nothing would be left for a title, all of it is the title.
- A weekday is the first one after today. "Next friday" is the one in the week after this one, which starts on Monday. A date without a year is the next time it comes, and one in the past is text. A time without a day is today, or tomorrow once it has passed. Repeating without a day starts on the first day that fits.
- The whiteboard and the notes, in tabs of their own, do not have it.

## Approaches to left over

- **Ask (chosen).** Costs a few seconds, and today stays honest.
- **Move to today by itself.** No effort, but old tasks pile up unseen. This is how Today works until part 2 is done.

## Rules

- Tasks saved now stay as they are. New fields are optional and absent until used.
- Each part is finished, checked and in use before the next one starts.
- Fast with 2,000 tasks. Opening the largest book takes about 0.7 s now and should become quicker.

## Not in this module

Reminders while the app is closed (needs the Windows app), tasks linked to goals (comes with Goals), Plan my day and Focus mode (the next modules).
