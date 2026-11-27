/* =========================================================================
   A5 — timer.js
   The rest timer, the chime, and keeping the screen awake.

   The timer stores the clock time it should END at (endsAt), not a counter.
   Each tick just compares endsAt with "now", so if the phone sleeps or the
   app is closed, the time left is still right when he looks again.
   ========================================================================= */

/* ---------- Chime (Web Audio) ----------
   Phones only allow sound after a tap, so unlock() is called on every
   Done/Start tap. After that, chime() can play when the rest ends. */
const Sound = {
  ctx: null,

  unlock() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { /* no sound available; the screen flash still works */ }
  },

  /* A soft two-note chime, played twice. */
  chime() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const notes = [[880, 0], [1320, 0.18], [880, 0.6], [1320, 0.78]];
    for (const [freq, at] of notes) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.5, t0 + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.5);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + 0.55);
    }
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  },
};

/* ---------- Screen Wake Lock ----------
   Keeps the screen on during a workout where the phone allows it.
   The lock drops when the app is hidden, so it is re-requested on return. */
const Awake = {
  lock: null,
  wanted: false,

  async on() {
    this.wanted = true;
    try {
      if ('wakeLock' in navigator && !this.lock) {
        this.lock = await navigator.wakeLock.request('screen');
        this.lock.addEventListener('release', () => { this.lock = null; });
      }
    } catch (e) { /* not allowed right now; that's fine */ }
  },

  off() {
    this.wanted = false;
    if (this.lock) this.lock.release();
    this.lock = null;
  },
};

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Awake.wanted) Awake.on();
});

/* ---------- Timer helpers ---------- */
const Timer = {
  /* Seconds left until endsAt (never negative). */
  left(endsAt) {
    return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  },

  /* 150 → "2:30" */
  fmt(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  },
};
