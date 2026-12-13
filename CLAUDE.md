# Pocket: guide for AI coding sessions

Pocket is a personal dance-training checklist. Its owner is not a developer
and will rarely be able to change code, so **everything a person might want to
change must be editable in the app's UI**, never hardcoded. Where this file and
the original brief disagree, this file reflects later decisions made with her.

## Personal content is locked

The site is public, so **nothing personal goes into the repository in plain
text**: not in code, comments, tests, docs or commit messages. The starter
content (focuses, notes, choreos, goals, seasons) is encrypted with the owner's
password in `js/starter.locked.js` (AES-256-GCM, key from PBKDF2-SHA256, 600k
rounds; `js/lock.js` opens it in the browser, `tools/lock.js` locks and unlocks
it in Node). The password is written nowhere; ask the owner for it.

- `node tools/lock.js unlock` → `private/starter.json` (git-ignored; never commit `private/`)
- edit, then `node tools/lock.js lock` (asks for the password twice)
- `POCKET_PASSWORD=… node tools/lock.js …` for scripts

A new browser shows the password screen (`gate()` in `js/app.js`), unlocks the
starter, and `store.begin()` saves it; after that the browser opens straight in.
Anyone skipping the screen gets an empty Pocket, never the content.

## Product principles (protect these)

- **The home screen shows only today**: today's checklist, 2–3 active focuses,
  one tiny weekly line. Everything else lives in the other tabs.
- **Reduce choices, not add them.** If a change makes Pocket feel like more
  information, don't make it.
- **No guilt mechanics**: no streaks, badges or XP. Unfinished items never roll
  over or pile up. Each day starts fresh. Days before first use never count.
- **One click to tick.** Typing is only ever optional.
- **New ideas go to the inbox**, never straight into the plan.
- **Not a class log.**
- **Laptop-first** (Chrome), readable on a phone, no syncing.
- Her Instagram is the class log, so classes never need logging here.
- Look: white, near-black ink lines, one accent (highlighter yellow `#FFE680`),
  1.5px outlines, sentence case everywhere, no all-caps labels. The goofy
  line-drawn mascot (googly mismatched eyes, no hair, no blush) is in
  `js/mascot.js`.

## Architecture

- **No build step, no framework, no dependencies.** `index.html` loads plain
  classic `<script>` files in order; each adds a module to the global `Pocket`
  object. It runs from a web host or straight from `file://`. Do not introduce
  npm, bundlers, React or TypeScript: she asked for "a website, not an app".
- Hosting: any static host serves the folder as-is. `.nojekyll` is there for
  GitHub Pages.
- Fonts are self-hosted in `fonts/` (Figtree, OFL).

| File | Role |
|---|---|
| `js/dates.js` | `YYYY-MM-DD` local dates, Monday-start weeks |
| `js/seed.js` | `SCHEMA_VERSION`, the data shape (documented in its header), and `build(content)` for a first run |
| `js/lock.js`, `js/starter.locked.js` | The password lock, and the starter content locked with it |
| `tools/lock.js` | Lock / unlock the starter content in Node |
| `js/store.js` | **The only code that touches storage** (`localStorage`, key `pocket`): load, save, migrations, backup/restore |
| `js/planner.js` | Pure logic: builds any day's checklist; also the functions that change a day |
| `js/ui.js` | DOM helpers: `h()`, checkbox, menu, dialog, timer, download |
| `js/day.js` | One day's checklist UI (used by Today, and by Week from phase 2) |
| `js/today.js`, `js/app.js` | The Today screen; the shell, tabs and hash routing |
| `style.css` | All styling; design tokens in `:root` |
| `tests/` | `node --test` (run from the repo root; no installs). Tests that need the starter content skip unless `private/starter.json` exists or `POCKET_PASSWORD` is set |

Screens re-render completely on every data change (`Pocket.store.change(fn)`
saves and redraws). Screen-only state (which block is open) lives in module
variables. Text is always inserted as text (`h()` uses text nodes); only
`http(s)` links become clickable.

## Data model

One object, saved under one key. Its shape is documented in the header of
`js/seed.js`, and `days` at the top of `js/planner.js`. In short:
`settings`, `blockTypes`, `seasons` (with weekly templates of slots),
`overrides` (manual seasons switched on, with dates), `exercises`, `routines`
(sections → items), `conditioningBlock`, `inbox`, `curricula`, `freestyle`,
`choreos`, `focuses`, `strengths`, `bigPicture`, `reviews`, and `days`.

**The checklist is never stored.** `planner.planDay(data, date)` builds it from
season → weekday template → energy rules → that date's changes. `days[date]`
holds only what she did and changed (ticks, notes, energy, removed / added /
moved blocks, swaps, picks). Keep it that way: it's what makes "each day starts
fresh" and the energy toggle work.

Keys: a block's key is its template slot id (or a one-off block's id); an item's
key is stable within its block (routine item id, curriculum item id, card id).
Ticks are `days[date].done["blockKey|itemKey"]`.

## Migrations

`data.schemaVersion` must equal `Pocket.seed.SCHEMA_VERSION`. To change the
data's shape:

1. Bump `SCHEMA_VERSION` in `js/seed.js`. (The locked starter content can stay
   at its old version: it's migrated when it's opened.)
2. Add `MIGRATIONS[oldVersion] = function (data) { ...; return data; }` in
   `js/store.js`.
3. Add a test in `tests/store.test.js`.

Old saved data and old backup files are upgraded on load and on restore.

## Adding a new kind of block

Block types are data (`data.blockTypes`), editable in Settings. A new type that
fills from an existing source (`routine`, `curriculum`, `choreo`, `freestyle`,
`items`) needs no code. A new *source* needs a `fill…` function in
`planner.js`, its UI in `day.js` `bodyEl()`, its editor in Settings, and tests.
Energy versions (`low` / `high`) use the fields listed in the seed's comment.

## Checking a change

1. `node --check js/*.js` and `node --test` from the repo root.
2. Open `index.html` in Chrome (or headless Chromium with Playwright, using
   `page.clock.install()` to try other dates) and click through: tick, energy
   toggle, skip / move / add a block, reload. Check the console for errors.

## Build phases (from the brief)

1. ✅ Scaffold, storage, seed data, Today
2. Week view, seasons, energy rules
3. Library (conditioning, foundations, freestyle, choreos)
4. Focus screen and review flow
5. Settings and editors for everything, backup/restore
6. Design polish, deploy, docs (README, this file, `docs/how-to-change-things.md`)
