# Planned Routes, Cover and Occupied Buildings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Before the fight, give squads routes and building orders. In the battle they follow the plan, pushing on
through contact. Every infantryman fights from cover, and squads can hold buildings and fire out of the windows.

**Architecture:** The nav grid (`js/rts/nav.js`) learns low cover and door cells. Three new modules sit on it:
- `cover.js`: finding and claiming cover.
- `sites.js`: occupiable buildings, with their door cells and window slots.
- `routes.js`: squad plans, per-waypoint flow fields and the push-on state machine.

`units.js` asks those modules where to go and how high to stand. Routes live in `G.placements`. The UI draws them
with a new `routedraw.js`.

**Tech Stack:** Plain ES modules and Three.js r160 from the CDN (zero build). Tests are Node Playwright scripts that
drive the real page in headless Chromium.

**Spec:** `docs/superpowers/specs/2026-12-10-routes-cover-buildings-design.md`

## Global Constraints

- No new dependencies. No build step. Engine files outside `js/rts/` change only where a task says so
  (`js/world.js` raycast).
- A squad with no route moves exactly as today; only cover is new for it.
- Push-on numbers: stop to fight when an enemy in sight is within **12 m**, or the squad has lost **half** its men.
  Resume when nothing has been seen for **3 s**. Waypoint reached within **2 m** of the leader, or after **6 s**
  stuck. After the last waypoint, hold until **20 s** with nothing seen, then hunt.
- Cover: neighbour obstacle top between **0.5 m** and **1.5 m** above the man's ground. Crouch behind cover up to
  **1.1 m**; stand behind taller cover. Search radius **4 m**. One man per cell.
- Occupy: ground floors only. One squad per side per building. Occupants engage only within **±80°** of their
  window's outward direction. The building counts as gone when under **40 %** of its interior cells are still
  walkable.
- Performance: mean `stepBattle` time in the 3-map smoke test stays within **1.3×** the baseline recorded in Task 1.
- Commit messages end with the session's Co-Authored-By and Claude-Session lines.

## Review Focus

1. **Doorways jammed by rubble or a wreck mid-route:** the squad must not loop at the door forever. Pinned by the
   6 s stuck rule (Task 5) and its test `stuckAdvances`.
2. **The occupy target collapses while the squad is still walking to it:** the squad drops to hunting, not
   walking to a pile of rubble. Pinned in Task 7, `siteGoneMidRoute`.
3. **A waypoint dropped on an unwalkable cell (inside a hedge, on a car):** snap to the nearest walkable cell within
   3 m, or refuse the click with a message. Pinned in Task 8, `waypointSnaps`.
4. **The squad's leader dies:** the next alive member becomes leader with no stall. Pinned in Task 5,
   `leaderDies`.
5. **Rematch and Edit after a battle:** routes and occupy orders come back with their squads, and a removed squad's
   route goes with it. Pinned in Task 8, `routesSurviveRematch`.

---

## File Structure

| File | Responsibility |
| --- | --- |
| `tests/rts/run.js` (new) | Serves the repo, opens `rts.html` in Chromium, and runs the named test files. Each exports `async (page, t)`. |
| `tests/rts/*.test.js` (new) | One file per task's behaviour. |
| `js/world.js` | `raycast` gains a material that is seen through (glass). |
| `js/rts/nav.js` | Low-obstacle heights, door cells, field building on any array, `coverToward`. |
| `js/rts/cover.js` (new) | Finding, claiming and releasing cover cells, and the pose (eye/aim height) for a cover height. |
| `js/rts/sites.js` (new) | Occupiable buildings: registration at map build, scanning doors and window slots, slot claims, alive check. |
| `js/rts/routes.js` (new) | Squad plans, field cache, the push-on state machine, and the direction for a unit on a plan. |
| `js/rts/routedraw.js` (new) | Dashes, numbered markers and occupy outlines on the board. |
| `js/rts/units.js` | Uses cover and plans in `stepUnit`/`moveUnit`/`acquire`/`los`; draws the crouch. |
| `js/rts/map.js` | Calls `addSite`; barn windows. |
| `js/rts/main.js` | Placements carry routes; `startPlans` at Fight; `scanSites` after `navAll`; AI plans in `autofill`. |
| `js/rts/ui.js`, `rts.html` | Route tool (key 5), selection, undo, the Plans toggle (key P). |

---

### Task 1: Test harness, baseline timing, and see-through glass

**Files:**
- Create: `tests/rts/run.js`, `tests/rts/glass.test.js`, `tests/rts/README.md`
- Modify: `js/world.js:252-266` (`raycast`), `js/rts/units.js:112-117` (`los`)

**Interfaces:**
- Produces: `node tests/rts/run.js <name...>` runs `tests/rts/<name>.test.js`. Each exports `async (page, t)`, where
  `t.ok(cond, msg)` and `t.eq(a, b, msg)` record results. The exit code is non-zero on any failure or page error.
  `THREE_DIR=<path to three@0.160.0 package>` routes the CDN to a local copy (needed offline). The page exposes
  `window.RTS` (already there).
- Produces: `raycast(ox, oy, oz, dx, dy, dz, maxT, lim = 400, pass = 0)`. Voxels whose material equals `pass` are
  skipped when `pass !== 0`. Existing callers are unchanged.
- Produces: `tests/rts/baseline.json`, holding `{ "stepBattleMs": <mean ms> }`.

- [ ] **Step 1:** Write `tests/rts/run.js`, generalising the Playwright harness already used for screenshots. It
  serves the repo over HTTP, aborts the font requests, waits for `window.RTS`, runs each test, prints `PASS/FAIL
  name: msg`, and fails on any `pageerror`. Write `tests/rts/README.md`: how to run it, and `THREE_DIR`.
- [ ] **Step 2:** Write `glass.test.js` → `glassIsSeenThrough`:
  ```js
  // in page: import world.js and constants.js, put one GLASS voxel at a clear spot, then
  t.ok(raycast(x, 1.5, z0, 1, 0, 0, 3) >= 0, 'glass blocks the plain ray');
  t.eq(raycast(x, 1.5, z0, 1, 0, 0, 3, 400, GLASS), -1, 'glass is passed with pass=GLASS');
  ```
- [ ] **Step 3:** Run `THREE_DIR=… node tests/rts/run.js glass`. Expected: FAIL on the second assertion.
- [ ] **Step 4:** Add the `pass` parameter to `raycast`. In `los()` in `units.js`, pass `GLASS` (import it from
  `../constants.js`). Bullets keep using `raycast` without it, so they still break glass.
- [ ] **Step 5:** Run again. Expected: PASS.
- [ ] **Step 6:** Write `tests/rts/perf.test.js` → `recordBaseline`. On each map: autofill both sides, Fight, then
  time `RTS.tick(1/30)` for 600 steps through `performance.now()`. Write the mean `stepBattle` ms to
  `tests/rts/baseline.json`, but only when `RECORD=1`. Otherwise assert `mean <= baseline * 1.3`. Run it once with
  `RECORD=1` **before any other task's code lands** and commit the file.
- [ ] **Step 7:** Commit: "Add the Voxel Front test harness; sight passes through glass".

### Task 2: Nav grid — low obstacles, door cells, fields on any array, `coverToward`

**Files:**
- Modify: `js/rts/nav.js`
- Test: `tests/rts/nav.test.js`

**Interfaces:**
- Produces (all in `nav.js`):
  - `export const low: Float32Array(NC*NC)`: for an unwalkable cell, the median top (m) of its solid sample
    columns, when that top is ≤ 1.6 m with at least 3 open voxels above it. Otherwise 0. Set in `readCell`.
  - `export const door: Uint8Array(NC*NC)`: 1 marks a cell walkable only for occupy fields. Written by `sites.js`.
  - `export function fillField(F: Float32Array, sources: number[], doors: boolean)`: today's Dijkstra on any array.
    With `doors`, cells with `door[k]` count as walkable.
  - `export function flowDirF(F, x, z, out, doors)`: today's `flowDir` on any array.
  - `buildField(t, sources)` and `flowDir(t, x, z, out)` keep their signatures and call the two functions above with
    `doors = false`.
  - `export function coverToward(x, z, tx, tz): number`: take the D8 neighbour of the cell at (x, z) nearest the
    bearing to (tx, tz), plus its two adjacent directions. For each, the neighbour's top is `hgt[j]` if it is
    walkable, else `low[j]`. Return the largest `top − hgt[mine]` that lies in [0.5, 1.5], or 0 if none does.

- [ ] **Step 1:** Write `nav.test.js`:
  - `hedgeGivesCover`: on Village, find a hedge cell. The hedge runs along x = 132 voxels = 26.4 m, with z from 4 m
    to 94 m, excluding the gaps. Then `coverToward(25.5, 50.5, 40, 50.5)` is between 1.0 and 1.5.
  - `openFieldNoCover`: `coverToward(10.5, 50.5, 40, 50.5) === 0`.
  - `fieldsMatch`: for random sources, `buildField(0, src)` equals `fillField(F, src, false)` element for element.
  - `doorsOnlyWithFlag`: mark a non-walkable cell `door[k]=1`. `fillField(…, true)` reaches it; `false` does not.
- [ ] **Step 2:** Run `node tests/rts/run.js nav`. Expected: FAIL (`coverToward` undefined).
- [ ] **Step 3:** Implement the interfaces above. `readCell` keeps its walkability result exactly. It now also
  counts each sample's solid height up to 8 voxels to fill `low`.
- [ ] **Step 4:** Run `nav`, then `glass` again. Expected: PASS.
- [ ] **Step 5:** Commit: "Nav grid knows low cover and door cells".

### Task 3: Cover — finding it, claiming it, crouching behind it

**Files:**
- Create: `js/rts/cover.js`
- Modify: `js/rts/units.js` (`eyeH`, `midH`, `stepUnit` infantry branch, `kill`, `draw`, `clearUnits`)
- Test: `tests/rts/cover.test.js`

**Interfaces:**
- Consumes: `coverToward`, `canWalk`, `cellOf` from `nav.js`.
- Produces (in `cover.js`):
  - `export function findCover(u, tx, tz): {x, z, top} | null`. Search cells within Chebyshev radius 4 of the man.
    They must be walkable, unclaimed (or claimed by `u`), and have `coverToward(cell centre → target)` in
    [0.5, 1.5]. The nearest qualifying cell wins, with ties going to the lower cover (a man fires more easily over
    it). Return the cell centre.
  - `export function claimCell(u, x, z)` and `export function releaseCell(u)`, using a module `Int32Array(NC*NC)` of
    unit ids. `export function clearClaims()`.
  - `export function poseFor(top): {eye, aim, crouch}`:
    - `top ≤ 1.1`: `crouch: true`, `eye = clamp(top + .22, .95, 1.45)`, `aim = eye − .08`.
    - `top > 1.1`: `crouch: false`, `eye = 1.45`, `aim = min(1.55, top + .15)`.
- Unit fields: `u.cv = {x, z, top, eye, aim, crouch} | null` (the cover he is going to or is in), and
  `u.inCover: boolean` (within 0.35 m of `u.cv`).
- In `units.js`: `eyeH(u)` returns `u.cv.eye` when `u.inCover`, else today's value. `midH(u)` likewise returns
  `u.cv.aim`.

- [ ] **Step 1:** Write `cover.test.js`:
  - `poseNumbers`: `poseFor(.8)` → crouch, eye ≈ 1.02. `poseFor(1.3)` → stand, aim ≈ 1.45.
  - `menTakeCoverBehindHedge`: on Village, place a blue rifle squad 3 m west of the hedge at x ≈ 26.4 m and a red
    rifle squad 20 m east of it, so they see each other over the hedge. Fight, tick 8 s of game time. At least 4 of
    the alive blue men have `inCover`, with `cv.top` in [0.5, 1.5]. No two men share a cell.
  - `coverIsHonest`: with a blue man in cover with `top` 1.0, fire 200 red bullets at him from 20 m through the
    game's own `fire()` path (`window.__U` test hook below). At least 40 % hit voxels before him.
- [ ] **Step 2:** Run `node tests/rts/run.js cover`. Expected: FAIL.
- [ ] **Step 3:** Implement `cover.js`. Wire it into `stepUnit` for infantry:
  - When `u.tgt` exists and (`u.dmgT > 0` or in range of a seen target) and the unit's plan (Task 5) is not in
    `move`/`occupy`, and `u.cv` is null or no longer valid: call `findCover`, then claim it.
  - While `u.cv` is set and he is not in it, steer straight to it (canWalk sliding as today) instead of the flow
    field.
  - Release when the target bearing leaves the cover (`coverToward` < .5), when the cell stops being walkable, on
    death, and on `clearUnits`.
  - Add a test hook: `export const __test = { fire }` from `units.js`.
- [ ] **Step 4:** In `draw()`, a crouching man is lowered by `1.45 − eye` (clamped ≥ 0). His legs pitch forward
  and back, ±1.1 rad, around the hip. A standing man in cover is drawn as today.
- [ ] **Step 5:** Run `cover`, `nav`, `glass`. Expected: PASS.
- [ ] **Step 6:** Commit: "Infantry fight from cover".

### Task 4: Sites — buildings that can be occupied

**Files:**
- Create: `js/rts/sites.js`
- Modify: `js/rts/map.js` (barn windows; `addSite` beside each building's `claim`; `clearSites` in `buildMap`),
  `js/rts/main.js` (`scanSites()` right after `navAll()` in `resetWorld`)
- Test: `tests/rts/sites.test.js`

**Interfaces:**
- Consumes: `walk`, `hgt`, `door`, `NC`, `cellOf` from `nav.js`; `W`, `idx` from `../world.js`; `GLASS` from
  `../constants.js`.
- Produces (in `sites.js`):
  - `export const sites: Site[]`, where each Site is
    `{ x0, z0, x1, z1 /* metres */, cells: number[], doors: number[], slots: Slot[], holder: [grp|null, grp|null], n0: number }`
    and each Slot is `{ k, x, z, dx, dz, by: unitId|null }`, with (dx, dz) the outward unit vector.
  - `export function addSite(vx0, vz0, vx1, vz1)`, in voxels, the same box as the building's `claim`.
    `export function clearSites()`.
  - `export function scanSites()`, run after `navAll()`:
    - **cells:** walkable cells strictly inside the footprint whose `hgt` < 0.6 m (the ground floor).
    - **doors:** cells on the footprint ring whose perimeter voxels have a run of ≥ 4 `AIR` voxels at heights 1–9
      above the floor slab. Each gets `door[k] = 1` (and stays walkable for occupy fields even when `walk` is 0).
    - **slots:** interior cells adjacent to a perimeter run of `GLASS` or `AIR` at voxel heights 6–9 above the floor
      slab, at most one slot per cell, with the outward direction.
    - `n0 = cells.length`.
  - `export function siteAt(x, z): number`: the index whose footprint holds the point, or −1.
  - `export function siteAlive(i): boolean`: ≥ 40 % of `cells` are still walkable.
  - `export function claimSlot(i, u): Slot | null` and `export function freeSlots(i, u)`.
- `barn()` in `map.js`: on both long walls (x = 0 and x = bx − 1), cut windows 3 voxels wide at heights 6–9 every
  7 voxels, keeping 3 voxels of wall at each end. Leave the cross walls as they are.

- [ ] **Step 1:** Write `sites.test.js`:
  - `villageHousesOccupiable`: Village has ≥ 12 sites. Every house site has ≥ 1 door and ≥ 4 slots.
  - `barnHasSlots`: Farmland's two barns each have ≥ 6 slots.
  - `siteAtFindsBarn`: `siteAt` of the barn centre on Farmland (`(250+18)/5, (140+13)/5` m) is its index.
    `siteAt(10, 10)` is −1.
  - `siteDiesWhenFlattened`: blast a house with 6 howitzer shells on its centre, run `navAll()`, and expect
    `siteAlive(i) === false`.
- [ ] **Step 2:** Run `node tests/rts/run.js sites`. Expected: FAIL.
- [ ] **Step 3:** Implement `sites.js`; add the `addSite` calls and barn windows in `map.js`; call `scanSites` in
  `main.js`. Check every map still loads with 0 falling bodies: run the existing load check through
  `RTS.info().bodies === 0` (add it to the test as `mapsStillSettle`).
- [ ] **Step 4:** Run `sites`, `nav`. Expected: PASS.
- [ ] **Step 5:** Commit: "Buildings know their doors and windows".

### Task 5: Routes — plans, fields, following waypoints

**Files:**
- Create: `js/rts/routes.js`
- Modify: `js/rts/units.js` (`stepBattle` calls `stepPlans`; `moveUnit` takes the plan's direction; `clearUnits`
  clears plans), `js/rts/main.js` (placements carry `route` and `occ`; `fight()` calls `startPlans(G.placements)`)
- Test: `tests/rts/routes.test.js`

**Interfaces:**
- Consumes: `fillField`, `flowDirF`, `cellOf`, `canWalk`, `NC` from `nav.js`; `units` from `units.js` (pass it to
  `startPlans` to avoid a circular import).
- Produces:
  - Placement shape: `{ type, team, x, z, grp, route: [[x, z], …] /* metres */, occ: siteIndex | -1 }`.
  - `export const plans: Map<grp, Plan>`, where Plan is
    `{ grp, team, pts, occ, i, mode: 'move'|'fight'|'hold'|'occupy'|'hunt', quiet, stuck, n0, leader }`.
  - `export function startPlans(placements, units)`: one plan per placement with a route or `occ ≥ 0`. `n0` = the
    squad's size. `mode = 'move'`.
  - `export function stepPlans(dt, units)`: picks the leader (first alive member), advances waypoints (leader
    within 2 m, or `stuck ≥ 6 s` with the leader moved < 1 m over those 6 s), and switches modes (Task 6 adds the
    fight rules). After the last point: `occ ≥ 0` → `'occupy'`, else `'hold'`.
  - `export function planOf(u): Plan | null` (null for `'hunt'` and for no plan).
  - `export function routeDir(u, out): boolean` (true when `out.x`/`out.z` hold a direction). It uses a flow field
    toward the current waypoint, from `fieldTo(x, z, doors)`. Fields are cached by `cell*2 + doors`, at most 24,
    rebuilt when older than 1.5 s, and at most 2 rebuilt per frame (stale ones are used meanwhile). Followers more
    than 5 m ahead of their leader stop until he closes up.
  - `export function clearPlans()`.

- [ ] **Step 1:** Write `routes.test.js`:
  - `followsWaypointsInOrder`: on Farmland, place a blue rifle squad at (14, 20) with
    `route [[30, 20], [30, 40], [45, 40]]`, and a red rifle squad at (85, 80) behind the copse. Fight. Record when
    `plan.i` increments. It reaches 1, 2, 3 in that order within 60 s of game time, and the leader ends within 2 m
    of (45, 40).
  - `noRouteUnchanged`: a squad with no route has no plan (`planOf` null), and its men's first 5 s of moves match
    today's flow field direction (compare `flowDir(team)` with their heading change).
  - `stuckAdvances`: a waypoint inside a closed courtyard that can't be reached advances after ≤ 7 s.
  - `leaderDies`: kill the leader mid-route through the test hook. Within 1 s a new leader is set and the squad keeps
    moving (alive members' mean speed > 0.5 m/s).
- [ ] **Step 2:** Run `node tests/rts/run.js routes`. Expected: FAIL.
- [ ] **Step 3:** Implement `routes.js`. In `moveUnit`, `if (routeDir(u, tmp)) use it` before the side's
  `flowDir`. Howitzers: follow while `mode === 'move'`, otherwise today's logic. Tanks: follow, still smashing
  through.
- [ ] **Step 4:** Run `routes`, `cover`, `sites`. Expected: PASS.
- [ ] **Step 5:** Commit: "Squads follow planned routes".

### Task 6: Push on — firing on the move, stopping only when it's close

**Files:**
- Modify: `js/rts/routes.js` (`stepPlans` mode rules), `js/rts/units.js` (`stepUnit`: fire while moving on a plan)
- Test: `tests/rts/push.test.js`

**Interfaces:**
- Consumes: Plan from Task 5; `u.tgt`, `u.los`.
- Rules in `stepPlans`:
  - `move → fight` when any alive member has `tgt` with `los` within 12 m, or alive < `n0 / 2` (the half-loss
    trigger fires once per plan).
  - `fight → move` when `quiet ≥ 3 s` (`quiet` = seconds since any member had a `los` target).
  - `hold → hunt` when `quiet ≥ 20 s`.
- In `stepUnit`, while `planOf(u)?.mode` is `'move'` or `'occupy'`:
  - **Riflemen** keep moving and fire at `los` targets in range, with spread × 2.2 and the turn-to-fire done on the
    move.
  - **Rocket men** halt for 0.4 s to fire, then go on.
  - **Tanks** keep moving and fire on the move.
  - Nobody seeks cover in these two modes. In `'fight'` and `'hold'`, today's stop-and-fight plus cover applies.

- [ ] **Step 1:** Write `push.test.js`:
  - `pushesPastContact`: a blue squad routes north along x = 30, past a red squad dug in at x = 50 (20 m away,
    in sight). Over the 10 s it is level with them, mean member speed ≥ 60 % of walking speed, and blue fires ≥ 6
    rounds.
  - `stopsWhenClose`: same, with red at x = 38 (8 m). Within 1 s of first sight, `mode === 'fight'`, and mean speed
    < 0.3 m/s while red lives.
  - `resumesWhenQuiet`: after red is killed through the hook, `mode` returns to `'move'` within 4 s.
  - `holdThenHunt`: a route ending in empty country goes `'hold'` and then `'hunt'` 20 s after nothing is seen
    (± 1.5 s).
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement the rules.
- [ ] **Step 4:** Run `push`, `routes`, `cover`. Expected: PASS.
- [ ] **Step 5:** Commit: "Squads on a route push on through contact".

### Task 7: Occupying buildings

**Files:**
- Modify: `js/rts/routes.js` (`'occupy'` mode), `js/rts/units.js` (slot steering, the facing cone in `acquire`,
  standing height in a slot), `js/rts/sites.js` (holder lock)
- Test: `tests/rts/occupy.test.js`

**Interfaces:**
- Consumes: `sites`, `claimSlot`, `freeSlots`, `siteAlive`, `door` (Task 4); `fieldTo(…, doors = true)` (Task 5).
- Behaviour:
  - In `'move'` toward the last point of an occupy plan, the field is built with `doors = true`, and its source is
    the site's `cells`.
  - On entering any site cell, a man calls `claimSlot`. With a slot, he steers straight to its centre. Without one,
    he waits on the interior cell farthest from all slots and retries every second.
  - In his slot, `u.slot` is set: no movement, heading eased to the slot's outward direction. `acquire` skips
    targets more than 80° off that direction. `eyeH` is 1.45 and `midH` 1.0; the window gives the cover.
  - `holder[team] = grp` while the plan is in `'occupy'`. `startPlans` refuses (sets `occ = -1`) a second same-side
    occupy of a held site.
  - `siteAlive(i)` false → plan `'hunt'`, then `freeSlots`. A site dead before arrival → `'hunt'` at once.

- [ ] **Step 1:** Write `occupy.test.js`:
  - `squadTakesHouse`: on Village, a blue rifle squad with `occ` = the house at (152, 140) voxels. Within 45 s, ≥ 4
    men have `u.slot`. Every slotted man stands in a site cell. The site's `holder[0]` is the grp.
  - `firesOutOfWindows`: a red squad at 20 m in front of the house. Within 20 s, ≥ 1 glass voxel on that face is
    gone and blue has fired ≥ 6 rounds.
  - `sameSideRefused`: a second blue squad given the same `occ` gets `occ === -1`, with a plain route.
  - `siteGoneMidRoute`: flatten the site with shells while the squad is still 15 m away. Within 1.5 s its plan is
    `'hunt'` (`planOf` null).
  - `hunterIgnoresDoors`: a squad with no route never stands in a cell with `door[k] === 1` during a 30 s battle.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `occupy`, `push`, `routes`, `sites`. Expected: PASS.
- [ ] **Step 5:** Commit: "Squads hold buildings and fire from the windows".

### Task 8: Planning UI and route drawing

**Files:**
- Create: `js/rts/routedraw.js`
- Modify: `js/rts/ui.js` (route tool, selection, clicks, keys), `rts.html` (Route card in `#cards`, an Undo point
  button, a Plans toggle in the battle bar, styles), `js/rts/main.js` (actions; `respawn` keeps routes)
- Test: `tests/rts/ui.test.js`

**Interfaces:**
- Consumes: placements (Task 5), `siteAt`, `sites` (Task 4), `canWalk` (nav).
- Produces:
  - Actions: `A.selectSquad(grp | null)`, `A.addPoint(grp, x, z)`, which returns `'ok' | 'occupy' | 'refused'`,
    `A.undoPoint(grp)`, and `A.placementOf(grp)`.
  - `addPoint` snaps to the nearest walkable cell centre within 3 m, or returns `'refused'` (and the UI says "Can't
    send them there"). A point on a site, from riflemen or a rocket team, sets `occ` and ends the route
    (`'occupy'`). A tank's or howitzer's point on a site is an ordinary point.
  - `ui.tool === 'route'`, `ui.sel: grp | null`. Key 5 selects the Route tool. Escape deselects. A click on an
    own-side squad selects it; a click on the selected squad deselects it. A right click with a selection undoes the
    last point, or deselects when there are none. A right click without a selection keeps today's remove.
  - On touch, the Undo point button shows while `ui.sel` is set.
  - `routedraw.js`: `export function drawRoutes(placements, sel, alpha)`.
    - Ground dashes 0.5 m long, 0.16 m wide, with 0.4 m gaps, in the team colour (`toneMapped: false`, slightly
      lifted with polygonOffset like the zone tint), from the squad's centre through each point.
    - Numbered markers: a ring plus a camera-facing number sprite, 1–9, with cached canvas textures.
    - An occupy target gets its footprint outlined in the team colour.
    - The selected squad's route is drawn at full alpha; the others at 0.6.
  - Visibility: always in setup. After Fight, alpha falls to 0 over 2 s. Key P, or the Plans button, toggles them
    during the battle at alpha 0.6.
  - `respawn()` keeps each placement's `route`/`occ`. Removing a squad drops its placement and with it the route.

- [ ] **Step 1:** Write `ui.test.js`, driving the real canvas with `page.mouse` at screen points from a projected
  world point (add `RTS.toScreen(x, y, z)`):
  - `selectAndAddPoints`: press 5, click a blue squad, click 3 ground points. Its placement's `route.length === 3`.
  - `rightClickUndoes`: then a right click leaves 2, and two more leave none and `ui.sel` null.
  - `clickHouseOccupies`: with a rifle squad selected, clicking a house sets `occ` to its site and clears `ui.sel`.
  - `waypointSnaps`: a click on a hedge cell stores a walkable point within 3 m. A click inside a building's solid
    wall far from any walkable cell returns `'refused'`.
  - `routesSurviveRematch`: after a battle ends (force it with `RTS.G.endT`), Edit and Rematch both keep the
    routes. Removing a squad removes its route.
  - `markersDrawn`: the route mesh instance count equals the dashes plus the markers for the placed routes.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement. Add the Route row to the Keys help and to the README controls table ("5 | Route tool:
  click a squad, then the map; click a building to hold it; right click undoes", "P | Show plans in battle").
- [ ] **Step 4:** Run `ui` plus every earlier test file. Expected: PASS.
- [ ] **Step 5:** Commit: "Plan routes in setup and see them on the board".

### Task 9: The AI side plans

**Files:**
- Modify: `js/rts/main.js` (`autofill` gives plans)
- Test: `tests/rts/autofill.test.js`

**Interfaces:**
- Consumes: `actions.place`, `addPoint` (Task 8), `sites`, `siteAt` (Task 4).
- Behaviour, for each squad auto-fill places (howitzers excepted, which stay put):
  - **35 %: no route.**
  - **40 %: flank.** Pick north or south (per squad, seeded by `Math.random`). Points: (own zone front edge,
    flank z), then (board centre x, flank z), then (enemy zone front edge, the squad's own z). The flank z is 18 m
    or 78 m, ± 4 m.
  - **25 %: occupy.** Rifle and rocket squads only, at most 2 per side. Take the unheld site with its centre on
    the side's own half, nearest the board's centre line. If none, fall back to a flank.
  - Every point goes through `addPoint`, so it is snapped and validated.

- [ ] **Step 1:** Write `autofill.test.js`, with 20 auto-fills per map:
  - `mixOfPlans`: across them, both sides have ≥ 1 flank and ≥ 1 occupy, and some squads have no route.
  - `occupyLimit`: ≤ 2 occupy plans per side per fill, all targets on their own half.
  - `pointsWalkable`: every stored point is `canWalk`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `autofill`. Expected: PASS.
- [ ] **Step 5:** Commit: "Auto-fill plans flanks and building grabs".

### Task 10: Whole-battle check, performance, docs, publish

**Files:**
- Create: `tests/rts/battle.test.js`
- Modify: `README.md` (the Voxel Front section: a paragraph on planning, cover and buildings, plus the controls rows)

- [ ] **Step 1:** Write `battle.test.js` → `threeMapsPlay`. For each map: auto-fill both, Fight, run up to 300 s of
  game time at 4 ticks per frame. Expect:
  - no page errors;
  - the battle ends (win or stalemate);
  - at some point ≥ 1 squad was in `'occupy'` with slotted men, and ≥ 6 men were `inCover`.
- [ ] **Step 2:** Run `battle` and `perf` (without `RECORD`). Expected: PASS, with `perf` within 1.3× baseline. If
  `perf` fails, profile `stepPlans`/`findCover`/field rebuilds. Typical fixes: tighter staggering, or caching
  `findCover` results for 0.5 s. Run again.
- [ ] **Step 3:** Take two screenshots for the user, at deviceScaleFactor 2: setup with drawn routes, and a squad
  firing from a house. Update the README.
- [ ] **Step 4:** Run the full suite: `node tests/rts/run.js glass nav cover sites routes push occupy ui autofill
  battle perf`. Expected: all PASS.
- [ ] **Step 5:** Commit: "Voxel Front: planned routes, cover and occupied buildings". Push the branch. Republish the
  artifact by patching the changed JS files, `index.html` from `rts.html`, and the new modules.
