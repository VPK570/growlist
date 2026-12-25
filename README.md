# Growlist

[![CI](https://github.com/VPK570/growlist/actions/workflows/ci.yml/badge.svg)](https://github.com/VPK570/growlist/actions/workflows/ci.yml)

A to-do list and habit tracker set on a floating rice farm in Tamil Nadu. Finish your list for the day and your farmer does one real job in the field. Keep it up for 30 days and you bring in a harvest.

**[Try it in your browser](https://krishnagrowlist.vercel.app)**. There is nothing to install and no account to make.

[![The title screen: a floating island with a tiled house, a banyan and a golden rice field](docs/title.jpg)](https://krishnagrowlist.vercel.app)

| | |
|---|---|
| ![A finished day, with the list on the left and the farm on the right](docs/today.jpg) | ![Walking along the field with the dog](docs/walk.jpg) |
| A finished day | Walking around the farm |
| ![A focus session by the lotus pond at night](docs/focus.jpg) | |
| A focus session at night | |

## Run it

You need Node.js 22.12 or newer.

```
npm install
npm run dev
```

Then open the address it prints. To serve the built site instead, use `npm run build` and `npm run start`.

## How it works

- **Each task draws part of the day's kolam** and lights a lamp beside it. The pattern changes every day.
- **Closing the day plays that day's farm job**, from ploughing on day 1 to the harvest on day 30.
- **A full day** does the whole job. **Half the list or more** does half of it. **Less than half** misses it.
- **From day 3, a missed day costs a life.** The first brings pests, the second a drought, the third a flood.
- **Six full days in a row** earn a rest day. **Four days of work on your monthly goal** earn a bag of fertilizer.
- **The harvest pays more** when the crop is healthy and your monthly goal is done.

You can also design your farmer, walk around, run focus timers, take photos, and spend points on animals, lanterns and a second island. Press `?` in the app for the rules and keyboard shortcuts.

## Your data

Everything is saved in your browser's local storage. There is no server and no account. Settings has a backup you can download and open again.

## Graphics

The site picks a graphics level from your graphics chip: Light, Balanced or Full. You can change it in Settings. Without WebGL the farm is hidden, and the list and season still work.

## Code

| Folder | What's in it |
|---|---|
| `src/engine` | The rules, crop plan, shop and kolam generator. Plain functions with tests. |
| `src/world` | The 3D farm, built with three.js. All the models are made in code. |
| `src/audio` | Every sound, generated with Web Audio. |
| `src/ui` | The planner, dialogs and on-screen controls, in React. |

Run the tests with `npm test`.

## Licence

[MIT](LICENSE)
