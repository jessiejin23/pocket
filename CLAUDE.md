# Pocket: guide for AI coding sessions

Pocket is a personal dance-training checklist, served as a plain website. Its
owner is not a developer and will rarely be able to change code, so
**everything a person might want to change must be editable in the app's UI**,
never hardcoded. Where this file and the original brief disagree, this file
reflects later decisions made with the owner.

## Personal content is locked

The repository is public, so **nothing personal goes into it in plain text**:
not in code, comments, tests, docs or commit messages. The starter content
(focuses, notes, choreos, goals, seasons, about-me) is encrypted with the
owner's password in `js/starter.locked.js` (AES-256-GCM, key from
PBKDF2-SHA256, 600k rounds; `js/lock.js` opens it in the browser,
`tools/lock.js` locks and unlocks it in Node). The original brief is locked the
same way in `docs/brief.locked.json`. The password is written nowhere; ask the
owner for it.

- `node tools/lock.js unlock` → `private/starter.json` (git-ignored; never commit `private/`)
- edit, then `node tools/lock.js lock` (asks for the password twice)
- `node tools/lock.js unlock brief` / `lock brief` for the brief (`private/brief.md`)
- `POCKET_PASSWORD=… node tools/lock.js …` for scripts

A new browser shows the password screen (`gate()` in `js/app.js`), unlocks the
starter, and `store.begin()` saves it; after that the browser opens straight
in. Changing the password only affects browsers that haven't opened Pocket yet
(unlock with the old one, lock with the new one).

Tests never spell out personal content: they read expectations from the
starter (`tests/load.js`: `starter(P)`, `starterContent()`) or use neutral
sample data, and skip when the starter isn't available.

## Product principles (protect these)

- **The home screen shows only today**: today's checklist, 2–3 active focuses,
  one tiny weekly line. Everything else lives in the other tabs. Today should
  fit one laptop screen (1280×720) on a typical day.
- **Reduce choices, not add them.** If a change makes Pocket feel like more
  information, don't make it.
- **No guilt mechanics**: no streaks, badges or XP. Unfinished items never roll
  over or pile up. Each day starts fresh. Days before first use never count.
  Past days in Week get a neutral mark, never red.
- **One click to tick.** Typing is only ever optional.
- **New ideas go to the inbox**, never straight into the plan.
- **Not a class log**: the owner's Instagram is the class log.
- **Laptop-first** (Chrome), readable on a phone, no syncing.
- Look: white, near-black ink lines, one accent (highlighter yellow `#FFE680`),
  1.5px outlines, sentence case everywhere, no all-caps labels, no shadows,
  short warm copy, and empty states that say what to do next. The mascot is a
  calm hand-drawn face (an open marker loop, two dot eyes, a smile) in
  `js/mascot.js`; the owner found earlier versions too whimsical.

## Architecture

- **No build step, no framework, no dependencies.** `index.html` loads plain
  classic `<script>` files in order; each adds a module to the global `Pocket`
  object. It runs from any static host or straight from `file://`. Do not
  introduce npm, bundlers, React, TypeScript or a PWA: the owner asked for "a
  website link, not an app".
- Hosting: GitHub Pages from `main` / root. `.nojekyll` stops Jekyll.
- Fonts are self-hosted in `fonts/` (Figtree, OFL). `index.html` asks search
  engines not to index the site.

| File | Role |
|---|---|
| `js/boot.js` | Loaded first. Keeps `index.html`'s loading message up, with the error, if a script fails before Pocket opens; `app.start()` removes it |
| `js/dates.js` | `YYYY-MM-DD` local dates, Monday-start weeks |
| `js/seed.js` | `SCHEMA_VERSION`, the data shape (documented in its header), `build(content)` for a first run |
| `js/lock.js`, `js/starter.locked.js` | The password lock, and the starter content locked with it |
| `tools/lock.js` | Lock / unlock the starter content and the brief in Node |
| `js/store.js` | **The only code that touches storage** (`localStorage`, key `pocket`): load, save, migrations, backup/restore |
| `js/planner.js` | Pure logic: builds any day's checklist; the functions that change a day; switching seasons on by hand |
| `js/review-logic.js` | Pure logic for the review: the prompt, the training-volume summary, parsing the AI's reply, applying decisions |
| `js/ui.js` | DOM helpers: `h()`, checkbox, menu, dialog, timer, screen layout (`screenHead`, `subtabs`, `section`, `empty`), editor helpers |
| `js/mascot.js` | The mascot's three moods as inline SVG |
| `js/day.js` | One day's checklist UI, used by Today and Week |
| `js/today.js`, `js/week.js` | The Today and Week screens |
| `js/focus.js`, `js/review.js` | The Focus screen; the four-step review flow (`#focus/review`) |
| `js/library.js` | Library: conditioning, foundations, freestyle, choreos (`#library/<part>`) |
| `js/settings.js` | Settings: every editor, backup/restore, reset (`#settings/<part>`) |
| `js/app.js` | The shell, tabs and hash routing (`#tab/arg`); the password screen |
| `style.css` | All styling; design tokens in `:root`; one section per screen |
| `tests/` | `node --test` from the repo root (no installs). Tests that need the starter skip unless `private/starter.json` exists or `POCKET_PASSWORD` is set |

Screens re-render completely on every data change: `Pocket.store.change(fn)`
saves and redraws; `Pocket.store.quiet(fn)` saves without redrawing (for typing).
Editors work on a copy in a dialog and save on Save, or use `ui.input()`, which
commits on change/Enter. Screen-only state (which block is open, search text)
lives in module variables. Text is always inserted as text (`h()` uses text
nodes); only `http(s)` links become clickable (`ui.link`).

## Data model

One object, saved under one key. Its shape is documented in the header of
`js/seed.js`, and `days` at the top of `js/planner.js`. In short: `settings`,
`blockTypes`, `seasons` (with weekly templates of slots), `overrides` (seasons
switched on by hand, with dates), `exercises`, `routines` (sections → items),
`conditioningBlock`, `inbox`, `curricula`, `freestyle`, `choreos`, `focuses`,
`strengths`, `bigPicture`, `reviews` (and `reviewDraft` while one is in
progress), and `days`.

**The checklist is never stored.** `planner.planDay(data, date)` builds it from
season → weekday template → energy rules → that date's changes. `days[date]`
holds only what was done and changed (ticks, notes, energy, removed / added /
moved blocks, swaps, picks). Keep it that way: it's what makes "each day starts
fresh" and the energy toggle work.

Keys: a block's key is its template slot id (or a one-off block's id); an item's
key is stable within its block (routine item id, curriculum item id, card id).
Ticks are `days[date].done["blockKey|itemKey"]`, so editors must keep ids
stable when editing, and make new ones with `store.uid()`.

## Migrations

`data.schemaVersion` must equal `Pocket.seed.SCHEMA_VERSION`. To change the
data's shape:

1. Bump `SCHEMA_VERSION` in `js/seed.js`. (The locked starter content can stay
   at its old version: it's migrated when it's opened.)
2. Add `MIGRATIONS[oldVersion] = function (data) { ...; return data; }` in
   `js/store.js`.
3. Add a test in `tests/store.test.js`.

Old saved data and old backup files are upgraded on load and on restore.
Adding an optional field that code treats as missing-by-default needs no
migration.

## Adding a new kind of block

Block types are data (`data.blockTypes`), editable in Settings → Blocks &
energy. A new type that fills from an existing source (`routine`,
`curriculum`, `choreo`, `freestyle`, `items`) needs no code. A new *source*
needs a `fill…` function in `planner.js`, its UI in `day.js` `bodyEl()`, a
choice in the Settings block editor, and tests. Energy versions (`low` /
`high`) use the fields listed in the seed's comment; `withEnergy()` in
`planner.js` applies them.

## Checking a change

1. `node --check js/*.js` and `node --test` from the repo root.
2. Open `index.html` in Chrome, or headless Chromium with Playwright: open the
   page, call `Pocket.store.begin(<starter content>)`, reload, and use
   `page.clock.install()` to try other dates. Click through what changed,
   check a 390px-wide phone view, and watch the console for errors.
