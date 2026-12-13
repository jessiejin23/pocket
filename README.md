# Pocket

Dance training, one day at a time. Pocket shows only today: a short
checklist, your 2–3 focuses, and one small line about the week. It's built to
reduce choices, not add more.

> This README is a first version. The full guide (backups, moving to a new
> laptop, redeploying) arrives with the last build phase.

## Opening it

- **On the web:** use your Pocket link in **Chrome**.
- **Without the internet or hosting:** download this repository from GitHub
  (green **Code** button → **Download ZIP**), unzip it, and double-click
  `index.html`. Pocket works straight from the file. Your saved data belongs to
  the address you opened it from, so use a backup to bring data across.

## The password

Pocket asks for its password the first time you open it in a browser, then
never again in that browser. The password unlocks the starter content, which is
stored encrypted (`js/starter.locked.js`), so the files read as nothing without
it. The password isn't written anywhere in the site or the repository.

## Where your data lives

Everything you tick, type and change is saved in **your browser on this
laptop**, not on GitHub and not on any server. Use Chrome: Safari can clear
website data from sites you haven't visited in a while.

## How it's built

Plain HTML, CSS and JavaScript files. There's no build step and nothing to
install. The files in this folder are exactly what runs. See `CLAUDE.md` for
the details.

The typeface is [Figtree](https://github.com/erikdkennedy/figtree), used under
the SIL Open Font License (`fonts/OFL.txt`).
