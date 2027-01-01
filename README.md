# A5

Bobby's workout tracker. It has two alternating workouts, A and B, of 7 lifts × 2 sets (the curl and pushdown are a superset on one screen), with progressive overload of +5 lb whenever he earns it. It's mobile-first and meant to be added to an iPhone home screen. It has no accounts, no server and no tracking, and it works offline.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | The page shell. Each screen is drawn into it by `js/app.js` |
| `styles.css` | All styling, light and dark |
| `js/store.js` | The saved data: lifts, days, load/save, backup export/import |
| `js/progression.js` | The +5 lb rule, "same weight", and the "drop ~10%" suggestion |
| `js/timer.js` | Rest-timer helpers, the chime, and keeping the screen awake |
| `js/app.js` | Every screen and every button |
| `sw.js` | Service worker that saves the files for offline use |
| `manifest.webmanifest`, `icons/` | Makes it installable as "A5" with its icon |
| `tests.html` | Automatic checks of the workouts, the progression rule, backups and upgrades |

## Run it on the Mac

```bash
cd ~/Claude/a5 && python3 -m http.server 8766
```

- The real app: http://localhost:8766/
- With a month of sample history: http://localhost:8766/?demo (kept separately, never mixed with real data)
- The tests: http://localhost:8766/tests.html
- Quick test (every rest is 5 seconds): Settings › Quick test

## Data

Everything is in one JSON object in `localStorage` (key `a5.data`) with a `version` number. Lifts that appear in both workouts share one id, so they share one history. Flat and incline bench have separate ids. On iPhone, the home-screen app has its own storage, separate from Safari's.

See `PUBLISH.md` for putting it on GitHub Pages and `HOW-TO-USE-A5.md` for Bobby's guide.
