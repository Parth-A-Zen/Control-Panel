# LMS: studying, not only keeping track

The LMS had courses, links, progress and pace. This adds what a course is studied with. All of it is in `src/features/lms`, in the data of the course it belongs to, so moving, archiving, deleting and undo carry everything along.

## What it does

- **Lesson page.** Things to open come first (videos, pages, files), then what was written (note, questions). What a lecture does not have yet is only a word in one quiet row at the bottom, so a plain lecture looks as calm as before.
- **Note.** Plain text, saved with every letter. "Add the time" is there while a video tells how far it is, and writes "12:34" where the cursor is. A time in a note is a button that plays from there. Lectures with a note have a mark in the course.
- **Going on with a video.** The place is remembered for the video last watched in a lecture, every 10 seconds, when it stops, and when the page is left. The picture then offers "Go on from 12:34" and "Start over". Less than 5 seconds in, or less than 20 from the end, there is nothing to go back to. In a playlist it also remembers which video.
- **Finish by.** An optional day on a course, and optional study days. The page says how many lectures and how much time a week that takes, and whether the present pace gets there. In the last week it says how many are left and how many days. Once the day has passed, it says so. A finished or archived course says nothing.
- **Questions.** Written on a lecture. They come back after 1, 3, 7, 16, 35 and 90 days, and a wrong one starts over at 1. A line above the courses says how many are due and leads to them, those that wait longest first. "Quiz" on a course goes through all of its questions and changes nothing. Archived courses do not ask.
- **Search.** "/" from anywhere in the LMS. Every word has to be in the same title, note or question. Courses come first, then sections, lectures, notes and questions, each with where it is. Back returns to what was found.
- **Files on a lecture.** Picked from Files and opened with its own preview. Only the id and the name are kept. Nothing in Files is ever changed. One that is gone says so and can be taken off.
- **A whole playlist.** A link to one, typed in the field for a new lecture, offers to add every video in it.

## Data

New fields, absent until used, so older data stays the same byte for byte:

- Lecture: `notes`, `place { url, at, video? }`, `questions { id, ask, answer, step, due }[]`, `files { id, name }[]`
- Course: `finish` (a day), `days` (0 to 6, Sunday is 0)

Damage in one of these never sets the courses aside. A day, place or weekday that makes no sense is left out. Anything that was written stays, if need be as the text it was saved as.

Two tabs in the same note at the same moment: each letter is put in the text as the other tab left it (`retype`), so both stay.

## YouTube

- Nothing is asked of YouTube until play, a time in a note, or "Add every video" is pressed.
- The player is spoken with by messages (`enablejsapi=1`), without loading a script of YouTube. Only messages from that frame and from youtube-nocookie.com are listened to. YouTube does not document these messages, but its own script relies on them. If they stop, videos still play, and only the time and the place are missing.
- A playlist is read from the embedded player, which tells the ids of its videos. The titles come from YouTube's public oEmbed address, one request for each video, without a key. The player tells 200 videos at most.

## Left out on purpose

- Formatting, pictures and links in notes. The Notes tool has those.
- Notifications, statistics and settings for questions.
- Going on with videos that are not on YouTube, as those open in their own tab.
- The length of the videos of a playlist, as oEmbed does not tell it.
- Uploading a file from the lecture. That is what Files is for.
- Several places in one lecture. Only the video last watched is remembered.
