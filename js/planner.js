/* The planner works out a day's checklist from the sessions you planned for
 * it. You plan by hand, in Week: there are no templates.
 *
 * data.days[date] holds the plan and what you did:
 *   sessions   [ { id, type, routineId?, curriculumId?, title?, minutes? } ]
 *              in order; type is one of TYPES. title: the name you gave it
 *              (any type but Rest), shown in place of the routine, style,
 *              choreo or card name.
 *              minutes: how long you set it for (0 = no set time); left out,
 *              the session's usual time applies (see defaultMinutes).
 *   done       { "sessionId|itemKey": true }    ticked items
 *   blockDone  { sessionId: true }              sessions marked done: the checkbox on the
 *                                               session. The one thing that says a session
 *                                               is done (ticking its last item checks it too)
 *   logs       { routineItemId: "32 kg" }      weight/reps notes
 *   used       { sessionId: { cur, group } }   which foundations style a session used
 *   removed    { "sessionId|itemKey": true }   items taken off for that day
 *   swaps      { sessionId: [itemKey, ...] }    foundations items swapped out that day
 *   picks      { sessionId: { choreoId?, curriculumId?, draws? } }
 *
 * Each session is filled with items fresh every time: Conditioning from its
 * routine, Foundations from a curriculum, Choreo drill from the top of your
 * Drilling list, Freestyle with a random card. The functions at the bottom
 * change data.days; everything above them only reads.
 *
 * Time: a session marked done logs its minutes to its bucket (dance or
 * conditioning) in data.timeLog, as { id, date, bucket, minutes, sessionId }.
 * syncLog keeps that entry in step whenever the session changes: unmarked,
 * removed, moved, or given another length. See hours.js for the rest.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.planner = (function () {
  var D = Pocket.dates;

  // The six session types. Built in: they aren't settings.
  // minutes: the usual length. bucket: where its time is logged when it's done.
  var TYPES = [
    { id: "conditioning", name: "Conditioning", fill: "routine", minutes: 45, named: true, bucket: "conditioning" },
    { id: "foundations", name: "Foundations", fill: "curriculum", minutes: 15, count: 3, named: true, bucket: "dance" },
    { id: "choreo", name: "Choreo drill", fill: "choreo", minutes: 60, named: true, bucket: "dance" },
    { id: "freestyle", name: "Freestyle", fill: "freestyle", minutes: 15, count: 1, named: true, bucket: "dance" },
    { id: "class", name: "Class", fill: "items", minutes: 90, named: true, bucket: "dance", items: [{ id: "class-1", name: "Take class" }],
      note: "Post your run + notes to Instagram.", addChoreoButton: true },
    { id: "rest", name: "Rest", fill: "items", session: false,
      items: [{ id: "rest-1", name: "Full-body stretch" }, { id: "rest-2", name: "Hips + hamstrings" }, { id: "rest-3", name: "Early night (8+ hrs)" }] }
  ];

  function find(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function typeOf(id) { return find(TYPES, id); }

  // A session's usual length when you haven't set one: its routine's for
  // Conditioning, to the nearest 15 minutes (45 if the routine doesn't say),
  // the type's own otherwise. Rest has none. Times go in 15-minute steps.
  function defaultMinutes(data, type, routineId) {
    var t = typeOf(type);
    if (!t || t.session === false) return null;
    if (t.fill === "routine") {
      var r = find(data.routines, routineId) || (data.routines || [])[0];
      if (r && r.minutes) return Math.max(15, Math.round(r.minutes / 15) * 15);
    }
    return t.minutes || null;
  }

  // How long a planned session is: what you set, or its usual length. 0 for Rest.
  function minutesOf(data, session) {
    var t = typeOf(session.type);
    if (!t || t.session === false) return 0;
    if (session.minutes != null) return session.minutes;
    return defaultMinutes(data, session.type, session.routineId) || 0;
  }

  // Tidy what a person typed for a session: a short name, a whole number of minutes.
  function cleanFields(fields) {
    var out = {};
    Object.keys(fields || {}).forEach(function (k) {
      var v = fields[k];
      if (k === "title") v = v == null ? "" : String(v).trim().slice(0, 80);
      if (k === "minutes") v = (v === "" || v == null || isNaN(v)) ? undefined : Math.max(0, Math.min(600, Math.round(Number(v))));
      out[k] = v;
    });
    return out;
  }

  // ---------- history before a date ----------

  // One pass over earlier days: when each item was last ticked, which
  // foundations style was used last, and the last weight/reps notes.
  function history(data, beforeDate) {
    var h = { lastDone: {}, lastCur: null, logs: {} };
    Object.keys(data.days || {}).sort().forEach(function (date) {
      if (date >= beforeDate) return;
      var day = data.days[date];
      Object.keys(day.done || {}).forEach(function (k) {
        if (!day.done[k]) return;
        h.lastDone[k.slice(k.indexOf("|") + 1)] = date;
      });
      Object.keys(day.used || {}).forEach(function (k) {
        var u = day.used[k];
        if (u && u.cur) h.lastCur = u.cur;
      });
      Object.keys(day.logs || {}).forEach(function (k) {
        if (day.logs[k]) h.logs[k] = { date: date, value: day.logs[k] };
      });
    });
    return h;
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

  // Your focuses in priority order (archived ones left out). The first 3 are the top 3.
  function focusList(data) {
    return (data.focuses || []).filter(function (f) { return !f.archived; });
  }

  function drillingList(data) {
    return (data.choreos || []).filter(function (c) { return c.list === "drilling"; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }

  function fillRoutine(data, spec, block, h) {
    var routine = find(data.routines, spec.routineId) || (data.routines || [])[0];
    if (!routine) { block.empty = "No routines yet. Add one in Library, under Conditioning."; return; }
    block.detail = routine.name;
    block.routineId = routine.id;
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
    // Rotates through all your curricula; a session can be set to one of them.
    var list = (data.curricula || []).map(function (c) { return c.id; });
    if (!list.length) { block.empty = "No curricula yet. Add one in Library, under Foundations."; return; }
    if (spec.curriculumId && list.indexOf(spec.curriculumId) >= 0 && !(day.picks && day.picks[block.key] && day.picks[block.key].curriculumId)) {
      day = Object.assign({}, day, { picks: Object.assign({}, day.picks || {}) });
      day.picks[block.key] = Object.assign({}, day.picks[block.key] || {}, { curriculumId: spec.curriculumId });
    }
    var group = "all";
    var pick = day.picks && day.picks[block.key];
    var curId;
    if (pick && pick.curriculumId && list.indexOf(pick.curriculumId) >= 0) curId = pick.curriculumId;
    else if (day.used && day.used[block.key] && list.indexOf(day.used[block.key].cur) >= 0) curId = day.used[block.key].cur;
    else {
      var idx = list.indexOf(h.lastCur);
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
    block.timerSec = data.settings.freestyleTimerSec || 210;
    if (!deck.length) { block.empty = "No freestyle cards yet. Add some in Library."; return; }
    var order = shuffled(deck, date + "|" + block.key + "");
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
    if (!block.items.length) block.empty = "Nothing to tick here.";
  }

  // Build one session's block for a date.
  function makeBlock(data, date, session, h, day) {
    var t = typeOf(session.type) || typeOf("rest");
    var block = {
      key: session.id, type: t.id, fill: t.fill, name: t.name, bucket: t.bucket || null,
      detail: "", minutes: minutesOf(data, Object.assign({}, session, { type: t.id })) || null,
      usual: defaultMinutes(data, t.id, session.routineId),
      count: t.count || null, note: t.note || "",
      session: t.session !== false, items: [], empty: null
    };
    if (t.fill === "routine") fillRoutine(data, session, block, h);
    else if (t.fill === "curriculum") fillCurriculum(data, date, session, block, h, day);
    else if (t.fill === "choreo") fillChoreo(data, session, block, day);
    else if (t.fill === "freestyle") fillFreestyle(data, date, session, block, day);
    else fillItems(t, block);
    block.title = t.named && session.title ? session.title : "";
    if (block.title) block.detail = block.title;

    // That day's removed items, ticks, and whether the session is finished.
    var removed = day.removed || {}, done = day.done || {};
    block.hiddenItems = block.items.filter(function (it) { return removed[block.key + "|" + it.key]; }).length;
    block.items = block.items.filter(function (it) { return !removed[block.key + "|" + it.key]; });
    block.items.forEach(function (it) {
      it.done = !!done[block.key + "|" + it.key];
      if (it.logKey) it.log = (day.logs && day.logs[it.logKey]) || "";
    });
    block.doneCount = block.items.filter(function (it) { return it.done; }).length;
    block.total = block.items.length;
    block.markedDone = !!(day.blockDone && day.blockDone[block.key]);
    block.done = block.markedDone;
    return block;
  }

  // ---------- the day ----------

  function planDay(data, date, h) {
    var day = (data.days && data.days[date]) || {};
    h = h || history(data, date);
    return {
      date: date,
      blocks: (day.sessions || []).map(function (s) { return makeBlock(data, date, s, h, day); })
    };
  }

  // Training sessions planned and done in the week of `date` (Rest doesn't count).
  function weekSummary(data, date) {
    var planned = 0, done = 0;
    D.weekDays(date).forEach(function (d) {
      if (!data.days || !data.days[d]) return;
      planDay(data, d).blocks.forEach(function (b) {
        if (!b.session) return;
        planned++;
        if (b.done) done++;
      });
    });
    return { planned: planned, done: done };
  }

  // ---------- changes ----------

  function dayOf(data, date) {
    if (!data.days[date]) data.days[date] = {};
    return data.days[date];
  }
  function bag(day, name) {
    if (!day[name]) day[name] = {};
    return day[name];
  }
  function sessionsOf(data, date) {
    var day = dayOf(data, date);
    if (!day.sessions) day.sessions = [];
    return day.sessions;
  }

  // Plan a session. fields: { routineId?, curriculumId?, title?, minutes? }.
  // Conditioning starts on your first routine.
  function addSession(data, date, type, fields) {
    if (!typeOf(type)) return null;
    var s = { id: Pocket.store.uid("s"), type: type };
    var f = cleanFields(fields);
    if (!typeOf(type).named) delete f.title;
    Object.keys(f).forEach(function (k) { if (f[k] !== undefined && f[k] !== "") s[k] = f[k]; });
    if (type === "conditioning" && !s.routineId && (data.routines || [])[0]) s.routineId = data.routines[0].id;
    sessionsOf(data, date).push(s);
    return s;
  }

  // Forget everything that day knew about a session (ticks, picks, swaps…).
  function clearState(day, key) {
    ["done", "removed"].forEach(function (name) {
      Object.keys(day[name] || {}).forEach(function (k) { if (k.indexOf(key + "|") === 0) delete day[name][k]; });
    });
    ["blockDone", "used", "swaps", "picks"].forEach(function (name) { if (day[name]) delete day[name][key]; });
  }

  function tidy(data, date) {
    var day = data.days[date];
    if (!day) return;
    Object.keys(day).forEach(function (k) {
      var v = day[k];
      if (Array.isArray(v) ? !v.length : (v && typeof v === "object" && !Object.keys(v).length)) delete day[k];
    });
    if (!Object.keys(day).length) delete data.days[date];
  }

  function removeSession(data, date, key) {
    var day = data.days[date];
    if (!day) return;
    day.sessions = (day.sessions || []).filter(function (s) { return s.id !== key; });
    clearState(day, key);
    tidy(data, date);
    syncLog(data, date, key);
  }

  // Keep a session's entry in the time log in step with it: there while the
  // session is marked done and has a bucket and some minutes, gone otherwise.
  function syncLog(data, date, key) {
    var day = (data.days || {})[date] || {};
    var s = find(day.sessions, key), t = s && typeOf(s.type);
    var minutes = s ? minutesOf(data, s) : 0;
    var log = data.timeLog || (data.timeLog = []);
    var entry = log.filter(function (e) { return e.sessionId === key; })[0];
    if (s && t && t.bucket && minutes > 0 && day.blockDone && day.blockDone[key]) {
      if (!entry) log.push(entry = { id: Pocket.store.uid("t"), sessionId: key });
      entry.date = date; entry.bucket = t.bucket; entry.minutes = minutes;
    } else if (entry) {
      data.timeLog = log.filter(function (e) { return e !== entry; });
    }
  }

  // Move a session to another day. It arrives fresh: nothing ticked yet.
  function moveSession(data, fromDate, key, toDate) {
    if (fromDate === toDate) return null;
    var s = find((data.days[fromDate] || {}).sessions, key);
    if (!s) return null;
    var copy = Object.assign({}, s, { id: Pocket.store.uid("s") });
    removeSession(data, fromDate, key);
    sessionsOf(data, toDate).push(copy);
    return copy;
  }

  // Change a planned session's fields, e.g. { routineId } or { title, minutes }.
  // An empty name or an undefined value takes the field off again.
  function setSession(data, date, key, fields) {
    var s = find((data.days[date] || {}).sessions, key);
    if (!s) return;
    var f = cleanFields(fields);
    if (!(typeOf(s.type) || {}).named) delete f.title;
    Object.keys(f).forEach(function (k) { if (f[k] === undefined || f[k] === "") delete s[k]; else s[k] = f[k]; });
    syncLog(data, date, key);
  }

  function sessionOf(data, date, key) { return find(((data.days || {})[date] || {}).sessions, key); }

  // Copy the sessions of the week before `weekDate`'s week into the same
  // weekdays of `weekDate`'s week, from `fromDate` on. Returns how many.
  function copyLastWeek(data, weekDate, fromDate) {
    var n = 0;
    D.weekDays(weekDate).forEach(function (d) {
      if (fromDate && d < fromDate) return;
      var prev = data.days[D.addDays(d, -7)];
      ((prev && prev.sessions) || []).forEach(function (s) {
        var copy = Object.assign({}, s, { id: Pocket.store.uid("s") });
        sessionsOf(data, d).push(copy);
        n++;
      });
    });
    return n;
  }

  // Tick or untick an item. `block` is the planned block it's in. Ticking the
  // last one marks the session done; unticking one later leaves it done.
  function toggleItem(data, date, block, itemKey) {
    var day = dayOf(data, date);
    var done = bag(day, "done");
    var k = block.key + "|" + itemKey;
    if (done[k]) delete done[k]; else done[k] = true;
    if (block.curriculumId) bag(day, "used")[block.key] = { cur: block.curriculumId, group: block.group };
    var all = block.items.length && block.items.every(function (it) { return !!done[block.key + "|" + it.key]; });
    if (done[k] && all && !block.done) setBlockDone(data, date, block, true);
    return !!done[k];
  }

  // The checkbox on a session: done or not. Logs (or takes off) its time.
  function setBlockDone(data, date, block, value) {
    var day = dayOf(data, date);
    var bd = bag(day, "blockDone");
    if (value) bd[block.key] = true; else delete bd[block.key];
    if (value && block.curriculumId) bag(day, "used")[block.key] = { cur: block.curriculumId, group: block.group };
    syncLog(data, date, block.key);
  }

  function setLog(data, date, logKey, value) {
    var logs = bag(dayOf(data, date), "logs");
    value = String(value || "").trim();
    if (value) logs[logKey] = value; else delete logs[logKey];
  }

  function removeItem(data, date, blockKey, itemKey) {
    bag(dayOf(data, date), "removed")[blockKey + "|" + itemKey] = true;
  }

  function restoreItems(data, date, blockKey) {
    var r = dayOf(data, date).removed || {};
    Object.keys(r).forEach(function (k) { if (k.indexOf(blockKey + "|") === 0) delete r[k]; });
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

  return {
    TYPES: TYPES, typeOf: typeOf, defaultMinutes: defaultMinutes, minutesOf: minutesOf, sessionOf: sessionOf, syncLog: syncLog,
    history: history, planDay: planDay, weekSummary: weekSummary,
    focusList: focusList, drillingList: drillingList, choreoName: choreoName,
    addSession: addSession, removeSession: removeSession, moveSession: moveSession, setSession: setSession,
    copyLastWeek: copyLastWeek,
    toggleItem: toggleItem, setBlockDone: setBlockDone, setLog: setLog,
    removeItem: removeItem, restoreItems: restoreItems, swapItem: swapItem, setPick: setPick, drawAgain: drawAgain,
    _hash: hash
  };
})();
