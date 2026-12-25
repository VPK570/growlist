# Growlist

[![CI](https://github.com/VPK570/growlist/actions/workflows/ci.yml/badge.svg)](https://github.com/VPK570/growlist/actions/workflows/ci.yml)

A to-do list and habit tracker set on a floating rice farm in Tamil Nadu. Finish your list for the day and your farmer does one real job in the field. Keep it up for 30 days and you bring in a harvest.

**[Try it in your browser](https://krishnagrowlist.vercel.app)**. There is nothing to install and no account to make.

[![The title screen: a floating island with a tiled house, a banyan and a golden rice field](docs/title.jpg)](https://krishnagrowlist.vercel.app)

| | |
|---|---|
| ![A finished day, with the list on the left and the farm on the right](docs/today.jpg) | ![A focus session by the lotus pond at night](docs/focus.jpg) |
| A finished day | A focus session at night |

## Run it

You need Node.js 22.12 or newer.

```
npm install
npm run dev
```

Then open the address it prints. To serve the built site instead, use `npm run build` and `npm run start`.

## How it works

- **Each task draws part of the day's kolam** and lights a lamp beside it. The pattern changes every day.
- **Each task does its share of that day's farm job**, from ploughing on day 1 to the harvest on day 30. It earns 10 points, or 15 if it is for one of your monthly goals.
- **The day closes by itself at midnight.** Finish **75% or more** of your tasks and it is a day of work. From **50%** no life is lost, but the run of days starts again. **Under 50%** uses a life.
- **You have 7 lives a season.** The 7th missed day brings a flood. Paused days and rest days never cost a life.
- **You can pause the farm** once a month. Three days are free, one more costs 100 points and two cost 200. You come back to the same day.
- **Six days of work in a row** earn a rest day. The farm stands still that day and the harvest comes one day later.
- **Yesterday's unfinished tasks** can be added to today, to finish yesterday's farm job.
- **The crop needs fertilizer** on days 6, 12, 18 and 24. Three days of work on any monthly goal earn a free bag. Without one, pests damage a few patches.
- **You can have up to 7 goals a month.** Finishing them earns 150 points, shared between the goals.
- **Habits** light a row of 30 oil lamps, one for each day. They help draw the kolam and do not affect the farm.
- **The harvest pays more** when the crop is healthy and your monthly goals are done.
- **Paatti shows you around** on your first visit. On the first visit of each day she tells you the farm job and how long is left until the crop needs fertilizer. You can start the tour again from Settings.

You can also design your farmer, run focus timers at a place you choose on the farm, take photos, turn on reminders, and spend points in the shop on supplies, seeds, clothes, ornaments, animals, lanterns and a second island. Press `?` in the app for the rules and keyboard shortcuts.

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
