# Control Panel

A personal management system. So far, in the browser: Home (direction and next step), Goals, Today, Tasks, Habits, Calendar (month, week and day), Files (kept in this browser), Tools (shortcuts to websites), LMS (courses, sample content for now) and the Tree.

```
npm install
npm run dev      # open the address it prints
npm test         # data rules
npm run build    # type check and production build
```

- `src/core`: data and rules, with no screens or browser code
- `src/browser`: the screens and browser storage

Data stays in this browser and can be cleared by it, so use test data only for now.
