# Contributing

Bug reports and ideas are welcome. If you want to work on something yourself, please ask first.

## Ask before you start

1. **Find an issue, or open one.** Every change needs an issue, even a small one.
2. **Comment on it.** Say a little about who you are, why you'd like to work on it and how you plan to do it.
3. **Wait for a yes.** Please don't start until @VPK570 has replied on the issue and confirmed that you can work on it.
4. **Then open a pull request** and link the issue in it.

Pull requests that were not confirmed on an issue first may be closed, even if the code is good. This saves you from spending time on something that can't be merged.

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

Look for issues labelled [good first issue](https://github.com/VPK570/growlist/labels/good%20first%20issue). The label means the issue is a good size for a first change. You still need to comment and wait for a yes before you start.
