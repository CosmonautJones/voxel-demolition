# Voxel Front: planned routes, cover and occupied buildings

## Intent

Voxel Front is a battle simulator: you set two armies out on a table-top board, press Fight and watch. Today every
unit does the same thing. It walks the shortest path toward the nearest enemy and stops to fire once that enemy is in
range and in sight. Walls only protect anyone by accident.

The user wants battles that play out like plans, not scrums. You decide before the fight where each squad goes: a
flank through the orchard, a run to the barn. Then you watch the plan meet the enemy. Along the way, soldiers should
use what the voxel world gives them: hug hedges and rubble, and hold buildings, shooting out of the windows until a
tank brings the walls down on them. This is the first step from simulator toward RTS. The user chose "plan first,
then watch" over live orders.

## Goals

1. **Routes.** In setup, give any squad (riflemen, rocket team, tank, howitzer) a route of waypoints for either
   side. Press Fight, and the squad follows its route, fighting what it meets on the way.
2. **Cover.** Infantry in a fight move to nearby low cover (hedges, low walls, rubble, wrecks) that faces the
   enemy, crouch behind it, and fire over it. Bullets that would have hit them hit the cover instead.
3. **Occupy buildings.** A route that ends inside a building (or on its footprint) means "occupy it". The squad
   goes in through a doorway and each man takes a window or doorway. They fire out, and can be seen and hit only
   through those openings, until the building is shot apart or collapses on them.
4. **The AI side plans too.** Auto-fill gives some of its squads routes and building orders, so a side you don't
   plan yourself still fights like a plan.

## Non-goals (this round)

- Orders during the battle (selecting squads and redirecting them live). That comes later and should reuse the
  route data and drawing.
- Upper floors, stairs and roofs. Ground floors only.
- Formations, stances or rules of engagement chosen per squad. There is one sensible behaviour.
- Economy and base building.

## Anti-goals (a failure even if it works)

- Breaking "press Fight and watch". A squad with no route behaves exactly as it does now, and auto-fill plus Fight
  still gives a good battle in two clicks.
- Fiddly planning: drawing a route must be a few clicks, and readable at a glance from the default camera height.
- Units that look stupid: running in circles at a waypoint, a squad strung out in a single file across the map,
  men standing inside walls, everyone queuing at one doorway forever.
- A frame-rate drop. The current battle runs at ~20 fps under software rendering in tests and smoothly on a real
  GPU. Keep that.

## Constraints (from the code as it is)

- **Pathfinding:** a 1 m grid (`js/rts/nav.js`, 96×96 cells), read from the voxels. A cell is walkable if most of
  it has a knee-high step and 1.8 m of headroom. One flow field per side leads to the nearest enemy and is rebuilt
  every 0.35 s, alternating sides. Cells are re-read around blasts.
- **Line of sight:** a voxel raycast from eye height (1.45 m) to the target's chest (0.95 m). Bullets and shells
  are real projectiles that collide with voxels. Glass is a voxel and breaks when shot.
- **Doorways:** house doors are ~4 voxels (0.8 m) wide, which is narrower than a nav cell's walkable test, so
  interiors are unreachable today. Windows are glass, 1.0–2.2 m above each floor.
- **Buildings:** the map builders (`js/rts/map.js`) know each building's footprint (`claim(x0, z0, x1, z1)`, in
  voxels) and call the shared builders (`house`, `block`, `tower`, `office`, `barn`) in `js/buildings.js`.
- **Setup input:** left click places the selected unit type in your zone; right click removes a squad; Tab
  switches sides. Placements are stored in `G.placements` and replayed on Rematch and Edit, so they must carry the
  routes.
- **Zero-build ES modules, Three.js r160.** No new dependencies.

## Approaches considered

**Routes: plan first (chosen by the user)** versus live orders. Plan first keeps the simulator feel, is simpler
to make fair (both sides plan before the fight), and its waypoint data and drawing carry straight over to live
orders later.

**How a squad follows a route** (builder's call between these; recommendation in bold):
- **A flow field per waypoint target, shared by squads heading to the same cell.** It is the same Dijkstra the
  sides already use, it goes around walls and through gaps, and it is cheap at 96×96.
- Straight lines between waypoints with wall sliding. Cheaper, but squads get stuck on buildings.
- A per-squad A* path. Fine, but a second pathfinding system next to the flow fields.

**Cover** (recommendation in bold):
- **Low cover from the nav grid:** a per-cell score of solid blocks at 0.3–1.1 m on each side, read alongside
  walkability. Soldiers crouch behind it and fire over the top. This is physically honest: a crouching man's
  target point drops, so bullets aimed at him hit the cover.
- A damage multiplier for "in cover". Cheaper, but it fakes something the voxel world can do for real.

**Buildings** (recommendation in bold):
- **A building list recorded at map build:** footprint, ground-floor door cells and window slots. Door cells are
  made walkable on the nav grid, and occupants stand at window slots.
- A general "find enclosed spaces in the voxels" pass. More general, but far harder, and not needed for these maps.

## The design

### Planning a route (setup phase)

- A **Route** tool sits beside the unit cards, with its own key (5).
- With it, click one of your squads to select it (it highlights), then click the board to add waypoints in order.
  Waypoints may be anywhere on the board, not just in your zone.
- Clicking a building's footprint drops a waypoint that means "occupy" and ends the route.
- Right click removes the last waypoint. Clicking the squad again, or pressing Escape, finishes it.
- A new squad you place keeps the unit tool active, so placing many squads stays fast. Routes are drawn after.
- **Drawing:** a dashed line in the team colour from the squad through each waypoint, with a small numbered marker
  at each one, and a house icon or highlight at an occupy point. Routes show during setup and fade out shortly
  after Fight. A Plans toggle shows them during the battle.
- Rematch and Edit keep routes, because they are part of the placements.
- **Auto-fill** gives each new squad a plan: some go straight (no route), some flank north or south through cover
  on the map, and one or two rifle or rocket squads occupy buildings nearest the middle on their own half. Plans
  vary from one auto-fill to the next.

### Following a route (battle)

- A squad with waypoints left moves toward the current one along a flow field to that cell, keeping a loose
  formation around the squad's leader. It is not a single file.
- **Fighting on the way:** OPEN QUESTION FOR THE USER (see "Decisions still open").
- A waypoint is reached when the leader is within ~2 m of it, or the squad is stuck for ~6 s (the next waypoint
  then becomes current).
- **After the last waypoint:** an ordinary route ends with the squad holding there and fighting from cover. If no
  enemy has been seen for about 20 s, it goes back to hunting as squads do today. An occupy route ends in the
  building (below).
- **Tanks** follow routes the same way and still smash through what is in front of them. **Howitzers** move to
  their last waypoint and set up there.
- Squads with no route move exactly as now (they still use cover, below).

### Cover

- The nav grid gains, per cell, a cover mask for the 8 directions: whether the neighbouring cell on that side holds
  solid blocks up to a top between ~0.5 m and ~1.5 m with open air above. Cover up to ~1.1 m is crouched behind;
  cover from ~1.1 m to ~1.5 m (hedges, garden walls) is stood behind, firing over the top. *(Builder's call,
  because the maps' hedges are 1.0–1.4 m.)* Like walkability, the mask is re-read
  around blasts and by the slow sweep.
- Every infantryman uses cover, whether or not his squad has a route. One who is fighting, or who has been shot at
  recently, looks within ~4 m for a walkable free cell
  whose cover faces his target. He prefers short moves and cells that still give him line of sight over the
  cover. He moves there and crouches (or stands, behind tall cover), with eye and target heights lowered so
  the raycasts and bullets are honest. Enemies spot a man in cover by his exposed head and shoulders, and aim
  there, with their normal spread: near misses go into the cover, so cover protects him without making him immune
  to rifles. *(Builder's call.)* Each cover cell holds one man.
- He leaves cover when he advances on the route, when the cover is blasted away, or when his target changes to a
  direction the cover doesn't face.

### Occupied buildings

- At map build, each house, block, tower, office and barn records its footprint, ground-floor door cells, and
  window slots (a walkable interior cell beside a ground-floor window or doorway, with the outward direction).
- Door cells are walkable only on the flow fields of squads with an occupy order. The sides' hunting fields
  don't use them, so ordinary squads never wander into buildings. *(Builder's call.)*
- The sight ray passes through intact glass; bullets still break it. Without this, men behind windows can't see
  out. *(Builder's call.)*
- Barns get a row of small windows on their long sides, so a barn holds a squad. Small changes to the maps for
  cover or doors are allowed where needed. *(Builder's call.)*
- Door cells are forced walkable for those fields while the doorway is open. If the doorway is blocked by rubble
  or the wall collapses, the normal reading takes over.
- An occupying squad paths to the nearest door, goes in, and each man claims a free window slot. With no free
  slots, the rest stand inside, away from the openings, as a reserve that fills slots as men fall.
- Occupants face out and fight from their slot. Their first shot breaks the glass. They don't leave on their own.
  If the building can no longer be stood in (the interior cells stop being walkable), the survivors go back to
  hunting.
- Nothing special protects them: walls stop bullets because walls are voxels, enemies see them only through the
  openings, rockets and tanks already fire into walls where enemies were seen, and debris already kills infantry
  it lands on.
- A building that already holds a squad of either side can't be the occupy target of another squad of that side.
  An enemy squad sent to it fights the occupants from outside; clearing a building at close range is out of scope.

- A tank's or howitzer's waypoint on a building is an ordinary waypoint, not an occupy order. A tank sent there
  smashes its way in. *(Builder's call.)*

## Decisions still open

- **What a squad on a route does at first contact.** The zones are ~46 m apart and rifle range is 24 m, so most
  routes meet the enemy before they end. If squads stop and fight at first sight, flanks and building runs rarely
  happen. Options: (a) push on along the route, firing on the move (less accurately), and only stop to fight when
  an enemy is within ~12 m or the squad loses half its men. (b) stop and fight at first sight, resuming when
  nothing has been seen for a few seconds. (c) a per-squad choice in setup: Push or Cautious. Recommendation: (a).

## Left to the builder

- Exact numbers: arrival radius, search radius for cover, the timeouts, marker sizes, line styles.
- How route flow fields are cached, shared and staggered across frames.
- How door cells and window slots are found for each building type. They can be read from the voxels around the
  claimed footprint, or recorded where each builder places doors and glass.
- The crouch pose and how it animates.
- How the AI chooses flanks and buildings, as long as it plays sensibly and varies between auto-fills.
- Keeping all of this playable on touch (tap to select a squad and add waypoints, a button to undo the last one).
