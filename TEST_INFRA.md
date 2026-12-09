# E2E Test Infrastructure (`TEST_INFRA.md`)

This document specifies the runtime environment, browser/WebGL/CDN configuration, opaque-box test harness, and CLI execution commands for the `voxel-demolition` E2E test suite (`tests/`).

---

## 1. Verified Sandbox Environment

| Component | Verified Value |
|---|---|
| Python | `Python 3.12.16` (`/opt/pyenv/shims/python3`) |
| Browser Automation | `playwright` (`playwright.sync_api`, v1.65.2) |
| Headless Browser | Chromium (`/opt/ms-playwright/chromium-1255`) |
| WebGL Renderer | WebGL 2.0 via ANGLE Vulkan SwiftShader (`isContextLost: false`) |
| Test Framework | Python stdlib `unittest` + custom CLI runner `tests/run_e2e.py` (`pytest` is not installed) |
| Static HTTP Server | In-process `http.server.ThreadingHTTPServer` bound to `127.0.0.1:0` (ephemeral port, daemon thread) |
| CDN Reachability | `https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js` and `three/addons/` reachable (HTTP 200) |

---

## 2. Chromium Launch, SwiftShader & CDN Strategy

### Launch Arguments
```python
LAUNCH_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--autoplay-policy=no-user-gesture-required",
]
```

### Critical SwiftShader & Rendering Constraints
1. **Single WebGL page at a time**: Never keep two WebGL pages open simultaneously under SwiftShader (saturates CPU and causes `window.DEMO` boot timeouts). Always close the previous page/context before opening a new one.
2. **Canvas selection**: `index.html` contains two `<canvas>` elements — `canvas#rep` (2D instant-replay canvas) and `canvas:not(#rep)` (Three.js WebGL2 `renderer.domElement`). Always target `canvas:not(#rep)` for WebGL pixel inspection.
3. **Fast pixel inspection**: `page.screenshot()` under SwiftShader takes ~15s due to continuous `requestAnimationFrame` contention. Use **`gl.readPixels()` inside `requestAnimationFrame`** on `canvas:not(#rep)` for sub-second ROI pixel/color assertions (reserve `page.screenshot(timeout=30000, animations="disabled")` only if a full-page capture is strictly needed).
4. **Viewport**: Default `800x450` for fast SwiftShader fill-rate; touch layout tests explicitly use portrait (`390x844`) and landscape (`844x390`) with `has_touch=True` (and/or `?touch`).
5. **Load strategy**:
   - Navigate with `wait_until="domcontentloaded"` and `page.wait_for_function("() => Boolean(window.DEMO && typeof window.DEMO.stats === 'function')", timeout=30000)`. Never use `wait_until="networkidle"`.
   - Abort `fonts.googleapis.com` and `fonts.gstatic.com` via `context.route(...)` so external fonts never stall tests.
   - Cache `https://cdn.jsdelivr.net/npm/three@0.160.0/**` responses in RAM after the first real HTTP 200 fetch so subsequent isolated `BrowserContext`s boot in ~1–2s without CDN latency/flakiness (F7 importmap/network tests bypass RAM cache on their first verification pass so real HTTP 200 resolution is asserted).

### Local Static Server (`tests/harness/server.py`)
- Uses `ThreadingHTTPServer(("127.0.0.1", 0), ...)` serving `/home/antigravity/CosmonautJones/voxel-demolition`.
- Enforces `application/javascript; charset=utf-8` MIME type for `.js` and `.mjs` so native ES modules (`js/*.js`) always load cleanly.
- Shuts down cleanly in `finally` + `atexit`/`SIGINT`/`SIGTERM` handlers — zero leaked ports or background processes.

---

## 3. Opaque-Box Observation Surfaces

All E2E tests are **opaque-box and requirement-driven** against `PROJECT.md § Feature Inventory` (F1–F10) and `PROJECT.md § Interface Contracts`. Tests MUST NOT rely on private internal variable names or unstated CSS class names:

1. **Public `window.DEMO` & Baseline DOM Contract**:
   - Existing `window.DEMO` API (`tick`, `reset`, `setLevel`, `setMission`, `solve`, `explode`, `damageSphere`, `strike`, `plantChargeAt`, `detonate`, `buildDo`, `BUILDS`, `addSoldier`, `npc`, `mission`, `hero`, `pl`, `camera`, `chunks`, `vehicles`, `turrets`, `mines`, `jet`, `boardJet`, `tankToggle`, `bruteToggle`, `jetRoll`, `hurt`, `WAVES`, `SCENES`, `CAMP`, `VS`, `NX`, `NZ`, `mat`, `renderer`, `check`, `set`, `stats`).
   - Baseline DOM IDs (`#start`, `#go`, `#card`, `#hud`, `#hObj`, `#hScene`, `#hPct`, `#dock`, `#bar`, `#tact`, `#touch`, `#tfire`, `#talt`, `#tjump`, `#cross`, `#lbox`, `#rep`, `#scenes`, `#tabs`, `#opts`).
   - `localStorage['voxdemo']` JSON schema (`{ stars, tab, glow, tod, sens, invY, vol, mute }`).
2. **Web Audio API Spy (`tests/harness/audio_spy.py`)**:
   - Injected via `context.add_init_script()` before page scripts run.
   - Wraps browser-standard `AudioContext` / `AudioNode.prototype.connect` / `AudioParam` / `GainNode` / `StereoPannerNode` / `OscillatorNode` / `AudioBufferSourceNode` to observe graph topology (terminal `GainNode -> destination`), master gain/mute, `AC.resume()` calls, stereo pan values, distance attenuation, material synthesis diversity, structural groaning, and voice throttling.
3. **Immediate Non-Blocking Semantic DOM Probes (`tests/harness/dom_probes.py`)**:
   - Discovers settings controls in `#start`, projected objective markers (F4), threat warnings (F5), and stress view HUD/`#tact` button (F10) via immediate `page.evaluate()` semantic queries (labels, attributes, text patterns, viewport geometry) — failing fast with `AssertionError` (`FAIL`) rather than hanging on 30s timeouts (`ERROR`).
4. **WebGL Canvas Pixel & Renderer Info Probes (`tests/harness/sim_helpers.py`)**:
   - Sub-second `gl.readPixels()` ROI sampling inside `requestAnimationFrame` on `canvas:not(#rep)` plus standard `DEMO.renderer.info` for F9 (viewmodel rendering/swing/recoil/draw-call efficiency) and F10 (stress view color shift & chunk/debris isolation).

---

## 4. Test Tiers & CLI Execution

### Suite Layout
- **Tier 1 (`tests/tier1/`)**: Isolated happy-path feature coverage (`>= 5` tests per feature F1–F10).
- **Tier 2 (`tests/tier2/`)**: Boundary, edge, and error-handling cases for every feature F1–F10.
- **Tier 3 (`tests/tier3/`)**: Cross-feature pairwise and multi-feature combinations.
- **Tier 4 (`tests/tier4/`)**: 5 realistic end-to-end mission playthroughs (*First contract*, *Clean drop*, *Strike*, *Last stand*, *Stronghold*).

### Running the Suite
```bash
# List all registered tests
python3 tests/run_e2e.py --list

# Run by tier
python3 tests/run_e2e.py --tier 1
python3 tests/run_e2e.py --tier 2
python3 tests/run_e2e.py --tier 3
python3 tests/run_e2e.py --tier 4
python3 tests/run_e2e.py --tier all

# Run fast smoke subset (1 representative test per feature F1-F10)
python3 tests/run_e2e.py --smoke

# Filter by feature or test substring, output JSON report
python3 tests/run_e2e.py --feature F1,F2 --json /tmp/e2e_report.json
python3 tests/run_e2e.py --test sapper
```

### Exit Codes & Status Semantics
- `0`: All selected tests `PASS`.
- `1`: One or more tests `FAIL` (`AssertionError` — expected for unimplemented F1–F10 on baseline `index.html`), **0 `ERROR`s**.
- `2`: One or more tests hit `ERROR` (boot crash, timeout, uncaught non-assertion harness exception).
