# Pocket: guide for AI coding sessions

Pocket is a personal dance-training checklist, served as a plain website. Its
owner is not a developer and will rarely be able to change code, so
**everything a person might want to change must be editable in the app's UI**,
never hardcoded. The one exception is the owner's choice: the six session
types are fixed built-ins. Where this file and the original brief disagree,
this file reflects later decisions made with the owner: version 2 was a round
of simplifying, and the brief describes much that Pocket deliberately doesn't
do. Don't bring things back from it.

## Personal content is locked

The repository is public, so **nothing personal goes into it in plain text**:
not in code, comments, tests, docs or commit messages. The starter content
(focuses, notes, choreos, goals, about-me) is encrypted with the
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
in. Data from before version 3 gets the same screen once more ("Pocket has a
new tab", with "Not now"), to add the Remember card and the breakdown from the
starter (`perspective.textPending`, `hours.addStarterText`). Changing the password only affects browsers that haven't opened Pocket yet
(unlock with the old one, lock with the new one).

Tests never spell out personal content: they read expectations from the
starter (`tests/load.js`: `starter(P)`, `starterContent()`) or use neutral
sample data, and skip when the starter isn't available.

## Product principles (protect these)

- **Week is the home screen** (there is no separate Today): the seven days
  across the top, about a quarter of the screen tall, each listing its
  sessions and their times; under them one small line ("X of Y sessions done
  this week · Copy last week"); then, with room to breathe, the open day
  (today unless another is picked) beside the top 3 focus titles, their
  headings level. Nothing else. Old `#today` links open Week. The owner finds
  a crowded Week overwhelming: keep it calm.
- **Planning is by hand, in Week**: "+ Add session" on each day, move or
  remove a session, and one shortcut, "Copy last week".
- **A session is done when its header checkbox says so** (`blockDone`), and
  only then. Ticking its last item ticks that checkbox too; unticking an item
  later doesn't undo it. Done is what logs its time.
- **Perspective** (the last tab) shows, top to bottom and nothing else: dance
  hours as the big number ("classes + practice"), this month and everything
  logged in Pocket, one quiet team · conditioning line, "+ Log time" (with
  its recent entries, collapsed), the Remember card, and "How I got these
  numbers" (collapsed, with "Edit baselines"). Three buckets that never mix:
  dance (class, choreo, foundations, freestyle), team (logged by hand only;
  there's no Team session type), conditioning.
- **Reduce choices, not add them.** If a change makes Pocket feel like more
  information, don't make it. When in doubt, remove.
- **No guilt mechanics**: no streaks, badges or XP. Unfinished items never roll
  over or pile up. Each day starts fresh. Past days in Week get a neutral
  mark, never red.
- **One click to tick.** Typing is only ever optional.
- **Not a class log**: the owner's Instagram is the class log.
- **Laptop-first** (Chrome), readable on a phone, no syncing.
- Look: white, near-black ink lines, one accent (highlighter yellow `#FFE680`),
  1.5px outlines, sentence case everywhere, no all-caps labels, no shadows,
  short warm copy, and empty states that say what to do next. The mascot
  (`js/mascot.js`, inline SVG in four moods, animated in `style.css`) is a
  golden retriever pup with mismatched googly eyes, a curl of hair and its
  tongue out, the owner's pick: playful, never tame. Its pink tongue is the
  one colour outside the palette. `icon.svg` is its head.

## Architecture

- **No build step, no framework, no dependencies.** `index.html` loads plain
  classic `<script>` files in order; each adds a module to the global `Pocket`
  object. It runs from any static host or straight from `file://`. Do not
  introduce npm, bundlers, React, TypeScript or a PWA: the owner asked for "a
  website link, not an app".
- Hosting: GitHub Pages from `main` / root. `.nojekyll` stops Jekyll.
  Browsers may keep the site's files (index.html too) for 10 minutes, so
  `index.html` fetches `js/version.js` fresh on every load and loads the
  rest as `?v=<that version>`: run `node tools/stamp.js` (it rewrites
  `js/version.js`) before committing any change to `js/` or `style.css`.
  Add a new script to the list in `index.html`.
- Fonts are self-hosted in `fonts/` (Figtree, OFL). `index.html` asks search
  engines not to index the site.

| File | Role |
|---|---|
| `js/boot.js` | Loaded first. Keeps `index.html`'s loading message up, with the error, if a script fails before Pocket opens; `app.start()` removes it |
| `js/dates.js` | `YYYY-MM-DD` local dates, Monday-start weeks |
| `js/seed.js` | `SCHEMA_VERSION`, the data shape (documented in its header), `build(content)` for a first run |
| `js/lock.js`, `js/starter.locked.js` | The password lock, and the starter content locked with it |
| `tools/lock.js` | Lock / unlock the starter content and the brief in Node |
| `tools/stamp.js` | Writes `js/version.js`, so a reload fetches the new files after an update |
| `js/store.js` | **The only code that touches storage** (`localStorage`, key `pocket`): load, save, migrations, backup/restore |
| `js/upgrade.js`, `js/upgrade.locked.js` | One-time, after the updates to versions 2 and 4: swaps untouched old starter wording (focuses, strengths, the Perspective breakdown) for the new wording, locked with the old text |
| `js/planner.js` | Pure logic: the six session types (usual minutes, bucket), any day's checklist from its planned sessions, the functions that plan and change a day; `syncLog` keeps a done session's time entry in step |
| `js/hours.js` | Pure logic for hours: the three buckets, the Perspective numbers, time logged by hand, baselines, the Remember card |
| `js/review-logic.js` | Pure logic for the review: the prompt, the training-volume summary, parsing the AI's reply, applying decisions |
| `js/ui.js` | DOM helpers: `h()`, checkbox, menu, dialog, timer, screen layout (`screenHead`, `subtabs`, `section`, `empty`), editor helpers |
| `js/mascot.js` | The mascot's four moods as inline SVG |
| `js/day.js` | One day's checklist UI, used by Week |
| `js/week.js` | The Week screen, the home page |
| `js/focus.js`, `js/review.js` | The Focus screen; the four-step review flow (`#focus/review`) |
| `js/library.js` | Library: conditioning, foundations, freestyle, choreos (`#library/<part>`) |
| `js/settings.js` | Settings: the review (About me, reminder, prompt) and backup/restore/reset |
| `js/perspective.js` | The Perspective screen (`#perspective`) |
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
`exercises`, `routines` (sections → items), `curricula`, `freestyle`,
`choreos`, `focuses` (`{ id, title, why, archived }`; the list's order is the
priority order), `strengths`, `bigPicture`, `reviews` (and `reviewDraft` while
one is in progress), `days`, `timeLog` and `perspective`.

**Time** lives in `timeLog`: `{ id, date, bucket, minutes, sessionId? }`.
Entries with a `sessionId` belong to a session marked done, and
`planner.syncLog` adds, updates or removes them whenever that session changes
(done, undone, removed, moved, new length): never edit them by hand. Entries
without one were logged by hand. `perspective` holds `danceBaseline`,
`teamBaseline` (hours before Pocket), `remember` and `breakdown` (text, line
breaks kept). The numbers are worked out by `hours.totals()`, never stored.

**The plan is the sessions; the checklist is never stored.**
`days[date].sessions` is what you planned (`{ id, type, routineId?,
curriculumId?, title?, minutes? }`: `title` the name you gave it (any type but Rest), `minutes` the
length you set; left out, `planner.defaultMinutes` applies: class 90, choreo
60, foundations 15, freestyle 15, conditioning its routine's to the nearest 15
or 45, Rest none; every time you pick is a 15-minute step), and
`planner.planDay(data, date)` fills each session with items fresh every time:
Conditioning from its routine, Foundations from a curriculum (rotating),
Choreo drill from the top of Drilling, Freestyle with a random card, Class and
Rest with their built-in tick boxes. The rest of `days[date]` is what was done
(ticks, notes, swaps, picks).

Keys: a block's key is its session id; an item's key is stable within its
block (routine item id, curriculum item id, card id). Ticks are
`days[date].done["sessionId|itemKey"]`, so editors must keep ids stable when
editing, and make new ones with `store.uid()`.

## Migrations

`data.schemaVersion` must equal `Pocket.seed.SCHEMA_VERSION` (now 5). To
change the data's shape:

1. Bump `SCHEMA_VERSION` in `js/seed.js`, and update the starter content to
   the new shape (`node tools/lock.js unlock`, edit, `lock`), so "Reset to
   starter content" matches.
2. Add `MIGRATIONS[oldVersion] = function (data) { ...; return data; }` in
   `js/store.js`.
3. Add a test in `tests/store.test.js`.

Old saved data and old backup files are upgraded on load and on restore.
Adding an optional field that code treats as missing-by-default needs no
migration. Version 1 → 2 (`toV2` in `store.js`) leaves the old starter
wording in `data.upgradeCheck` for `js/upgrade.js`, which swaps it for the new
wording once and removes it. Version 2 → 3 (`toV3`) ticks the checkbox of
every session that counted as done (all items ticked used to be enough), logs
their time, and adds `perspective` with the baselines and `textPending`.
Version 3 → 4 (`toV4`) corrects the first baselines (only where they're still
the first numbers) and leaves the breakdown in `data.upgradeCheck`, so
`js/upgrade.js` swaps in the corrected text (`UPGRADE_V4`, locked with the old
text) without asking for the password. Version 4 → 5 (`toV5`) re-syncs every
done session's time entry after the usual lengths moved to 15-minute steps.

## Session types

The six types (Conditioning, Foundations, Choreo drill, Freestyle, Class,
Rest) are `TYPES` in `js/planner.js`. The owner asked for them to be fixed, so
they're not settings. Each fills from a source (`routine`, `curriculum`,
`choreo`, `freestyle`, `items`): a new source needs a `fill…` function in
`planner.js`, its UI in `day.js` `bodyEl()`, and tests.

## Checking a change

1. `node --check js/*.js` and `node --test` from the repo root.
2. Open `index.html` in Chrome, or headless Chromium with Playwright: put
   data in `localStorage` (key `pocket`) before the page loads, e.g. from
   `starter(P)` in `tests/load.js`, and use `page.clock` to try other dates. Click through what changed,
   check a 390px-wide phone view, and watch the console for errors.
