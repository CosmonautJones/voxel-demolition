# Voxel Demolition

A first-person demolition sandbox in one HTML page and a handful of plain JavaScript modules, with no build step. Walk a voxel city with a sledgehammer, call in an airstrike, fly a strike against a defended enemy base, wake a titan, become an 8 m giant yourself, or hand the job to an AI demolition engineer. A structural solver decides which sections give way.

**Play it:** https://cosmonautjones.github.io/voxel-demolition/

## Cataclysm

[Play the breakup](https://cosmonautjones.github.io/voxel-demolition/?play=89#cataclysm) or follow a planet, moon or rock in Space Sandbox and press **X**.

![Fast ejecta spread out as slower fragments collide near the center](shots/cataclysm.jpg)

**Recall (C)** drives the cloud inward. Watch the center heat up, then hit **Shatter (B)** again. **Reform** pauses with the original packed sphere. Choose Scatter or Attract and tap a spot. Drag to orbit, scroll or pinch to zoom, press Space to pause or H to hide controls. Gravity ranges from zero to five times normal.

The parent system pauses while a local model resolves 1,433 pieces connected by 7,560 breakable bonds. Shatter severs all bonds and adds a radial impulse with an inclined band of fast ejecta. A mutual gravity tree approximates distant forces. A spatial hash finds nearby spherical contacts. Impacts lose kinetic energy and can split pieces up to a limit of 4,096. The powers supply or remove energy. The glowing cracks, spin and dust are visual effects.

**Keep debris** groups the cloud into at most 80 bodies, subject to space in the parent simulation. Each group inherits the combined mass, center of mass and linear momentum of its members. Press Play to resume or Retry to undo. **Reset** discards the local experiment.

## Space Sandbox

[Choose a destination](https://cosmonautjones.github.io/voxel-demolition/?play=89#space) | [Start at Ocean World](https://cosmonautjones.github.io/voxel-demolition/?play=89#worlds)

![A planet breaking into hot rock plates](shots/ocean.jpg)

**Try this first.** Open Ocean World. Drag across the planet and release to send a staggered meteor shower. Tap once for a single larger rock. **Retry** restores the state before the encounter and pauses. **Replay** reruns the simulation. **H** hides the interface.

For a larger-scale plate collision choose **Encounter settings**, **Planet**, **Extreme**, then **Send planet**. A spherical Voronoi partition divides the crust into up to 44 complementary plates. The gravitational solver tracks their masses and velocities. Contact uses approximate spheres. Heating, surface relief, camera shake and sound are cinematic effects.

Click the scene title to switch areas. Each area sleeps while you are elsewhere. **Menu** ends the trip. In Universe, **Save** keeps one physics snapshot in this browser. Transient particle clouds and trails clear on a switch or rewind.

- **Ocean world** starts with two moons. Send a third, rewind, change the approach to Flyby, and compare the trajectories.
- **Ice rings** and **Magma belt** each start with 94 gravitating bodies. Perturb individual orbits, introduce another planet or add a black hole.
- **Twin suns** starts with two stars and eleven circumbinary worlds. Try deflecting one star.
- **Galaxy** includes a second galaxy encounter. **Cosmos** offers four destructible star systems. **Perigee** lets you explore a single satellite in detail.

The Universe solver uses scaled game units. In a partial collision it transfers mass and momentum to gravitationally active fragments. Up to 24,000 additional visual particles respond to local gravity without feeding back into the solver. The surface renderer tracks up to 16 recent scars per body. Damage thresholds, heating and material appearance are approximations. These destinations share navigation and session state, and each has its own simulation.

## Perigee

[Open the orbital debris lab](https://cosmonautjones.github.io/voxel-demolition/?play=89#perigee) · [Watch all three encounters](shots/perigee.mp4)

![Argus breaking up above the cloud deck](shots/breakup.jpg)

Choose **Debris field**, press **Space**, then drag the timeline back to the first flash. Use **C** to cycle through four views, drag to orbit and scroll or pinch to zoom. **1 / 2 / 3** switch encounters. **4** opens Sandbox. Reset, tap a part and adjust the cloud size, spread or relative speed. **H** hides the instruments, **R** resets time and **Esc** returns to the menu. Film speed scales a nonlinear clock. The readout shows simulated milliseconds.

Argus is a fictional telescope with 198 separable modules. Its 144 solar tiles fracture into irregular wedges on direct contact. The presets use a relative speed of 17,500 mph (7,823.2 m/s). Initial contacts come from ray intersections against the intact geometry. The following three seconds use short-range relative orbital motion in a free-falling frame. Material failure, fragment kicks and flashes are artistic approximations. The simulation omits secondary collisions, penetration and thermal analysis.

Run `node tests/freefall.mjs` for numerical checks and `node tests/browser.cjs perigee` for browser playback and layout checks.

## Universe

[Run the simulation](https://cosmonautjones.github.io/voxel-demolition/?play=89#universe) | [Watch a close approach and galaxy collision](shots/universe.mp4)

![Two interacting galaxies](shots/encounter.jpg)

The starting galaxy has 14 stars, 42 planets, 10 moons, 8 rocks and one central black hole. All 75 bodies interact, including the systems outside the camera view. Choose **Galaxy collision** for a second inclined disk and watch the two cores pass. The initial encounter has 128 bodies. **New** generates another seed.

- **F** follows a star, **P** cycles its planets and moons, **G** returns to the galaxy. Drag to orbit and scroll or pinch to zoom.
- **1** explores. **2-4** add a planet, star or black hole. Tap for a circular velocity around the focus or drag to set a launch velocity. The turquoise curve estimates a two-body path. Other masses can pull the body off that path.
- **7** paints meteors on a focused world. **5** changes a body's velocity by dragging from it. **6** ruptures a body. A star leaves a compact remnant. Holes absorb bodies that cross their contact radius.
- **Space** pauses, **R** changes time scale, **T** toggles trails. **Z** steps back up to five simulated seconds and pauses. Recent history holds about twenty seconds. Save and Load store one local checkpoint of the bodies, simulation time, random state and camera settings. Visual dust and trails restart on load.

The solver uses Newtonian gravity in game units, a fixed 1/120 step and swept contacts. It caps gravitating bodies at 144 and slows simulated time during heavy frames. Another 4,096 tracer particles respond to stars and black holes without pulling on them. The distant stellar disk, gravitational lensing and accretion effects are visual approximations. Universe is independent of the authored Cosmos systems and Storm.

Run the orbital conservation and collision tests with `node tests/gravity.mjs` and the interaction checks with `node tests/browser.cjs universe`.

## From a star to a skyline

[Deploy the swarm](https://cosmonautjones.github.io/voxel-demolition/?play=89#cosmos) | [Try Solar directly](https://cosmonautjones.github.io/voxel-demolition/?play=89#solar) | [Watch the gameplay clip](shots/relay.mp4)

![Dyson swarm around Helion](shots/dyson.jpg)

1. In Cosmos, press **4** or select **Dyson**. Watch the 400 collectors deploy. Select a planet to heat its crust, or tap the star to pick a target automatically.
2. For a city run, leave the target clear. At full charge, choose **Route to Storm**. Your star system pauses and powers three parallel beams. Return with **Cosmos** to end the city run and resume the same system.
3. Tap a rooftop to bore downward. Drag between two visible surfaces to sweep between those points. Try a diagonal sweep across two towers, then orbit the falling sections in replay. **Resume here** continues the sweep from the recorded position.
4. In ordinary Storm, toggle a single beam with **B** or **Solar**. Right-drag to orbit. Select Solar again to restore lightning and slicing.

The relay connects two simulations. It spends a full charge to open a city session, with unlimited sweeps while linked. The city is cleared when you return to space. It is a gameplay model of stellar energy collection, with compressed distances and time.

## Cosmos

[Enter the Helion system](https://cosmonautjones.github.io/voxel-demolition/?build=85#cosmos) | [Watch the star erupt](shots/cosmos.mp4)

Press **G** to open the galaxy. Pick a star or press **1-4** to travel between Helion, Borealis, Pyra and Viridia. Each has six worlds. Time stops in systems you leave. Return to find their surviving planets, debris and stellar remnants. Leaving Cosmos clears the session.

[Watch a jump to Pyra and a supernova](shots/galaxy.mp4)

![Galaxy navigation](shots/galaxy.jpg)

Choose **Rupture** and strike the same planet three times, place a **Singularity** to disrupt the orbits, or select **Nova** and tap Helion. The expanding shell hits the inner planets first and leaves a compact stellar remnant. Drag to orbit, scroll or pinch to zoom, and press **F** to follow the next surviving world. **R** resets the system.

Cosmos runs a separate miniature orbital simulation. The planets and their debris move in a softened central gravity field. Sizes, speeds and shock propagation are tuned for play. The nebula and background stars are scenery.

## Flight

[Fly through Storm](https://cosmonautjones.github.io/voxel-demolition/?build=85#flight) | [Watch gameplay](shots/flight.mp4)

![Holding a section of the facade with Magnet](shots/flight.jpg)

Press **F** in Storm to switch between orbit and first-person flight. Right-drag to look, move with WASD, descend with Q, rise with E and hold Shift to smash through walls. Use the left mouse button or Space to cast.

- **1 / Twin rays** cuts along your aim while held.
- **2 / Pulse** charges while held. Release for a radial blast.
- **3 / Magnet** pulls a connected section or grabs falling debris. Aim again and tap to throw. Heavy pieces lag and gravity curves the throw.

On touch, drag to steer and hold Glide or Boost to move. Use the action button for the selected power. Tap the planet name to cycle Earth, Moon and Mars gravity. Restart restores Earth gravity. Replay lets you orbit the destruction.

## Storm

[Play Storm](https://cosmonautjones.github.io/voxel-demolition/?build=85#storm) | [Watch gameplay](shots/storm80.mp4)

![Meridian and the harbor](shots/meridian.jpg)

**N** opens the island map. Select any island, or fly toward another shore with **Shift**. The flight display shows the distance to the crossing. Nine islands span 448 m across, with 36 districts, 502 towers and 4,038,386 voxels at the start of a fresh run.

![The island map](shots/atlas.jpg)

Only your current island runs full physics. The others show simplified skylines and fallen towers. Crossing the halfway point of a channel rebuilds the active island and can cause a short pause. Leaving an island freezes its damage, terrain, moving bodies and gravity until you return. Powers and loose objects stay within the active simulation. Travel ends recording and starts a fresh replay buffer. Restart resets the current island. Switching to Rift or leaving Storm clears the archipelago.

Press **M** or click the district name to cycle through four districts on the current island. Press **G** or click the live map to return to the island overview. In flight, **G** switches to orbit. The map marks fallen towers in red. Damage stays in place across districts until a restart, rewind or exit.

Tap for a local breach, hold for about a second to charge a stronger strike, or drag to slice. The ring closes as the charge builds. Steel frames can survive a hit that takes out glazing and masonry. Damaged supports carry less weight. If the load stays too high, the most stressed section starts to give way. Switch to Stress to inspect the remaining frame. The 128 × 128 m island contains 70 towers and starts with 791,605 active voxels. All four districts share the same physics grid. Each road has independent spans that can break away. Lightning damages the surface you hit and a short channel behind it. A roof hit can leave the rest standing. Target an exposed corner to load the remaining columns. Parked cars, lamps, illuminated ledges and rooftop vents can all break away.

Press **V** or tap the camera icon to cycle through the avenue, rail line, storefront, office and rooftop views. These work in live play and replay. **Home** returns to the overview. Use **WASD** to move and **Q/E** to change height.

![Shopping arcade in the third camera view](shots/shops.jpg)

Every tower floor has furniture. Counters, racks, monitors and partitions can break with the structure. When a large frame falls, panes directly touching it can stay attached. The glass between separate falling sections cannot join them together. Moving glass uses opaque reflective shading to avoid a separate transparency pass per section.

![Office interior in the fourth camera view](shots/office.jpg)

![Elevated light rail over the shopping district](shots/rail.jpg)

Six stationary light-rail cars rest on the elevated line. Cut a pier to see how the deck and train respond. Shop signs, trees in the 24 small plazas and the glass crowns on three towers are made of breakable blocks. Heavy impacts push dust out along the street. Its initial speed depends on the falling section’s mass and speed.

![Looking down a wet avenue below an elevated crossing](shots/avenue.jpg)

With glow enabled, Storm reflects the sky and simplified shapes of towers and falling sections on wet asphalt. The reflection camera follows your view. The road uses the current tower heights and oriented boxes for sections of at least 350 voxels. The glass reflection probe refreshes every 0.55 simulation seconds in live play. Replay rebuilds both views from the selected frame.

- Press P or Escape to pause Storm or Rift, or use the pause button. You can resume, restart or return to the menu. Switching tabs pauses a run automatically.
- In Storm and Rift, toggle Orbit with C or the on-screen button, then select Aim to return. You can also right-drag to orbit, use WASD to move and Q/E to lower or raise your view. Shift-drag to pan and scroll to zoom. On touchscreens, pan and pinch with two fingers. Home or the house button resets the view without restarting.
- Toggle stress to inspect weakened supports. Impact speed, mass and material affect how sections break up. The street surface deforms and settled rubble can be hit again.
- Slow the simulation to half or one-fifth speed. Open replay, drag to orbit, scrub back and choose **Resume here** to try a different approach. The rolling buffer keeps up to 100 snapshots within a memory budget. Dust and sound are transient.
- Use **Record** to capture up to 30 seconds and save a clip in browsers supporting MediaRecorder. Recording stays on your device.

The solver approximates structural loads and limits active fragments for performance. Mass estimates are gameplay metrics. Dust uses layered particles and glass reflections use a simplified scene.

## Rift

[Play Rift](https://cosmonautjones.github.io/voxel-demolition/?build=85#rift) · [Watch a real run](shots/rift.mp4)

[Compare mirrored cuts side by side](shots/incline.mp4)

Drag across the towers to slice them. When the upper section lands against the cut, the remaining surface redirects its motion. Try opposing diagonal cuts from the same view and watch the base slide as the roof tips. A balanced horizontal cut can still drop straight down. A cut removes material without launching it sideways. Reversing the same stroke leaves the same initial motion in both Rift and Storm. You have three cuts and 12 simulation seconds from the first hit. Time slows while you aim, so try cutting a tumbling section at a new angle. Clear 80% of the solid blocks above four metres to win. Glass is excluded and airborne sections still count against your score until they drop. Personal bests stay in this browser.

![Three towers tilting after the first cut](shots/rift.jpg)

### Simulation notes

Edited moving bodies split along face-connected voxel boundaries. Each section inherits its own centre velocity and the original angular velocity. The engine uses game-tuned fracture thresholds and seam breakup for each material. It approximates very small pieces as particles and can defer splits when many bodies are active. These are gameplay approximations, not engineering measurements.

The browser regression in `tests/rift.cjs` takes a Playwright page with the web game loaded. It resets the scene, checks a severed spinning beam and material response, then exercises Rift and menu recovery.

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

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse or arrow keys | Look |
| Shift / Space | Run / jump |
| 1–9, 0, - | Weapon: hammer, rockets, airstrike, meteors, orbital beam, nuke, black hole, hand beams, shotgun, matter hose, machine gun |
| Wheel or deck | The five powers: lightning, rail lance, seismic charge, plasma charge, slicer |
| Left click | Fire the selected weapon (hold for rockets, the shotgun and the beam) |
| Right click | Heavy hammer smash; with the matter hose, change what it pours; with anything else, hold to aim |
| Mouse wheel | Next or previous weapon |
| Tab | Tap: hammer power (×0.5 to ×4). Hold, or hold the middle mouse button: the weapon wheel |
| E / Q | Plant a demolition charge where you are aiming / detonate them in order |
| T | AI demolition engineer: aim at a building and it plans and fires the cut |
| G | Wake the titan (again to dismiss it) |
| F | Board the jet, or eject from it |
| B | Build mode: paid defences on Last stand, Outbreak and Dead city; the open builder wherever no mission is running |
| Y | Squad: hold here, or come with me (Dead city) |
| X | Drop flares (strike mission) |
| Shift (in the jet) | Barrel roll: missiles already in the air go for where you were |
| H | Become the brute, or turn back |
| Z | Get into a tank, or out of it |
| C | Cinematic camera on or off |
| L | Time of day: afternoon, dusk, night |
| N | Torch (comes on by itself when you pick night) |
| P | View: through your own eyes, from overhead, or the director |
| V | Instant replay of the last five seconds |
| `[` `]` | Previous / next scene (the number keys pick a scene while the menu is up) |
| R | Rebuild the current scene |
| M | The Unbound deck: switch power, ride, game style, site, hour, gravity and speed while you play |
| ` | Show or hide frame rate and block counts |

In the jet: it flies toward wherever you look, W and S are the throttle, left click fires homing missiles, right click or Space drops a nuke at the red ring.

As the brute: you walk straight through buildings. Left click punches where the crosshair points (hold to keep punching), right click slams the ground, holding B fires a beam from each gauntlet, Space leaps about 16 m up and 40 m along, and right click in the air turns the leap into a dive that goes down through every floor it meets.

Open **Play** to choose Campaign, Skirmish, Activities, Free play or Unbound. Campaign has 12 jobs across four acts. **Equipment** groups the existing tools by role. Number keys retain their bindings. **Settings** includes controls, volume, music and shadow quality.

Sites: office block, tower, domino row, house, city (nine lots, 239,000 voxels), Metropolis (614,000 voxels, towers up to 57 m) and the enemy base, which is a mission.

The pill in the top-left corner shows the site and its structure load: how close the most stressed level of any building is to crushing. Past 100% it starts to fail. Weapons sit in an icon bar along the bottom, and the titan gets a health bar while it is awake.

If the page cannot capture the mouse (for example inside an embedded frame), it falls back to a free cursor plus the arrow keys.

### Controller

A gamepad with the standard layout works as soon as it is plugged in; nothing needs setting up.

| Input | Action |
| --- | --- |
| Left stick | Move. Pushed right over, you run |
| Right stick | Look |
| RT / LT | Fire / the second button (heavy smash, aim, bomb, slam or dive) |
| A | Jump (as the brute, leap; in the jet, bomb) |
| B | Brute hand beams; on a wave job or with no mission running, build mode |
| X / Y | Plant a charge / set the charges off |
| LB / RB | Last / next weapon. Hold RB for the weapon wheel and steer it with the right stick |
| D-pad | Up jet, down tank, left brute, right flares |
| Left stick click | Run; in the jet, roll |
| Right stick click | Torch |
| Back / View | Change the view |
| Start / Menu | Pause, and start again |

On the menu the d-pad walks the buttons and A presses the lit one. The settings sliders, the engineer, the titan and the squad order still need the keyboard or the mouse. A browser does not start sound from a controller alone, so click or press a key once.

### Touch screens

On a phone or tablet the page switches to touch controls (add `?touch` to the address to force them). Landscape works best.

- **Left thumb:** a move stick appears wherever it lands. A half push walks, a full push runs.
- **Right thumb:** drag to look.
- **Fire:** hold to shoot, and drag from the button to aim with the same thumb. Smash is the heavy hammer blow and Jump jumps.
- **Switching weapons:** the round button beside Fire shows the weapon in hand; tap it for the next one. The bottom row holds all ten as icons: tap one, or slide a finger along the row. The name shows for a moment when you switch.
- **Building (Last stand, Outbreak):** Build opens build mode. The round button and the bottom row now choose what to build. Tap the ground where you want it and it is built there, up to 26 m away; a drag still looks around. Place builds at the crosshair and Done leaves.
- **Top right:** Charge, Blow (appears once charges are set), Build (on a wave site), More and Menu. More opens the rest: Engineer, Titan, Jet, Brute, Tank, Replay, and the stress view where a job allows it; it shuts when you pick one, and whichever is switched on stays out so you can switch it off. A campaign job hides the ones it does not allow. Rebuilding the site and the cinematic camera switch are in the menu. Tap the site name for frame rate and block counts.
- **In the jet:** the left stick flies it, across to turn and up or down for the nose (the Invert Y setting flips that), at a steady cruising speed; the right thumb can still tilt the nose and aim, Fire launches missiles and Nuke drops one. On a strike the buttons are Bomb and Flare.
- **As the brute:** Fire becomes Punch, Smash becomes Slam (a dive when you are in the air), Jump is the leap and a Beam button appears: hold it to fire.
- **Hammer power:** tap the hammer again to step it through ×1, ×2, ×4 and ×0.5.

Touch support has been played on one recent iPhone, where the City scene ran at about 36 fps with the titan loose. Other devices are untested, and the larger scenes may be too heavy for a phone.

## The campaign

Twelve jobs in four acts, with a story. You are Reyes, half of a two-person demolition firm; Mara Voss runs the radio. The first three jobs are for the Meridian Group, the next four are for the army against it, and the last five deal with what Meridian kept under the city. Each job has a short briefing in the menu, lines from Voss, Colonel Hale or Sergeant Ruiz on the radio while you work (start, half time, each target, each wave, the titan arriving, being badly hurt, the result), and a line about what it leaves behind. The text lives in `js/story.js`.

Each job limits what you may use, some run against a clock, and finishing under the par time earns up to three stars. Progress is kept in the browser's local storage. A save from the eight-job campaign carries its stars over to the same jobs in the new order.

Act one, honest work
1. **First contract:** bring the tower down with the hammer and charges.
2. **Clean drop:** drop the middle tower of three and leave its neighbours standing.
3. **Rush job:** flatten the office block against the clock.

Act two, the Meridian contract
4. **Strike:** fly in and destroy the bunker, the radar and the fuel depot.
5. **Rampage:** you are the brute. Flatten the base before the clock runs out.
6. **Stronghold:** take the fortress apart from the air and on the ground.
7. **Last stand:** eight waves are coming for the headquarters. Build, fight, keep it standing.

Act three, what they kept below
8. **Titan:** kill the titan before half the city is gone.
9. **Quarantine:** eight waves of the dead at the sealed outpost.
10. **Skyline:** a second titan in the metropolis. Kill it from the jet inside four minutes.

Act four, the long night
11. **The long night:** ten waves in the dead city with a squad, described below. It is open from the start.
12. **Daybreak:** walk the brute into the fortress, break the three sirens and kill the titan that answers.

The four new jobs (3, 9, 10 and 12) and every radio line were checked by script only: each job starts, says its lines and can be won. Their clocks and par times have not been tuned by play.

## Skirmish

The Skirmish tab sets up a game of your own: pick the rules, a site they work on, and the options that go with them. The choice is remembered.

- **Survival:** waves of the dead on the city, the metropolis, the outbreak outpost, the dead city, the office block, the tower or the house. Dusk and mist come with it. Options: a squad of none, three or six, and a titan on the last wave.
- **Titan hunt:** kill a titan against a clock (5:30, 4:00 or 2:40 by difficulty) on the city, the metropolis, the domino row or the office block, with every weapon and machine.
- **Assault:** destroy every target on the enemy base or the stronghold, starting on foot, in the jet, as the brute or in a tank.
- **Hold the line:** the wave defence of Last stand, with an optional squad.
- **Wrecking race:** bring half, six tenths or seven tenths of a building down against a clock with the hammer, charges, rockets and guns.
- **All-out war:** two armies of twenty-four, sixty or a hundred and twenty start at opposite ends of a site and fight until one side has nobody left. At most thirty of a side are on the field at once: the rest are reserves, who come in at their own end as others fall, six seconds after a soldier goes down, the same for both sides. Everyone has the same health, you included: two rifle rounds to the body, three to an arm or a leg, or one to the head put any soldier down, a shotgun blast at close range kills, a blast does the same damage to all, and nobody mends. Both sides aim, fire and advance by the same rules. A round has to meet a soldier where he is drawn: legs, trunk or head, each a little fuller than the model, and a third of a metre lower for one who is kneeling. When you fall the view stays where you fell for a second, sinking to the ground, then turns to the nearest of your side still standing, closes in and goes to them: you carry on as that soldier, with the health they had, or as one of the reserves when nobody is standing, and you lose only when you fall with nobody left to become. Y tells your side to hold or advance. The last three of theirs are marked. Harder is more of them (0.75, 1 or 1.3 times your number), never tougher ones.

Difficulty (easy, normal, hard) scales the damage you take to 0.6, 1 or 1.6 times, the size of the zombie waves to 0.6, 1 or 1.5 times, and the clocks and shares above. Each combination of rules, site and difficulty keeps its own best: a score for the wave games, a time for the others. A skirmish is built by writing the chosen site, with the rules laid over it, into one hidden slot at the end of the site list, so the rest of the game runs it like any other site.

Checked by script only: each of the six starts, runs and ends with its result and best. All-out war was also run about a hundred and fifty times with the player standing still: none of the last seventy-eight stalled, sixty a side lasts about a minute and a half that way and a hundred and twenty about two and a half. Your side won seventeen of twenty-four of those at sixty a side, because with you standing at your own end the fight finishes there, where your reserves arrive at once. The version before reserves was played by a person for three battles of forty a side: won in 0:33 to 0:57, and never fell, which is why the reserves were added and the rifles made a little more accurate. The player then asked for truer hit boxes, hardcore health, a death camera and better gunfire and ricochet sounds. What followed is checked by script only: rounds fired by the real gun at a soldier standing and kneeling land where he is drawn and miss beside and above him; the head takes one round, the trunk two and a limb three; the death camera runs 2.3 seconds, picks a soldier it can see where there is one, climbs to look over a building where there is not, picks again if that soldier falls, and ends cleanly on a win or a wipe-out; two hundred and forty battles with the player standing still ended without a stall (24 a side about 40 s, 60 about 75 s, 120 about 150 s). The frame stayed at 60 a second in a visible window with 120 a side. Nobody has listened to the sound changes: a ricochet now sings on one round in five that meets steel or an edge and no more than every 0.7 s (it was every such round), steel hit by the machine gun gives its own ring, a rifle behind a wall loses less of its top and loudness than a voice does, a soldier firing within fifteen metres of you is always heard and one further off is heard for a whole burst or not at all, every round of a burst at one pitch, a body reaching the ground lands with a thud, and the more of a building that comes down the deeper it sounds. The scripted defender of Last stand, which aims loosely, was run with the same settings before and after the truer hit shapes: it lost all twelve runs before, reaching wave 6.3 on average, and all seventeen after, reaching wave 5.4, so the job is a little harder for loose aim and was not being won either way. The war's start places are now tested over the whole column above them and over the width you stand in: the coarser test let about one start in thirty put you in a room or astride a thin wall, from where the game lifts you to the roof. After the change, 84 starts over six sites and 84 whole battles had none. None of the numbers has been tuned by play, and a squad on Hold the line is not shot at by soldiers, so it is stronger there than it should be.

## Unbound

The Unbound tab is every other mode at once. It lists every site that can be played freely, from the house to the Metropolis, the challenge sites with their jobs taken off, and the battle sites. While you play, **M** (or the Deck button on a touch screen) opens the deck over the running game, which slows to a crawl behind it:

- **Powers:** all sixteen weapons. Picking one puts you back on foot with it in hand.
- **Play as:** on foot, the jet, the tank or the brute, plus the titan, the AI engineer, the builder, a rebuild and the replay.
- **Game style:** free destruction, or any of the six skirmish rule sets (Survival, Titan hunt, Assault, Hold the line, Wrecking race, All-out war), with a difficulty. A style is played on the site you are on when it can be, and otherwise moves to the first site it works on. Changing it rebuilds the site. In Unbound a rule set keeps its enemies and its clock but takes no weapon or machine away from you.
- **Site:** any free-play site or battle site, kept under the current game style when that style can be played there.
- **World:** afternoon, dusk or night; site, Earth, Mars or Moon gravity (on every site, not only the free ones); full, half, quarter or bullet-time speed; first person, overhead or director camera; cinematic camera, torch and stress view.

M or the Back button returns to the game with the mouse captured again. Escape closes the deck to the pause menu.

### The five powers

They sit on the weapon wheel as a third and fourth group, in the dock, and in the deck. Holding the right button to aim charges each one to full strength.

- **Lightning:** a forked bolt from the sky that blows out what it strikes, sets loose anything left hanging and knocks people down.
- **Rail lance:** a targeting beam, then a tungsten rod from orbit that bores straight down through every floor in its path and throws a ring of blast and dust where it meets the ground.
- **Seismic charge:** five ground pulses (six when aimed) that shake the footings out from under everything within about fourteen metres (nineteen when aimed), so whole blocks settle and fall.
- **Plasma charge:** a short fuse, then a sphere of about 5.3 metres (7 when aimed) that is simply gone.
- **Slicer:** a cutting plane through the aim point, square to your view, that cuts everything within sixteen metres of it. Everything above the cut is let go to slide and fall.

### Collapse realism

These changes apply to the whole engine, not only to Unbound:

- **Crumbling debris:** a falling or tumbling body loses its corners and edges as it goes, as grit and fragments with a trail of dust. Brick, glass and rubble go first, concrete more slowly, timber hardly at all, and steel keeps its shape. A core is always left for the landing to break.
- **Rolling dust:** a large body breaking on impact raises a heavy cloud that rolls out low along the ground, climbs slowly and hangs for ten to twenty seconds. Collapse dust has its own pool of particles, separate from ordinary smoke.
- **Structural collapse:** large bodies break into up to 28 pieces instead of 18, and the camera shakes with the energy of the collapse in every mode.
- **Chain reactions:** a heavy falling slab crushes a wider zone of whatever it lands on (up to 6.4 m instead of 4.6 m), so one building falling into another takes more of it down.

Checked by script and screenshots only, not yet by a person playing. In a scripted run of the deck, selecting a power, Titan hunt (all sixteen weapons allowed), the tank, the jet, the Sandbox site, Moon gravity, half speed, dusk and Escape behaved as described. The same tower toppling took 1.6 ms a tick against 1.4 ms before these changes, and the structure check found no errors. The feel of the powers and the amount of crumbling and dust have not been tuned by play.

## Activities

Choose from eleven activities, including five timed challenges, a persistent Sandbox and Moon Base.

**Cascade** gives you two minutes to bring down three towers. Each tower counts when 45% of its tracked cells are gone. The first starts a ten-second chain timer. Finish within both deadlines to record a time. Three stars take 35 seconds or less and two take 70 seconds or less. Choose Cascade in the footer for a quick start.

![A Cascade tower colliding with its neighbour at dusk](shots/cascade.jpg)

**Moon Base** has a breakable observatory, habitation pods, a relay mast and solar arrays. The gravity button cycles between the site default, Earth, Mars and Moon on unscored sites. Changes affect subsequent motion immediately and structural load on the next analysis. Campaign and scored scenarios use their own defaults.

| Activity | What it is |
| --- | --- |
| Span | A road bridge on six pairs of piers under a steel truss. Six charges, no hammer: drop three tenths of the deck |
| Undermine | An eight-storey tower with a water tank on its roof. Take a fifth of the tower away and keep the tank up there |
| Chain reaction | Twenty fuel tanks in steel jackets, the rows joined by fuel lines. One rocket: take out half the farm |
| Controlled drop | A high-rise with a house a few steps off each side. Bring it down and leave all four houses standing |
| Killing floor | Four waves of the dead, 60, 90, 120 and 150 strong, four gun posts of your own and 1,500 to spend on traps |
| Proving ground | A wall of each material, a cabin, a house, a tower, a glasshouse, fuel and cars. Every weapon, nothing to win |
| Volcano | A cone of rock with a lake of lava in its crater and a timber village at its foot. Break the rim |
| Matter lab | The sand silo, water tank and lava crucible from Free play |
| Sandbox | An empty lot and the builder. What you build is kept, a reset stands it back up, and Enter turns it into a fight |

A job can ration what you fire (`ammo` on the job): each charge planted and each rocket counts, a chip on the HUD shows
what is left, and the job fails twelve seconds after the last one is spent if the target still stands.

Two things the sites had to respect, both rules of the structural solver. A block can hang at most 22 blocks sideways
from something that goes straight down to the ground, so the bridge has a pier every 29 blocks; and a block is held from
below or from the side, never from above, so the truss struts rise from the foot of each post. Lava runs down a slope
and then lies one block deep on flat ground, which is why the village stands at the foot of the cone.

Checked by script only: every site stands still at the start, and each of the four jobs was won once (six charges on
three pairs of piers; twenty charges on the tower's wall panels; a blast on a middle tank; sixteen charges on the
high-rise's ground-floor columns). The times for three stars are guesses, and nobody has played these by hand.

## The Sandbox and the open builder

B opens the builder wherever no mission is running: the Free play sites that are not missions, the four toys, and
the Sandbox. Nothing costs anything. The bottom row offers eleven things (keys 1 to 9, 0 and -):

- **Concrete, brick, timber, glass, steel, fuel:** a cube of blocks against whatever face you are aiming at, up to
  34 m away. Tab, or picking the same thing again, changes the cube: 1, 2, 4 or 8 blocks across. Hold the button and
  move, and it paints. Blocks only ever go into empty space, and never round your own legs.
- **Sand, water, lava:** a cube of loose matter, put down awake, so it pours from where you left it.
- **Building:** a wall, cabin, house, four-storey tower, eight-storey tower, office block or thirteen-storey steel
  high-rise, the same ones the sites are made of. Tab steps through them. A building wants bare ground under all of
  it; the ghost turns red where it will not go.
- **Erase:** takes a cube of blocks away. What that leaves hanging falls, as anything else would.

Everything put down is real structure: the solver holds it up or lets it go, and every weapon and machine works on
it. On the **Sandbox** site what you build is kept, in the browser, as the list of things you put down (at most
24,000 of them). Building the site plays the list back, so R, or coming back another day, stands the whole thing up
again however badly it was wrecked. K twice (or the bin at the end of the row) empties the lot for good. On the
other sites the builder works the same but nothing is kept: a reset gives the site back as it was made.

**Undo (added 2026-12-11).** On the Sandbox, Backspace with the builder open, or the arrow before the bin, takes
back the last stroke: one click, or one held-down run of painting, whether it put blocks down or erased them. The
list is cut back to where it stood and the lot is built from it again, so anything wrecked stands again as well,
the same as R. You stay where you were, lifted onto whatever has come back round you, and the builder stays open on
the same thing. It reaches back up to 400 strokes of this visit to the page; a fresh load has nothing to take back.
Two things it does not bring back: defenders taken off with the eraser, and a lot emptied with K. Checked by
script: a click, an eleven-block painted run and a tower taken back one at a time gave the block counts of each
earlier step exactly (11,173, 732, 64, 0), with the tower blown apart first; standing in a wall that came back put
the player on the roof, in the clear; on a lot of 182,481 blocks it took about 100 ms. Not tried by hand or on a
touch screen.

**A link to your lot (added 2026-12-11).** On the Sandbox, O with the builder open, or the link button after the
bin, copies a web address that carries the whole lot: the list of what you put down, packed and written into the
part of the address after `#lot=`. Whoever opens it lands on the Sandbox with your lot built. Nothing is uploaded
and nothing is kept anywhere but in the address itself; the part after the # is not sent to the server. If the
browser opening it already holds a lot of its own, it asks before putting yours in its place. A small lot makes a
short address (36 things: 169 characters); the largest lot the Sandbox allows makes one of about 74,000 characters,
which some chat apps will cut short, and the game says so when the address passes 6,000. A link that has been cut
or mangled is refused with a message and changes nothing. Checked by script: the round trip gives back the same
list exactly at both sizes; six kinds of broken code and a 20 MB decompression bomb are refused; a list with
numbers out of range builds nothing and one made of the biggest cube 24,000 times over fills the lot to its limit
and stops, both without an error. Not tried by hand, between two real devices, or pasted through a chat app.

**A fight of your own.** On the Sandbox the row has a twelfth thing, **Defenders** (the = key; Tab steps through
them): six soldiers, a gun on a post of its own, a tank that patrols a square from where you put it, and three
allies who fight on your side. While you build they are only figures in a box, red for theirs and blue for yours.
Enter, or the bolt at the end of the row, starts the fight: the site is rebuilt from the list, the figures come
alive, you can be hurt, and every weapon and machine is yours. It is won when every soldier, gun and tank is down.
R, or Start on the result, goes back to building with everything standing again. The eraser over a figure takes
those defenders off the list. Enter does nothing until at least one enemy has been put down.

Because the list holds what was put down and not what is standing, blocks you laid on top of rubble are laid in the
same places when it plays back, and fall if nothing is under them there.

Checked by script only, 2026-12-11: each of the seven buildings comes out the size its ghost shows and stands
still; single blocks, a 4-block cube, painting with the button held, the eraser, water and a cabin were put down
through the same calls the mouse makes; a blast and a reset brought back exactly what the list held; K twice left
an empty lot and an empty list; the paid builder on Last stand still offers its five things, and a campaign job
does not open the builder. One screenshot was looked at. Nobody has built anything by hand, and the touch and
controller paths were not tried. The fight was run by script the same day: two squads, a gun, a tank and three
allies put down through the mouse's calls came alive on Enter (12 soldiers, 1 gun, 1 tank counted); with the
allies there the twelve soldiers were dead inside ten seconds without the player firing; without them the player
standing still was down to 58 health after twelve seconds; killing the rest by script gave the win and its
result line, and Start and R both went back to building. How hard or how fair such a fight is has not been judged
by anyone.

## Friendly fire

Nobody is safe from anybody (added 2026-12-11, asked for by the player).

- **Your guns:** a machine gun round or a shotgun pellet stops in one of your own side if he is in the way. Three
  rounds, or one close blast, put him down. In a squad job he can be helped back up; in a war he is dead.
- **Everyone else's:** a soldier's or a gun post's round is a straight line to its mark, and one of the shooter's own
  side standing in that line (you, for your squad and your gun posts) is as likely to stop it as anyone at that range
  would be: 16% within 10 m, 7% to 22 m, 3.5% beyond, or the shot's own chance if that is higher. Theirs shoot each
  other the same way, and those deaths are not scored as yours. The dead do not shoot, so this does not apply to them.
- **Blasts:** already hurt you and your own. They now do so on a site with no enemy left on it as well.

Checked by script only: three machine gun rounds took 100 from an ally 1.1 m off in a war and from one 1.8 m off in a
squad job (he went down, not dead); one shotgun blast at 2.4 m took 100; a blast 1.5 m from your own feet took 20 from
you. In a war of thirty a side left to run for forty seconds, 34 rounds stopped in the shooter's own side and 21 of
your 29 were still standing. Nobody has played it, so whether the odds feel right is not known.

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

The last site in Free play. A farmhouse stands in a fenced yard out in the desert at dusk, with a timber barn, low walls, a few wrecks and two stacks of fuel. Dead trees stand round it, there is a small graveyard inside an iron rail to the west, and a lamp stands inside each gate and by the door: each throws a pool of light on the ground at dusk and at night for as long as its glass survives. A thin mist lies over the ground: it is fog that thickens toward the ground, worked out per pixel in every material, so feet fade into it and heads stand clear. Eight waves of the dead come in along the edges of the map, twelve in the first and ninety-six in the last. There is nothing to defend but yourself.

- **How they move:** each walks at you by the path map. Where there is no way through, or the way round is long, it comes straight on and claws at whatever is in front: planks go in a blow or two, concrete in a few seconds with several of them at it. They push each other apart, so a crowd spreads along a wall. From the third wave about one in eight runs.
- **No two alike:** each has its own shirt, trousers, skin and build, drawn from eight shirts, four trousers, four skins and a height between nine tenths and eleven tenths of a soldier's.
- **Wounds stay on the one that took them.** A shot in a leg takes the leg off and it drags itself after you at about two thirds of the pace, low enough that a shot at chest height passes over it. A shot in an arm takes the arm; with one arm it claws less hard, and with none it can only butt at a wall and bite. A shot through the body leaves a hole, chest or gut by where it landed, and the third one puts it down. The shotgun counts double.
- **What finishes one:** the head, a blast close by or level with it, falling masonry, or about three seconds of fire. The edge of a blast takes one leg or both from those still standing and finishes those already on the ground. What falls keeps the wounds it had.
- **Traps:** B (or the Build button) opens build mode, with the same cash rules as Last stand: 200 to start, 5 a kill and a bonus for each wave. The gun post, wall and mine are as before. A **fuel drum** (25) goes up when it is shot, or when something claws at it. A **fire pit** (45) is a tray of lava 2.6 m across: whatever walks through it burns, runs on alight for three seconds and drops, and it sets light to timber beside it. Both can also be built in Last stand.
- **Losing:** each one within arm's reach takes 7 from your hull about once a second, and however many have hold of you no more than three bites land in a second. Surrounded and standing still you last about five seconds. The hull comes back when nothing has touched you for four seconds.
- **At a wall (changed 2026-12-11):** a zombie is stopped by a wall at one point, its hips, and its arms are held most of a metre out in front, so at a wall its arms were drawn through to the far side, and for one dragging itself its head as well; one that died there lay through the wall. Now it rears back from whatever is in front of it, as far as it has to, with its arms raised up the face of the wall (one on its feet ends with them straight up, as if pounding on it), and takes shorter steps there. A body first comes off what it was up against, then goes down in the nearest of 32 directions that has room for its length and its width, at two heights, so that a wall clawed out at the foot still counts; one on its feet that has to turn aside twists on to its back or its face as it falls. How they move, where a shot lands on them and how fast they break in are unchanged. Measured from what is actually drawn, on twelve of them sent at a walled box, counting parts in the open on the far side of wall that was still standing. Before: of those on the ground 26 of 260 heads and 117 of 511 arms; of those on their feet 561 of 1,049 arms and 84 of 529 heads; of the bodies of those on their feet, every part of every one that died at the wall (207 of 207). After, over four runs: none of 2,413 arms, 1,208 heads, 2,412 legs of those on their feet, none of 1,599 arms or 840 heads of those on the ground, and none of 1,341 parts of bodies. The first version of this (`?v=63`) fixed only those on the ground and its check for room started half a metre out, which stepped over a wall the body was touching; its figure for bodies came from a run in which they had not reached the wall, and was wrong. Seen in three screenshots, not in play.

The site sets the hour to dusk when you arrive and gives your own setting back when you leave; L still changes it.

Checked by script only: wave sizes, prices and damage have not been tuned by play.

## Dead city (the long night)

The largest site: a district 128 m across at dusk, the same size as the stronghold and about 563,000 blocks. Your camp is at the south edge, behind low walls with two gun posts, a watch tower, a shack and a fire. North of it are seventeen blocks of towers, offices, houses, a park and a car park, with wrecks and barricades in the streets and a square with a monument. At the far end stands the quarantine fortress: a wall 64 m by 42 m with a gate in its south side, six gun towers that fire at anything that moves within 34 m (a zombie if one is nearer, otherwise you; they cannot reach the camp), a citadel, hangars, barracks, a fuel store and three sirens on steel masts.

- **The goal:** outlive ten waves, 16 in the first and 110 in the last. On this site the dead come in round you, 30 to 46 m off and out of your sight where that can be had, wherever you are standing. The last wave brings the titan, which hunts you and nothing else, and whose blows take 24 from your hull.
- **The sirens:** each one you bring half down takes a fifth off every wave after it and pays 150. With all three down, whatever waves were left are called off but the last. So the night can be won from the camp, or cut short by taking the fortress.
- **The fortress is not empty.** Thirty of the dead stand inside it and fourteen more in the street outside. They stay where they are until you come within 17 m or something hurts them, and they are no part of any wave.
- **The squad:** three people start beside you and three more wait about the city, each under a marker; walk up to one and they join. Each keeps a place behind you, fires short bursts at the nearest of the dead it can see inside 26 m, and backs away from one in arm's reach. Their rounds wound the way yours do. The dead go for one of yours when it is nearer than you are. One who has taken 100 goes down and stays down until you stand over them for about two seconds or the wave is cleared; a blast puts them down too, and none of them dies. Y (or the Squad button) tells them all to hold where they are, and again to come with you.
- **Build mode and cash** are as on Outbreak. The best score on each wave site is kept and shown in the site list.

Checked by script only: a full night has been driven through its rules (waves, the squad going down and getting up, a survivor joining, the hold order, all three sirens, the titan, winning and losing), but wave sizes, the squad's aim and the prices have not been tuned by play, and the site has not been tried on a phone.

Two holes the test player found on 2026-12-11, both closed. One of the dead that had been standing in the fortress and was woken by a stray hit could be shut in behind another still standing, so it never came and the last wave never ended (one night of five ran to the test's time limit); one that has woken is no longer pushed back by those that have not. And you may walk 14 m off the edge of any site, where the dead could not follow: standing still there on Outbreak nothing touched you in 90 seconds, against being overrun in 29 on the site. They now leave their path map where it ends and come straight at you (overrun in 39 to 56 seconds from three places off the site). After both, the test player won the long night four times of four in about 630 seconds, and Quarantine four of six in about 390; on the build before, its one Quarantine win in three took 680 seconds, 64% of them spent off the site.

## The brute

The brute is the player as a giant, seen over the shoulder. It does not collide with the world: whatever its silhouette overlaps is knocked out, from foot level up, so it wades through walls and leaves a brute-shaped tunnel. It stands on whatever is still under its feet, so it can leap onto a roof and stay there, and a landing faster than 16 m/s goes through what it lands on. The titan fights it the way it fights a player on foot, and its punches take blocks off the titan: about ten on one leg bring it down.

## The AI parts

There is no network model and no API key. Both run in the page, against the same physics the player uses.

- **Demolition engineer:** finds the building's piers, then searches wedge cuts along sixteen fall lines and several depths. Each candidate is scored with the solver's own bearing-stress model, and a cut that lands the building on a neighbour is preferred. It plants the charges, fires them in sequence, waits for the debris to settle, and cuts again if the building is still standing. Squat buildings that will not tip get an implosion plan instead.
- **Titan:** a 23 m golem that scores every structure on height and distance, walks to the best one and wades through it. Explosives knock blocks and limbs off it. Hurt it enough and it hunts the player: a ground slam on foot, an eye beam against the jet.
- **Director:** when something big starts to fall, it picks a camera position with a clear line of sight, cuts to it and slows time.

## How it works

- **World:** a 64 × 64 × 60 m grid of 20 cm voxels, drawn with instanced meshes; a site can ask for a 128 × 128 × 60 m grid instead, and the solver's tiles, the path map, the shadows and the skyline all follow the size. The larger arrays are only allocated the first time such a site is opened, and a site is emptied by walking its blocks, not by sweeping the grid, so untouched memory stays untouched. Buildings are generated in code: concrete frame and slabs, brick infill, glass, timber partitions. A static skyline surrounds the grid.
- **Surface detail:** no textures. The voxel shader works out what a surface looks like from where the fragment lies on its cube and from what the cube is made of, which each instance carries as one byte. Brick has four staggered courses a cube with mortar between them, concrete weathers in streaks and has pits, timber has grain and butt joints, steel has plate seams, a rivet at each corner and a smoother finish that catches the sun, sand and lava lose the outline of the cube, and lava crawls and gives off its own light, so it glows at night. The detail is laid out in the body's own space, so it stays put on a piece that is falling, and it fades out by the screen-space derivative before it could shimmer. Measured at 1920 by 1080 on the machine below, the main pass takes the same time with it as without (1.2 to 2.9 ms a frame over four views, 614,000 voxels in the largest). An explosion also leaves soot on what stays standing just outside its reach, darker toward the blast and patchy, on blocks with a face open to the air (0.08 ms for an ordinary blast in the open, 4 ms for the largest inside a building).
- **Time of day:** afternoon, dusk and night are presets that drive the sun or moon, the sky light, the haze, the exposure, the sky's colours, the stars and how brightly windows are lit. The switch is in the menu.
- **Lighting:** ambient occlusion is baked per voxel when a site is built, from how many of its 18 face and edge neighbours are filled, so corners, window reveals and wall bases read darker. The sky is a shader: a gradient, a sun with a halo, and one layer of noise cloud. Glass reflects a small cube map of that sky. An optional glow pass (the Glow switch in the menu) blooms fire, beams, lit windows and the sun, and ends with a light film grade; it loads on demand, is on by default on desktop and off on touch, and switches itself off if the frame rate falls below 30. With glow on there is also a contact shade worked out on screen every frame (three.js's GTAO pass, 16 samples, reach 1.6 m), which the baked one cannot give: rubble sits on the ground, a breach has depth, and a room seen through a hole is darker in its corners and under its ceiling. It reads depth and facing from a second plain drawing of the solid things only, so smoke, glass, mist and water cast none. It cost about 2 ms a frame at 1298 by 817 on the desktop it was measured on (2.7 to 4.7 ms in Metropolis, 3.5 to 5.4 in Dead city) and the frame rates there did not move (57.0 standing, 55.4 through a nuke, 56.8 on the long night). It goes off with glow, so a phone does not pay for it unless glow is switched on.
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
- **Views:** P (View under More on a phone) steps from your own eyes to an overhead view and then to a director. Overhead looks straight down from 17 m with the way you face up the screen. The director cuts between five angles every few seconds while you go on playing: a slow circle round you, over your shoulder, overhead, low from in front, and high and wide from one spot. In both, a figure stands where you are and a line runs to where the gun points; looking down brings that point nearer. The camera comes in close when a roof or a wall stands between it and you. Controls and aiming are unchanged, because the game still works through your own eyes and only the picture is taken from elsewhere.
- **Aiming and what you hold:** every weapon but the hammer and the hose is aimed with the right mouse button (the Aim button on a phone): the view narrows by an amount of its own for each, what you hold comes up toward the eye, and the look slows. The shotgun's spread tightens by a third. The weapons that call something down each have their own thing to hold: a radio with a laser clamped to its side for the airstrike and the nuke (the nuke's has a guarded red switch), a slate with a dish for the orbital beam, and a turning violet shard for the meteors. Each draws a thin beam of its own colour to where it will land, a point of light on the spot, and a ring as wide as what will arrive; the black hole draws the same.
- **Gun feel:** the shotgun and the machine gun throw the view up and a little aside, and it comes back down once the firing stops; pulling down against the climb is not given back twice. A small white cross shows for every round that finds someone, and a kill turns it red. A weapon comes up from below as it is drawn and trails slightly behind a turning view. A round into the ground kicks up dust with a dull thud, and a round into a wall is heard as what it struck: concrete, timber and glass give their own sounds and steel rings. On a phone the second button reads Aim with the machine gun and brings it up to the eye.
- **Levels:** every recording has one gain in `GAIN` (`js/audio.js`), measured the way an ear weighs loudness (K-weighting, ITU-R BS.1770): single sounds are matched at their loudest eighth of a second, beds and music over their whole length, and a clip is held back where the gain would push it past full scale. The effect is that voices, sirens and whistles no longer sit above the gunshots.
- **Weapon wheel:** hold Tab or the middle mouse button (on a phone, keep a finger on the swap button) and a ring of weapons opens while the game slows to a twelfth of its speed. Move the mouse, or drag the finger, toward a weapon and let go to take it. Airstrike, meteors and the orbital beam share one place on the ring, the nuke and the black hole another: push on out through either and its weapons fan out to choose from. Weapons a job does not allow are dimmed, and one that is still reloading shows its seconds. In build mode the ring holds the things you can build, with their prices.
- **Machine gun:** the eleventh weapon (the minus key, the wheel, or the swap button). Held down it fires twelve rounds a second, each its own ray with a little scatter that grows as the gun climbs. A round wounds whoever it meets where it lands, chips masonry, breaks glass and timber, and wears a truck down in about seventeen hits; it does nothing to a tank. It is allowed on the Strike, Stronghold and Last stand jobs. Its rate holds whatever the frame rate does, and its sound is scheduled on the audio clock, on a beat counted from the first round of the burst, so the rounds fall evenly and never fall behind the gun. Holding the right mouse button brings it up to the eye: the view narrows, the scatter and the climb drop, and the look slows. The barrel glows after a long burst and smokes when the firing stops, and the ring in the middle of the screen opens as the scatter grows.
- **Tracers, flash and cases:** every bullet, yours, the soldiers' and the gun posts', draws a bright streak from the muzzle to where it lands, drawn thicker the further away it is. Your guns flash at the muzzle and light the ground for an instant, throw a spent case, and raise dust where a round hits a wall.
- **Blood stays:** a wound leaves dark squares on open ground under it and down range, and reddens the blocks of the floor it stood on and of the first wall behind it within about three metres. The ground keeps the last thousand squares. Some of what reaches a wall runs a block or two down it. What goes down bleeds out where it lies: the patch under it spreads for about two seconds, on open ground as squares and on a floor as reddened blocks (the burnt do not bleed). One that drags itself leaves a broken trail behind it. No two squares are quite the same red.
- **Torch:** N (or Torch under More on a phone) switches on a hand torch that points where you look, on foot. Choosing night switches it on.
- **Music:** four scores, generated with ElevenLabs Music from one line each: one for the menu, a calm one for Free play, a driving one for jobs and Last stand, and a slow dark one for Outbreak. Only one is held at a time: it is fetched when it is first wanted and let go when another takes over. Each plays in passes that begin under the last three seconds of the pass before, so there is no seam. Music bypasses the limiter, so explosions do not pump it. The Music switch in the menu turns it off, and the choice is kept.
- **Where you hear from:** every placed sound is heard from the camera, or from half way out to it in the overhead and director views. Something solid between you and a sound halves it and dulls it. A blast more than 60 m off arrives late, at the speed of sound. Under a roof (more so with walls close by) every recorded sound gets a short room behind it and the wind drops; on open ground it gets a slap that comes back instead.
- **Distance:** a zombie's voice falls away with the square of its distance and loses its top end as it goes; one of the nearer ones speaks every two to five seconds, quietly, and two at most sound at once. They make no other sound but a bite and the hits they take. Every other placed sound is muffled a little more the further off it is.
- **Enemy fire, gun posts and the jet's rockets (changed 2026-12-11, after the player called them silly):** soldiers
  of both sides and gun posts used the `rifle` recording. Measured, it is a thin note: a quarter of its energy sits in
  one band near 600 Hz from start to finish, 3.6% of it is below 200 Hz, and each soldier played it at his own stepped
  pitch, so a firefight was a run of notes. Soldiers now fire the machine gun's first recording (`mg`: 30% below
  200 Hz, no steady note) close to its own pitch (4% under to 8% over), and gun posts the second (`mg2`) a tenth lower. The jet's rocket
  recording rings on the same 600 Hz note in its tail, and five launches a second, each at a random pitch, stacked
  those tails; each launch now plays its first 0.32 s only, at one of two fixed pitches. `rifle.mp3` is no longer
  loaded. Checked by measurement and by the clips starting without error; the result has not been listened to.
- **Dust up close (changed 2026-12-11):** a blast's dust is 36 soft discs that grow to several metres across. Seen
  from a few metres they covered the whole view and laid one flat grey over everything for a second or two. A disc of
  dust or smoke now thins out as its width passes 0.6 of its distance from the eye and is gone at 1.3, so a cloud
  across the street looks as it did and one you are standing in no longer greys the screen. Flame is left alone.
- **Sound:** fifty-six recordings (seventy-nine with the overhaul below) in `snd/`, generated with ElevenLabs sound effects from one-line prompts. Forty-seven are single sounds. Thirty-seven of those are the everyday ones and load when the audio starts: explosions, the nuke, shotgun, machine gun, rocket, rifle, a bullet striking, hammer on concrete, steel and timber, glass, rubble, a collapse, a steel creak, three zombie voices, a bite, flesh, footsteps, a landing, the siren that starts a wave, a trap set down, and eight for a falling piece coming down (added 2026-12-11): two takes each of a slab slamming down, a block landing and a clatter of fragments, played turn about and chosen by how heavy the blow is, a steel girder ringing, and a crunch for two big pieces meeting in the air. The bigger the piece the lower the clip is played, and no more than one starts every 150 ms. Before these a landing was a synthesised thud and the one hammer-on-concrete clip every time; the thud is still under them. Nobody has listened to them: each was decoded and has its blow at the front and a decay after, and each is set to the level of the other single sounds by its measured loudness. Seventeen more belong to rare, big moments and are fetched the first time each happens: a jet passing and its bombs, meteors, the orbital beam charging, the black hole opening, a charge clamped on, the tank's gun, a fuel drum, the brute's fist, the Titan's roar, a missile, a flare, the nuke's siren, your own death, and a sting for a wave won and a job won or lost. Seven are loops: wind, fire, the jet, the beams, a drone during waves, the hose and the tank. `js/audio.js` skips the silence in front of each single sound and brings them all to one level. Everything else is Web Audio synthesis, and so is any clip that has not arrived.
- **Sound overhaul (added 2026-12-18):** twenty-three more recordings replace the beeps and buzzes that were still synthesised. The interface has a hover tick, a menu opening, a switch click, a denied buzz, a confirm chime, a squad radio click, an alert sting, a countdown beep, a missile lock warning and a weapon swap. A chain-reaction ping climbs in pitch with each target. The powers have their own sounds: a thunderclap for lightning, a rod screaming down from orbit, a seismic rumble, a plasma detonation and an energy blade. The Titan has a stomp and a beam charge. The jet has a bomb release, the brute has a dive whoosh, the shotgun has a real pump, and the black hole has a launch and a collapse. Four takes were made of each and one was picked by measurement: an early start, no gaps, the right length and stereo that survives panning. Each was trimmed, faded and levelled by the same loudness measure as the rest. Nobody has listened to them yet. Interface cues play dry, without the room or the echo, at a steady pitch. Each call still falls back to synthesis until its clip has arrived. That synthesis was rebuilt: square and saw tones are now two slightly detuned voices through a closing lowpass with a soft start, and the noise bursts have a falling sine underneath for weight.
- **Loose matter:** `js/matter.js` steps sand, water and lava as a cellular automaton, forty times a second, over only the cells that are awake. A grain is awake while it moves; it sleeps when it cannot and wakes when a cell beside or below it opens, so a settled heap costs nothing. A grain that moves keeps its instance and only its position changes. The solver treats loose matter as it treats rubble: it props up what sits on it and carries nothing sideways. Eleven thousand grains poured at once on the City cost 1.3 ms a frame on average while about nine thousand were moving.
- **Hand beams:** two beams, one from each hand, meet where the crosshair lands and drill along the line of sight. The brute has its own, wider pair; while it fires, the camera slides out to the side so the beams are not seen end-on.
- **Nuke:** an 11 m core is removed outright, then a shock front sweeps outward through the voxels in order of distance, stripping weak materials first. The frames it leaves behind are then brought down by the solver.
- **Cars:** steel shell, glass cabin, and a fuel tank under the boot. A ruptured tank (charge, hammer, blast or falling debris) explodes a moment later and throws the wreck.

## Performance

Measured in Chrome on an RTX 3090 at 1289 × 809: Metropolis holds 60 fps standing still, 59 during a titan rampage, 57 for the first seconds of a nuke, 58 in the jet, 59 with the brute running through it and 59 with a black hole open. The glow pass made no measurable difference to those numbers on that machine; it has not been measured on a phone. The city holds 60 throughout. Memory actually touched by the page, read ten seconds after a scene loads: 117 MB for the Tower, 172 MB for the City and 244 MB for Metropolis. It has not been measured on weaker hardware; the page lowers its render resolution on its own if the frame rate drops below 26.

The stronghold has not been run in a visible window yet. Drawing one frame of it with its shadow pass took 5.9 ms in a background pane on the same machine, against 8.3 ms for Metropolis, and its 140 soldiers cost about half a millisecond a frame.

Last stand was balanced by script before building was added, and not since: a scripted defender that kills four soldiers every five seconds and hits a tank every two wins all eight waves in about four and a half minutes with a fifth of the tower gone, one less than half as quick is overrun in the seventh wave, and with nobody defending the tower falls in the fourth. Nobody has played it by hand yet.

### The structural solver, measured

Timing each part of a simulation step showed the structural solver to be two thirds of the cost of a big collapse and
nearly all of it when lava or sand was moving. Three changes, none of which alters what falls: the same scripted
blasts through the old and the new solver leave the same grid, the same support values and the same stress values at
21 checkpoints on four sites.

- The look at a structure's sections works in buffers made once, clears old stress shading in one pass over the
  instances, and works out each bearing voxel's column once a section and not twelve times.
- Structures are found by reading the changed footprint's own cells, which lie in a row in memory, and not by going
  through every voxel on the site.
- Loose matter joins the structure it lies on, so its weight counts, but no longer joins two structures into one. And
  when the only change is a grain moving out from under something, what it held up is still let go at once, but the
  look at the sections waits a second and a half.

Same scripted runs before and after, in a background pane on the machine above, times in milliseconds:

| Run | One solver pass | Slowest 5% of steps | Slowest 1% |
| --- | --- | --- | --- |
| Metropolis, a nuke, 12 s | 16.0 to 11.4 | 21.4 to 19.3 | 32.6 to 26.8 |
| Stronghold, eight blasts, 10 s | 20.7 to 13.4 | 21.4 to 14.9 | 26.3 to 17.9 |
| Volcano, the lake draining, 25 s | 48.3 to 11.4 | 48.1 to 5.8 | 53.8 to 44.1 |
| Controlled drop, 8 s | 1.8 to 1.9 | 3.8 to 5.1 | 10.9 to 9.8 |

The average step in the nuke run did not get shorter (7.0 against 7.3): the solver paces itself by its own cost, so a
cheaper pass means the next one comes sooner and the collapse settles earlier. What dropped is the size of the worst
frames. The volcano's average step went from 5.4 to 2.2. Small collapses were already cheap and are unchanged within
the noise of the runs.

In a visible window (1298 by 817, the display refreshes 57 times a second, glow on) the same build drew 56.6 frames a
second standing in Metropolis with 614,000 voxels, 55.6 through a nuke there (slowest 5% of frames 37 ms, slowest 1%
43 ms, worst 50 ms), and 54.9 on the Volcano with the lake draining and the village burning (slowest 5% 25 ms, slowest
1% 63 ms, worst 70 ms). The long frames on the Volcano are single solver passes over the whole cone. No phone has been
measured.

Those long frames were then cut down. A structural change is now looked at on its own footprint, without the
loose matter that moved in the same tile; the put-off looks of every tile fall due together in one pass, so a
structure that spans several tiles is looked at once; and a put-off look that proved dear waits longer before the
next (up to six seconds). In the scripted Volcano run, with the lava flowing after the blasts, the slowest 1% of steps
went from about 40 ms to 7 ms; a blast on the cone itself is still one 45 ms pass. The same 21 checkpoints still
match the old solver. Measured again in the visible window with this change in: the Volcano with the lava flowing
drew 56.0 frames a second with the slowest 1% of frames at 26 ms (it was 63), and 10 frames of 1,121 took longer than
33 ms; the blasts on the cone before that still gave single frames of 67 to 72 ms. Metropolis was unchanged (56.8
standing, 55.6 through a nuke), and the long night with 44 soldiers and dead on the map drew 56.5 with no frame over
23 ms.

**A slow processor.** The same window with the processor slowed four times (Chrome's throttle) and a phone's screen
shape (844 by 390, touch). This slows the script only: the graphics chip was still the desktop's, so it says nothing
about a phone's drawing speed, and no real phone has been measured. Standing in Metropolis and the long night held 57
frames a second. A nuke in Metropolis did not: 14.8, 21.5 and 11.3 frames a second over its first three four-second
stretches, because a slow frame made the falling pieces take up to four steps to catch up, which made the next frame
slower still. Three changes followed. A frame on screen stops catching up once the pieces' steps have taken 8 ms, so a
big collapse runs slow for a moment in place of stuttering. Shadows are redrawn every other frame while the rate is
under 40. And glow and sharpness are only given up when the script took under six tenths of the time, since lowering
them buys nothing when the simulation is what is slow (before, the picture was dropped to 1.28 times and glow turned
off for no gain). The same nuke then drew 19.6, 29.4 and 20.4, with glow on and the picture at full sharpness; the
collapse takes longer to finish. On the unslowed machine nothing changed (55.8 through the nuke), and scripted steps
never use the limit, so the 21 checkpoints still match.

**Where a big collapse spends its time (2026-12-11).** A nuke in Metropolis, scripted, 12 seconds, in a background pane on the
machine above: about 350 solver passes taking 3.0 seconds in all, of which the look at the sections is 1.5, the support
flood 0.8, letting go of what lost its support 0.45 and finding it 0.3. Letting go costs a third to a half of a
microsecond a voxel, for about half a million voxels. Once warm the worst step is 31 to 44 ms. One change was tried and
not kept: a pass on screen letting go for at most 6 ms and leaving the rest for the next. Over four pairs of runs the
worst step was 39.6 ms without it and 36.6 with it, the frames over 33 ms five against six, and pieces hung in the air
for up to 34 steps. On a freshly loaded page the first nuke had one pass of 70 to 176 ms in seven of fourteen
tries. Timers caught it: the loop that gathers one falling piece, written out inside the solver, ran unoptimised the
first time anything big came down (151 ms for one piece of 27,000 voxels, against 3 ms once warm). It is now a small
function of its own working in a buffer made once, visiting voxels in the same order: eight fresh loads out of eight
then had a worst step of 30 to 34 ms, and the same seeded blasts through the old and the new code leave the same grid,
support values, voxel counts and falling bodies at 16 checkpoints on four sites. That is script time in a
background pane. In a visible window (1305 by 825, glow on, a fresh page each time) it made no difference that could
be told from run to run: the first nuke drew 57.1 to 58.8 frames a second on the old code over four loads, with 5 to
11 frames over 33 ms and a worst of 67 ms each time; on the new, over eight loads, 58.1 to 59.3 with 2 to 6 such
frames and a worst of 50 to 83 ms, but for one load of 52.6 with 24 and a worst of 100. With timers in the frame, the
long ones all fall in the first second and are solver passes: the frame of the blast itself is a 26 to 31 ms pass and
10 to 14 ms of drawing, and the others are passes of 16 to 37 ms. Making those shorter means spreading one pass over
several frames, which was not done then (the look now has a frame of its own: see below). An all-out war with
120 a side costs 0.07 ms a step (worst 4.4 ms, when the paths are first worked out), the same as before the truer hit
shapes.

**Four more changes, from timing the solver's own parts on the two biggest sites.** A solve has four parts: the
support pass over the changed tile, the look at the stress in the structures it touched, the search for what is no
longer held, and letting that go. On Metropolis (537,000 voxels) the search was a third of all solver time, the look
another third, and every step over a frame's budget was a solve.

- **The search reads only what lies over the changed tile.** It used to read every voxel on the site after every
  solve. Each 1,024 voxels now keep the footprint they lie within, and a group outside the re-solved footprint is
  skipped. The whole site is still read when a look has let part of a structure go, and every sixteenth solve.
- **The look waits for the next frame.** Support pass and look together were 14 to 20 ms for a 100,000-voxel tower.
  The support pass runs on one frame, with whatever it lets go, and the look on the next.
- **A delayed look stops at 120,000 voxels.** Looks put off after loose matter moves used to fall due together, a
  district's worth in one frame (44 and 51 ms in two runs). The rest now wait for the following frames.
- **A fresh site is looked at three more times while it loads.** The first look after a page loads ran in code the
  browser had not yet made fast: 29 ms for the part that takes 2.5 ms a few looks later, and it landed on the first
  blast. The three looks take about 200 ms on the biggest site, once a page.

Ten 3.5 m blasts over ten seconds on Metropolis, four runs on the old code and four on the new, script time in a
background pane: steps over 12 ms went from 27 to 68 a run (44 on average) to 13 to 25 (18), steps over 16.7 ms from
12 to 34 (19) to 3 to 15 (9). In the two runs of each that timed the parts, solver time went from 1,708 and 1,883 ms
to 1,137 and 1,418, and the step of the first blast from 38 and 63 ms to 21 and 19. On the Stronghold the one run with all four had no step over 16.7 ms (three or four
before) and 832 ms of solver time against 1,085 to 1,616. The worst step is hardly better, 42 to 49 ms against 47 to
63: it is the frame a whole building of 60,000 to 80,000 voxels is let go as one body, which these do not touch, and
a look at a 100,000-voxel tower is still 8 to 15 ms.

These change when a look happens, by a frame or two, so the grids are not the same voxel for voxel as the three above
were. What was compared is where things end up: on Metropolis the voxels standing once everything has landed were
530,930 to 550,993 over three old runs and 532,912 to 571,066 over five new ones; thirteen smaller sites and
activities ended close (11,264 old and 10,477 new on the Office block, 204,659 and 204,537 on the Volcano), though how
far two runs of the same code differ there was not measured; and on every one of them no voxel was left hanging
without support. None of this was measured in a visible window, and nobody has played it.

One more, for that frame: the table that finds a block's drawn instance now keeps each key and its value side by side
in one array, where two arrays made every lookup two fetches from memory. Removing 62,000 blocks took 17 to 20 ms
before and 12 to 13 after (three runs each; the first run on the new code took 19). The frame as a whole was not
measurably shorter in the two runs timed (44 and 55 ms), so the hitch when a tower lets go is still there.

**The frame a tower lets go, split in three.** Timed part by part, that frame was the search and the look (about
17 ms), 16,000 panes of glass breaking at once (8 to 10 ms) and 62,000 blocks coming out of the grid (14 to 20 ms). A
piece of 8,000 blocks or more now leaves the grid on the frame after the one that found it, and no more than 5,000
panes break in one frame: the rest follow, a frame at a time, heard when the first ones go. Nothing else is solved
until what is owed has been let go. On Metropolis, three runs of the same ten blasts: worst step 39, 22 and 29 ms,
against 42 to 55 before; the two frames of a tower letting go were 19 to 30 ms and 11 to 26 ms. No voxel was left
hanging after any run, on that site or on the five others and two activities where it was counted. What is left over
25 ms is a single look that takes in two or three towers at once (23 to 38 ms, four frames in 1,800); splitting one
was not tried, because a structure that changed between its halves could be passed over. Script time in a hidden
pane.

**The same ten blasts in a visible window** (Chrome, 1305 x 825, a 60 Hz display, frames counted as the browser
drew them over 10.5 seconds, one blast a second). The engine as it stood before these solver changes (`d78dec7`),
four runs: longest frame 83, 50, 83 and 50 ms, and 4, 0, 2 and 2 frames over 50 ms. This version, two runs: longest
frame 33 ms both times, which is one missed refresh, 3 and 1 frames over 20 ms, none over 34, 59.7 and 59.9 frames a
second. The look over two or three towers at once did not cost more than that one refresh in either run, so it is
left whole. One machine, one site, a script setting off the blasts; nobody has played it.

## Known limits

- Loose matter: water is drawn as see-through blocks, not a surface, and a pool settles a little bumpy. A few per cent of the sand thrown by a blast is lost. Lava does not hurt you or the soldiers. Soldiers treat water as a wall.

- A standing building that gets hit takes damage but is not pushed over.
- Falling pieces collide with the ground, with standing structure and, since 2026-12-11, with each other; not with the titan or the jet. Each step every piece marks where its voxels are in a grid of cells two voxels across and looks up what is already there, so two that meet are found once. What speed they are closing at is taken out of both, at the middle of the overlap and at the side of it that is still sinking in; they do not bounce, and a blow of over 3 m/s can break them as hitting the ground does. Nothing pushes them back apart, so they come to rest up to one voxel (0.2 m) into each other or apart. Two made-up bodies sent at each other in clear air, before and after: a slab dropped on a slab at 8 m/s went 5.6 m through it and now stops 0.49 m above its middle; a hollow block on a hollow block went 4.8 m through and now stops; a block driven sideways into a block went 11 m through and now stops; a small block went through a big slab and now lands on it; a slab dropped half across another now meets it and tips off its edge, with 264 of its 1,728 voxels inside the other at most where all the overlapping 792 were. The same seeded blast on Domino row from a fresh page: voxels of one piece inside another, summed over the collapse, 1,670 before and 564 after, at most 72 at once before and 31 after. A nuke in Metropolis in a visible window draws as before (58.3 frames a second, five frames over 33 ms, worst 67 ms). Everything still settles: on Enemy base no piece was left 20 seconds after a nuke. All twelve jobs, six skirmish modes and eight activities ran with blasts and no errors, and the test players still won Strike, Rampage and Stronghold. Not seen by a person.
- The backdrop skyline is scenery and cannot be destroyed. The streets between its towers are drawn on the ground in the shader, one down every line of its 34 m grid, and are scenery too.
- The ground is not destructible, and debris does not hurt the player.
- Debris that leaves the world grid disappears.
- Cars are parked scenery: they can be blown up, not driven.
- Soldiers stay at ground level. They path round walls toward you on a one-metre map of open ground, but a run to cover or back to their post is a straight line, and a blocked one picks another direction. Their grenades burst on the first thing they touch, including the wall in front of the thrower's friends. Large falling bodies can damage actors and vehicles. Small cosmetic fragments do not deal damage.
- Difficulty, par times and time limits have only been checked by script, not by play.
- The titan is tough: about 20 seconds of sustained rockets, or one nuke.
- The brute cannot be hurt, cannot climb (it leaps instead) and stays inside the destructible grid. Falling debris passes through it.
- The engineer's load model over-predicts on wide, low buildings, so those may need a second cut.

## Standalone playtest

Open Voxel-Demolition.html directly in a WebGL 2 browser. The distribution contains all game modules, art, audio and the Three.js license. The file uses the browser’s local storage. Progress from a hosted version does not transfer automatically. Keep a consistent file path for local play.

To reproduce the standalone build from the repo root with Node 22, install dependencies in a disposable checkout, then run the build and regression suite.

```sh
npm install --no-save --no-package-lock esbuild@0.21.5 three@0.185.1 playwright@1.60.0
npx playwright install chromium
node tools/offline.cjs
node tests/engine.cjs
node tests/browser.cjs
```

The browser suite uses the locally installed Three.js and intercepts requests in a fresh browser context for each test. Run selected tests with `node tests/browser.cjs continuity layout`. Set CHROME_PATH to use an existing Chromium executable. The offline build uses Three.js r185. The existing web entry point still pins r160. Validate both before any hosted release. This build is for playtesting. Verify commercial rights to the existing recordings and music before public distribution.

## Running locally

The only code dependency is three.js r160, loaded from a CDN through an import map, so an internet connection and a browser from 2023 or later are needed. The glow pass pulls three more small modules from the same CDN when it is switched on. The interface font (Barlow Condensed) comes from Google Fonts and falls back to a system font without it.

```
python -m http.server 8765
```

Then open http://localhost:8765. It has to be served this way: a browser will not load the modules from a page opened straight from disk.

`window.DEMO` exposes a small console API (`DEMO.explode(x, y, z)`, `DEMO.setLevel(n)`, `DEMO.nukeCall()`, `DEMO.titanSpawn()`, `DEMO.bruteToggle()`, `DEMO.stats()`) for experiments.
