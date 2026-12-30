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
