# Pocket

Dance training, one day at a time. Pocket shows only today: a short
checklist, your 2–3 focuses, and one small line about the week. It's built to
reduce choices, not add more. No streaks, no badges, and nothing piles up:
each day starts fresh.

**Open it:** https://jessiejin23.github.io/pocket/ (use Chrome)

## The password

The first time you open Pocket in a browser, it asks for the password. After
that, that browser opens straight in. The password unlocks the starter
content, which is stored scrambled (encrypted) in this public repository, so
the files are unreadable without it. The password isn't written anywhere.

## What's where

- **Today**: today's checklist, built from your season's weekly plan. Click a
  block to open it, tick things off with one click. Set your energy to low or
  high and the plan changes to match (your ticks stay). Each block's `⋯` menu
  can skip it, move it to another day, or switch "Class or Choreo drill".
  These changes only touch that one day, never your weekly plan.
- **Week**: the seven days at a glance, with a small mark on past days. Click
  a day to open it and change it like Today. This is also where you switch a
  season on for a trip or an intensive.
- **Focus**: your active focuses, the ones on deck, your strengths, the Big
  Picture goal chart, and the review (every 2–3 months; see below).
- **Library**: conditioning (the current block, routines, every exercise, and
  the inbox for reels and tips you find), foundations curricula, freestyle
  cards, and your choreo board.
- **Settings**: seasons and weekly plans, block types and what low/high energy
  does to them, daily basics, the freestyle timer, About me, the review prompt,
  and backups.

To change anything in Pocket without code, see
[docs/how-to-change-things.md](docs/how-to-change-things.md).

### The review

About every 2–3 months (Focus shows "Time for a review" after 10 weeks; you
can change that in Settings → Review):

1. Paste your Instagram captions or notes since the last review.
2. Copy the prompt Pocket builds and paste it into your own Claude chat.
3. Paste Claude's reply back into Pocket. If it isn't readable, Pocket gives
   you a short message to send back to Claude.
4. Accept, edit or skip each suggestion. Pocket updates your focuses and saves
   the review in Review history.

## Backups (please do this)

Everything you tick, type and change is saved **in this browser on this
laptop**: not on GitHub, not on any server, and it doesn't sync between
devices.

- **Download a backup:** Settings → Backup → **Download backup**. It saves one
  file, like `pocket-backup-2027-01-31.json`. Keep it somewhere safe (iCloud
  Drive, Google Drive, email it to yourself). Pocket shows a gentle reminder on
  Today if it's been more than 30 days.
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
