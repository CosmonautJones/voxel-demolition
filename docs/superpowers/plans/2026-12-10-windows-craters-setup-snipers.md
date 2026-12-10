# Windows, Craters, Simpler Setup, Snipers, Formations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Squads hold houses like soldiers, shells crater the ground, setup works like TABS (drop decides the side,
click a squad to route it), a sniper team joins the roster, and several squads can be drag-selected and routed as a
group in line or column.

**Architecture:** Zero-build Three.js ES modules (js/rts/*). New modules: `terrain.js` (crater heightfield, its mesh,
terrain line-of-sight) and `select.js` (box select and group routes). Everything else extends routes.js, sites.js,
units.js, nav.js, cover.js, ui.js, main.js, models.js and config.js in place, following their existing patterns.

**Tech Stack:** Three.js r160 (CDN, import map in rts.html), Playwright browser tests (`node tests/rts/run.js <name>`,
`THREE_DIR` exported to the local three package).

**Spec:** docs/superpowers/specs/2026-12-10-windows-craters-setup-snipers-design.md

## Global Constraints

- No build step; every new module is added to rts.html's import map, and every changed js/rts module's tag goes to `?v=3`.
- The perf test's mean battle step stays within 1.3× tests/rts/baseline.json (0.6895 ms).
- Every existing test file stays green: glass nav cover sites routes push occupy ui autofill buildings battle perf.
- No model identifiers in code, commits or PR text; commits end with the session's Co-Authored-By and Claude-Session lines.
- Battle tests that need a seeded outcome don't yield to the page inside their loops (the frame loop advances battles in real time).

## Review Focus

1. A crater dug where a man stands at a window, or across a doorway: men must not float or sink; the ground under building footprints is never dug (Task 2, `noDigUnderBuildings`).
2. A drop outside both zones (no man's land, map edge): refused with a message naming the zones (Task 3, `dropOutsideZones`).
3. A selection or group alive across Edit, Rematch or a map change: selection cleared, group routes survive Rematch/Edit (Task 5, `groupRoutesSurviveRematch`).
4. A sniper team sent into a building: takes windows and fires at long range from them (Task 4, `sniperAtWindow`).
5. Heavy shelling: dozens of craters must not stall frames (Task 2, `manyCratersCheap`).

---

### Task 1: Holding a house properly

**Files:**
- Modify: `js/rts/sites.js` (`claimSlot`), `js/rts/routes.js` (occupy approach, slot choice, shifting), `js/rts/units.js` (duck in `eyeH`, `midH`, `unitHit`, slotted firing)
- Test: `tests/rts/windows.test.js`

**Interfaces:**
- Produces: `claimSlot(i, u, fx, fz)` — free slot with the best facing toward point (fx, fz): highest `dot(slot dir, unit vector to point)`, ties to nearest; `threatPoint(team) → [x, z]` in routes.js — mean of enemies spotted in the last 5 s (`e.spotT`), else the enemy zone's centre; `u.duck` (bool) on slotted men.

- [ ] **Step 1: Write `tests/rts/windows.test.js`** (Village house at voxel (152, 140), front wall z = 28 m faces −z; reuse the occupy test's setup pattern; red squads hp 1e9 where they must survive):
  - `windowsFaceEnemy`: blue occupies; red squad stands at (35, 12). After blue is in, ≥ 3 slotted men have `slot.dz < 0` (front wall).
  - `shiftsToBetterWindow`: blue occupies with red at (35, 12); then red is moved to (50, 32) (east side). Within 12 s at least one man is on a slot with `slot.dx > 0`.
  - `duckedIsHarderToHit`: one blue man slotted at a front window; fire 120 seeded `__test.fire('bullet', …)` shots from (35, 12, y 1.45) at his aim point with him standing (`duck = false`, forced) and 120 with him ducked; hits ducked ≤ 0.25 × hits standing.
  - `commitsAtDoor`: blue squad occupy-only placed so its leader starts 6 m in front of the door; red squad at (35, 18) in the open (hp 1e9). Within 10 s ≥ 4 blue men are in the house's cells and the plan was never `'fight'`.
- [ ] **Step 2: Run `windows`.** Expected: FAIL (all four).
- [ ] **Step 3: Implement.** Slot choice by facing (`claimSlot` call sites pass `threatPoint(plan.team)`). Shifting: a slotted man accumulates `u.slotIdle` while he has no target; at ≥ 5 s, if a free slot of the same site has a living enemy within `T.sight` inside 1.4 rad of its direction, he releases his slot and takes it as `slotQ`. Duck: a slotted man is up (`duck = false`) while he has a target in sight and `u.cd < .6`, and for .5 s of every 1.2 s (peek); otherwise ducked: `eyeH` .7, `midH` .5, `unitHit` height .5. Occupy approach: when the leader is within 8 m of the nearest door cell centre, the 12 m / half-loss fight stop doesn't apply; a man outside whose path's next cell is a door cell with another man within .7 m of its centre steps to a point 1.2 m along the wall from the door (side away from `threatPoint`) and waits there.
- [ ] **Step 4: Run `windows occupy buildings`.** Expected: PASS.
- [ ] **Step 5: Commit** "Hold houses like soldiers: facing windows, shifting, ducking, committing at the door".

### Task 2: Craters

**Files:**
- Create: `js/rts/terrain.js`
- Modify: `js/rts/map.js` (board plane → terrain mesh; `scorch` callers), `js/rts/units.js` (`blast` digs; `los` and `stepShots` test terrain; `moveUnit` speed), `js/rts/nav.js` (`readCell` adds terrain to `hgt`; `rough[]`; `fillField` cost), `js/rts/cover.js` (`findCover` considers craters via `coverToward`), `js/world.js` only if needed for the rubble hook (keep engine changes to one optional hook)
- Test: `tests/rts/craters.test.js`

**Interfaces:**
- Produces (terrain.js): `depth: Float32Array(GRID*GRID)` (metres below board, rim negative); `heightAt(x, z) → number` (metres, bilinear on the 0.2 m grid; `-depth`); `dig(x, z, r, d)` (bowl radius r, centre depth d, rim +0.12·d out to 1.25 r; skips columns under site boxes and building claims; updates the mesh and calls `navAround(x, z, r * 1.3)`); `terrainBlocks(x0, y0, z0, x1, y1, z1) → t | -1` (first point where the segment passes below `heightAt`, sampled every 0.25 m, only where the segment is below 0.4 m); `fillAt(vx, vz)` (rubble landing on a column sets its depth to 0); `clearTerrain()`; `rough: Float32Array(NC*NC)` in nav.js (0..1, how churned a cell is).
- Values: arty `dig(x, z, 1.75, .75)`, shell (tank) `dig(…, 1.1, .45)`, rocket `dig(…, .9, .35)`; dig only when the burst is below 0.7 m (as `scorch`). Speed on churned ground: infantry × (1 − .3·rough), tank × (1 − .5·rough). Field cost: + 2·rough per step.

- [ ] **Step 1: Write `tests/rts/craters.test.js`** (Village, open ground in the blue zone, seeded):
  - `craterDigs`: `blast(12, 0, 50, WPN.arty, …)`; `heightAt(12, 50)` ∈ [−.85, −.5]; the radius where depth > .05 is 1.4–2.2 m; `heightAt` 2 m out ≥ 0.
  - `craterHides`: after the crater, a rifleman at its bottom (crouched by cover) and a rifleman on flat ground 20 m away at board level: `__test.los(shooter, target)` is false; the same pair on flat ground is true.
  - `craterSlows`: a rifle squad routed 14 m across a strip with 6 arty craters vs the same route on flat ground: time ratio ≥ 1.15.
  - `craterAsCover`: a rifleman next to a fresh crater, fired on from 20 m: `findCover` picks a cell inside the crater.
  - `noDigUnderBuildings`: a blast at a house wall leaves `depth` 0 under the house box.
  - `manyCratersCheap`: 40 arty blasts over 4 s of ticks; mean `tick` time ≤ 3× a run with no blasts.
- [ ] **Step 2: Run `craters`.** Expected: FAIL.
- [ ] **Step 3: Implement terrain.js and the hooks.** The board mesh is a 240×240-segment plane (0.4 m) with vertex heights from `heightAt` and a vertex colour that darkens toward soil `#5a4632` with depth (multiplies the painted texture); `dig` updates only the touched vertex range and its normals. Units' `y` uses `groundAt`, which now includes terrain through `hgt`. Particles, gibs and bodies use `heightAt` where they test the ground.
- [ ] **Step 4: Run `craters nav cover glass sites perf`.** Expected: PASS.
- [ ] **Step 5: Commit** "Shells crater the ground: cover, slower going, line of sight over rims".

### Task 3: TABS-style setup

**Files:**
- Modify: `js/rts/ui.js` (board clicks, ghost, card portraits, keys), `js/rts/main.js` (actions), `rts.html` (remove the Route card and its hint, tip text), `README.md` (controls)
- Test: `tests/rts/ui.test.js` (updated and extended)

**Interfaces:**
- Produces: `sideAt(x) → 0 | 1` in ui.js (`x < MAP_M / 2 ? 0 : 1`); `A.groupAt(x, z)` now searches both sides (`groupAt(x, z, t)` stays in units.js); `ui.sel` unchanged (a group id or null); `ui.tool` is always a unit type.

- [ ] **Step 1: Update `ui.test.js`.** Rewrite the Route-tool cases for the new flow and add:
  - `dropDecidesSide`: with `ui.team = 0`, clicks at (15, 30) and (80, 30) make one blue and one red rifle squad.
  - `dropOutsideZones`: a click at (48, 30) places nothing and shows a message naming both zones.
  - `clickSelectsSquad`: click on a placed squad → `ui.sel` is its group; two map clicks add two points; a click on the same squad deselects; Esc deselects; a right click on empty ground with a selection undoes a point.
  - `clickOnSquadDoesNotPlace`: with a unit card active, clicking a placed squad selects it and the placement count is unchanged.
  - `portraitFollowsZone`: hovering the red zone shows red portraits on the cards.
  - Existing `thumbsMatchTeam`, `routesSurviveRematch`, `waypointSnaps`, `markersDrawn` keep passing under the new flow.
- [ ] **Step 2: Run `ui`.** Expected: FAIL on the new cases.
- [ ] **Step 3: Implement.** Left click: a squad under the pointer (either side) selects/deselects it; else with a selection, `A.addPoint`; else place the active unit with side `sideAt(x)`. Right click: with a selection, undo a point (none left → deselect); else remove the squad under the pointer. Ghost and portraits use `sideAt(hover x)`. Remove the Route card, `pickTool('route')` and Digit5's route binding. Tab still switches which side Auto-fill/Clear act on.
- [ ] **Step 4: Run `ui routes occupy autofill`.** Expected: PASS.
- [ ] **Step 5: Commit** "Setup like TABS: the drop picks the side, click a squad to route it".

### Task 4: Sniper team

**Files:**
- Modify: `js/rts/config.js` (`TYPES.sniper`, `ORDER`, `WPN.snipe`), `js/rts/models.js` (`soldierGeo(team, 'sniper')`: long rifle, soft cap; legs/gibs as rifle), `js/rts/units.js` (acquire priority, `sniperShot`, perch behaviour), `js/rts/main.js` (auto-fill: at most one per side), `rts.html` (card), `README.md`
- Test: `tests/rts/sniper.test.js`

**Interfaces:**
- Produces: `TYPES.sniper = { name: 'Sniper team', short: 'Snipers', cost: 300, squad: 2, hp: 100, speed: 2.4, range: 70, sight: 60, rof: 3.0, kind: 'inf', r: .35, blurb: 'Two marksmen. See far, kill with one shot.' }`; `ORDER = ['rifle', 'rocket', 'tank', 'arty', 'sniper']` (key 5); `WPN.snipe = { speed: 320, grav: 0, r: .26, pw: 30, dmg: 140, splash: 0, vs: { inf: 1, tank: .02, gun: .3 } }`; `u.perch` ({x, z} | null).

- [ ] **Step 1: Write `tests/rts/sniper.test.js`:**
  - `sniperOutranges`: sniper team at (10, 50), red rifle squad holding at (70, 50) on open ground (seeded): a red man dies within 20 s; no red shot reaches the snipers (rifle range 24).
  - `oneShotKills`: `__test.fire('snipe', …)` at a standing rifleman 40 m away on a clear line kills him.
  - `sniperStaysPut`: no route, no enemy in sight for 30 s: both men within 10 m of where they were placed.
  - `sniperAtWindow`: snipers ordered into the Village house take windows (`slot`) and hit a red man 50 m off within 25 s.
  - `autofillOneSniper`: over 20 auto-fills per side, at most one sniper team each fill, and at least one fill has one.
  - Key 5 picks the sniper card; its portraits pass `thumbsMatchTeam` (extend the ui test's type list).
- [ ] **Step 2: Run `sniper`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Acquire ranks targets for snipers: rocket men, then snipers, then riflemen, then guns, tanks last (cost −20/−15/−10 m in the sort key). `sniperShot` is `rifleShot` with `'snipe'`, spread .004 + d·.00005 and a louder report. Perch: at battle start a sniper with no plan picks the cell within 10 m with cover toward the enemy zone centre (`coverToward ≥ .5`) and the most clear `los` samples toward it; he walks there and stays (no hunting field) until nothing has been in sight for 40 s, then `perch = null` and he hunts.
- [ ] **Step 4: Run `sniper ui autofill`.** Expected: PASS.
- [ ] **Step 5: Commit** "Sniper team: long sight, one-shot kills, picks a perch".

### Task 5: Drag-select and formations (setup only)

**Files:**
- Create: `js/rts/select.js`
- Modify: `js/rts/ui.js` (left-drag box, F key, ring highlight), `js/rts/main.js` (`addGroupPoint`, group id on placements), `js/rts/routes.js` (group pace), `js/rts/routedraw.js` (group selection highlight), `rts.html` (box element, hint), `README.md`
- Test: `tests/rts/formation.test.js`

**Interfaces:**
- Produces: `ui.group: number[]` (selected group ids; a single click sets `[g]` and `ui.sel = g`); `boxSelect(x0, y0, x1, y1) → number[]` (screen box → groups of the side with more squads inside); `A.addGroupPoint(groups, x, z, form)` with `form` `'line' | 'column'` → `'ok' | 'occupy' | 'refused'`; `placement.gid` (shared group id for pacing, set when a group route is given); line spacing 4 m perpendicular to the leg's direction, centred; column: same points, order by distance to the first point.

- [ ] **Step 1: Write `tests/rts/formation.test.js`:**
  - `boxSelects`: three blue squads and one red in a dragged box (real mouse drag) → `ui.group` is the three blue groups.
  - `lineOffsets`: a group route click at (40, 50) gives three points 4 m apart, perpendicular to the direction from the group's centre.
  - `columnMode`: after F, the same click gives each squad the same point.
  - `groupPace`: three rifle squads in line march 30 m: their leaders' progress along the route never differs by more than 8 m.
  - `buildingWithGroup`: a building click with a rifle squad and a tank selected: the rifle squad's `occ` is the site; the tank gets a point outside it.
  - `groupRoutesSurviveRematch`: group routes and `gid` come back after Edit and Rematch; `ui.group` is empty after them.
- [ ] **Step 2: Run `formation`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Left drag over 7 px in setup draws the box (an absolutely positioned div) and selects on release; a short click keeps Task 3's behaviour. Group pace in `stepPlans`: a plan with `gid` whose progress (waypoints done × 1000 − leader's distance to the current one) leads the group's slowest by > 6 m waits (routeDir returns a zero direction) until within 3 m.
- [ ] **Step 4: Run `formation ui routes`.** Expected: PASS.
- [ ] **Step 5: Commit** "Drag-select squads and route them as a line or column".

### Task 6: Finish

- [ ] **Step 1:** README: controls (1–5, click a squad, drag a box, F, P), paragraphs on houses, craters, snipers, formations; two new screenshots at DPR 2 (a cratered battlefield; a group route in line).
- [ ] **Step 2:** Run the full suite: `node tests/rts/run.js glass nav cover sites routes push occupy ui autofill buildings windows craters sniper formation battle perf`. Expected: all PASS.
- [ ] **Step 3:** Commit "Voxel Front: windows, craters, simpler setup, snipers, formations"; push; republish the artifact (index.html from rts.html, every changed and new module).
