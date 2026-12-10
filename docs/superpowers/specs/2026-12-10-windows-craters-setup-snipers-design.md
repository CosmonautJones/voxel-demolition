# Voxel Front, round three: windows, craters, simpler setup, snipers, formations

Approved in conversation on 2026-12-10 ("knock out that order"). Five pieces, built in this order. Each stands on its
own and ships with its own tests.

## Why

The user has played the routes/cover/buildings round. They want the fighting to feel alive and the setup to need
fewer clicks: squads in a house should fight it like soldiers would, the ground should scar and become part of the
fight, placing and ordering squads should feel like TABS (pick a unit, drop it where you want it, the drop decides
the side), and there should be more to plan with (snipers, groups of squads moving together).

Anti-goals, carried from earlier rounds: units that look stupid (pressed against walls, standing in doorways,
clipping through blocks), a setup that needs many clicks to do a simple thing, a battle step that drops the frame
rate (the perf test's 1.3× budget holds).

## 1. Holding a house properly

What happens now: each man takes the nearest free ground-floor window, whatever it faces, and stays there; men
without a window wait at one spot; men at windows stand upright all the time. A squad still outside a building stops
to fight any enemy within 12 m in sight, in the open beside the door.

Decided:
- **Windows facing the fight.** A man claims the free window that faces the nearest known enemies (the side's
  spotted enemies; with none, toward the enemy's deployment zone), not the nearest one.
- **Shifting.** A man whose window has shown no enemy for about 5 s moves to a free window that does. When a window
  man dies, a waiting man takes his window (as now, but by the same facing rule).
- **Ducking.** A man at a window who is not shooting (no target, reloading, between shots) crouches below the sill:
  lower eye and aim height, so he can't be seen or hit through the window. He rises to look about once a second and
  stays up while he has a target and is firing. Reuses the crouch heights from the cover work.
- **Getting in.** Within about 8 m of a door the squad commits: no fight-stop, it goes in. Men waiting to enter stand
  against the wall beside the door, not in front of it. The way-in stuck rule (6 s, then hunt) stays.
- Tests: men end at windows facing the enemy; a man moves to a better window; a ducked man takes far fewer hits than
  a standing one; a squad 6 m from the door under fire goes in.
- Not: upper floors (the nav grid is ground floor only).

## 2. Craters

Approach chosen by the user: **a soft ground surface that craters** (not voxel earth; that was the costly option).

Decided:
- The flat painted board becomes a terrain surface on the 20 cm voxel-column grid (480²), storing depth below board
  level. Paint (roads, fields) stays; colour darkens toward churned soil with depth.
- Any shell, rocket or tank round bursting near the ground (as `scorch` is called now) digs a bowl: howitzer about
  3.5 m across, up to ~0.8 m deep, with a small raised rim; rocket and tank shell smaller. Craters overlap. Dirt-
  coloured debris is thrown. Ground under building footprints is not dug this round.
- Units and bodies stand on the real surface. Deep or churned ground slows infantry a little and tanks more; flow
  fields add cost for churned cells so paths go round a cratered patch when cheaper.
- A man in a crater sits lower and the rim blocks sight to him: line-of-sight checks also test the terrain. Cover
  search considers nearby craters like walls and hedges.
- Rubble that falls over a crater settles onto the dug surface; if that is expensive, rubble landing in a crater
  partly fills it instead (builder's call, ledgered).
- Tests: a shell digs a crater of the expected size; a man in a crater is hidden from a man on open ground at the same
  level; crossing a cratered patch takes longer; men under fire choose a crater as cover; perf within budget.
- Not: undermining buildings, tunnels.

## 3. Simpler setup (TABS-style)

Decided:
- **The drop decides the side.** Pick a unit card, click in the blue zone and it is blue, in the red zone and it is
  red. The card portrait and the placement ghost take the colour of the zone under the pointer. The side buttons stay
  as the army summaries and still choose which side Auto-fill and Clear act on.
- **Click a squad to route it.** Clicking an existing squad (either side) selects it; with a squad selected, clicks on
  the map add waypoints (a building click sends infantry in, as now); clicking the squad again, Esc or a right click on
  empty ground deselects. With nothing selected a click places the active unit, and a click on a squad selects it
  rather than placing on top of it. The separate Route card and its key go away (key 5 is the sniper).
- Right click on a squad still removes it (when nothing is selected); right click with a squad selected undoes its
  last waypoint, as now.
- Tests: a drop in each zone makes that side's squad; clicking a squad selects it and the next clicks add waypoints;
  deselect paths; removing still works; existing UI tests updated to the new flow.

## 4. Snipers

My calls (the user asked for the class; details were left to me):
- **Sniper team:** two men, cost 300, key 5. Range 70 m, sight 60 m (they see further than anyone), slow fire
  (about one shot every 3 s), very accurate (small spread), a hit kills a rifleman outright; little effect on tanks
  (like rifles). The shot uses the existing projectile bullet, faster.
- **Behaviour:** they don't advance on their own: without a route they take the best cover or window within a short
  distance that gives a long sightline toward the enemy and stay there (hunting only when nothing is in sight for a
  long time). They prefer targets: rocket teams and riflemen first. A route works as for other infantry; they may be
  sent into buildings.
- Model: a soldier with a long rifle and a soft cap; portrait made like the others.
- Auto-fill: at most one sniper team per side.
- Tests: a sniper hits at 60 m where a rifleman can't reach; stays put without a route; one shot kills a rifleman;
  auto-fill adds at most one.

## 5. Drag-select and formations (setup only)

Decided (user's open question settled by my call: setup only, plan then watch, like TABS):
- In setup, drag a box on the board to select several squads of one side (the side with more squads in the box). A
  click on one squad still selects just that one. Selected squads show their rings brighter.
- With several selected, route clicks give all of them the route: each squad's waypoints are the clicked points
  offset sideways by its slot in the formation, so they advance abreast (line) by default. **F** switches the group
  to column (one behind another, same points, starting a few metres apart). A building click with a group selected
  sends the nearest infantry squad in and the rest get the route up to it.
- Group pace: squads of one group share pace on the march: a squad more than ~6 m ahead of the group's slowest waits,
  like the leader rule within a squad.
- Tests: box selects the right squads; a group route gives each squad offset points (line) or column; group squads
  stay within a spread on the march.

## Left to the builder

Exact numbers (crater radii and depths, slow factors, sniper figures, timings, offsets), visuals, and anything the
tests don't pin, decided by what a player would expect and ledgered as rulings.
