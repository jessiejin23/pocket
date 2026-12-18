# How to change things (no code needed)

Almost everything in Pocket can be changed from inside Pocket. Find what you
want below. Changes save as you make them. If something ever looks wrong,
Settings → Backup → **Restore from a backup…** puts back an earlier version.

## Planning (Week)

- **Plan a session** → Week → **+ Add session** under the day, then pick
  Conditioning, Foundations, Choreo drill, Freestyle, Class or Rest. When the
  open day has nothing planned, **Add a session** there does the same.
  Everything but Rest then asks for a **Name** (**Class name** for a class;
  leave it empty if you like) and **How long**, with the usual time already
  picked. The name shows on the session and in Week, in place of the
  routine, style, choreo or card name.
- **Change how long a session is** → the little time menu on the session,
  next to `⋯`: every 15 minutes (15 min, 30 min, 45 min, 1 hr…), plus its
  usual time. Picking the usual time goes back to following it (for
  Conditioning, its routine's).
- **Change a session's name** → the session's `⋯` → **Edit class…**
  (**Edit conditioning…**, and so on). Its length is there too.
- **Mark a session done** → the checkbox at the left of the session. Ticking
  the last item in it does the same. Done logs its minutes to your hours;
  untick it and they come off.
- **Do a session on another day** → open the day, then the session's `⋯` →
  **Move to another day…**.
- **Drop a session** → its `⋯` → **Remove**.
- **Repeat last week** → Week → **Copy last week**. In the current week it
  fills today and the days after; days already planned keep their sessions.
- **Look at another week** → the ‹ and › arrows at the top of Week.

## Inside a session

- **Pick the routine for Conditioning** → the **Routine** menu inside the
  session.
- **Swap a foundations item** → **swap** next to it. For a different style,
  use **Style** in the session.
- **Drill a different choreo** → the **Drill** menu inside the Choreo drill
  session.
- **A different freestyle card** → **Draw again**.
- **Make the freestyle timer longer or shorter** → the **−** and **+** beside
  the time, before you start it.
- **Take one item off for the day** → **×** next to it (**bring back** under
  the session undoes it).
- **Finish a session without ticking everything** → tick the checkbox on the
  session itself.

## Conditioning

- **Change the exercises or sets/reps in a routine** → Library → Conditioning
  → click the routine's name, edit, **Save**.
- **Try a variation without losing the original** → the routine's `⋯` →
  **Duplicate**, then edit the copy.
- **Add or fix an exercise** → Exercise library → **+ New exercise…**, or click
  one to edit it.

## Foundations, freestyle and choreos

- **Mark a move as learned** → Library → Foundations: click its status until
  it says **solid**. Solid items stop coming up in Foundations sessions.
- **Add moves to a curriculum** → type in its "Add an item" box and press
  Enter.
- **Add a new curriculum** → Foundations → **New curriculum**. Foundations
  sessions take turns through all your curricula.
- **Stop a freestyle card from being drawn** → its `⋯` → **Archive**. Bring it
  back with **Show archived**.
- **Choose what Choreo drill suggests next** → Library → Choreos: put that
  choreo at the top of Drilling (drag it, or `⋯` → **Move up**).
- **Add a choreo from class** → **Add this choreo to my board** in a Class
  session, or **Add** on the Choreos page.

## Focuses and the review

- **Add a focus** → Focus → **Add a focus**. It goes to the bottom of the
  list; drag it up to where it belongs.
- **Change the order** → drag a card, or use its ↑ and ↓ buttons. The top 3
  are the ones highlighted, and the ones Week shows.
- **Change a focus's title or why** → the card's `⋯` → **Edit**. The why is up
  to 4 lines: what the problem is, what it looks like, and what's causing it.
- **Retire a focus** → `⋯` → **Archive**. It goes under **Archived** below the
  list, where **bring back** puts it back at the bottom.
- **Add or fix a strength** → Focus → Strengths → **Add**, or **edit** on its
  row.
- **Change your goal chart** → Focus → Big Picture: click any square.
- **Run a review** → Focus → **Start a review** and follow the 4 steps. Your
  draft saves as you go. In the last step, accept, edit or skip each
  suggestion, keep or archive the focuses Claude didn't mention, and drag them
  into order before you finish.
- **Claude's reply won't read** → **Copy fix-it message**, send it to Claude,
  and paste the new reply.

## Settings and your data

- **Update what Claude knows about you** → Settings → Review → **About me**.
- **Change how often the review reminder appears** → Settings → Review →
  **Weeks between reviews**.
- **Change the review prompt** → Settings → Review → **Edit review prompt**.
  **Reset to the original template** puts the original back.
- **Back up, restore, or move to a new laptop** → Settings → Backup (and see
  the README).

## Perspective (your hours)

- **Log time you didn't plan in Pocket** (a workshop, a rehearsal, a
  performance) → Perspective → **+ Log time**: the date, dance, team or
  conditioning, and how long (every 15 minutes, up to 8 hours). Team time is only ever logged this way.
- **Delete something you logged by hand** → **Recent entries** under
  **+ Log time** → **×**. (Time from a session comes off when you untick the
  session.)
- **Change the Remember card** → **Edit** on the card, then **Save**. Line
  breaks stay as you type them.
- **Change the dance or team baseline** (hours before Pocket) → **How I got
  these numbers** → **Edit baselines**.
- **Change a session type's usual length or bucket** → ask Claude; they're
  `TYPES` in `js/planner.js`.
- **Change when the backup pop-up appears** (now: more than 7 days since the
  last backup) → ask Claude; it's the `7` in `backupDue` in `js/store.js`.
- **Start over from the starter content** → Settings → Backup → **Reset to
  starter content…** (needs the password).

## Things that do need code

Very few: a new screen, or a change to how the app looks. See `CLAUDE.md` for
whoever does that.
