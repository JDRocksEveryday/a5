/* =========================================================================
   A5 — progression.js
   The progressive-overload rule, in one place.

   In plain words:
   • Earned:  last time he did at least the bottom of the rep range on BOTH
              sets → today's target = that weight + the lift's increment.
   • Not yet: he missed the bottom of the range on either set → same weight.
   • Stuck:   3 workouts in a row missed at the same weight → gently suggest
              dropping about 10%. Only a suggestion; nothing changes by itself.
   • First time: the target is the starting weight.
   "Last time" is always what he actually lifted, never the target.
   ========================================================================= */

const Progression = {

  /* Every logged appearance of a lift, oldest first.
     Exercises he skipped (no sets) are left out. */
  history(data, liftId) {
    const out = [];
    for (const w of data.workouts) {
      for (const e of w.entries) {
        if (e.lift === liftId && e.sets && e.sets.length) {
          out.push({ workoutId: w.id, day: w.day, date: w.finishedAt || w.startedAt, sets: e.sets });
        }
      }
    }
    out.sort((a, b) => a.date - b.date);
    return out;
  },

  /* The working weight of a session = the heaviest set he lifted. */
  workWeight(sets) {
    return Math.max(...sets.map(s => s.w));
  },

  /* Did this session earn the next step up?
     Needs every planned set done, all at the working weight,
     and every set at or above the bottom of the rep range. */
  earned(sets, lift) {
    if (!sets || sets.length < SETS_PER_LIFT) return false;
    const w = this.workWeight(sets);
    return sets.every(s => s.w === w && s.r >= lift.repMin);
  },

  /* Today's target weight and the reasons behind it. */
  target(data, liftId) {
    const lift = data.lifts[liftId];
    const hist = this.history(data, liftId);
    if (!hist.length) {
      return { weight: lift.start, last: null, status: 'first', up: 0, stuck: null };
    }
    const last = hist[hist.length - 1];
    const lastW = this.workWeight(last.sets);

    if (this.earned(last.sets, lift)) {
      return { weight: lastW + lift.inc, last, status: 'earned', up: lift.inc, stuck: null };
    }

    // Not earned. Check the last 3 sessions: all missed, all at this weight?
    let stuck = null;
    const recent = hist.slice(-3);
    if (recent.length === 3 &&
        recent.every(h => this.workWeight(h.sets) === lastW && !this.earned(h.sets, lift))) {
      stuck = { suggest: this.roundTo(lastW * 0.9, lift.inc, lift.barbell ? this.barFor(data, lift) : 0) };
    }
    return { weight: lastW, last, status: 'hold', up: 0, stuck };
  },

  /* Round a weight to the lift's increment, and never below the empty bar. */
  roundTo(w, inc, floor) {
    const r = Math.round(w / inc) * inc;
    return Math.max(r, floor || inc);
  },

  /* The bar's own weight: the trap bar has its own, the rest use the setting. */
  barFor(data, lift) {
    return lift.bar || data.settings.barWeight;
  },

  /* Plate load per side for a barbell lift. */
  perSide(total, barWeight) {
    return Math.max(0, (total - barWeight) / 2);
  },
};
