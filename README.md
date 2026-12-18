# Pocket

**Open it:** https://jessiejin23.github.io/pocket/ (use Chrome)

## The password

The first time you open Pocket in a browser, it asks for the password. After
that, that browser opens straight in. The password unlocks the starter
content, which is stored scrambled (encrypted) in this public repository, so
the files are unreadable without it. The password isn't written anywhere.

## What's where

- **Week**: the home page, and where you plan. The seven days across the top,
  each with its sessions and how long they are, and **+ Add session**
  (Conditioning, Foundations, Choreo drill, Freestyle, Class or Rest). Below,
  today is open: click a session to open it and tick things off with one
  click, or click another day to open that one. Each session has a checkbox
  (tick it when the session is done; ticking its last item ticks it too) and
  how long it is, which you can change from its little menu (every 15 minutes). A session's `⋯` menu changes
  its name and time, moves it to another day or removes it. Beside it: your top 3
  focuses. A small line under the days says how many sessions you've done
  this week, with **Copy last week** next to it.
- **Focus**: your focuses in one list, most important first (drag to
  reorder; the top 3 are highlighted), your strengths, the Big Picture goal
  chart, and the review (every 2–3 months; see below).
- **Library**: conditioning (your routines and every exercise), foundations
  curricula, freestyle cards, and your choreo board.
- **Settings**: the review (About me, how often to remind you, and the review
  prompt) and backups.
- **Perspective**: how much you've danced, in hours. See below.

To change anything in Pocket without code, see
[docs/how-to-change-things.md](docs/how-to-change-things.md).

### Perspective and your hours

Time is counted in three buckets that never mix:

- **Dance**: classes, choreo drills, foundations and freestyle. The big number.
- **Team**: team or crew rehearsals. You log these yourself.
- **Conditioning**: gym and conditioning sessions.

When you tick a session done, its minutes go into its bucket; untick it and
they come off. Usual lengths: class 1 hr 30 min, choreo drill 1 hr,
foundations 15 min, freestyle 15 min, conditioning its routine's time to the
nearest 15 minutes (45 min if the routine doesn't say). Rest never counts. To change a session's time,
pick a new time from the little menu on the session (every 15 minutes:
15 min, 30 min, 45 min, 1 hr…).

The big number is your dance hours before Pocket (the baseline) plus the
dance time logged in Pocket. Under it: this month, everything logged in
Pocket, then team (its baseline plus what you log) and conditioning. **+ Log
time** is for anything you didn't plan in Pocket: a workshop, a rehearsal, a
performance. **Recent entries** lists the last 10 you logged that way, to
delete one. The **Remember** card is yours to edit, and **How I got these
numbers** shows where the baselines came from, with **Edit baselines**.

The first time you open Pocket after the update that added Perspective, it
asks for the password once more: the Remember card and the breakdown are
personal, so they're locked in the starter content like everything else.

### The review

About every 2–3 months (Focus shows "Time for a review" after 10 weeks; you
can change that in Settings → Review):

1. Paste your Instagram captions or notes since the last review.
2. Copy the prompt Pocket builds and paste it into your own Claude chat.
3. Paste Claude's reply back into Pocket. If it isn't readable, Pocket gives
   you a short message to send back to Claude.
4. Accept, edit or skip each suggestion, keep or archive the focuses Claude
   didn't mention, and drag them into the order you want. Pocket updates your
   focuses and saves the review under Reviews on the Focus page.

## Backups (please do this)

Everything you tick, type and change is saved **in this browser on this
laptop**: not on GitHub, not on any server, and it doesn't sync between
devices.

- **Download a backup:** Settings → Backup → **Download backup**. It saves one
  file, like `pocket-backup-2027-01-31.json`, with everything, your logged
  hours and baselines included. Keep it somewhere safe (iCloud
  Drive, Google Drive, email it to yourself). If it's been more than a week,
  Pocket pops up a reminder when you open it (at most once a day; **Not now**
  waits until tomorrow).
- **Restore a backup:** Settings → Backup → **Restore from a backup…**, pick the
  file, check what it contains, then confirm. This replaces everything in
  Pocket with what's in the file.

### Moving to a new laptop

1. On the old laptop: Settings → Backup → **Download backup**.
2. Get the file onto the new laptop (AirDrop, email, a drive).
3. On the new laptop, open the Pocket link in Chrome and type the password.
4. Settings → Backup → **Restore from a backup…**, pick the file, confirm.

### Why Chrome

Safari can delete website data from sites you haven't visited in a while, which
would wipe Pocket. Chrome doesn't, and Pocket also asks Chrome to keep its data
safe. Whatever browser you use, keep backups.

### Starting over

Settings → Backup → **Reset to starter content** puts back the content Pocket
started with (it asks for the password). Download a backup first if there's
anything you want to keep.

## Running it without the website

Pocket is a folder of plain files; there's nothing to install or build.

- **Double-click:** download this repository (green **Code** button →
  **Download ZIP**), unzip it, and double-click `index.html`. It opens in your
  browser and works. Your saved data belongs to the address you opened, so
  data from the website doesn't appear here: use a backup to bring it across.
- **With a tiny local server** (if you have Python): open Terminal in the
  folder and run `python3 -m http.server`, then visit http://localhost:8000.

## If the website ever stops working

Pocket is hosted free on GitHub Pages from this repository (Settings → Pages →
Deploy from a branch → `main`, folder `/`). Any service that hosts static files
works the same way, because there is no build step. Two easy alternatives:

**Netlify Drop (free sign-up, nothing else):**

1. Download this repository as a ZIP and unzip it.
2. Go to https://app.netlify.com/drop and sign in.
3. Drag the unzipped folder onto the page. Netlify gives you a link.

**Vercel:**

1. Sign in at https://vercel.com with your GitHub account.
2. **Add New → Project**, pick this repository, **Import**.
3. Framework preset: **Other**. Leave the build command and output directory
   empty. Click **Deploy**.

A new address is a new place for your data: download a backup from the old
link first and restore it at the new one.

## For whoever changes the code

Read [CLAUDE.md](CLAUDE.md) first. In short: plain HTML, CSS and JavaScript,
no build step, no dependencies. Tests run with `node --test` from this folder.

The typeface is [Figtree](https://github.com/erikdkennedy/figtree), used under
the SIL Open Font License (`fonts/OFL.txt`).
