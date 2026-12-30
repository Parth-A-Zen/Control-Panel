# Habits, complete

Asked for by the user: complete the habit tracker, with a streak like Duolingo's at the top of the page. Everything is in `src/features/habits`.

## What a day was

Everything is worked out from one mark for each day of a habit: `kept`, `missed`, `rest`, or `open` for today while it waits. The row, runs, the ring, the half year, Analytics and the streak only read these marks, so a new kind of habit only has to say what its days were.

## The streak

One for the whole page, first on it. The run of each habit stays in its row.

- **A day counts** when at least one habit was kept. This is a default the user has been told of.
- **A day with nothing planned** does not break it, and does not count.
- **Today** never breaks it. Until something is kept, the flame is out and the number stays.
- **Freezes.** Every 7 days counted earn one, at most 2 are held. A missed day uses one by itself. It is shown as a frozen day and does not count as a day of the streak. The page says so for 7 days.
- **Lost.** A missed day without a freeze ends it. The page says how long it was, and any habit starts the next one.
- **Milestones** are 7, 30, 100 and 365 days. The day one is reached, a few small diamonds fly up once and one line says it.

Nothing of this is saved. `streakOf` works it out from the days each time, freezes included, by going through them from the first to today. So old history counts at once, a corrected day corrects the streak, two tabs always agree, and the same data gives the same streak.

What follows from that: deleting a habit takes its days out of the streak too, and correcting an old day can change what came after it.

## Targets

A habit asks for **yes or no**, or for **an amount a day** with any unit ("8 glasses"). It is for **chosen weekdays**, or for **so many times a week** on any days. The two choices are independent, and both are made where the weekdays already were. A yes or no habit on weekdays looks as it did.

| | kept | missed | open | rest |
|---|---|---|---|---|
| Yes or no | ticked | a planned day that is over | today, planned | not planned |
| Amount | the goal was reached | over, with less than the goal | today, with less | not planned |
| Times a week | as above | see below | never | every other day |

- **Times a week.** Weeks begin on Monday. A week that is over has as many missed days as it was short of, at its end. One that is still going has none, and neither has one that did not have such a target on all its days, such as the week the habit began in. Today is `free` until there are enough: it can be kept, and looks open, but the ring does not wait for it.
- **Runs** count kept days. Rest does not end them, and a week that was short does.
- **Ring, half year and Analytics** compare kept with kept and missed. So 2 of 3 times is 67%.
- **Amounts.** One press adds a step, and the exact number can be typed in the row. A day can hold more than the goal. 0 clears it.
- **Another target** counts from today. `done` says whether a day was kept, so a new goal never changes the past. Only what was counted today is held against it. A tick made before there was an amount stays, and counts as the whole goal.

Saved: `times` and `amount: { goal, unit, step }` in the newest of `plans`, and `amounts: { day: number }` on the habit. All are absent until used. A version of the app from before this keeps them, and shows a habit with `times` on its weekdays.

## Pause and archive

- **Pause** one habit, or all of them, from a day to a last day, or until it is taken up again. The first day can lie in the past, for a week in bed. Paused days are rest: they end no run, use no freeze and do not count in any share. A day kept all the same counts. A week with a paused day in it asks for no number of times.
- **Archive** puts a habit out of the way, under the list. Its days still count in the half year, Analytics and the streak. Brought back, the time it was away stays a pause, so it comes back with the run it had.
- **Delete** takes the days along, also out of the streak, and can be undone.

Saved on the habit, absent until used: `pauses: { from, until? }[]`, which may overlap, and `archived`, the day it was put away.

## The page of a habit

At `/habits#<id>`, reached by "Calendar and note" in the editor of its row, so the row itself has nothing more on it. An archived habit has it too.

- **Calendar**, a month at a time. A press on a past day ticks or clears it. For a habit with an amount, it opens the number of that day, which can be anything down to 0.
- **Figures:** the run it is in, the best run, the share kept, and how many days in all.
- **Note**, saved when it is left, and also when the page is left, hidden or closed.

A habit begins with the first day it was kept. So ticking a day long before that makes the days between count as missed, as it always did in the row.

Saved: `note`, absent while empty.

## Reminders

Any number of times a day, on the page of the habit. A reminder comes only while the app is open, only on a day of the habit and only while it still waits. If several times have passed, only the last one speaks up. It stays until the habit is kept or it is dismissed, and the next time comes anew. For an amount, adding a step deals with it too.

**Apart from the reminders of tasks.** Their code leads one tab with a lock, and closes every notification that is not on its list, so sharing either would silence one of the two. Habits have their own lock, list, notification and place on the screen: the right corner, or the top on a phone, while those of tasks are at the bottom left. Only asking for permission is shared, so it is asked once.

Saved: `reminders: ["08:00"]` on the habit, absent until used. What was dealt with is kept in this browser only. Other tabs hear of it, other computers do not.

Outside the folder: `HabitReminders` in `app/App.tsx`, one line and its import, as it has to be there on every page.
