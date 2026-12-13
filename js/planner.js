/* The planner works out a day's checklist. It never stores the checklist:
 * each time, it builds it fresh from
 *
 *   the season for that date  →  that season's template for the weekday
 *   →  the energy setting     →  that date's own changes (removed, added, moved)
 *
 * Only what you DID is saved, in data.days[date]:
 *   energy     "low" | "normal" | "high"
 *   done       { "blockKey|itemKey": true }    ticked items
 *   blockDone  { blockKey: true }              blocks marked done as a whole
 *   logs       { routineItemId: "32 kg" }      weight/reps notes
 *   used       { blockKey: { cur, group } }    which foundations style a block used
 *   alts       { slotId: true }                "Class or Choreo drill": using the second
 *   removed    { blockKey: true | "moved:YYYY-MM-DD", "blockKey|itemKey": true }
 *   added      [ { id, type, ...slot fields, movedFrom? } ]   one-off and moved blocks
 *   swaps      { blockKey: [itemKey, ...] }    foundations items swapped out today
 *   picks      { blockKey: { choreoId, draws, focusOnly } }
 *
 * The functions at the bottom change data.days[date]; everything above only reads.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.planner = (function () {
  var D = Pocket.dates;

  function find(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function typeOf(data, id) { return find(data.blockTypes, id); }

  // ---------- which season ----------

  function seasonFor(data, date) {
    var ov = null;
    (data.overrides || []).forEach(function (o) {
      if (find(data.seasons, o.seasonId) && D.inRange(date, o.from, o.until) && (!ov || o.from >= ov.from)) ov = o;
    });
    if (ov) return { season: find(data.seasons, ov.seasonId), override: ov, fallback: false };

    for (var i = 0; i < data.seasons.length; i++) {
      var s = data.seasons[i];
      if (s.mode !== "dated") continue;
      if ((s.ranges || []).some(function (r) { return r.start && D.inRange(date, r.start, r.end); })) {
        return { season: s, override: null, fallback: false };
      }
    }
    var fb = find(data.seasons, data.settings.fallbackSeasonId) || data.seasons[0];
    return { season: fb, override: null, fallback: true };
  }

  // ---------- history before a date ----------

  // One pass over earlier days: when each item was last ticked, which
  // foundations style each rotation last used, and the last weight/reps notes.
  function history(data, beforeDate) {
    var h = { lastDone: {}, lastUsed: {}, logs: {} };
    Object.keys(data.days || {}).sort().forEach(function (date) {
      if (date >= beforeDate) return;
      var day = data.days[date];
      Object.keys(day.done || {}).forEach(function (k) {
        if (!day.done[k]) return;
        h.lastDone[k.slice(k.indexOf("|") + 1)] = date;
      });
      Object.keys(day.used || {}).forEach(function (k) {
        var u = day.used[k];
        if (u && u.group) h.lastUsed[u.group] = u.cur;
      });
      Object.keys(day.logs || {}).forEach(function (k) {
        if (day.logs[k]) h.logs[k] = { date: date, value: day.logs[k] };
      });
    });
    return h;
  }

  // ---------- energy ----------

  // spec: a template slot (or one-off block). Returns the spec with the
  // energy rules applied, plus minutes/count/note filled in from the block type.
  function withEnergy(data, spec, energy) {
    var bt = typeOf(data, spec.type);
    if (!bt) return Object.assign({}, spec, { missingType: true });
    var out = Object.assign({}, spec, {
      minutes: spec.minutes != null ? spec.minutes : bt.minutes,
      count: spec.count != null ? spec.count : bt.count,
      note: bt.note || "",
      extras: [],
      changedBy: null
    });
    var rule = (energy === "low" || energy === "high") ? (bt[energy] || {}) : {};

    if (rule.becomes && rule.becomes !== spec.type && typeOf(data, rule.becomes)) {
      var nbt = typeOf(data, rule.becomes);
      return {
        id: spec.id, type: nbt.id, optional: spec.optional,
        label: rule.label || null,
        minutes: rule.minutes != null ? rule.minutes : nbt.minutes,
        count: rule.count != null ? rule.count : nbt.count,
        note: rule.note || nbt.note || "",
        extras: (rule.extras || []).slice(),
        changedBy: energy, from: bt.name
      };
    }
    var changed = false;
    if (rule.label) { out.label = rule.label; changed = true; }
    if (rule.minutes != null) { out.minutes = rule.minutes; changed = true; }
    if (rule.addMinutes && out.minutes != null) { out.minutes += rule.addMinutes; changed = true; }
    if (rule.count != null) { out.count = rule.count; changed = true; }
    if (rule.addCount && out.count != null) { out.count += rule.addCount; changed = true; }
    if (rule.note) { out.note = rule.note; changed = true; }
    if (rule.extras && rule.extras.length) { out.extras = rule.extras.slice(); changed = true; }
    if (changed) out.changedBy = energy;
    return out;
  }

  // ---------- filling a block with items ----------

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(list, seedStr) {
    var r = rng(hash(seedStr)), out = list.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }

  function activeFocuses(data) {
    return (data.focuses || []).filter(function (f) { return f.status === "active"; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }

  function drillingList(data) {
    return (data.choreos || []).filter(function (c) { return c.list === "drilling"; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }

  function fillRoutine(data, spec, block, h) {
    var routine = find(data.routines, spec.routineId);
    if (!routine) { block.empty = "This routine no longer exists. Pick another one in Settings."; return; }
    block.detail = routine.name;
    block.routineId = routine.id;
    if (spec.minutes == null && routine.minutes != null) block.minutes = routine.minutes;
    if (routine.note) block.note = block.note ? block.note + " " + routine.note : routine.note;
    (routine.sections || []).forEach(function (sec) {
      // A section marked "oneTick" (like the warm-up) is a single item to tick.
      if (sec.oneTick) {
        var parts = (sec.items || []).map(function (it) {
          var exr = find(data.exercises, it.exerciseId);
          return [exr ? exr.name : (it.name || "Exercise"), it.dose].filter(Boolean).join(" ");
        });
        block.items.push({ key: sec.id, name: sec.name + (sec.rounds ? " × " + sec.rounds : ""), note: parts.join(" · ") });
        return;
      }
      (sec.items || []).forEach(function (it) {
        var exr = find(data.exercises, it.exerciseId);
        block.items.push({
          key: it.id, name: exr ? exr.name : (it.name || "Exercise"),
          dose: it.dose || "", note: it.note || "",
          group: sec.name + (sec.rounds ? " · " + sec.rounds + " rounds" : ""),
          groupNote: sec.note || "",
          logKey: it.id, last: h.logs[it.id] || null
        });
      });
    });
  }

  function fillCurriculum(data, date, spec, block, h, day) {
    var list = (spec.curricula || []).filter(function (id) { return find(data.curricula, id); });
    if (!list.length) { block.empty = "No curriculum chosen for this block. Pick one in Settings."; return; }
    var group = list.join(",");
    var pick = day.picks && day.picks[block.key];
    var curId;
    if (pick && pick.curriculumId && list.indexOf(pick.curriculumId) >= 0) curId = pick.curriculumId;
    else if (day.used && day.used[block.key] && list.indexOf(day.used[block.key].cur) >= 0) curId = day.used[block.key].cur;
    else {
      var last = h.lastUsed[group];
      var idx = list.indexOf(last);
      curId = list[idx < 0 ? 0 : (idx + 1) % list.length];
    }
    var curr = find(data.curricula, curId);
    block.detail = curr.name;
    block.curriculumId = curr.id;
    block.group = group;
    block.rotation = list.map(function (id) { return find(data.curricula, id).name; });

    var swapped = (day.swaps && day.swaps[block.key]) || [];
    var done = day.done || {};
    var candidates = curr.items
      .map(function (it, i) { return { it: it, i: i }; })
      .filter(function (x) { return x.it.state !== "solid" && swapped.indexOf(x.it.id) < 0; })
      .sort(function (a, b) {
        // Anything ticked today stays put; then least recently practised first.
        var ta = done[block.key + "|" + a.it.id] ? "" : (h.lastDone[a.it.id] || "0");
        var tb = done[block.key + "|" + b.it.id] ? "" : (h.lastDone[b.it.id] || "0");
        if (ta !== tb) return ta < tb ? -1 : 1;
        return a.i - b.i;
      });
    var n = block.count != null ? block.count : 3;
    candidates.slice(0, n).forEach(function (x) {
      block.items.push({ key: x.it.id, name: x.it.name, cue: x.it.cue || "", link: x.it.link || "", state: x.it.state, swappable: true });
    });
    block.moreAvailable = candidates.length > n;
    if (!candidates.length) {
      block.empty = swapped.length
        ? "No more items to swap in today."
        : "Everything in " + curr.name + " is marked solid. Nice. Add new items in Library.";
    }
  }

  function fillChoreo(data, spec, block, day) {
    var drilling = drillingList(data);
    var pick = day.picks && day.picks[block.key];
    var choreo = (pick && pick.choreoId && find(data.choreos, pick.choreoId)) || drilling[0];
    block.choices = drilling.map(function (c) { return { id: c.id, name: choreoName(c) }; });
    var top = activeFocuses(data)[0];
    if (top && top.cue) block.cue = top.cue;
    if (!choreo) { block.empty = "Nothing drilling yet. Add a choreo from your last class."; return; }
    block.detail = choreoName(choreo);
    block.choreoId = choreo.id;
    block.link = choreo.link || "";
    var notes = (choreo.notes || []).filter(function (n) { return n && n.trim(); });
    if (!notes.length) notes = ["Run it start to finish."];
    var n = block.count != null ? block.count : notes.length;
    notes.slice(0, n).forEach(function (text, i) {
      block.items.push({ key: choreo.id + "-" + i, name: text });
    });
  }

  function choreoName(c) {
    return [c.choreographer, c.song].filter(Boolean).join(": ") || "Untitled choreo";
  }

  function fillFreestyle(data, date, spec, block, day) {
    var pick = (day.picks && day.picks[block.key]) || {};
    var deck = (data.freestyle || []).filter(function (c) { return !c.archived; });
    block.focusOnly = !!pick.focusOnly;
    if (pick.focusOnly) {
      var tags = {};
      activeFocuses(data).forEach(function (f) { (f.tags || []).forEach(function (t) { tags[t] = true; }); });
      var matching = deck.filter(function (c) { return (c.tags || []).some(function (t) { return tags[t]; }); });
      if (matching.length) deck = matching;
      else block.filterNote = "No cards share a tag with your focuses, so all cards are in play.";
    }
    block.timerSec = data.settings.freestyleTimerSec || 210;
    if (!deck.length) { block.empty = "No freestyle cards yet. Add some in Library."; return; }
    var order = shuffled(deck, date + "|" + block.key + (pick.focusOnly ? "|focus" : ""));
    var n = Math.max(1, Math.min(block.count || 1, order.length));
    var start = ((pick.draws || 0) * n) % order.length;
    for (var i = 0; i < n; i++) {
      var c = order[(start + i) % order.length];
      block.items.push({ key: c.id, name: c.title, how: c.how || "", watch: c.watch || "" });
    }
    block.detail = n === 1 ? block.items[0].name : n + " cards";
  }

  function fillItems(bt, block) {
    (bt.items || []).forEach(function (it) { block.items.push({ key: it.id, name: it.name }); });
    if (bt.addChoreoButton) block.addChoreoButton = true;
    if (!block.items.length) block.empty = "This block has no items yet. Add some in Settings.";
  }

  // Build one block for a date. `spec` is a slot (with energy applied inside).
  function makeBlock(data, date, slotSpec, energy, h, day, meta) {
    var spec = withEnergy(data, slotSpec, energy);
    var bt = typeOf(data, spec.type);
    var block = {
      key: meta.key, origin: meta.origin, movedFrom: meta.movedFrom || null,
      type: spec.type, fill: bt ? bt.fill : null,
      name: spec.label || (bt ? bt.name : "Unknown block"),
      detail: "", minutes: spec.minutes, count: spec.count, note: spec.note || "",
      optional: !!spec.optional, session: !bt || bt.session !== false,
      changedBy: spec.changedBy, changedFrom: spec.from || null,
      hasAlt: !!meta.alt, usingAlt: !!meta.usingAlt,
      altName: meta.alt ? altLabel(data, meta.usingAlt ? meta.primary : meta.alt) : null,
      items: [], empty: null
    };
    if (!bt) {
      block.empty = "This block type was deleted in Settings.";
    } else if (bt.fill === "routine") fillRoutine(data, spec, block, h);
    else if (bt.fill === "curriculum") fillCurriculum(data, date, spec, block, h, day);
    else if (bt.fill === "choreo") fillChoreo(data, spec, block, day);
    else if (bt.fill === "freestyle") fillFreestyle(data, date, spec, block, day);
    else fillItems(bt, block);

    (spec.extras || []).forEach(function (name, i) {
      block.items.push({ key: "extra-" + (i + 1), name: name, optional: true, extra: true });
    });

    // Today's removed items, ticks, and whether the block is finished.
    var removed = day.removed || {}, done = day.done || {};
    block.hiddenItems = block.items.filter(function (it) { return removed[block.key + "|" + it.key]; }).length;
    block.items = block.items.filter(function (it) { return !removed[block.key + "|" + it.key]; });
    block.items.forEach(function (it) {
      it.done = !!done[block.key + "|" + it.key];
      if (it.logKey) it.log = (day.logs && day.logs[it.logKey]) || "";
    });
    var required = block.items.filter(function (it) { return !it.optional; });
    block.doneCount = block.items.filter(function (it) { return it.done; }).length;
    block.total = block.items.length;
    block.markedDone = !!(day.blockDone && day.blockDone[block.key]);
    block.done = block.markedDone || (required.length > 0 && required.every(function (it) { return it.done; }));
    return block;
  }

  function altLabel(data, spec) {
    var bt = typeOf(data, spec.type);
    return spec.label || (bt ? bt.name : "Other");
  }

  // ---------- the day ----------

  function planDay(data, date, h) {
    var day = (data.days && data.days[date]) || {};
    var energy = day.energy || "normal";
    var s = seasonFor(data, date);
    h = h || history(data, date);
    var blocks = [];

    ((s.season && s.season.week && s.season.week[D.weekday(date)]) || []).forEach(function (slot) {
      var usingAlt = !!(slot.alt && day.alts && day.alts[slot.id]);
      var spec = usingAlt ? Object.assign({}, slot.alt, { id: slot.id, optional: slot.optional }) : slot;
      blocks.push(makeBlock(data, date, spec, energy, h, day, {
        key: slot.id, origin: "template", alt: slot.alt || null, primary: slot, usingAlt: usingAlt
      }));
    });
    (day.added || []).forEach(function (a) {
      blocks.push(makeBlock(data, date, a, energy, h, day, {
        key: a.id, origin: a.movedFrom ? "moved" : "added", movedFrom: a.movedFrom
      }));
    });

    var removed = day.removed || {};
    var visible = blocks.filter(function (b) { return !removed[b.key]; });
    var hidden = blocks.filter(function (b) { return removed[b.key]; }).map(function (b) {
      var r = removed[b.key];
      return { key: b.key, name: b.name, movedTo: typeof r === "string" && r.indexOf("moved:") === 0 ? r.slice(6) : null };
    });

    var basics = null;
    var dbs = data.settings.dailyBasics;
    if (dbs && dbs.on && (dbs.items || []).length && !removed.basics) {
      var done = day.done || {};
      basics = {
        key: "basics", name: "Daily basics",
        items: dbs.items.map(function (it) { return { key: it.id, name: it.name, done: !!done["basics|" + it.id] }; })
      };
    }

    return {
      date: date, energy: energy,
      season: s.season, override: s.override, fallback: s.fallback,
      blocks: visible, hidden: hidden, basics: basics
    };
  }

  // A day "counts" when it has a training block that isn't optional (or you
  // did one anyway). It's "done" once any one of those blocks is finished.
  function dayStatus(plan) {
    var training = plan.blocks.filter(function (b) { return b.session; });
    var done = training.some(function (b) { return b.done; });
    var counts = done || training.some(function (b) { return !b.optional; });
    return { counts: counts, done: done };
  }

  // Days before you started using Pocket don't count.
  function weekSummary(data, date) {
    var planned = 0, done = 0;
    var since = (data.meta && data.meta.createdAt) || "";
    D.weekDays(date).forEach(function (d) {
      if (d < since) return;
      var st = dayStatus(planDay(data, d));
      if (st.counts) planned++;
      if (st.done) done++;
    });
    return { planned: planned, done: done };
  }

  // ---------- changes to a day ----------

  function dayOf(data, date) {
    if (!data.days[date]) data.days[date] = {};
    return data.days[date];
  }
  function bag(day, name) {
    if (!day[name]) day[name] = {};
    return day[name];
  }

  function setEnergy(data, date, energy) {
    dayOf(data, date).energy = energy;
  }

  // Tick or untick an item. `block` is the planned block it's in.
  function toggleItem(data, date, block, itemKey) {
    var day = dayOf(data, date);
    var done = bag(day, "done");
    var k = block.key + "|" + itemKey;
    if (done[k]) delete done[k]; else done[k] = true;
    if (block.curriculumId) {
      bag(day, "used")[block.key] = { cur: block.curriculumId, group: block.group };
    }
    return !!done[k];
  }

  function setBlockDone(data, date, block, value) {
    var day = dayOf(data, date);
    var bd = bag(day, "blockDone");
    if (value) bd[block.key] = true; else delete bd[block.key];
    if (value && block.curriculumId) bag(day, "used")[block.key] = { cur: block.curriculumId, group: block.group };
  }

  function setLog(data, date, logKey, value) {
    var logs = bag(dayOf(data, date), "logs");
    value = String(value || "").trim();
    if (value) logs[logKey] = value; else delete logs[logKey];
  }

  function removeBlock(data, date, blockKey) {
    bag(dayOf(data, date), "removed")[blockKey] = true;
  }

  function restoreBlock(data, date, blockKey) {
    var day = dayOf(data, date);
    var r = day.removed || {};
    var v = r[blockKey];
    delete r[blockKey];
    // A block moved away comes back here; take the copy off the other day.
    if (typeof v === "string" && v.indexOf("moved:") === 0) {
      var other = data.days[v.slice(6)];
      if (other && other.added) {
        other.added = other.added.filter(function (a) { return !(a.movedFrom === date && a.movedKey === blockKey); });
      }
    }
  }

  function removeItem(data, date, blockKey, itemKey) {
    bag(dayOf(data, date), "removed")[blockKey + "|" + itemKey] = true;
  }

  function restoreItems(data, date, blockKey) {
    var r = dayOf(data, date).removed || {};
    Object.keys(r).forEach(function (k) { if (k.indexOf(blockKey + "|") === 0) delete r[k]; });
  }

  // Add a one-off block. spec: { type, routineId?, curricula?, minutes?, label? }
  function addBlock(data, date, spec) {
    var day = dayOf(data, date);
    if (!day.added) day.added = [];
    var b = Object.assign({ id: Pocket.store.uid("b") }, spec);
    day.added.push(b);
    return b;
  }

  // The slot (or one-off block) behind a planned block, as it stands today.
  function specFor(data, date, blockKey) {
    var day = data.days[date] || {};
    var added = find(day.added || [], blockKey);
    if (added) return Object.assign({}, added);
    var s = seasonFor(data, date).season;
    var slot = find((s.week && s.week[D.weekday(date)]) || [], blockKey);
    if (!slot) return null;
    if (slot.alt && day.alts && day.alts[slot.id]) return Object.assign({}, slot.alt, { optional: slot.optional });
    var copy = Object.assign({}, slot);
    delete copy.alt;
    return copy;
  }

  // Move a block to another date. The template never changes: this date gets
  // the block removed, the other date gets a one-off copy.
  function moveBlock(data, fromDate, blockKey, toDate) {
    if (fromDate === toDate) return null;
    var spec = specFor(data, fromDate, blockKey);
    if (!spec) return null;
    var from = dayOf(data, fromDate);
    var origin = { date: fromDate, key: blockKey };
    if (find(from.added || [], blockKey)) {
      from.added = from.added.filter(function (a) { return a.id !== blockKey; });
      // Already moved here from somewhere else: keep pointing back at where it started.
      if (spec.movedFrom) {
        origin = { date: spec.movedFrom, key: spec.movedKey };
        var src = dayOf(data, origin.date);
        if (origin.date === toDate) {           // moved back home
          if (src.removed) delete src.removed[origin.key];
          return null;
        }
        bag(src, "removed")[origin.key] = "moved:" + toDate;
      } else if (!spec.movedKey) {
        origin = null;                          // a one-off block: nothing to point back to
      }
    } else {
      bag(from, "removed")[blockKey] = "moved:" + toDate;
    }
    delete spec.id;
    delete spec.movedFrom;
    delete spec.movedKey;
    if (origin) Object.assign(spec, { movedFrom: origin.date, movedKey: origin.key });
    return addBlock(data, toDate, spec);
  }

  function switchAlt(data, date, slotKey) {
    var alts = bag(dayOf(data, date), "alts");
    if (alts[slotKey]) delete alts[slotKey]; else alts[slotKey] = true;
  }

  function swapItem(data, date, blockKey, itemKey) {
    var swaps = bag(dayOf(data, date), "swaps");
    if (!swaps[blockKey]) swaps[blockKey] = [];
    swaps[blockKey].push(itemKey);
  }

  function setPick(data, date, blockKey, fields) {
    var picks = bag(dayOf(data, date), "picks");
    picks[blockKey] = Object.assign(picks[blockKey] || {}, fields);
  }

  function drawAgain(data, date, blockKey) {
    var day = data.days[date] || {};
    var cur = (day.picks && day.picks[blockKey] && day.picks[blockKey].draws) || 0;
    setPick(data, date, blockKey, { draws: cur + 1 });
  }

  // ---------- switching a season on by hand ----------
  // data.overrides: [{ id, seasonId, from, until }]. `until` is the last day
  // (inclusive); an empty `until` means "until I switch it off".

  // Switch a season on from `from` to `until`. Any other switched-on season
  // that overlaps is cut short (if it started earlier) or dropped, so only one applies.
  function startOverride(data, seasonId, from, until) {
    data.overrides = (data.overrides || []).filter(function (o) {
      if (until && o.from > until) return true;
      if (o.until && o.until < from) return true;
      if (o.from < from) { o.until = D.addDays(from, -1); return true; }
      return false;
    });
    var ov = { id: Pocket.store.uid("ov"), seasonId: seasonId, from: from, until: until || "" };
    data.overrides.push(ov);
    return ov;
  }

  // Switch it off from `date` on: the day before is its last day. If it
  // hadn't started yet, it's removed.
  function endOverride(data, id, date) {
    data.overrides = (data.overrides || []).filter(function (o) {
      if (o.id !== id) return true;
      if (o.from >= date) return false;
      o.until = D.addDays(date, -1);
      return true;
    });
  }

  function removeOverride(data, id) {
    data.overrides = (data.overrides || []).filter(function (o) { return o.id !== id; });
  }

  // Switched-on seasons that are current or still to come on `date`, soonest first.
  function overridesFrom(data, date) {
    return (data.overrides || []).filter(function (o) { return !o.until || o.until >= date; })
      .sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
  }

  // The next day (within `days`, default a year) when the season changes. { date, season } or null.
  function nextSeasonChange(data, date, days) {
    var now = seasonFor(data, date).season;
    for (var i = 1; i <= (days || 366); i++) {
      var d = D.addDays(date, i), s = seasonFor(data, d).season;
      if (s !== now) return { date: d, season: s };
    }
    return null;
  }

  return {
    seasonFor: seasonFor, history: history, withEnergy: withEnergy,
    planDay: planDay, dayStatus: dayStatus, weekSummary: weekSummary,
    activeFocuses: activeFocuses, drillingList: drillingList, choreoName: choreoName,
    setEnergy: setEnergy, toggleItem: toggleItem, setBlockDone: setBlockDone, setLog: setLog,
    removeBlock: removeBlock, restoreBlock: restoreBlock, removeItem: removeItem, restoreItems: restoreItems,
    addBlock: addBlock, moveBlock: moveBlock, switchAlt: switchAlt, swapItem: swapItem,
    setPick: setPick, drawAgain: drawAgain, specFor: specFor,
    startOverride: startOverride, endOverride: endOverride, removeOverride: removeOverride,
    overridesFrom: overridesFrom, nextSeasonChange: nextSeasonChange,
    _hash: hash
  };
})();
