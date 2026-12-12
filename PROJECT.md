# Project: voxel-demolition

## Release 66

The release impulse uses the centroid of supported cells under a failing section and its inverse inertia. This approximates the first contact only. Subsequent collisions use the existing contact solver. Fast bodies take up to four smaller steps per 90 Hz tick, capped at two over 60,000 moving voxels. The simulation still uses sampled contacts and randomized material failure.

For the browser integration checks, serve the repo locally and run the exported async function from tests/cascade.cjs with a Playwright page after window.DEMO loads. Use a fresh temporary browser context. The test builds a slab on opposite supports and verifies mirrored angular velocities and a spin-free drop. It also removes support cells on the actual Cascade site to test success, timeout and retry. This checks the solver and game rules independently of player skill.

## Local engine pass · 2026-12-12

The milestone table below is historical. M5 shipped in 89785ab. The standalone regression suite lives in tests/engine.cjs. It exercises scene construction and grid integrity, physics across frame rates, high-speed landings, collapse and rebuild, pause, input, graphics settings and gravity isolation. It does not play every job to completion.

M6 remains open. The original Python suite was interrupted during the baseline run. Early failures included input, mission timing, pause audio and stress-view checks. Several tests assume earlier UI behavior, including a permanently exposed touch stress button. Retest the web entry point separately before release. The new standalone tests complement that suite.

## Original architecture plan
- Zero-build HTML5 / Three.js r160 voxel demolition game served as static files (GitHub Pages compatible, `<script type="importmap">` resolving `three` and `three/addons/` from jsDelivr CDN, local ES modules via relative `./js/*.js` paths).
- Currently a single-file `index.html` (3,540 lines at commit `f52c2bc`) with zero inline HTML handlers and a `window.DEMO` simulation/test API.
- Execution plan follows the user's agreed order:
  1. **Batch 1 (M1, M2)** on `index.html`: fairness, combat readability, and Last stand sealed-yard sapper breach fix.
  2. **Module Split (M3)** between batches: split `index.html` into ~15 native ES modules (`js/*.js`) with shared world/state core (`js/world.js`, `js/state.js`) and `js/main.js` entry point.
  3. **Batch 2 (M4, M5)** on the modularized codebase: audio pass, block-built hammer & launcher, and stress view.
  4. **Final Milestone (M6)**: 100% pass on opaque-box E2E suite (Tiers 1–4 from parallel E2E Testing Track) followed by Tier 5 white-box adversarial coverage hardening.

## Feature Inventory
Every Survey feature assigned a milestone (none unassigned).

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| F1 | Pause on menu (`#start`) | Pause `tick()` in `frame()` when `#start` is open (preserving `window.DEMO.tick()`); extract `uploadLayers()` to `frame()`; sync `camera` in `spawnPlayer()`; silence `engG`/`humG` and clear held inputs on pause | M1 | ORIGINAL_REQUEST #6, Survey 1 |
| F2 | Settings & persistence | Mouse/touch sensitivity, invert-Y, and master volume/mute (`masterG` `GainNode` after `OUT`) with UI controls in `#start` (`stopPropagation`) persisted in `localStorage` `'voxdemo'` | M1 | ORIGINAL_REQUEST #6, Survey 1 & 3 |
| F3 | Falling debris combat damage | Precompute chunk bounding sphere `c.r`; two-phase broad+narrow chunk-vs-entity collision in `stepChunk()` hurting soldiers (`npcKill` reverse loop + cash/score/red blocks), vehicles (`V.hitT` + scaled HP + `vehDie`), and ground-mode player (`hero.debrisT` cooldown + capped `hurt()`); keep `big===0` particles non-damaging | M1 | ORIGINAL_REQUEST #1, Survey 2 |
| F4 | Objective markers (*Strike* / *Stronghold*) | Cache 3D centroids `(cx, cy, cz)` in `track()`; camera-space 3D→2D projection (`camera.matrixWorldInverse` + `camera.projectionMatrix`) handling behind-camera & jet roll; on-screen + clamped edge markers with distance/name; hidden on done/menu/cine/replay; touch-safe margins | M2 | ORIGINAL_REQUEST #2, Survey 2 |
| F5 | Threat warnings (*Last stand*) | Prioritized on-screen and off-screen/behind-tower alerts for planted sapper charges (`sapM` with fuse timer), planting sappers (`ph === 5`), tanks (`V.tank`), and nearest approaching sappers | M2 | ORIGINAL_REQUEST #2, Survey 2 |
| F6 | Last stand sealed-yard sapper breach | Fix gate vs buildable wall width mismatch so 1 buildable wall cleanly seals a gate (while open gates still admit tanks); fix `+0.5 m` single-point wall probe overshoot in `stepMission()` using raycast/multi-point probe; verify sealed yard triggers sapper breach and restores `fldH < 65535` | M2 | ORIGINAL_REQUEST Bonus, Survey 2 |
| F7 | Native ES module split | Split `index.html` into zero-build native ES modules (`js/*.js`) with `<script type="importmap">` + `<script type="module" src="./js/main.js">`; preserve `window.DEMO`, GitHub Pages zero-build compatibility, and 100% functional parity | M3 | ORIGINAL_REQUEST #8, Survey 1 |
| F8 | Audio pass | Material-specific impacts (`GLASS`, `STEEL`, `WOOD`, `CONC`/`BRICK`) aggregated & throttled at `strike`/`damageSphere`/`stepChunk`/`solve`; structural groaning at high load (`peakLoad >= 0.65`) at peak-stress centroid; distance attenuation + `StereoPannerNode` stereo panning via camera right vector; `AC.resume()` guard | M4 | ORIGINAL_REQUEST #4, Survey 3 |
| F9 | Block-built hammer & launcher | Rebuild `hammer` (preserving `oy=0` handle-bottom pivot & swing curve) and `gun` (rocket launcher, preserving mount/recoil) with `voxGeo(..., VOXM)` matching the shotgun aesthetic | M4 | ORIGINAL_REQUEST #5, Survey 3 |
| F10 | Stress view | Optional toggle (`KeyU` + touch button in `#tact` + HUD indicator) for *First contract* and *Clean drop*; cloned `boxGeo`/`solidMat` for `LS` with `aStress` `InstancedBufferAttribute` + `uStressOn` uniform populated from `analyse()` `bearS`; O(1) toggle, zero color leakage into debris/chunks | M5 | ORIGINAL_REQUEST #3, Survey 3 |
| F11 | E2E & adversarial verification | Pass 100% of Tiers 1–4 opaque-box E2E tests (`TEST_READY.md`) and complete Tier 5 white-box adversarial coverage hardening | M6 | ORIGINAL_REQUEST, Project Pattern |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Batch 1A: Pause, Settings & Falling Debris Damage | F1, F2, F3 on `index.html` | none | DONE (`503c807`, Iter 2 Gate PASS) |
| M2 | Batch 1B: Objective Markers, Threat Warnings & Sealed-Yard Sapper Breach | F4, F5, F6 on `index.html` | M1 | DONE (`be83407`, Iter 2 Gate PASS) |
| M3 | Native ES Module Split | F7: split `index.html` into `js/*.js` | M2 | DONE (`0ff49e9`, Iter 1 Gate PASS) |
| M4 | Batch 2A: Audio Pass & Block-Built Hammer/Launcher | F8, F9 on modularized `js/*.js` | M3 | DONE (`fb6609b`, Iter 2 Gate PASS) |
| M5 | Batch 2B: Stress View | F10 on modularized `js/*.js` | M4 | IN_PROGRESS |
| E2E | E2E Testing Track (parallel) | Opaque-box Python + Playwright E2E test suite (`tests/`, `TEST_INFRA.md`, `TEST_READY.md`) covering F1–F10 across Tiers 1–4 | none | IN_PROGRESS (`0699a18781822dbdb6061ba9e2b33984`) |
| M6 | Final Milestone: E2E Tiers 1–4 + Tier 5 Adversarial | F11: Pass 100% E2E Tiers 1–4, then Tier 5 adversarial hardening | M5, E2E (`TEST_READY.md`) | PLANNED |

## Interface Contracts

### `window.DEMO` Test & Automation Surface (must remain backward-compatible across M1–M6)
- Existing methods/getters MUST remain intact: `tick(dt)`, `reset()`, `setLevel(i)`, `setMission(i)`, `solve()`, `explode(x,y,z,s)`, `damageSphere(...)`, `buildDo(k,vx,vz,ax)`, `npc()`, `check()`, `set(...)`, `stats()`, plus read-only inspection hooks added as needed for settings/markers/audio/stress without breaking existing properties.
- `window.DEMO.tick(dt)` MUST continue to step the simulation directly in headless tests even when `#start` is visible or pointer lock is not active. Pause gating lives in `frame(now)`, NOT inside `tick(rdt)`.

### `localStorage` `'voxdemo'` Schema
- JSON object: `{ stars, tab, glow, tod, sens, invY, vol, mute }`
- Defaults: `sens: 1.0` (range `0.2..3.0`), `invY: false`, `vol: 1.0` (range `0..1`), `mute: false`.
- All loads wrapped in `try/catch` with per-field type/range validation.

### Audio Graph (`audioInit` → `js/audio.js` in M3+)
- `OUT` (`DynamicsCompressorNode`) → `masterG` (`GainNode`) → `AC.destination`.
- `applyVolume()` sets `masterG.gain` from `settings.mute ? 0 : settings.vol`.
- M4 adds spatial helper (`StereoPannerNode` + distance rolloff from `camera.position` & camera right vector) feeding `OUT`, material impact voices (`GLASS`, `STEEL`, `WOOD`, `CONC`/`BRICK`), and structural groan voice.

### Structural Solver ↔ Stress View & Groaning (`analyse()` → `js/physics.js` ↔ `js/world.js`)
- `analyse()` records peak-stress world position `{ load, x, y, z }` for M4 groaning, and in M5 writes per-voxel `bearS[j]` into `LS.stress[inst(v)]` (separate from `LS.m.instanceColor`, which MUST remain pure base+AO color for `shed`/`releaseBody`/`pancake`).
- `LS` uses its own cloned `boxGeo` and `solidMat` in M5 so `aStress`/`uStressOn` never affect `LG`, `PM`, `chunks`, or `titan`.

### Native ES Module Layout (established in M3)
- `index.html`: HTML + CSS (or `./style.css`) + `<script type="importmap">` + `<script type="module" src="./js/main.js"></script>`.
- `js/constants.js`: grid constants, material tables (`HP0`, `DENS`, `HCOST`, `CAP`, `BEAR`), `TOD`, weapon/build tables.
- `js/state.js`: shared mutable simulation state (`S`, `pl`, `keys`, `mission`, `hero`, `build`, `settings`) + `localStorage` `'voxdemo'`.
- `js/render.js`: Three.js renderer, scene, camera, sky, lighting, post-processing.
- `js/world.js`: voxel grid (`W`), `LS`/`LG`/`LAYERS`, `setGrid`, `resizeLayer`, `bakeAO`, `addVox`, `delVox`, `uploadLayers`, `raycast`, `damageSphere`.
- `js/audio.js`: Web Audio synth, `masterG`, spatialization, material voices, structural groaning.
- `js/fx.js`: pooled particles `PM`/`PA`, dust, fire/smoke, `voxGeo`/`VOXM`/`voxBurst`.
- `js/physics.js`: structural solver (`sectionStress`, `analyse`, `solve`, `solveAll`) & rigid-body `chunks` (`spawnChunk`, `fracture`, `stepChunk`, `stepChunks`).
- `js/buildings.js`: procedural site builders, `SCENES`, `CAMP`, `base`, `stronghold`, `laststand`.
- `js/weapons.js`: viewmodels (`vmScene`, `vmCam`, `hammer`, `gun`, `sgun`, `hands`), `updateSwing`, charges, `explode`, projectiles, weapons, superweapons, `aim`/`foeRayT`.
- `js/vehicles.js`: `spawnPlayer`, `updatePlayer`, `jet`, `brute`, `myTank`.
- `js/mission.js`: `missionStart`/`missionEnd`, `hurt`/`blastHero`, `turrets`, `vehicles`, `SQ`/soldiers/`fieldBuild`/`npcKill`/`npcBlast`, `WAVES`, `sapCharge`, tower defense `build*`/`mines`, `stepMission`.
- `js/ai.js`: `titan` boss & AI `engineer`.
- `js/cinema.js`: director camera & instant replay.
- `js/ui.js`: DOM refs, `drawHud`, `drawBar`, `drawMenu`, settings UI, objective/threat marker projection & overlay, input/touch wiring.
- `js/main.js`: `reset`, `setLevel`, `setMission`, `resize`, `tick`, `frame`, boot, `window.DEMO`.

## Code Layout
- Project root: `/home/antigravity/CosmonautJones/voxel-demolition`
- M1–M2: `index.html` (single file)
- M3–M6: `index.html` + `js/*.js` (and optional `style.css`)
- E2E tests (owned by E2E Testing Track): `tests/` (Python 3 + `playwright.sync_api` headless Chromium served via `python3 -m http.server`)
- Agent metadata ONLY (never source/tests/data): `.agents/teamwork/`
