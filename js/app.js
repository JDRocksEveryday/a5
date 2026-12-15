/* =========================================================================
   A5 — app.js
   The screens and what every button does.

   How it's organised:
   • ui            – what's on screen right now (not saved)
   • Store.data    – everything saved on the phone (see store.js)
   • views.*()     – each returns the HTML for one screen
   • actions.*()   – each runs when a button with data-act="…" is tapped
   Every change to Store.data is followed by Store.save(), so closing the
   app at any moment loses nothing.
   ========================================================================= */

const $ = (sel, el = document) => el.querySelector(sel);
const app = $('#app');
const overlay = $('#overlay');
const sheetEl = $('#sheet');

const DAY_MS = 24 * 60 * 60 * 1000;

const ui = {
  view: 'home',      // home | workout | finish | history | lift | settings
  liftId: null,      // which lift the History detail shows
  finish: null,      // summary shown on the Finish screen
  sheet: null,       // the edit-sets sheet, when open
  tick: null,        // the rest timer's interval
  chimed: null,      // the endsAt we already chimed for
};

/* ---------- Small helpers ---------- */
const D = () => Store.data;
const save = () => Store.save();

/* 100 → "100", 27.5 → "27.5" */
function fmtW(w) { return String(Math.round(w * 10) / 10); }

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function dateStr(ms, opts) {
  return new Date(ms).toLocaleDateString(undefined, opts || { weekday: 'short', month: 'short', day: 'numeric' });
}

function daysAgo(ms) {
  const n = Math.floor((startOfDay(Date.now()) - startOfDay(ms)) / DAY_MS);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
}
function startOfDay(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }

function restSecs(lift) { return D().settings.quickTest ? 5 : lift.rest; }
function legSecs() { return D().settings.quickTest ? 5 : 60; }

/* "95 lb × 10, 9" (or "95×10, 90×8" if the two sets used different weights) */
function setsLine(sets) {
  const ws = new Set(sets.map(s => s.w));
  if (ws.size === 1) return `${fmtW(sets[0].w)} lb × ${sets.map(s => s.r).join(', ')}`;
  return sets.map(s => `${fmtW(s.w)}×${s.r}`).join(', ') + ' lb';
}

function lastWorkout() {
  const w = D().workouts;
  return w.length ? w.reduce((a, b) => (a.finishedAt > b.finishedAt ? a : b)) : null;
}

/* Alternate days based on his last finished workout. */
function nextDay() {
  const lw = lastWorkout();
  return !lw ? 1 : lw.day === 1 ? 2 : 1;
}

/* Show the backup banner if it's been 30+ days since the last backup
   (or since his first workout, if he's never backed up). */
function needsBackup() {
  const d = D();
  if (!d.workouts.length) return false;
  const since = d.lastBackup || Math.min(...d.workouts.map(w => w.finishedAt));
  return Date.now() - since > 30 * DAY_MS;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.remove('show'), 2600);
}

/* A calm yes/no sheet that replaces the browser's confirm(). */
function ask(title, body, okLabel, danger) {
  return new Promise(resolve => {
    const el = $('#ask');
    el.innerHTML = `
      <div class="sheet-card">
        <h2>${esc(title)}</h2>
        ${body ? `<p class="muted">${esc(body)}</p>` : ''}
        <button class="btn ${danger ? 'danger' : 'primary'}" data-ans="1">${esc(okLabel)}</button>
        <button class="btn ghost" data-ans="0">Cancel</button>
      </div>`;
    el.classList.add('open');
    el.onclick = ev => {
      const b = ev.target.closest('[data-ans]');
      if (!b && ev.target !== el) return;
      el.classList.remove('open');
      el.onclick = null;
      resolve(b ? b.dataset.ans === '1' : false);
    };
  });
}

/* A −/number/+ control. act is the prefix of the actions it calls. */
function stepper(value, attrs, opts = {}) {
  return `
    <div class="stepper ${opts.small ? 'small' : ''}">
      <button class="step" data-act="${opts.act || 'step'}" data-dir="-1" ${attrs} aria-label="Less">−</button>
      <input class="num" inputmode="${opts.decimal ? 'decimal' : 'numeric'}" value="${value}"
             placeholder="${opts.placeholder || ''}" ${attrs} aria-label="${opts.label || ''}">
      <button class="step" data-act="${opts.act || 'step'}" data-dir="1" ${attrs} aria-label="More">+</button>
    </div>`;
}

/* =========================================================================
   SCREENS
   ========================================================================= */
const views = {};

/* ---------- Home ---------- */
views.home = () => {
  const d = D();
  const a = d.active;
  const nd = nextDay();
  const other = nd === 1 ? 2 : 1;
  const lw = lastWorkout();

  let main;
  if (a) {
    const done = a.entries.filter(e => e.sets.length >= SETS_PER_LIFT || e.skipped).length;
    main = `
      <p class="eyebrow">Welcome back, Bobby</p>
      <h1 class="hero">Day ${a.day}</h1>
      <p class="sub">${esc(DAYS[a.day].name)} · ${done} of ${a.entries.length} done</p>
      <button class="btn primary big" data-act="resume">Pick up where you left off</button>
      <button class="btn link" data-act="discard">Discard this workout</button>`;
  } else {
    main = `
      <p class="eyebrow">Next up, Bobby</p>
      <h1 class="hero">Day ${nd}</h1>
      <p class="sub">${esc(DAYS[nd].name)}</p>
      <button class="btn primary big" data-act="start" data-day="${nd}">Start</button>
      <button class="btn link" data-act="start" data-day="${other}">Do Day ${other} · ${esc(DAYS[other].name)} instead</button>`;
  }

  return `
    <div class="wrap home">
      <header class="brand"><span class="mark">A5</span>${DEMO ? '<span class="pill">Sample data</span>' : ''}</header>
      ${needsBackup() ? `
        <button class="banner" data-act="go" data-view="settings">
          <strong>Time for a backup.</strong> It takes ten seconds and keeps your history safe.
        </button>` : ''}
      <section class="card center">${main}</section>
      <p class="muted center last">${lw
        ? `Last workout: ${dateStr(lw.finishedAt)} · Day ${lw.day} · ${daysAgo(lw.finishedAt)}`
        : 'Your first workout. Let’s go.'}</p>
      <nav class="tiles">
        <button class="tile" data-act="go" data-view="history"><span class="ico">↗</span>History</button>
        <button class="tile" data-act="go" data-view="settings"><span class="ico">⚙︎</span>Settings</button>
      </nav>
    </div>`;
};

/* ---------- One exercise ---------- */

/* What's typed into the set logger right now. Saved with the workout so a
   half-typed set survives closing the app. */
function draftFor(a, e, t) {
  const setNo = e.sets.length;
  if (!a.draft || a.draft.index !== a.index || a.draft.setNo !== setNo) {
    // Pre-fill weight: today's target, or the weight of the set he just did.
    const w = setNo ? e.sets[setNo - 1].w : t.weight;
    a.draft = { index: a.index, setNo, w, r: '' };
  }
  return a.draft;
}

views.workout = () => {
  const d = D();
  const a = d.active;
  const e = a.entries[a.index];
  const lift = d.lifts[e.lift];
  const t = Progression.target(d, e.lift);
  const done = e.sets.length >= SETS_PER_LIFT;
  const isLast = a.index === a.entries.length - 1;
  const dr = draftFor(a, e, t);

  const range = `${lift.repMin}–${lift.repMax}${lift.perLeg ? ' per leg' : ''}`;

  let note;
  if (t.status === 'first') note = 'Starting weight. Bump it if it feels easy.';
  else if (t.status === 'earned') note = `Up ${fmtW(lift.inc)} lb. You earned it, Bobby.`;
  else note = 'Same weight. Let’s get those reps.';

  const sets = [];
  for (let i = 0; i < SETS_PER_LIFT; i++) {
    if (i < e.sets.length) {
      const s = e.sets[i];
      sets.push(`<button class="set-row done" data-act="edit-current">
        <span>Set ${i + 1}</span><span class="set-val">${fmtW(s.w)} lb × ${s.r}</span><span class="check">✓</span></button>`);
    }
  }

  const logger = done ? `
      <button class="btn primary big" data-act="next">${isLast ? 'Finish workout' : 'Next exercise →'}</button>` : `
      <div class="logger card">
        <p class="label">Set ${e.sets.length + 1} of ${SETS_PER_LIFT}</p>
        <div class="field">
          <span class="field-label">lb</span>
          ${stepper(fmtW(dr.w), 'data-f="w"', { act: 'draft', decimal: true, label: 'Weight in pounds' })}
          ${lift.barbell ? `<span class="per-side" id="perSide">${fmtW(Progression.perSide(dr.w, d.settings.barWeight))} each side</span>` : ''}
        </div>
        <div class="field">
          <span class="field-label">reps</span>
          ${stepper(dr.r, 'data-f="r"', { act: 'draft', placeholder: `${lift.repMin}–${lift.repMax}`, label: 'Reps' })}
        </div>
        <button class="btn primary big" id="doneBtn" data-act="done" ${dr.r === '' ? 'disabled' : ''}>Done</button>
        ${lift.perLeg ? `<button class="btn ghost" data-act="legs">Switch legs · ${Timer.fmt(legSecs())}</button>` : ''}
      </div>`;

  return `
    <div class="wrap workout">
      <header class="topbar">
        <button class="btn link" data-act="back">‹ ${a.index === 0 ? 'Home' : 'Back'}</button>
        <span class="muted">${a.index + 1} of ${a.entries.length} · Day ${a.day}</span>
        <button class="btn link" data-act="skip">Skip</button>
      </header>
      <div class="progress"><span style="width:${(a.index / a.entries.length) * 100}%"></span></div>

      <h1 class="lift-name">${esc(lift.name)}</h1>
      <p class="muted">${SETS_PER_LIFT} × ${range} · rest ${Timer.fmt(lift.rest)}</p>

      <section class="card target">
        <p class="label">Today</p>
        <p class="big-num">${fmtW(t.weight)}<span class="unit">lb</span></p>
        ${lift.barbell ? `<p class="muted">${fmtW(Progression.perSide(t.weight, d.settings.barWeight))} lb each side${t.up ? ` · <strong class="up">+${fmtW(t.up / 2)} each side</strong>` : ''}</p>` : ''}
        <p class="note ${t.status}">${note}</p>
        <p class="lasttime"><span class="muted">Last time</span> ${t.last ? setsLine(t.last.sets) : '—'}</p>
      </section>

      ${t.stuck && !done ? `
        <section class="card soft">
          <p>Three tough ones at ${fmtW(t.weight)} lb. Want to drop to ${fmtW(t.stuck.suggest)} lb and build back up?</p>
          <button class="btn ghost" data-act="use-weight" data-w="${t.stuck.suggest}">Use ${fmtW(t.stuck.suggest)} lb today</button>
        </section>` : ''}

      <div class="sets">${sets.join('')}</div>
      ${logger}

      <button class="btn link end" data-act="end">End workout</button>
    </div>`;
};

/* ---------- Finish ---------- */
views.finish = () => {
  const d = D();
  const f = ui.finish;
  const w = d.workouts.find(x => x.id === f.workoutId);
  const mins = w ? Math.max(1, Math.round((w.finishedAt - w.startedAt) / 60000)) : 0;
  const nd = nextDay();

  const ups = f.results.filter(r => r.kind === 'up' || r.kind === 'reps');
  const rest = f.results.filter(r => !(r.kind === 'up' || r.kind === 'reps'));
  const row = r => `<li><span>${esc(d.lifts[r.lift].name)}</span><span class="${r.kind === 'up' || r.kind === 'reps' ? 'up' : 'muted'}">${r.text}</span></li>`;

  const next = DAYS[nd].lifts.map(id => {
    const t = Progression.target(d, id);
    return `<li><span>${esc(d.lifts[id].name)}</span><span>${fmtW(t.weight)} lb${t.up ? ' <span class="up">↑</span>' : ''}</span></li>`;
  }).join('');

  return `
    <div class="wrap finish">
      <section class="center pad">
        <div class="seal">✓</div>
        <h1 class="hero">Nice work, Bobby.</h1>
        <p class="sub">Day ${w ? w.day : ''} · ${mins} min · ${f.results.length} lifts</p>
      </section>
      ${ups.length ? `<section class="card"><p class="label">Went up</p><ul class="list">${ups.map(row).join('')}</ul></section>` : ''}
      ${rest.length ? `<section class="card"><p class="label">${ups.length ? 'Held steady' : 'Today'}</p><ul class="list">${rest.map(row).join('')}</ul></section>` : ''}
      <section class="card"><p class="label">Next time · Day ${nd} · ${esc(DAYS[nd].name)}</p><ul class="list">${next}</ul></section>
      <button class="btn primary big" data-act="go" data-view="home">Done</button>
    </div>`;
};

/* ---------- History: list of lifts ---------- */
const LIFT_ORDER = ['squat', 'legcurl', 'flat', 'incline', 'pulldown', 'row', 'pushdown', 'curl'];

views.history = () => {
  const d = D();
  const rows = LIFT_ORDER.map(id => {
    const h = Progression.history(d, id);
    const cur = h.length ? `${fmtW(Progression.workWeight(h[h.length - 1].sets))} lb` : '—';
    const gain = h.length > 1 ? Progression.workWeight(h[h.length - 1].sets) - Progression.workWeight(h[0].sets) : 0;
    return `<button class="list-btn" data-act="open-lift" data-lift="${id}">
      <span><strong>${esc(d.lifts[id].name)}</strong><br><span class="muted small">${h.length} workout${h.length === 1 ? '' : 's'}${gain > 0 ? ` · <span class="up">+${fmtW(gain)} lb</span>` : ''}</span></span>
      <span class="right">${cur} ›</span></button>`;
  }).join('');

  return `
    <div class="wrap">
      <header class="topbar"><button class="btn link" data-act="go" data-view="home">‹ Home</button><span></span><span></span></header>
      <h1 class="title">History</h1>
      <p class="muted">${d.workouts.length} workout${d.workouts.length === 1 ? '' : 's'} logged</p>
      <section class="card flush">${rows}</section>
    </div>`;
};

/* A simple line of his working weight over time. */
function chart(hist) {
  if (hist.length < 2) return '<p class="muted small center">The line appears after two workouts.</p>';
  const W = 320, H = 140, P = 16;
  const ys = hist.map(h => Progression.workWeight(h.sets));
  const xs = hist.map(h => h.date);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo -= 5; hi += 5; }
  const x0 = xs[0], x1 = xs[xs.length - 1] || x0 + 1;
  const px = x => P + ((x - x0) / (x1 - x0 || 1)) * (W - 2 * P);
  const py = y => H - P - ((y - lo) / (hi - lo)) * (H - 2 * P - 14);
  const pts = hist.map((h, i) => `${px(xs[i]).toFixed(1)},${py(ys[i]).toFixed(1)}`).join(' ');
  const lx = px(xs[xs.length - 1]), ly = py(ys[ys.length - 1]);
  return `
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight over time, from ${fmtW(ys[0])} to ${fmtW(ys[ys.length - 1])} pounds">
      <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${hist.map((h, i) => `<circle cx="${px(xs[i]).toFixed(1)}" cy="${py(ys[i]).toFixed(1)}" r="3" fill="var(--card)" stroke="var(--accent)" stroke-width="2"/>`).join('')}
      <text x="${lx}" y="${ly - 10}" text-anchor="end" class="chart-label">${fmtW(ys[ys.length - 1])} lb</text>
      <text x="${P}" y="${H - 2}" class="chart-axis">${dateStr(x0, { month: 'short', day: 'numeric' })}</text>
      <text x="${W - P}" y="${H - 2}" text-anchor="end" class="chart-axis">${dateStr(x1, { month: 'short', day: 'numeric' })}</text>
    </svg>`;
}

/* ---------- History: one lift ---------- */
views.lift = () => {
  const d = D();
  const id = ui.liftId;
  const h = Progression.history(d, id);
  const rows = h.slice().reverse().map(x => `
    <button class="list-btn" data-act="edit-history" data-wid="${x.workoutId}">
      <span><strong>${dateStr(x.date)}</strong><br><span class="muted small">Day ${x.day}</span></span>
      <span class="right">${setsLine(x.sets)}</span></button>`).join('');

  return `
    <div class="wrap">
      <header class="topbar"><button class="btn link" data-act="go" data-view="history">‹ History</button><span></span><span></span></header>
      <h1 class="title">${esc(d.lifts[id].name)}</h1>
      <section class="card">${chart(h)}</section>
      <p class="muted small">Tap a workout to fix a mistake.</p>
      <section class="card flush">${rows || '<p class="muted center pad">Nothing logged yet.</p>'}</section>
    </div>`;
};

/* ---------- Settings ---------- */
views.settings = () => {
  const d = D();
  const lifts = LIFT_ORDER.map(id => {
    const L = d.lifts[id];
    return `
      <section class="card">
        <p class="lift-title">${esc(L.name)}</p>
        <div class="set-line"><span>Starting weight</span>${stepper(fmtW(L.start), `data-lift="${id}" data-f="start"`, { act: 'setting', decimal: true, small: true, label: 'Starting weight' })}</div>
        <div class="set-line"><span>Goes up by</span>${stepper(fmtW(L.inc), `data-lift="${id}" data-f="inc"`, { act: 'setting', decimal: true, small: true, label: 'Increment' })}</div>
        <div class="set-line"><span>Rest</span>${stepper(Timer.fmt(L.rest), `data-lift="${id}" data-f="rest"`, { act: 'setting', small: true, label: 'Rest time' })}</div>
      </section>`;
  }).join('');

  return `
    <div class="wrap settings">
      <header class="topbar"><button class="btn link" data-act="go" data-view="home">‹ Home</button><span></span><span></span></header>
      <h1 class="title">Settings</h1>

      <p class="label">Backup</p>
      <section class="card">
        <p>Your workouts are saved only on this phone. Clearing Safari’s data or deleting the A5 icon can erase them. A backup is one small file you can keep in Files or text to Jen.</p>
        <p class="muted small">${d.lastBackup ? `Last backup: ${dateStr(d.lastBackup)} (${daysAgo(d.lastBackup)})` : 'No backup yet.'}</p>
        <button class="btn primary" data-act="export">Back up now</button>
        <button class="btn ghost" data-act="import">Restore from a backup file</button>
        <button class="btn link" data-act="paste-import">Paste a backup instead</button>
        <input type="file" id="importFile" hidden>
      </section>

      <p class="label">Lifts</p>
      <p class="muted small">Starting weight is used only the first time. After that, A5 goes by what you actually lifted.</p>
      ${lifts}

      <p class="label">Gym</p>
      <section class="card">
        <div class="set-line"><span>Barbell weight</span>${stepper(fmtW(d.settings.barWeight), 'data-f="barWeight"', { act: 'setting', decimal: true, small: true, label: 'Barbell weight' })}</div>
        <label class="set-line toggle"><span>Quick test<br><span class="muted small">Every rest timer runs 5 seconds</span></span>
          <input type="checkbox" data-act="quick" ${d.settings.quickTest ? 'checked' : ''}></label>
      </section>

      ${DEMO ? `<section class="card"><p>You’re looking at sample data. Bobby’s real app doesn’t have this.</p>
        <button class="btn ghost" data-act="reseed">Reset sample data</button></section>` : ''}
      <p class="muted small center">A5 · data version ${DATA_VERSION}</p>
    </div>`;
};

/* =========================================================================
   RENDERING
   ========================================================================= */
function render(scrollTop) {
  app.innerHTML = views[ui.view]();
  app.dataset.view = ui.view;
  if (scrollTop) window.scrollTo(0, 0);
  renderOverlay();
  renderSheet();
}

function go(view) {
  ui.view = view;
  render(true);
}

/* ---------- Rest timer overlay ---------- */
const RING = 2 * Math.PI * 108;   // circumference of the ring (radius 108)

function renderOverlay() {
  const a = D().active;
  const show = ui.view === 'workout' && a && a.rest;
  clearInterval(ui.tick);
  ui.tick = null;
  if (!show) { overlay.classList.remove('open', 'done'); overlay.innerHTML = ''; return; }

  // If the rest ended a while ago (app was closed), just clear it quietly.
  if (Date.now() - a.rest.endsAt > 5000) { a.rest = null; save(); return renderOverlay(); }

  const d = D();
  const e = a.entries[a.index];
  const lift = d.lifts[e.lift];
  const bar = d.settings.barWeight;
  const plates = w => lift.barbell ? `${fmtW(Progression.perSide(w, bar))} lb each side` : '';

  /* What's next, so Bobby can set up the weight while he rests. */
  let nextLine;
  if (a.rest.kind === 'legs') {
    nextLine = '<p class="next">Other leg, same weight</p>';
  } else if (e.sets.length === 0) {
    // A new exercise: show its name, today's weight, plates and last time.
    const t = Progression.target(d, e.lift);
    nextLine = `
      <section class="card up-next">
        <p class="label">Up next</p>
        <p class="up-next-name">${esc(lift.name)}</p>
        <p class="up-next-w">${fmtW(t.weight)}<span class="unit">lb</span></p>
        ${lift.barbell ? `<p class="muted">${plates(t.weight)}${t.up ? ` · <strong class="up">+${fmtW(t.up / 2)} each side</strong>` : ''}</p>` : ''}
        <p class="muted small">${SETS_PER_LIFT} × ${lift.repMin}–${lift.repMax}${lift.perLeg ? ' per leg' : ''} · last time ${t.last ? setsLine(t.last.sets) : '—'}</p>
      </section>`;
  } else {
    // Same exercise, next set: same weight unless he changes it.
    const w = a.draft && a.draft.index === a.index ? a.draft.w : e.sets[e.sets.length - 1].w;
    nextLine = `<p class="next">Up next: Set ${e.sets.length + 1} · ${fmtW(w)} lb${lift.barbell ? ` · ${plates(w)}` : ''}</p>`;
  }

  overlay.innerHTML = `
    <div class="rest">
      <p class="eyebrow">${a.rest.kind === 'legs' ? 'Switch legs' : 'Rest'}</p>
      <div class="ring">
        <svg viewBox="0 0 240 240">
          <circle cx="120" cy="120" r="108" class="ring-bg"/>
          <circle cx="120" cy="120" r="108" class="ring-fg" id="ringFg"
                  stroke-dasharray="${RING}" stroke-dashoffset="0" transform="rotate(-90 120 120)"/>
        </svg>
        <div class="ring-time" id="ringTime" aria-live="polite"></div>
      </div>
      ${nextLine}
      <div class="row">
        <button class="btn ghost" data-act="rest-add">+30 sec</button>
        <button class="btn primary" data-act="rest-skip">Skip</button>
      </div>
    </div>`;
  overlay.classList.add('open');
  tick();
  ui.tick = setInterval(tick, 250);
}

function tick() {
  const a = D().active;
  if (!a || !a.rest) return;
  const left = Timer.left(a.rest.endsAt);
  const frac = Math.min(1, Math.max(0, (a.rest.endsAt - Date.now()) / (a.rest.total * 1000)));
  const fg = $('#ringFg'), tm = $('#ringTime');
  if (fg) fg.setAttribute('stroke-dashoffset', String(RING * (1 - frac)));
  if (tm) tm.textContent = left > 0 ? Timer.fmt(left) : 'Go';

  if (left === 0 && ui.chimed !== a.rest.endsAt) {
    ui.chimed = a.rest.endsAt;
    Sound.chime();
    overlay.classList.add('done');          // the flash
    if (tm) tm.textContent = 'Go';
    const endsAt = a.rest.endsAt;
    setTimeout(() => {                      // close by itself shortly after
      const cur = D().active;
      if (cur && cur.rest && cur.rest.endsAt === endsAt) { cur.rest = null; save(); render(); }
    }, 2200);
  }
}

function startRest(seconds, kind) {
  const a = D().active;
  a.rest = { endsAt: Date.now() + seconds * 1000, total: seconds, kind };
  save();
}

/* ---------- Edit-sets sheet (fix a mistake) ---------- */
function renderSheet() {
  const s = ui.sheet;
  if (!s) { sheetEl.classList.remove('open'); sheetEl.innerHTML = ''; return; }
  const lift = D().lifts[s.lift];
  const rows = s.sets.map((x, i) => `
    <div class="edit-set">
      <div class="edit-head"><strong>Set ${i + 1}</strong><button class="btn link danger-text" data-act="sh-del-set" data-i="${i}">Remove</button></div>
      <div class="set-line"><span>lb</span>${stepper(fmtW(x.w), `data-i="${i}" data-f="w"`, { act: 'sh-step', decimal: true, small: true, label: 'Weight' })}</div>
      <div class="set-line"><span>reps</span>${stepper(x.r, `data-i="${i}" data-f="r"`, { act: 'sh-step', small: true, label: 'Reps' })}</div>
    </div>`).join('');

  sheetEl.innerHTML = `
    <div class="sheet-card">
      <h2>${esc(lift.name)}</h2>
      <p class="muted small">${s.title}</p>
      ${rows || '<p class="muted">No sets left. Saving will mark this lift as skipped.</p>'}
      <button class="btn primary" data-act="sh-save">Save</button>
      <button class="btn ghost" data-act="sh-cancel">Cancel</button>
      ${s.mode === 'history' ? '<button class="btn link danger-text" data-act="sh-del-workout">Delete this whole workout</button>' : ''}
    </div>`;
  sheetEl.classList.add('open');
}

/* =========================================================================
   ACTIONS
   ========================================================================= */
const actions = {};

actions.go = el => go(el.dataset.view);

/* ---------- Starting, resuming, ending ---------- */
actions.start = el => {
  Sound.unlock();
  const day = Number(el.dataset.day);
  D().active = {
    id: 'w' + Date.now(),
    day,
    startedAt: Date.now(),
    index: 0,
    entries: DAYS[day].lifts.map(lift => ({ lift, sets: [], skipped: false })),
    rest: null,
    draft: null,
  };
  save();
  Awake.on();
  go('workout');
};

actions.resume = () => { Sound.unlock(); Awake.on(); go('workout'); };

actions.discard = async () => {
  if (await ask('Discard this workout?', 'Sets you logged in it won’t be saved.', 'Discard', true)) {
    D().active = null; save(); Awake.off(); render();
  }
};

actions.end = async () => {
  const a = D().active;
  const logged = a.entries.some(e => e.sets.length);
  if (await ask('End workout now?', logged ? 'What you’ve logged so far will be saved.' : 'Nothing is logged yet, so nothing will be saved.', 'End workout')) {
    finishWorkout();
  }
};

/* ---------- Logging a set ---------- */
actions.draft = el => {
  const a = D().active;
  const lift = D().lifts[a.entries[a.index].lift];
  const dir = Number(el.dataset.dir);
  if (el.dataset.f === 'w') {
    a.draft.w = Math.max(0, Math.round((Number(a.draft.w) + dir * lift.inc) * 10) / 10);
  } else {
    a.draft.r = a.draft.r === '' ? lift.repMin : Math.max(0, Number(a.draft.r) + dir);
  }
  save(); render();
};

actions['use-weight'] = el => {
  const a = D().active;
  a.draft.w = Number(el.dataset.w);
  save(); render();
  toast(`${fmtW(a.draft.w)} lb today. Build it back up, Bobby.`);
};

actions.done = () => {
  const d = D(), a = d.active;
  const e = a.entries[a.index];
  const lift = d.lifts[e.lift];
  const r = parseInt(a.draft.r, 10);
  const w = parseFloat(a.draft.w);
  if (!(r >= 0) || !(w >= 0)) return;

  Sound.unlock();
  e.sets.push({ w, r });
  a.draft = null;

  const lastSet = e.sets.length >= SETS_PER_LIFT;
  const lastEx = a.index === a.entries.length - 1;
  if (lastSet && lastEx) return finishWorkout();

  startRest(restSecs(lift), 'rest');
  if (lastSet) a.index += 1;      // on to the next exercise while he rests
  save();
  render(true);
};

actions.legs = () => { Sound.unlock(); startRest(legSecs(), 'legs'); render(); };

actions['rest-add'] = () => {
  const a = D().active;
  a.rest.endsAt += 30000;
  a.rest.total += 30;
  save(); renderOverlay();
};

actions['rest-skip'] = () => { D().active.rest = null; save(); render(); };

/* ---------- Moving between exercises ---------- */
actions.next = () => {
  const a = D().active;
  if (a.index >= a.entries.length - 1) return finishWorkout();
  a.index += 1; a.rest = null; save(); render(true);
};

actions.back = () => {
  const a = D().active;
  a.rest = null;
  if (a.index === 0) { save(); Awake.off(); return go('home'); }
  a.index -= 1; save(); render(true);
};

actions.skip = () => {
  const a = D().active;
  a.entries[a.index].skipped = true;
  a.rest = null;
  actions.next();
};

/* ---------- Finishing ---------- */
function finishWorkout() {
  const d = D(), a = d.active;
  Awake.off();
  const logged = a.entries.filter(e => e.sets.length);
  if (!logged.length) {
    d.active = null; save(); ui.view = 'home'; render(true);
    return toast('Nothing logged, so nothing saved.');
  }

  // Compare each lift with last time, BEFORE saving this workout.
  const results = logged.map(e => {
    const prev = Progression.history(d, e.lift).pop();
    const w = Progression.workWeight(e.sets);
    const reps = e.sets.reduce((n, s) => n + s.r, 0);
    if (!prev) return { lift: e.lift, kind: 'first', text: `${fmtW(w)} lb · first time` };
    const pw = Progression.workWeight(prev.sets);
    const preps = prev.sets.reduce((n, s) => n + s.r, 0);
    if (w > pw) return { lift: e.lift, kind: 'up', text: `+${fmtW(w - pw)} lb → ${fmtW(w)}` };
    if (w === pw && reps > preps) return { lift: e.lift, kind: 'reps', text: `+${reps - preps} rep${reps - preps === 1 ? '' : 's'} at ${fmtW(w)}` };
    return { lift: e.lift, kind: 'same', text: `${fmtW(w)} lb` };
  });

  const workout = {
    id: a.id,
    day: a.day,
    startedAt: a.startedAt,
    finishedAt: Date.now(),
    entries: a.entries.map(e => ({ lift: e.lift, sets: e.sets, skipped: e.skipped || !e.sets.length })),
  };
  d.workouts.push(workout);
  d.active = null;
  save();
  ui.finish = { workoutId: workout.id, results };
  go('finish');
}

/* ---------- History ---------- */
actions['open-lift'] = el => { ui.liftId = el.dataset.lift; go('lift'); };

actions['edit-history'] = el => {
  const w = D().workouts.find(x => x.id === el.dataset.wid);
  const e = w.entries.find(x => x.lift === ui.liftId);
  ui.sheet = { mode: 'history', workoutId: w.id, lift: e.lift, sets: e.sets.map(s => ({ ...s })), title: `${dateStr(w.finishedAt)} · Day ${w.day}` };
  renderSheet();
};

actions['edit-current'] = () => {
  const a = D().active;
  const e = a.entries[a.index];
  ui.sheet = { mode: 'current', lift: e.lift, sets: e.sets.map(s => ({ ...s })), title: 'Today' };
  renderSheet();
};

actions['sh-step'] = el => {
  const s = ui.sheet.sets[Number(el.dataset.i)];
  const lift = D().lifts[ui.sheet.lift];
  const dir = Number(el.dataset.dir);
  if (el.dataset.f === 'w') s.w = Math.max(0, Math.round((s.w + dir * lift.inc) * 10) / 10);
  else s.r = Math.max(0, s.r + dir);
  renderSheet();
};

actions['sh-del-set'] = el => { ui.sheet.sets.splice(Number(el.dataset.i), 1); renderSheet(); };
actions['sh-cancel'] = () => { ui.sheet = null; renderSheet(); };

actions['sh-save'] = () => {
  const s = ui.sheet;
  if (s.mode === 'history') {
    const w = D().workouts.find(x => x.id === s.workoutId);
    const e = w.entries.find(x => x.lift === s.lift);
    e.sets = s.sets;
    e.skipped = !s.sets.length;
  } else {
    const a = D().active;
    a.entries[a.index].sets = s.sets;
    a.draft = null;
  }
  save();
  ui.sheet = null;
  render();
  toast('Saved.');
};

actions['sh-del-workout'] = async () => {
  const s = ui.sheet;
  if (await ask('Delete this whole workout?', 'Every lift from that day goes. This can’t be undone.', 'Delete workout', true)) {
    D().workouts = D().workouts.filter(w => w.id !== s.workoutId);
    save();
    ui.sheet = null;
    render();
    toast('Workout deleted.');
  }
};

/* ---------- Settings ---------- */
const SETTING_STEP = { start: null, inc: 2.5, rest: 15, barWeight: 5 };

actions.setting = el => {
  const d = D();
  const f = el.dataset.f, dir = Number(el.dataset.dir);
  if (f === 'barWeight') {
    d.settings.barWeight = Math.max(0, d.settings.barWeight + dir * 5);
  } else {
    const L = d.lifts[el.dataset.lift];
    if (f === 'start') L.start = Math.max(0, L.start + dir * L.inc);
    if (f === 'inc') L.inc = Math.max(2.5, L.inc + dir * SETTING_STEP.inc);
    if (f === 'rest') L.rest = Math.max(15, L.rest + dir * SETTING_STEP.rest);
  }
  save(); render();
};

actions.quick = el => {
  D().settings.quickTest = el.checked;
  save();
  toast(el.checked ? 'Quick test on: rests are 5 seconds.' : 'Quick test off.');
};

function markBackedUp(msg) {
  D().lastBackup = Date.now();
  save(); render();
  toast(msg || 'Backed up. Nice, Bobby.');
}

/* Back up now.
   1st choice: the phone's share sheet with a .txt file (iPhones accept
   plain text files everywhere; .json files are refused in some places).
   If that isn't available or fails, show the Copy / Download sheet. */
actions.export = async () => {
  const text = Store.exportText();
  const name = `A5-backup-${new Date().toISOString().slice(0, 10)}.txt`;
  const file = new File([text], name, { type: 'text/plain' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });   // no title: some iPhones refuse title + file
      return markBackedUp();
    } catch (err) {
      if (err && err.name === 'AbortError') return;  // he closed the share sheet
      // anything else: fall through to the Copy / Download sheet
    }
  }
  backupSheet(text, name);
};

/* The fallback: copy the backup to paste into a text or note, or download it. */
function backupSheet(text, name) {
  const el = $('#ask');
  el.innerHTML = `
    <div class="sheet-card">
      <h2>Save your backup</h2>
      <p class="muted">Tap <strong>Copy backup</strong>, then paste it into a text to Jen or a note. To restore it later, use <strong>Paste a backup</strong> in Settings.</p>
      <button class="btn primary" data-bk="copy">Copy backup</button>
      <button class="btn ghost" data-bk="download">Download as a file</button>
      <button class="btn link" data-bk="close">Close</button>
    </div>`;
  el.classList.add('open');
  el.onclick = async ev => {
    const b = ev.target.closest('[data-bk]');
    if (!b && ev.target !== el) return;
    const what = b ? b.dataset.bk : 'close';
    if (what === 'copy') {
      try {
        await navigator.clipboard.writeText(text);
      } catch (e) {
        // Older phones: copy through a hidden text box instead.
        const ta = Object.assign(document.createElement('textarea'), { value: text });
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;opacity:0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        ta.remove();
        if (!ok) return toast('Couldn’t copy. Try Download instead.');
      }
      closeAsk();
      return markBackedUp('Copied. Now paste it into a text or a note.');
    }
    if (what === 'download') {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: name });
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      closeAsk();
      return markBackedUp();
    }
    closeAsk();
  };
}

function closeAsk() {
  const el = $('#ask');
  el.classList.remove('open');
  el.onclick = null;
}

actions.import = () => $('#importFile').click();

/* Restore by pasting the text of a backup (the other half of Copy backup). */
actions['paste-import'] = () => {
  const el = $('#ask');
  el.innerHTML = `
    <div class="sheet-card">
      <h2>Paste a backup</h2>
      <p class="muted">Paste the whole backup text here.</p>
      <textarea id="pasteBox" class="paste" rows="6" autocomplete="off" autocorrect="off" spellcheck="false"></textarea>
      <button class="btn primary" data-pi="go">Restore</button>
      <button class="btn link" data-pi="close">Cancel</button>
    </div>`;
  el.classList.add('open');
  el.onclick = ev => {
    const b = ev.target.closest('[data-pi]');
    if (!b && ev.target !== el) return;
    const text = $('#pasteBox').value;
    closeAsk();
    if (b && b.dataset.pi === 'go') restoreText(text);
  };
};

async function importFile(file) {
  restoreText(await file.text());
}

async function restoreText(text) {
  try {
    const d = Store.parseBackup(text.trim());
    const ok = await ask('Restore this backup?',
      `It has ${d.workouts.length} workout${d.workouts.length === 1 ? '' : 's'}. Everything on this phone now will be replaced.`, 'Restore');
    if (!ok) return;
    Store.replace(d);
    render();
    toast('Restored.');
  } catch (err) {
    toast(err.message || 'That file couldn’t be read.');
  }
}

actions.reseed = () => { seedDemo(); render(); toast('Sample data reset.'); };

/* =========================================================================
   EVENTS (one listener for the whole app)
   ========================================================================= */
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.type === 'checkbox') return;           // handled on change
  const fn = actions[el.dataset.act];
  if (fn) fn(el);
});

document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.type === 'checkbox' && el.dataset.act) return actions[el.dataset.act](el);
  if (el.id === 'importFile' && el.files[0]) { importFile(el.files[0]); el.value = ''; return; }
  if (el.classList.contains('num')) typedNumber(el, true);
});

/* Typing directly into a number box. While typing we only update the data
   (so the keyboard stays open); on "change" (done typing) we re-render. */
document.addEventListener('input', ev => {
  if (ev.target.classList.contains('num')) typedNumber(ev.target, false);
});

function typedNumber(el, finished) {
  const raw = el.value.trim();
  const n = parseFloat(raw.replace(',', '.'));
  const prev = el.parentElement.querySelector('.step');
  const act = prev && prev.dataset.act;
  const f = el.dataset.f;
  const d = D();

  if (act === 'draft') {
    const a = d.active;
    if (f === 'r') a.draft.r = raw === '' || isNaN(n) ? '' : Math.max(0, Math.round(n));
    else if (!isNaN(n)) a.draft.w = Math.max(0, n);
    save();
    const btn = $('#doneBtn');
    if (btn) btn.disabled = a.draft.r === '';
    const ps = $('#perSide');
    if (ps) ps.textContent = `${fmtW(Progression.perSide(a.draft.w, d.settings.barWeight))} each side`;
    if (finished) render();
  } else if (act === 'sh-step') {
    if (!isNaN(n)) ui.sheet.sets[Number(el.dataset.i)][f] = f === 'r' ? Math.round(n) : n;
    if (finished) renderSheet();
  } else if (act === 'setting' && finished) {
    if (f === 'barWeight') { if (!isNaN(n)) d.settings.barWeight = Math.max(0, n); }
    else {
      const L = d.lifts[el.dataset.lift];
      if (f === 'rest') {
        // Accept "2:30" or "150"
        const m = raw.match(/^(\d+):(\d{1,2})$/);
        const secs = m ? Number(m[1]) * 60 + Number(m[2]) : n;
        if (!isNaN(secs)) L.rest = Math.max(15, Math.round(secs));
      } else if (!isNaN(n)) {
        L[f] = f === 'inc' ? Math.max(0.5, n) : Math.max(0, n);
      }
    }
    save(); render();
  }
}

/* Tap outside the edit sheet to close it. */
sheetEl.addEventListener('click', ev => {
  if (ev.target === sheetEl) { ui.sheet = null; renderSheet(); }
});

/* Coming back to the app: redraw so the timer and "days ago" are fresh. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !ui.sheet && !document.activeElement.classList.contains('num')) render();
});

/* =========================================================================
   SAMPLE DATA (only with ?demo in the address)
   A few weeks of made-up workouts, produced by the real progression rule.
   Flat bench is made to stall so the "drop about 10%" suggestion shows.
   ========================================================================= */
function seedDemo() {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const d = freshData();
  Store.data = d;
  const N = 12;
  let day = 1;
  for (let i = 0; i < N; i++) {
    const start = startOfDay(Date.now() - (N - i) * 2.5 * DAY_MS) + 17.5 * 3600000;
    const entries = DAYS[day].lifts.map(id => {
      const L = d.lifts[id];
      const t = Progression.target(d, id);
      const hit = id === 'flat' ? t.weight < 110 : rnd() < 0.7;
      const sets = [0, 1].map(k => ({
        w: t.weight,
        r: hit ? L.repMin + Math.floor(rnd() * (L.repMax - L.repMin + 1)) - k
               : k === 0 ? L.repMin : L.repMin - 1 - Math.floor(rnd() * 2),
      }));
      sets.forEach(s => { if (hit) s.r = Math.max(L.repMin, s.r); });
      return { lift: id, sets, skipped: false };
    });
    d.workouts.push({ id: 'demo' + i, day, startedAt: start, finishedAt: start + (45 + Math.floor(rnd() * 15)) * 60000, entries });
    day = day === 1 ? 2 : 1;
  }
  d.createdAt = d.workouts[0].startedAt;
  Store.save();
}

/* =========================================================================
   START UP
   ========================================================================= */
Store.load();
if (DEMO && !D().workouts.length) seedDemo();
if (D().active) Awake.on();
render();

// Offline support. Service workers only run on https:// or localhost.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js');
}
