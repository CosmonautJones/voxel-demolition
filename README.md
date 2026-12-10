# Voxel Demolition

A first-person demolition sandbox in one HTML page and a handful of plain JavaScript modules, with no build step. Walk a voxel city with a sledgehammer, call in an airstrike, fly a strike against a defended enemy base, wake a titan, become an 8 m giant yourself, or hand the job to an AI demolition engineer. Every block is destructible, and what falls is decided by a structural solver rather than scripted animation.

**Play it:** https://cosmonautjones.github.io/voxel-demolition/

![The city at night](shots/night.jpg)

| | |
| --- | --- |
| ![The city in the late-afternoon light](shots/city.jpg) | ![The city at dusk](shots/dusk.jpg) |

![A titan wading through the city](shots/titan.jpg)

| | |
| --- | --- |
| ![Nuclear strike](shots/nuke.jpg) | ![Flying the jet](shots/jet.jpg) |

![Flying in on the enemy base](shots/strike.jpg)

| | |
|---|---|
| ![The stronghold from the air](shots/stronghold.jpg) | ![The stronghold's airfield](shots/airfield.jpg) |

| | |
|---|---|
| ![The brute](shots/brute.jpg) | ![The jet](shots/jet-model.jpg) |

## Voxel Front: a tilt-shift battle simulator

**Play it:** open `rts.html` next to `index.html` (on the published site, https://cosmonautjones.github.io/voxel-demolition/rts.html once this is merged).

![Voxel Front on the Farmland map](shots/voxel-front.jpg)

| | |
| --- | --- |
| ![Both armies' plans on the Village: flanks, and squads sent into the houses nearest the middle](shots/vf-plans.jpg) | ![Blue riflemen holding a house, firing from its windows](shots/vf-house.jpg) |
| ![Shell holes in the grass and the road after a barrage, with the fight going on round them](shots/vf-craters.jpg) | ![Three rifle squads and a tank boxed together and sent on two legs in a line](shots/vf-line.jpg) |

A second game on the same engine: a miniature war on a table top, seen through a tilt-shift lens. Two armies, blue
in the west and red in the east, are set out in their deployment zones; press Fight and they find their way to
each other through a destructible village, old town or farmland. Shells open walls, tanks ram through hedges and
houses, and a building that loses enough of itself comes down under the same structural solver as the sandbox. Before
the fight you can plan each squad's route and send infantry into buildings to hold them. Economy and base building
come later.

| Input | Action |
| --- | --- |
| 1–5 | Pick a unit: riflemen, rocket team, tank, howitzer, sniper team (during the battle: 1–4 set the speed ½×, 1×, 2×, 4×) |
| Click the board | Set the unit down. The zone decides the side: the west zone is blue's, the east red's |
| Click a squad | Select it to plan its route: click the map for waypoints, a building to hold it. Right click undoes a point; Esc lets go |
| Drag a box | Select every squad of one side inside it, then click the map to send them together |
| G | Send a group in a line (4 m apart across the march) or a column (all to the same point) |
| Right click a squad | Take it back (a long press on a touch screen) |
| Tab | The side Auto-fill and Clear act on |
| Space | Fight; during the battle, pause |
| Mouse wheel, right drag, shift or middle drag | Zoom, turn, pan (WASD pans, Q/E turn, R/F tilt) |
| P | Show plans in battle |
| C | Director camera, which follows the fighting |
| T, L | Tilt-shift on or off; time of day |

- **Units:** riflemen (six to a squad) fire only on what they can see. A rocket team fires into the wall an enemy
  was just seen behind and is the answer to tanks. Tanks fire on armour and walls, rake infantry with the coax gun and
  run them over. The howitzer stays behind its own troops and lobs shells at anything its side has spotted.
- **Snipers:** a team of two that sees 60 m and shoots 70 m, slowly, and a hit kills a man outright. They pick a
  spot in cover within 10 m and stay there, and after 40 quiet seconds go looking. They leave tanks alone and go for
  rocket teams first. In a building they hold windows like riflemen. Auto-fill adds at most one team a side.
- **Casualties:** soldiers come apart into the blocks they are built from. A close shell or rocket throws helmet, head,
  torso, arms, legs and rifle separately. A nearer miss takes the legs and sends the rest cartwheeling. A rifle bullet
  can take the head. A tank simply flattens them. The pieces bleed as they tumble and leave blocky splats where they
  land, and they clear away after about 40 seconds.
- **Plans:** before the fight, click a squad and then the map to give it waypoints to march through. Squads on a route push
  on, firing as they go, and stop to fight only when an enemy they can see is within 12 m or they have lost half
  their men. At the last point they hold, and after 20 quiet seconds go hunting. Squads without a route hunt the
  nearest enemy as before. Routes fade as the battle starts; P shows them again.
- **Line of sight and cover:** everyone fires only on what they can see; walls, hedges and buildings block the view
  (glass does not), and bullets are real projectiles that hit whatever is in the way. Riflemen in a fight look for a
  wall, hedge or car between them and the enemy and crouch behind it, so they are harder to hit.
- **Buildings:** a route that ends on a house, office, tower or barn sends infantry in through the door. They take
  the windows facing the enemy and fire out of them, one squad of a side to a building. A man ducks below the sill
  between shots, so he is hard to hit, and the squad moves to windows that can see the enemy when he comes round the side.
  Doorways are kept clear: a squad within 8 m of the door goes straight in rather than stopping to fight, and a man
  whose door is busy waits beside it, not in it. Bring the building down and they come out hunting.
- **Craters:** shells and rockets dig the ground. A heavy shell leaves a bowl about 3.5 m across and 0.75 m deep, and
  holes that overlap get deeper. A man lying in a crater is hidden from fire at ground level and is hard to hit, and
  riflemen use craters as cover. Churned ground slows everyone down, vehicles most. Blocks that fall into a hole fill
  it, and nothing digs under a building.
- **Formations:** drag a box round squads to select them together (of the side with more squads in the box), and a
  click on the map gives each its own point: in a line 4 m apart across the march, or, after G, a column to the same
  point. The group keeps pace on the way: a squad that gets more than 6 m ahead waits for the rest. Clicking a building
  sends the nearest infantry squad in and the rest stop outside it.
- **Budget:** each side gets 2,000, 4,000, 8,000 or unlimited points, and Auto-fill spends them on a mixed army and
  gives it plans: some squads hold, some swing round a flank, and up to two take the buildings nearest the middle.
- **The end:** a side wins when the other has no one left. Five minutes in, the stronger side wins, or it is a
  stalemate.
- **How it is drawn:** the board is 96 m across, a 480² voxel grid. The tilt-shift is a two-pass blur whose radius grows
  with distance from a focus band; the further out the camera, the stronger the blur and the narrower the band, so
  the wide view reads as the smallest model. Bloom and a colour grade go on top. Units route on a
  1 m flow field that is rebuilt as walls fall.

The code is in `js/rts/` and uses the engine's world, solver, physics, effects and audio modules unchanged.

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse or arrow keys | Look |
| Shift / Space | Run / jump |
| 1–9, 0 | Weapon: hammer, rockets, airstrike, meteors, orbital beam, nuke, black hole, hand beams, shotgun, matter hose |
| Left click | Fire the selected weapon (hold for rockets, the shotgun and the beam) |
| Right click | Heavy hammer smash; with the matter hose, change what it pours |
| Mouse wheel | Next or previous weapon |
| Tab | Hammer power (×0.5 to ×4) |
| E / Q | Plant a demolition charge where you are aiming / detonate them in order |
| T | AI demolition engineer: aim at a building and it plans and fires the cut |
| G | Wake the titan (again to dismiss it) |
| F | Board the jet, or eject from it |
| B | Build mode (Last stand, Outbreak) |
| X | Drop flares (strike mission) |
| Shift (in the jet) | Barrel roll: missiles already in the air go for where you were |
| H | Become the brute, or turn back |
| Z | Get into a tank, or out of it |
| C | Cinematic camera on or off |
| L | Time of day: afternoon, dusk, night |
| V | Instant replay of the last five seconds |
| `[` `]` | Previous / next scene (the number keys pick a scene while the menu is up) |
| R | Rebuild the current scene |
| ` | Show or hide frame rate and block counts |

In the jet: it flies toward wherever you look, W and S are the throttle, left click fires homing missiles, right click or Space drops a nuke at the red ring.

As the brute: you walk straight through buildings. Left click punches where the crosshair points (hold to keep punching), right click slams the ground, holding B fires a beam from each gauntlet, Space leaps about 16 m up and 40 m along, and right click in the air turns the leap into a dive that goes down through every floor it meets.

The menu has two tabs. **Campaign** is seven jobs, each unlocking the next. **Free play** is the sandbox with every site and tool.

Sites: office block, tower, domino row, house, city (nine lots, 239,000 voxels), Metropolis (614,000 voxels, towers up to 57 m) and the enemy base, which is a mission.

The pill in the top-left corner shows the site and its structure load: how close the most stressed level of any building is to crushing. Past 100% it starts to fail. Weapons sit in an icon bar along the bottom, and the titan gets a health bar while it is awake.

If the page cannot capture the mouse (for example inside an embedded frame), it falls back to a free cursor plus the arrow keys.

### Touch screens

On a phone or tablet the page switches to touch controls (add `?touch` to the address to force them). Landscape works best.

- **Left thumb:** a move stick appears wherever it lands. A half push walks, a full push runs.
- **Right thumb:** drag to look.
- **Fire:** hold to shoot, and drag from the button to aim with the same thumb. Smash is the heavy hammer blow and Jump jumps.
- **Bottom row:** the nine weapons, as icons. The name shows for a moment when you switch.
- **Top right:** Charge, Blow (appears once charges are set), Engineer, Titan, Jet, Brute, Tank, Replay and Menu. A campaign job hides the ones it does not allow. Rebuilding the site and the cinematic camera switch are in the menu. Tap the site name for frame rate and block counts.
- **In the jet:** the left stick flies it, across to turn and up or down for the nose (the Invert Y setting flips that), at a steady cruising speed; the right thumb can still tilt the nose and aim, Fire launches missiles and Nuke drops one. On a strike the buttons are Bomb and Flare.
- **As the brute:** Fire becomes Punch, Smash becomes Slam (a dive when you are in the air), Jump is the leap and a Beam button appears: hold it to fire.
- **Hammer power:** tap the hammer again to step it through ×1, ×2, ×4 and ×0.5.

Touch support has been played on one recent iPhone, where the City scene ran at about 36 fps with the titan loose. Other devices are untested, and the larger scenes may be too heavy for a phone.

## The campaign

Seven jobs built from the same pieces. Each limits what you may use, some run against a clock, and finishing under the par time earns up to three stars. Progress is kept in the browser's local storage.

1. **First contract:** bring the tower down with the hammer and charges.
2. **Clean drop:** drop the middle tower of three and keep both neighbours standing.
3. **Strike:** the base mission below, flown in the jet.
4. **Titan:** kill the titan before half the city is gone.
5. **Rampage:** flatten the base as the brute before the clock runs out.
6. **Stronghold:** the whole fortress, described below. Jet, tank, brute, charges, rockets, airstrikes, hand beams and the shotgun are all allowed.
7. **Last stand:** wave defence, described below. Hammer, rockets, airstrikes, hand beams, the shotgun and charges.

## The stronghold

The largest site: a walled fortress 112 m across on a 128 × 128 m map, four times the area of every other site and about 411,000 blocks. A stepped citadel 36 m high stands in a keep at the middle. Round it are an airfield with three hangars, a control tower and aircraft parked on the apron, a depot of six fuel tanks, a radar, six barracks, a town quarter and a glass ministry tower, with low walls to fight from across the open ground. It is held by 140 soldiers in sixteen squads, eight gun towers, five missile launchers, four trucks and three tanks. The citadel, the hangars, the fuel depot and the radar are the targets; the parked aircraft burn like any other vehicle. It is also in Free play.

## The tank

Z (or the Tank button) puts you in a tank. W and S drive, A and D steer, the turret follows where you look and fire is the gun. Like the brute it goes through walls instead of stopping at them. It takes about a third of normal damage, and soldiers run from it.

## The strike mission

The enemy base is the one site with a goal. You start in the jet, inbound, and have to destroy three targets: the command bunker, the radar and the fuel depot. Each counts as destroyed once enough of its original blocks are gone, and the chips under the site name show progress.

- **Air defences:** three missile launchers and four gun towers. A launcher fires a homing missile every few seconds while you are in range and carries four of them; flares pull missiles off you, and so does a barrel roll, which you can do every couple of seconds. The gun towers lead the jet and fuse their flak to burst where it should be. Every one of them is bolted to a steel block and dies when that block goes, so you can shoot the mount or drop the tower under it.
- **Hull:** you have 100. A missile costs 20 and a flak burst 3, and you carry eight flares. A red arc shows where a hit came from. Lose the jet and you carry on on foot with a fresh hull; lose that and the mission fails. On the ground it mends after a few quiet seconds. The brute takes 15% of the damage.
- **Bombs:** on a strike the jet's second weapon is a bomb, not the nuke.
- **Soldiers:** 72 patrol the compound in nine squads. Against the jet they stand and shoot. Against you on the ground they fight as squads: whoever sees you tells the rest, half the squad takes cover behind a wall and leans out to fire bursts, and the other half goes round one side. Lose them and they close on where you were last seen, half a squad moving while the other half kneels and covers, and someone lobs a grenade at the place. A squad in a fight calls in the nearest idle one, up to four at once, and a squad cut to a third of its strength breaks and runs. Firing a gun brings the squads in earshot. They still run from explosions and from the brute, and anything that breaks blocks in a radius takes out the soldiers inside it.
- **Shotgun:** weapon 9 fires nine pellets in a cone. It drops a soldier out to about 20 m, chips walls and wrecks a truck in two shells; it does nothing to a tank. Lose the jet on a strike and it is in your hands when you land.
- **The clearing:** the base stands in open ground, with the skyline starting 200 m out, so the run in is clear.
- **Vehicles:** two trucks drive a loop and a tank shells anyone on the ground.
- **Ending:** winning or failing returns you to the menu with the time, a score and a count of soldiers, guns and vehicles. Start flies it again.

The launchers, guns, soldiers and vehicles are small block models outside the voxel grid; the base itself is ordinary destructible structure. A destroyed truck or tank is left as a burnt wreck, the tank with its turret knocked off its ring, and everything that dies throws off some of its own blocks.

## Loose matter: sand, water, lava and fire

![A heap of sand, a pool of water and lava setting where it meets the water](shots/matter.jpg)

Weapon 0 is the matter hose. Hold fire and sand, water or lava appears above whatever is under the crosshair and
falls from there; secondary fire (the Next button on a touch screen) changes what it pours. The fourth setting is a
torch.

- **Sand** heaps at its own slope, runs down the outside of the heap and pours through any hole that opens under it.
  It sinks through water. A blast throws it, and it comes down as sand again.
- **Water** is see-through, runs out into a shallow pool and then lies still. You wade through it. A blast makes it vanish.
- **Lava** creeps. Where it touches water the water goes up as steam and the lava sets into stone, which is
  structure from then on: it carries load and can be knocked down. It sets light to timber and sets off fuel.
- **Fire** spreads through timber, a block at a time, and burns it away after a few seconds. What the timber was
  holding up then falls, by the same solver as everything else. Water beside a burning block puts it out. Rockets,
  bombs and other large blasts set light to timber near them.

All of it lives in the same grid as the buildings, so it lands on floors and piles against walls. The hose is not
available on campaign jobs.

![The matter lab](shots/lab.jpg)

The **Matter lab** (in Free play) is a yard of things to try it on, and you arrive holding the hose. A silo
of sand and a tank of water stand on legs: knock a hole in one and it empties, the tank into a walled basin under
it. A crucible of lava sits near a timber cabin and a stack of fuel, and a brick house with a timber roof stands
across the yard.

## Last stand (wave defence)

![A wave inside the walls at dusk](shots/laststand.jpg)

The other way round: you hold a headquarters tower in a walled yard and the enemy comes to you, eight waves from the edges of the map, from one side at first and from all four by the end. It is in Free play and is the seventh campaign job.

- **Riflemen** close on the tower and hold a ring round it; the ones near you fight you with the usual squad tactics.
- **Sappers** wear sand colour. They run to the tower's wall, kneel for two seconds, leave a blinking charge that goes off three seconds later, get clear and come back for another. Two soldiers in five are sappers.
- **Tanks** arrive from the third wave. They do not use the gates: they drive through your walls, which opens new ways in for everyone behind them, park 13 m out and shell the upper floors. Close to one, every third shell is for you.
- **Your side:** two gun posts in the yard fire at the nearest soldier they can see inside 20 m. They die with the steel post they stand on. Low walls give you cover, and charges laid in a gateway can be blown under a wave as it comes through.
- **Building:** B (or the Build button) opens build mode. You start with 200 in cash and earn 5 a soldier, 40 a tank and a bonus for each wave cleared. A gun post costs 120, a 3 m wall 20 and a mine 30. A ghost shows where the piece would go, green if it can; fire places it, and secondary fire or B leaves. Everything built is ordinary blocks: the enemy has to walk round a wall, a tank drives through it, and if you leave no way in at all a sapper sets his charge against whatever stops him. A mine goes off when a soldier comes within two metres. Tanks spare every fourth shell for one of your gun posts.
- **Losing:** the tower is a real structure, so it does not wear down evenly. Holes high up cost little; lose its footing and it comes down in one go. The job fails when 40% of it is gone, or when you are.
- **Between waves** there are fourteen seconds (twenty before the first) and half your hull back. A wave that is not finished after 80 seconds is joined by the next, and the last few soldiers of a wave stop skirmishing and rush the wall with charges.

The enemy finds its way with a second path map, flooded from the ground round the tower instead of from you, so a wall that falls or a tank's breach changes their route within a second.

Everything you fire takes soldiers and vehicles into account: the crosshair lands on them, rockets and bombs go off on them, and both beams cut down whoever stands in them. A blast flattens the men for about twice as far as it breaks concrete, and throws what is left of them the way it was going.

## Outbreak (zombie waves)

The last site in Free play. A farmhouse stands in a fenced yard out in the desert at dusk, with a timber barn, low walls, a few wrecks and two stacks of fuel. Eight waves of the dead come in along the edges of the map, twelve in the first and ninety-six in the last. There is nothing to defend but yourself.

- **How they move:** each walks at you by the path map. Where there is no way through, or the way round is long, it comes straight on and claws at whatever is in front: planks go in a blow or two, concrete in a few seconds with several of them at it. They push each other apart, so a crowd spreads along a wall. From the third wave about one in eight runs.
- **Wounds stay on the one that took them.** A shot in a leg takes the leg off and it drags itself after you at about two thirds of the pace, low enough that a shot at chest height passes over it. A shot in an arm takes the arm; with one arm it claws less hard, and with none it can only butt at a wall and bite. A shot through the body leaves a hole, chest or gut by where it landed, and the third one puts it down. The shotgun counts double.
- **What finishes one:** the head, a blast close by or level with it, falling masonry, or about three seconds of fire. The edge of a blast takes one leg or both from those still standing and finishes those already on the ground. What falls keeps the wounds it had.
- **Traps:** B (or the Build button) opens build mode, with the same cash rules as Last stand: 200 to start, 5 a kill and a bonus for each wave. The gun post, wall and mine are as before. A **fuel drum** (25) goes up when it is shot, or when something claws at it. A **fire pit** (45) is a tray of lava 2.6 m across: whatever walks through it burns, runs on alight for three seconds and drops, and it sets light to timber beside it. Both can also be built in Last stand.
- **Losing:** each one within arm's reach takes 7 from your hull about once a second, and however many have hold of you no more than three bites land in a second. Surrounded and standing still you last about five seconds. The hull comes back when nothing has touched you for four seconds.

The site sets the hour to dusk when you arrive and gives your own setting back when you leave; L still changes it.

Checked by script only: wave sizes, prices and damage have not been tuned by play.

## The brute

The brute is the player as a giant, seen over the shoulder. It does not collide with the world: whatever its silhouette overlaps is knocked out, from foot level up, so it wades through walls and leaves a brute-shaped tunnel. It stands on whatever is still under its feet, so it can leap onto a roof and stay there, and a landing faster than 16 m/s goes through what it lands on. The titan fights it the way it fights a player on foot, and its punches take blocks off the titan: about ten on one leg bring it down.

## The AI parts

There is no network model and no API key. Both run in the page, against the same physics the player uses.

- **Demolition engineer:** finds the building's piers, then searches wedge cuts along sixteen fall lines and several depths. Each candidate is scored with the solver's own bearing-stress model, and a cut that lands the building on a neighbour is preferred. It plants the charges, fires them in sequence, waits for the debris to settle, and cuts again if the building is still standing. Squat buildings that will not tip get an implosion plan instead.
- **Titan:** a 23 m golem that scores every structure on height and distance, walks to the best one and wades through it. Explosives knock blocks and limbs off it. Hurt it enough and it hunts the player: a ground slam on foot, an eye beam against the jet.
- **Director:** when something big starts to fall, it picks a camera position with a clear line of sight, cuts to it and slows time.

## How it works

- **World:** a 64 × 64 × 60 m grid of 20 cm voxels, drawn with instanced meshes; a site can ask for a 128 × 128 × 60 m grid instead, and the solver's tiles, the path map, the shadows and the skyline all follow the size. The larger arrays are only allocated the first time such a site is opened, and a site is emptied by walking its blocks, not by sweeping the grid, so untouched memory stays untouched. Buildings are generated in code: concrete frame and slabs, brick infill, glass, timber partitions. A static skyline surrounds the grid.
- **Surface detail:** the voxel material darkens each cube face toward its edges and adds a fine grain, both computed from the fragment's position, with no textures. They fade out by the screen-space derivative before they could shimmer at distance.
- **Time of day:** afternoon, dusk and night are presets that drive the sun or moon, the sky light, the haze, the exposure, the sky's colours, the stars and how brightly windows are lit. The switch is in the menu.
- **Lighting:** ambient occlusion is baked per voxel when a site is built, from how many of its 18 face and edge neighbours are filled, so corners, window reveals and wall bases read darker. The sky is a shader: a gradient, a sun with a halo, and one layer of noise cloud. Glass reflects a small cube map of that sky. An optional glow pass (the Glow switch in the menu) blooms fire, beams, lit windows and the sun, and ends with a light film grade; it loads on demand, is on by default on desktop and off on touch, and switches itself off if the frame rate falls below 30.
- **Memory:** the grid arrays span the whole volume, but the game tracks the highest layer in use and never clears, scans or casts rays above it, so the empty sky is never paged in. The cell-to-instance index is a hash table that holds solid cells only, and the instance buffers start small, double as a scene builds and are fitted to it afterwards.
- **Support solver:** after every change, support is propagated up from the ground with a bucketed shortest-path pass. Load paths going straight up are free, spanning sideways costs support, hanging costs double. Whatever is not reached is no longer held up. The grid is split into sixteen 16 m tiles and one changed tile is re-solved per frame.
- **Overturning check:** for each connected structure and each height, the centre of gravity of the mass above must sit over the cross-section carrying it. If it does not, everything above that level is released and topples.
- **Bearing stress:** the same cross-section is checked for load, with the eccentric-load formula σ = W/A + W·eᵀI⁻¹d. Masonry cannot pull, so voxels in tension are dropped and the section is solved again. Voxels loaded past their strength crush, the load shifts to their neighbours, and a tower with one side cut away fails from the cut edge inward and then goes over.
- **Rigid bodies:** released sections fall with their exact mass and inertia tensor. They crush what they land on when the load per contact exceeds the material's capacity. A hard impact shatters only the part of the body near the contact, along Voronoi cells, so a toppling tower stays in one piece until it hits something. When more than 60,000 voxels are in the air, large bodies test a rotating sample of their voxels each step.
- **Rubble:** bodies that come to rest are written back into the grid, and loose fragments settle into piles with a 45° angle of repose, so debris can be walked on and broken again.
- **Black hole:** the weapon fires a seed that opens where it lands and feeds for five seconds. Voxels are torn loose by random probes inside a reach that grows from 5 to 14 m, likelier near the middle and for weak materials. Fragments and falling bodies spiral in and are swallowed, the solver brings down whatever was standing on the missing structure, and at the end the hole collapses and throws the rest back out. A typical one swallows about 11,000 blocks.
- **Block models:** the soldiers, gun mounts, truck, tanks, jet and brute are built like the buildings, from small blocks (10 cm for a soldier, 25 cm for the brute). Each part is a short list of painted boxes that is turned into one mesh of its outside faces, with the shade of the corners baked into the vertex colours, so a model costs one draw call per moving part. Soldiers are three instanced meshes (body and two legs that swing from the hip). The titan was always blocks; it now has a waist, thinner upper limbs, a mouth and a furnace open in its chest.
- **Soldier tactics:** one flood fill from the player's position gives the walking distance from every metre of open ground, so 72 soldiers share one path map: closing in is a step to the lowest neighbour, and going round a side is the same step biased along the contour. A way between two squares only counts if every block on the line between their middles is clear, so a wall thinner than a square still blocks it, and soldiers walk those checked lines. Sight is one voxel ray per soldier, eight soldiers a frame in turn. Cover is a spot a few metres away with a wall between it and the player and a clear walk to it; the firing position is a step or two out to the side with a clear line. All of it costs about a third of a millisecond a frame.
- **Modules:** the code is sixteen native ES modules under `js/`, loaded as they are. Each address carries a version tag, set in `index.html` (the import map and the script tag); change them all together whenever a module changes, so that no browser runs a mix of old and new files.
- **Sound:** nineteen short recordings in `snd/` (explosions, shotgun, rocket, rifle, hammer on concrete, steel and timber, glass, rubble, a collapse, a steel creak, zombie voices, flesh), generated with ElevenLabs sound effects from one-line prompts. `js/audio.js` loads them when the audio starts, skips the silence in front of each and brings them to one level. Until a clip has arrived, and for everything without one (beams, the jet, alarms, the nuke), the Web Audio synthesis plays.
- **Loose matter:** `js/matter.js` steps sand, water and lava as a cellular automaton, forty times a second, over only the cells that are awake. A grain is awake while it moves; it sleeps when it cannot and wakes when a cell beside or below it opens, so a settled heap costs nothing. A grain that moves keeps its instance and only its position changes. The solver treats loose matter as it treats rubble: it props up what sits on it and carries nothing sideways. Eleven thousand grains poured at once on the City cost 1.3 ms a frame on average while about nine thousand were moving.
- **Hand beams:** two beams, one from each hand, meet where the crosshair lands and drill along the line of sight. The brute has its own, wider pair; while it fires, the camera slides out to the side so the beams are not seen end-on.
- **Nuke:** an 11 m core is removed outright, then a shock front sweeps outward through the voxels in order of distance, stripping weak materials first. The frames it leaves behind are then brought down by the solver.
- **Cars:** steel shell, glass cabin, and a fuel tank under the boot. A ruptured tank (charge, hammer, blast or falling debris) explodes a moment later and throws the wreck.

## Performance

Measured in Chrome on an RTX 3090 at 1289 × 809: Metropolis holds 60 fps standing still, 59 during a titan rampage, 57 for the first seconds of a nuke, 58 in the jet, 59 with the brute running through it and 59 with a black hole open. The glow pass made no measurable difference to those numbers on that machine; it has not been measured on a phone. The city holds 60 throughout. Memory actually touched by the page, read ten seconds after a scene loads: 117 MB for the Tower, 172 MB for the City and 244 MB for Metropolis. It has not been measured on weaker hardware; the page lowers its render resolution on its own if the frame rate drops below 26.

The stronghold has not been run in a visible window yet. Drawing one frame of it with its shadow pass took 5.9 ms in a background pane on the same machine, against 8.3 ms for Metropolis, and its 140 soldiers cost about half a millisecond a frame.

Last stand was balanced by script before building was added, and not since: a scripted defender that kills four soldiers every five seconds and hits a tank every two wins all eight waves in about four and a half minutes with a fifth of the tower gone, one less than half as quick is overrun in the seventh wave, and with nobody defending the tower falls in the fourth. Nobody has played it by hand yet.

## Known limits

- Loose matter: water is drawn as see-through blocks, not a surface, and a pool settles a little bumpy. A few per cent of the sand thrown by a blast is lost. Lava does not hurt you or the soldiers. Soldiers treat water as a wall.

- A standing building that gets hit takes damage but is not pushed over.
- Falling pieces collide with the ground and with standing structure, not with each other, the titan or the jet.
- The backdrop skyline is scenery and cannot be destroyed.
- The ground is not destructible, and debris does not hurt the player.
- Debris that leaves the world grid disappears.
- Cars are parked scenery: they can be blown up, not driven.
- Soldiers stay at ground level. They path round walls toward you on a one-metre map of open ground, but a run to cover or back to their post is a straight line, and a blocked one picks another direction. Their grenades burst on the first thing they touch, including the wall in front of the thrower's friends. Falling debris does not hurt them, the vehicles or you.
- Difficulty, par times and time limits have only been checked by script, not by play.
- The titan is tough: about 20 seconds of sustained rockets, or one nuke.
- The brute cannot be hurt, cannot climb (it leaps instead) and stays inside the destructible grid. Falling debris passes through it.
- The engineer's load model over-predicts on wide, low buildings, so those may need a second cut.

## Running locally

The only code dependency is three.js r160, loaded from a CDN through an import map, so an internet connection and a browser from 2023 or later are needed. The glow pass pulls three more small modules from the same CDN when it is switched on. The interface font (Barlow Condensed) comes from Google Fonts and falls back to a system font without it.

```
python -m http.server 8765
```

Then open http://localhost:8765. It has to be served this way: a browser will not load the modules from a page opened straight from disk.

`window.DEMO` exposes a small console API (`DEMO.explode(x, y, z)`, `DEMO.setLevel(n)`, `DEMO.nukeCall()`, `DEMO.titanSpawn()`, `DEMO.bruteToggle()`, `DEMO.stats()`) for experiments.
