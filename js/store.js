/* =========================================================================
   A5 — store.js
   Everything A5 remembers lives in ONE JSON object, saved in the phone's
   browser storage (localStorage). This file defines that object's shape,
   the starting workouts, and how it is loaded, saved, exported and imported.
   ========================================================================= */

// Bump this if the shape of the saved data ever changes, so old backups
// can be upgraded instead of breaking.
// v2: squat rest changed from 3:00 to 2:00
// v3: new Workout A and B, trap bar deadlift, landmine row, curl + pushdown superset
const DATA_VERSION = 3;

// Where the data is kept. Demo/preview mode uses a separate key so fake
// history can never mix with Bobby's real workouts.
const DEMO = new URLSearchParams(location.search).has('demo');
const STORAGE_KEY = DEMO ? 'a5.demo' : 'a5.data';

/* ---------- The lifts ----------
   Each lift is listed once. A lift that appears on both days uses the same
   id on both days, so its history (and progress) is shared. Flat and incline
   bench have different ids, so they keep their own history.
   rest is in seconds. barbell:true means "show per-side plate load".
   bar is the bar's own weight, when it isn't the regular barbell.
   hint is a short reminder shown under the weight.
   The leg curl is no longer in a workout. It stays listed here so its
   history still shows, and so an old unfinished workout can be finished.  */
const DEFAULT_LIFTS = {
  squat:    { name: 'Barbell squat',          repMin: 6,  repMax: 10, rest: 120, start: 95, inc: 5, barbell: true },
  legcurl:  { name: 'Standing cable leg curl', repMin: 10, repMax: 15, rest: 90,  start: 15, inc: 5, perLeg: true },
  flat:     { name: 'Flat bench press',       repMin: 6,  repMax: 10, rest: 150, start: 95, inc: 5, barbell: true },
  incline:  { name: 'Incline bench press',    repMin: 8,  repMax: 12, rest: 150, start: 75, inc: 5, barbell: true },
  pulldown: { name: 'Cable lat pulldown',     repMin: 8,  repMax: 12, rest: 120, start: 80, inc: 5 },
  row:      { name: 'Cable row',              repMin: 8,  repMax: 12, rest: 120, start: 70, inc: 5 },
  pushdown: { name: 'Cable tricep pushdown',  repMin: 10, repMax: 15, rest: 90,  start: 30, inc: 5 },
  curl:     { name: 'Barbell curl',           repMin: 8,  repMax: 12, rest: 90,  start: 50, inc: 5, barbell: true },
  deadlift: { name: 'Trap bar deadlift',      repMin: 6,  repMax: 10, rest: 150, start: 135, inc: 5, barbell: true, bar: 50 },
  landmine: { name: 'Landmine row',           repMin: 8,  repMax: 12, rest: 120, start: 45, inc: 5, hint: 'Count plates only, not the bar' },
};

/* ---------- The two workouts, in the exact order Bobby does them ----------
   Saved workouts remember their day as 1 or 2; the screens show A or B.
   Lifts inside [ ] are a superset: one screen, one Done, rest after both. */
const DAYS = {
  1: { label: 'Workout A', name: 'Flat Bench',    lifts: ['squat', 'flat', 'pulldown', 'row', ['curl', 'pushdown'], 'deadlift'] },
  2: { label: 'Workout B', name: 'Incline Bench', lifts: ['squat', 'incline', 'pulldown', 'landmine', ['curl', 'pushdown'], 'deadlift'] },
};

const SETS_PER_LIFT = 2;

/* The empty entries for a new workout: one per lift. The two halves of a
   superset carry the same "superset" tag. Workouts started before v3 have no
   tags, so each of their lifts simply keeps its own screen. */
function newEntries(day) {
  return DAYS[day].lifts.flatMap(item => {
    const ids = [].concat(item);
    return ids.map(lift => Object.assign({ lift, sets: [], skipped: false },
      ids.length > 1 ? { superset: ids.join('+') } : {}));
  });
}

/* Group a workout's entries into screens: [[squat], [flat], …, [curl, pushdown], …] */
function screensOf(entries) {
  const out = [];
  entries.forEach((e, i) => {
    const prev = entries[i - 1];
    if (e.superset && prev && prev.superset === e.superset) out[out.length - 1].push(e);
    else out.push([e]);
  });
  return out;
}

/* A brand-new, empty data object. */
function freshData() {
  return {
    version: DATA_VERSION,
    settings: { barWeight: 45, quickTest: false },
    lifts: JSON.parse(JSON.stringify(DEFAULT_LIFTS)),
    workouts: [],      // finished workouts, oldest first
    active: null,      // the workout in progress, if any (so it can resume)
    lastBackup: null,  // when he last exported (ms timestamp)
    createdAt: Date.now(),
  };
}

/* Make sure data loaded from storage or a backup file has every field,
   and upgrade older versions if needed. */
function normalize(d) {
  const base = freshData();
  if (!d || typeof d !== 'object') return base;
  const out = Object.assign(base, d);
  out.settings = Object.assign(freshData().settings, d.settings || {});
  // Keep Bobby's edits to each lift, but fill in anything missing.
  out.lifts = {};
  for (const id of Object.keys(DEFAULT_LIFTS)) {
    out.lifts[id] = Object.assign({}, DEFAULT_LIFTS[id], (d.lifts || {})[id] || {});
  }
  out.workouts = Array.isArray(d.workouts) ? d.workouts : [];

  // Upgrade from v1: the squat rest went from 3:00 to 2:00. Only change it
  // if it's still the old default, so a rest Bobby set himself is kept.
  if ((d.version || 1) < 2 && out.lifts.squat.rest === 180) out.lifts.squat.rest = 120;

  // Upgrade to v3: a half-typed set in an unfinished workout is now stored
  // per lift. The workout itself is left exactly as he started it.
  const a = d.active;
  if (a && a.draft && !a.draft.items) {
    const { index, setNo, w, r } = a.draft;
    const e = (a.entries || [])[index];
    out.active = Object.assign({}, a, { draft: e ? { index, setNo, items: { [e.lift]: { w, r } } } : null });
  }

  out.version = DATA_VERSION;
  return out;
}

const Store = {
  data: null,

  load() {
    try {
      this.data = normalize(JSON.parse(localStorage.getItem(STORAGE_KEY)));
    } catch (e) {
      this.data = freshData();
    }
    return this.data;
  },

  save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
  },

  /* Replace everything (used by Import and by the demo seeder). */
  replace(d) {
    this.data = normalize(d);
    this.save();
  },

  /* The backup file's contents, as text. */
  exportText() {
    const copy = Object.assign({}, this.data, { exportedAt: Date.now() });
    return JSON.stringify(copy, null, 2);
  },

  /* Check that a file really is an A5 backup before replacing anything. */
  parseBackup(text) {
    const d = JSON.parse(text);
    if (!d || typeof d !== 'object' || !Array.isArray(d.workouts) || !d.lifts) {
      throw new Error('That file isn’t an A5 backup.');
    }
    if (d.version > DATA_VERSION) {
      throw new Error('That backup is from a newer version of A5.');
    }
    return d;
  },
};
