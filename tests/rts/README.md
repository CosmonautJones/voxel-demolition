# Voxel Front tests

In-browser tests that drive the real game in headless Chromium through Playwright.

    node tests/rts/run.js glass nav cover sites routes push occupy ui autofill battle perf

Each `tests/rts/<name>.test.js` exports `async (page, t)`. `page` is a Playwright page with `rts.html` loaded and
`window.RTS` ready. `t.ok(cond, msg)` and `t.eq(a, b, msg)` record results. The run exits non-zero on any failure or
page error.

- `THREE_DIR=/path/to/three/package` serves Three.js r160 from a local copy instead of the CDN, for offline runs.
- `RECORD=1 node tests/rts/run.js perf` records `baseline.json`, the mean battle step time. Without it, `perf`
  checks the current code stays within 1.3× of that.
- `VERBOSE=1` echoes the page's console.

Software WebGL is slow: a full run takes several minutes.
