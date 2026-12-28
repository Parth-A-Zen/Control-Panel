# Control Panel

A personal management system. So far, in the browser: Home (direction and next step), Goals, Today, Calendar and the Tree.

```
npm install
npm run dev      # open the address it prints
npm test         # data rules
npm run build    # type check and production build
```

- `src/core`: data and rules, with no screens or browser code
- `src/browser`: the screens and browser storage

Data stays in this browser and can be cleared by it, so use test data only for now.
