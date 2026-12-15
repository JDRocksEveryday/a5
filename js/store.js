/* =========================================================================
   A5 — store.js
   Everything A5 remembers lives in ONE JSON object, saved in the phone's
   browser storage (localStorage). This file defines that object's shape,
   the starting workouts, and how it is loaded, saved, exported and imported.
   ========================================================================= */

// Bump this if the shape of the saved data ever changes, so old backups
// can be upgraded instead of breaking.
const DATA_VERSION = 2;   // v2: squat rest changed from 3:00 to 2:00

// Where the data is kept. Demo/preview mode uses a separate key so fake
// history can never mix with Bobby's real workouts.
const DEMO = new URLSearchParams(location.search).has('demo');
const STORAGE_KEY = DEMO ? 'a5.demo' : 'a5.data';

/* ---------- The lifts ----------
   Each lift is listed once. A lift that appears on both days uses the same
   id on both days, so its history (and progress) is shared. Flat and incline
   bench have different ids, so they keep their own history.
   rest is in seconds. barbell:true means "show per-side plate load".      */
const DEFAULT_LIFTS = {
  squat:    { name: 'Barbell squat',          repMin: 6,  repMax: 10, rest: 120, start: 95, inc: 5, barbell: true },
  legcurl:  { name: 'Standing cable leg curl', repMin: 10, repMax: 15, rest: 90,  start: 15, inc: 5, perLeg: true },
  flat:     { name: 'Flat bench press',       repMin: 6,  repMax: 10, rest: 150, start: 95, inc: 5, barbell: true },
  incline:  { name: 'Incline bench press',    repMin: 8,  repMax: 12, rest: 150, start: 75, inc: 5, barbell: true },
  pulldown: { name: 'Cable lat pulldown',     repMin: 8,  repMax: 12, rest: 120, start: 80, inc: 5 },
  row:      { name: 'Cable row',              repMin: 8,  repMax: 12, rest: 120, start: 70, inc: 5 },
  pushdown: { name: 'Cable tricep pushdown',  repMin: 10, repMax: 15, rest: 90,  start: 30, inc: 5 },
  curl:     { name: 'Barbell curl',           repMin: 8,  repMax: 12, rest: 90,  start: 50, inc: 5, barbell: true },
};

/* ---------- The two days, in the exact order Bobby does them ---------- */
const DAYS = {
  1: { name: 'Flat Bench',    lifts: ['squat', 'legcurl', 'flat', 'pulldown', 'row', 'pushdown', 'curl'] },
  2: { name: 'Incline Bench', lifts: ['squat', 'legcurl', 'incline', 'row', 'pulldown', 'curl', 'pushdown'] },
};

const SETS_PER_LIFT = 2;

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
