# Contributing

Bug reports, ideas and pull requests are welcome. For anything big, open an issue first so we can agree on it before you spend time.

## Set up

You need Node.js 22.12 or newer.

```
npm install
npm run dev
```

If the farm is slow on your computer, choose Light under Graphics in Settings.

## Before you open a pull request

```
npm test
npm run build
```

Both also run on GitHub for every pull request.

- **Keep the rules in `src/engine`.** They are plain functions that take a state and return a new one. Add a test when you change one.
- **Don't break saved farms.** People's seasons live in their browser, so older saves have to keep opening.
- **Make models and sounds in code.** The project has no 3D model files or audio files.
- **Keep it kind.** The app never scolds anyone for a missed day.
- **Keep it usable for everyone.** New controls need to work with a keyboard, on a phone and with reduced motion turned on.

## Where to start

Look for issues labelled [good first issue](https://github.com/VPK570/growlist/labels/good%20first%20issue).
