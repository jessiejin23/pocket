/* Dates. Every day is stored as a "YYYY-MM-DD" string in your local time,
 * and weeks start on Monday. All date maths goes through here.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.dates = (function () {
  var WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  var WEEKDAY_NAMES = {
    mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday",
    fri: "Friday", sat: "Saturday", sun: "Sunday"
  };

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // Date object -> "YYYY-MM-DD" in local time.
  function fmt(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  // "YYYY-MM-DD" -> Date at local noon (noon keeps clear of daylight-saving jumps).
  function parse(ymd) {
    var p = String(ymd).split("-");
    return new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0);
  }

  function isYmd(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    return fmt(parse(s)) === s;
  }

  function today() { return fmt(new Date()); }

  function addDays(ymd, n) {
    var d = parse(ymd);
    d.setDate(d.getDate() + n);
    return fmt(d);
  }

  // Whole days from a to b (positive when b is later).
  function diffDays(a, b) {
    return Math.round((parse(b) - parse(a)) / 86400000);
  }

  // "mon" ... "sun"
  function weekday(ymd) {
    return WEEKDAYS[(parse(ymd).getDay() + 6) % 7];
  }

  function weekStart(ymd) {
    return addDays(ymd, -WEEKDAYS.indexOf(weekday(ymd)));
  }

  function weekDays(ymd) {
    var start = weekStart(ymd), out = [];
    for (var i = 0; i < 7; i++) out.push(addDays(start, i));
    return out;
  }

  function inRange(ymd, start, end) {
    return (!start || ymd >= start) && (!end || ymd <= end);
  }

  // "Monday, January 11" in the browser's own language settings.
  function pretty(ymd, opts) {
    return parse(ymd).toLocaleDateString(undefined, opts || { weekday: "long", month: "long", day: "numeric" });
  }

  // "Jan 11, 2027"
  function short(ymd) {
    return parse(ymd).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  return {
    WEEKDAYS: WEEKDAYS, WEEKDAY_NAMES: WEEKDAY_NAMES,
    fmt: fmt, parse: parse, isYmd: isYmd, today: today, addDays: addDays,
    diffDays: diffDays, weekday: weekday, weekStart: weekStart, weekDays: weekDays,
    inRange: inRange, pretty: pretty, short: short
  };
})();
