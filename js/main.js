import {film} from './history.js';
import {bed,streetMode,updateStreet,cityGrid,citySpan} from './street.js';
const stormLots = [[54,102,150,198,246,374,422,470,518,566],20];
let inSpace=false;
import { rift, initRift, buildRift, stepRift } from './rift.js';
// ───────────────────────── entry point: hook wiring, reset, main loop, boot, window.DEMO
import {
  G, setGravity, VS, OX, OZ, NY, STEP, AIR, CONC, BRICK, WOOD, GLASS, RUB, STEEL, FUEL, SAND, WATER, LAVA, BRICKS, LOT, LOTW, TOD, BUILDS, WAVES, T_NAME, clampv,
} from './constants.js';
import {
  S, touchUI, settings, pl, mission, hero, build, cool, fuelQ, lamps, hole,
  timers, runTimers, save, hooks,
} from './state.js';
import {
  renderer, scene, camera, vmScene, vmCam, hemi, sun, roads, paintRoads,
  placeSun, setTod, setEnv, initPost, stressU, nightU, architectureU, R,
} from './render.js';
import { applyVolume, audioInit, setEngGain, playGroan, getAudioInfo, loop, music, setEar } from './audio.js';
import {
  W, inst, ihReset, LS, LG, LAYERS, tX0, tX1, tZ0, tZ1, hX0, hX1, hZ0, hZ1, setGrid,
  resizeLayer, anyDirty, hk, bakeAO, uploadLayers, damageSphere, matter, rayLong,
} from './world.js';
import {
  getPc, resetParticles, stepParticles, shed, dustMat, resetDust, stepDust,
  fx, fires, resetFx, stepFx, stepFires, stepTracers, fxCount, setMist, stepAir,
} from './fx.js';
import { solve, solveAll, chunks, advanceLoad, clearCollapse, stepChunks, rayChunks, damageChunks } from './physics.js';
import { B, tower, highrise, track, SCENES, CAMP, stressAllowed, SKI, skSetup, ACTV, PREFAB, SBOX, sandDo, sandFits, sandRead, sandKeep } from './buildings.js';
import { bigFall, endCine, stepCine, record, toggleReplay, stepReplay, viewCam, viewDone } from './cinema.js';
import {
  hammer, gun, sgun, mgun, hands, radio, uplink, cosmic, updateSwing, strike, charges, detQueue, plantChargeAt, detonate, explode,
  updateCharges, aimP, aim, shots, shoot, stepShots, flyby, fire,
  airstrike, meteors, nukeCall, updateWeapons, holeOpen, stepHole,
  nkBall, nkRing, nukeDetonate, stepNuke,
} from './weapons.js';
import {
  spawnPlayer, updatePlayer, jetModel, jet, ccip, boardJet, jetRoll, jetNuke,
  jetCrash, updateJet, brute, bruteToggle, updateBrute, myTank, tankToggle, updateTank,
} from './vehicles.js';
import {
  titan, tBeam, roar, titanSpawn, titanHit, titanTouch, updateTitan,
  eng, engArrow, engineer, stepEngineer,
} from './ai.js';
import {
  turrets, vehicles, flares, sapM, mines, ghost, nP, SQ, getNpcN,
  getNpcArray, getFldH, resizeNav, resetMissionEntities, heroPos,
  buildToggle, buildDo, stepBuild, stepMines, missionStart, hurt,
  blastHero, addTurret, addVehicle, vehDie, npcHear, addSoldier,
  npcKill, npcBlast, npcScare, dropFlare, stepMission, getGibs, mates, squad, addMate, squadOrder, nK, deathCam, sandMark, mateRay, mateShot,
} from './mission.js';
import {
  active, isPaused, onPause, press, say, setStressView, drawBar, drawHud, drawMenu,
  syncSettingsUI, hideMarkers, updateMarkers, getMarkers, padPoll,
} from './ui.js';

const msgEl = document.getElementById('msg');
const resEl = document.getElementById('res');
const lockEl = document.getElementById('lock');
const hitEl = document.getElementById('hit');
const dirEl = document.getElementById('dir');
const feedEl = document.getElementById('feed');
const crossEl = document.getElementById('cross');
const flashEl = document.getElementById('flash');

// ───────────────────────── resize & reset
function resize() {
  S.shadowDirty=true;
  renderer.setSize(innerWidth, innerHeight);
  if (R.post) { R.post.setPixelRatio(renderer.getPixelRatio()); R.post.setSize(innerWidth, innerHeight); }
  camera.aspect = vmCam.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); vmCam.updateProjectionMatrix();
  dustMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
}

function applyShadows() {
  const site = SCENES[S.level];
  const size = S.shadows === 'Low' ? 1024 : S.shadows === 'High' ||
    (S.shadows === 'Auto' && !touchUI && (site.city || site.grid > 320)) ? 4096 : 2048;
  renderer.shadowMap.enabled = S.shadows !== 'Off';
  const shadow = sun.shadow;
  if (shadow.mapSize.x !== size || !renderer.shadowMap.enabled) {
    shadow.mapSize.set(size, size);
    if (shadow.map) { shadow.map.dispose(); shadow.map = null; }
  }
  S.shadowDirty = true;
}
function applyGravity() {
  const site = SCENES[S.level];
  const free = S.camp < 0 && S.level !== SKI && !S.actC && !site.mission;
  setGravity((free && { Earth: 9.81, Mars: 3.71, Moon: 1.62 }[S.gravity]) || site.gravity || 9.81);
}
function reset() {
  architectureU.value = rift.on ? (rift.city ? 1 : 2) : 0;
  streetMode(rift.on && rift.city); clearCollapse(); applyGravity();
  S.played = false; S.recN = S.recI = S.hot = S.recT = 0;
  acc = fpsN = fpsT = cpuMs = slowN = fastN = R.slowG = 0;
  S.solveMs = S.crushT = 0; S.structDirty = false;
  for (const c of chunks) { scene.remove(c.mesh); c.mesh.dispose(); c.mesh.geometry.dispose(); }
  for (const m of charges) scene.remove(m); for (const m of detQueue) scene.remove(m);
  chunks.length = 0; charges.length = 0; detQueue.length = 0; resetParticles();
  for(const L of LAYERS)for(let c=0;c<L.m.count;c++){
    const i=L.cell[c]; W.mat[i]=W.sup[i]=0;
  }
  W.yUse = 0; ihReset();
  const grid=bed.active?cityGrid:(SCENES[S.level].grid || 320);
  if(grid!==W.NX)setGrid(grid);
  // Keep the current buffers through construction. Rebuilding the same large site
  // used to throw them away, double capacity several times, then shrink them again.
  for (const L of LAYERS) {
    L.m.count = 0;
    L.m.instanceMatrix.clearUpdateRanges(); L.m.instanceColor.clearUpdateRanges();
    L.stressAttr?.clearUpdateRanges(); L.mtAttr?.clearUpdateRanges();
    L.blk.fill(0); L.bd.fill(1);
  }
  resetDust(); tX0.fill(W.NX); tX1.fill(-1); tZ0.fill(W.NZ); tZ1.fill(-1); hX0.fill(W.NX); hX1.fill(-1); hZ0.fill(W.NZ); hZ1.fill(-1);
  for (const sh of shots) scene.remove(sh.m); for (const f of flyby) scene.remove(f.j);
  shots.length = flyby.length = timers.length = 0; resetFx();
  resetMissionEntities();
  resEl.hidden = lockEl.hidden = true; hitEl.style.opacity = dirEl.style.opacity = feedEl.style.opacity = 0;
  S.stopT = 0; crossEl.classList.remove('hit'); hero.markT = hero.dirT = hero.debrisT = 0; hideMarkers();
  hole.on = false; hole.g.visible = hole.wave.visible = false; hole.r2 = 0; hole.wt = -1; hole.light.intensity = 0;
  S.nuke = null; nkBall.visible = nkRing.visible = false; flashEl.style.opacity = 0; hemi.intensity = R.HEMI;
  titan.on = false; titan.root.visible = tBeam.visible = false;
  jet.on = jet.pilot = false; jet.g.visible = ccip.visible = brute.g.visible = myTank.g.visible = false; S.mode = 'foot'; S.firing = S.ads = false; S.adsT = 0;
  eng.plan = null; eng.msg = ''; engArrow.visible = false; endCine(); S.cineCool = 0; S.timeScale = 1; cool.fill(0); S.solveWait = 0; S.peakLoad = 0; S.groanT = 0;
  const wide = !!SCENES[S.level].city, sc = sun.shadow.camera, ext = bed.active ? citySpan*.74 : SCENES[S.level].ext || 27, sk = ext / 27;
  placeSun(); sc.far = 120 * sk;
  if (!bed.active && R.skyR !== (SCENES[S.level].clear || 0)) R.skyClear(SCENES[S.level].clear || 0);
  if (R.env !== (SCENES[S.level].env || '')) setEnv(SCENES[S.level].env);
  { const t = SCENES[S.level].tod;   // a site with an hour of its own takes it on arrival and gives yours back when you leave
    if (t != null) { if (S.todWas == null) S.todWas = S.tod; if (S.todSite !== S.level) setTod(t); } else if (S.todWas != null) { setTod(S.todWas); S.todWas = null; }
    S.todSite = S.level; }
  { const rd = bed.active ? stormLots : SCENES[S.level].lots || (wide ? [LOT, LOTW] : null);   // streets: the city's own, or the ones a larger site brings with it
    if (rd && S.roadKey !== rd[0]) { S.roadKey = rd[0]; paintRoads(rd[0], rd[1], W.NX); }
    roads.visible = !!rd; roads.scale.setScalar(bed.active ? 1 : W.NX / 320); roads.position.set(W.CX, .01, W.CZ); }
  applyShadows();
  sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.updateProjectionMatrix();
  fuelQ.length = lamps.length = 0; S.blast = null; matter.reset(); B.brick = BRICKS[0];
  SBOX.fight = !!S.sandFight && !!SCENES[S.level].sand && S.camp < 0; S.sandFight = false;   // the Sandbox as a battle: asked for once, and a reset goes back to building
  const C = S.camp >= 0 ? CAMP[S.camp] : S.level === SKI ? S.skC : S.actC || (SBOX.fight ? SBOX.job : null);
  if (rift.on) buildRift(); else if (C && C.whole) track(C.whole[0], C.whole[1], C.whole[2], SCENES[S.level].build); else (C && C.build || SCENES[S.level].build)();
  if(!film.restore)bakeAO();
  setMist(SCENES[S.level].mist); stepAir.t = 0;
  for (const L of LAYERS) {
    const target = L.m.count + (L.m.count >> 2) + 8192;
    if (target > L.cap || L.cap > target * 1.5) resizeLayer(L, target);
  }
  S.trackStress = rift.on || !!C?.stress;
  solveAll(); spawnPlayer(); if (SCENES[S.level].mission || C) missionStart(C); if (SCENES[S.level].hose && !C) S.weapon = 9;
  if (!stressAllowed()) { S.stressView = false; stressU.value = 0; }
  drawHud();
  if (SCENES[S.level].sand && !SBOX.fight) say(touchUI ? 'BUILD OPENS THE BUILDER' : 'B OPENS THE BUILDER. R STANDS IT ALL BACK UP', 4);
}

function setLevel(i) { S.camp = -1; S.actC = null; S.level = i; reset(); drawMenu(); }
function setActivity(i) { const a = ACTV[i] || ACTV[0]; S.camp = -1; S.act = ACTV.indexOf(a); S.actC = a.job || null; S.level = a.site; reset(); drawMenu(); }
function setMission(k) { S.camp = k; S.level = CAMP[k].site; reset(); drawMenu(); }
function setSkirmish() { S.camp = -1; S.actC = null; S.skC = skSetup(S.sk); S.skKey = `sk${S.sk.mode}.${S.sk.site}.${S.sk.diff}${S.skC && S.skC.war ? '.' + S.sk.army : ''}`; S.level = SKI; S.todSite = -1; reset(); drawMenu(); }

// ───────────────────────── wire upward hooks before any runtime code runs
Object.assign(hooks, {
  applyShadows, applyGravity, rayChunks, damageChunks,
  rayLong,
  getSceneExt: () => bed.active ? citySpan*.74 : SCENES[S.level].ext || 27,
  resize,
  drawHud,
  drawBar,
  drawMenu,
  shed,
  fx,
  onGridResize: resizeNav,
  npcBlast,
  npcKill,
  npcScare,
  npcHear,
  vehDie,
  hurt,
  blastHero,
  heroPos,
  getCombat: () => ({ npcN: getNpcN(), nP, vehicles, flares, low: mission.zom, nK, any: getNpcN() || vehicles.length || mates.length }),   // any: somebody a blast could hurt
  mateRay,
  mateShot,
  bigFall: (c,m) => { if (!rift.on) bigFall(c,m); },
  addTurret,
  addSoldier,
  addMate,
  sandMark,
  addVehicle,
  say,
  isActionHot: () => !!(chunks.length || shots.length || S.nuke || hole.on || titan.on || S.mode !== 'foot'),
  titanHit,
  titanTouch,
  isTitanOn: () => titan.on,
  jetModel,
  getJet: () => jet,
  jetCrash,
  press,
  roar,
  active,
  onPause,
  reset,
  setLevel,
  setMission,
  setSkirmish,
  setActivity,
});

// ───────────────────────── main loop
let last = performance.now(), acc = 0, fpsT = 0, fpsN = 0, frameN = 0, slowN = 0, pxr = Math.min(devicePixelRatio, 2);
let budget = false, cpuMs = 0, fastN = 0;   // budget: this step is for a frame on screen, so it may give up catching up; cpuMs: script time this half second

function tick(rdt, manual = false) {   // rdt is real time; the simulation runs on dt, which the director can slow down
  const dt = rdt * S.timeScale * (S.stopT > 0 ? .12 : 1) * (S.wheel ? .08 : 1); if (S.stopT > 0) S.stopT -= rdt;
  runTimers(dt);
  const fallen = !!mission.dc;   // you have fallen in a war and are on your way to being someone else: nothing of yours moves or fires
  if (fallen) { /* the view is the death camera's */ } else if (S.mode === 'foot') updatePlayer(dt); else if (S.mode === 'brute') updateBrute(dt); else if (S.mode === 'tank') updateTank(dt);
  updateJet(dt); if (!fallen) { updateSwing(dt); updateWeapons(dt); } if (build.on) stepBuild(dt); if (mines.length) stepMines(); updateCharges(dt); stepShots(dt); matter.step(dt); stepHole(dt); stepNuke(dt, rdt); updateTitan(dt); stepMission(dt, manual); stepEngineer(dt);
  stepCine(rdt);
  setEngGain(S.mode === 'jet' ? .2 + jet.spd / 250 : 0, .15);
  {   // the beds under everything, as the ear hears them: wind that rises with height and drops indoors, the nearest fire, a drone while a wave is in
    const c = earP; let fv = 0;
    for (const f of fires) { const g = f[4] * .2 / (1 + Math.hypot(f[0] - c.x, f[1] - c.y, f[2] - c.z) * .2); if (g > fv) fv = g; }
    loop('wind', (.06 + Math.min(.12, c.y * .004)) * (1 - .6 * earIn)); loop('fire', Math.min(.4, fv), .5);
    const wave = mission.on && mission.waves && mission.begun && !mission.over;
    loop('dread', wave ? (mission.rest > 0 ? .07 : .2) * (mission.zom && S.musicOn ? .4 : 1) : 0, 1.5);
    loop('hose', S.mode === 'foot' && S.firing && S.weapon === 9 ? .22 : 0, .08); loop('tank_loop', S.mode === 'tank' ? .28 : 0, .3);
  }
  stepWorld(dt,rdt);
}

function stepWorld(dt,rdt) {
  // A 50 ms frame needs up to five 90 Hz steps. Keep the fractional remainder
  // across frames even when the catch-up budget is exhausted.
  acc += dt; let steps = 0; const s0 = budget ? performance.now() : 0;
  while (acc + 1e-10 >= STEP && steps < 5) {
    stepChunks(STEP); stepParticles(STEP); acc -= STEP; steps++;
    if (budget && performance.now() - s0 > 8) { break; }   // a slow machine under a big collapse: the fall runs slow for a moment, the frames do not pile up catching it up
  }
  acc = Math.max(0, acc);
  if (acc >= STEP) acc %= STEP;
  advanceLoad(dt);
  if (S.crushT > 0 && (S.crushT -= dt) <= 0) S.structDirty = true;
  S.solveWait -= rdt; S.clock += rdt;
  if (S.structDirty && (S.solveWait <= 0 || hk.n)) {   // hk.n: a building is waiting to be let go, and that does not wait
    const t0 = performance.now(); solve(); S.solveMs = performance.now() - t0; S.solveWait = Math.min(.45, S.solveMs * .003);
    S.structDirty = anyDirty(); if (!S.structDirty) S.blast = null;
  } else if (!S.structDirty) S.blast = null;
  if (S.peakLoad >= 0.65 && LS.m.count > 60) {
    if ((S.groanT -= dt) <= 0) {
      const stress = clampv((S.peakLoad - 0.65) / 0.35, 0, 1);
      S.groanT = 1.9 - stress * 1.05 + Math.random() * 0.6;
      playGroan(S.peakLoad, { x: S.groanX, y: S.groanY, z: S.groanZ });
    }
  } else if (S.groanT > 0) S.groanT -= dt;
  stepDust(dt); stepFx(dt); stepFires(dt); stepTracers(dt); stepAir(dt, nightU.value);
  if (S.msgT > 0 && (S.msgT -= rdt) <= 0) msgEl.style.opacity = 0;
  uploadLayers();
}

const earP = { x: 0, y: 0, z: 0 }; let earIn = 0, earT = 0, pauseT = 9;
function hear(seen, dt) {   // where the game is heard from: the camera, or half way out to it when it is not at your eyes; and how closed in that place is
  const c = camera.position; earP.x = c.x; earP.y = c.y; earP.z = c.z; if (seen) { earP.x = (c.x + pl.x) / 2; earP.y = (c.y + pl.y + 1.6) / 2; earP.z = (c.z + pl.z) / 2; }
  if ((earT -= dt) <= 0) {   // a roof overhead counts for a third, each wall within seven metres for a sixth
    earT = .2; let n = rayLong(earP.x, earP.y, earP.z, 0, 1, 0, 14) >= 0 ? 2 : 0;
    if (n) for (let k = 0; k < 4; k++) if (rayLong(earP.x, earP.y, earP.z, k & 1 ? 0 : k - 1, 0, k & 1 ? k - 2 : 0, 7) >= 0) n++;
    earIn += (n / 6 - earIn) * .35;
  }
  setEar(earP, camera.quaternion, earIn);
}
const chain = document.getElementById('chain');
let lastChain = '';
function drawChain(paused) {
  const m = mission;
  const visible = !paused && !S.replay && m.on && m.c?.chain && m.begun && !m.over;
  if (!visible) { if (!chain.hidden) chain.hidden = true; return; }
  const left = m.chainEnd ? Math.max(0,m.chainEnd-m.t) : m.c.chain;
  const clock = m.chainEnd ? left.toFixed(1)+' s' : 'Ready';
  const label = m.chainCount+' / 3   '+clock;
  chain.hidden = false;
  if (lastChain === label) return;
  lastChain = label;
  chain.children[0].textContent = 'CASCADE   '+m.chainCount+' / 3';
  chain.children[1].textContent = clock;
  chain.children[2].style.transform = 'scaleX('+left/m.c.chain+')';
  chain.classList.toggle('urgent',left<3);
}
function frame(now) {
  requestAnimationFrame(frame); const f0 = performance.now();
  if(inSpace){last=now;return;}
  if (!rift.on) padPoll(now);
  const elapsed = Math.max(0, (now - last) / 1000), dt = Math.min(.05, elapsed); last = now; frameN++;
  const paused = isPaused(); drawChain(paused);
  if (rift.on) {
    if(!stepRift(dt,stepWorld)){fpsN=fpsT=0;return;}
    // Report only rendered frames. Exclude idle views and the initial sector build.
    if(elapsed>0&&elapsed<.5){
      fpsT+=elapsed;fpsN++;
      if(fpsT>=.75){S.fps=Math.round(fpsN/fpsT);fpsN=fpsT=0;}
    }
    updateStreet(); hear(false,dt);
    renderer.shadowMap.needsUpdate = S.shadowDirty || (chunks.length>0 && !(frameN%2));
    S.shadowDirty=false;
    dustMat.uniforms.uLin.value = R.post && S.glowOn ? 1 : 0;
    if (R.post && S.glowOn) { R.postVm.enabled=false; R.postGrade.uniforms.uT.value=frameN%61; R.post.render(); }
    else { renderer.clear(); renderer.render(scene,camera); }
    return;
  }
  if (paused && !S.wasPaused) { hideMarkers(); onPause(); fpsN = fpsT = cpuMs = fastN = slowN = 0; }
  S.wasPaused = paused;
  if (S.replay) { hideMarkers(); stepReplay(dt); return; }
  if (!paused) { S.played = true; budget = true; tick(dt); budget = false; }
  if (paused) {
    uploadLayers();
    if (!S.peek && !S.shadowDirty) {
      // A static menu needs no scene traversal, camera updates or GPU work.
      pauseT += dt;
      if (pauseT > 3) music(S.musicOn ? 'music_menu' : '', .2);
      return;
    }
  }
  if (S.peek) { const k = typeof S.peek === 'function' ? S.peek() : S.peek; camera.position.set(k[0], k[1], k[2]); camera.lookAt(k[3], k[4], k[5]); }
  const fell = !S.peek && deathCam(), seen = fell || (!S.peek && viewCam(dt));   // the death camera, the overhead view or the director has the camera for this frame
  hear(seen, dt);
  pauseT = paused ? pauseT + dt : 0;   // the score: the menu's own once the menu has been up a few seconds, otherwise what suits the site
  music(!S.musicOn ? '' : pauseT > 3 ? 'music_menu' : mission.on ? (mission.zom ? 'music' : 'music_fight') : 'music_calm', pauseT > 3 ? .2 : mission.on ? (mission.zom ? .2 : .16) : .14);
  // Settle the last shadow update on the first paused frame, even on slow GPUs.
  const skip = !paused && (LS.m.count > 300000 || S.fps < 40) && (frameN & 1);   // a big scene, or a slow moment: shadows are redrawn every other frame
  if (S.shadowDirty && !skip) renderer.shadowMap.needsUpdate = true;
  S.shadowDirty = (S.shadowDirty && skip) || (!paused && (chunks.length > 0 || getPc() > 0));
  dustMat.uniforms.uLin.value = R.post && S.glowOn ? 1 : 0;
  if (R.post && S.glowOn) { R.postVm.enabled = S.mode === 'foot' && !S.cine && !seen; R.postGrade.uniforms.uT.value = frameN % 61; R.post.render(); }
  else { renderer.clear(); renderer.render(scene, camera); if (S.mode === 'foot' && !S.cine && !seen) { renderer.clearDepth(); renderer.render(vmScene, vmCam); } }
  updateMarkers();
  if (seen && !fell) viewDone();
  if (!paused) record(dt);
  if (paused) return;
  cpuMs += performance.now() - f0;
  fpsN++; if ((fpsT += elapsed) > .5) {
    const gpu = cpuMs < fpsT * 600; cpuMs = 0;   // script took under six tenths of the time, so it is the drawing that is slow: only then does giving up glow or sharpness buy anything
    S.fps = Math.round(fpsN / fpsT); fpsT = fpsN = 0;
    if (S.fps < 30 && R.post && S.glowOn && gpu) { if (++R.slowG >= 4) { S.glowOn = false; say('GLOW OFF TO KEEP THE FRAME RATE', 2.4); drawHud(); } } else R.slowG = 0;
    if (S.fps < 26 && pxr > .7 && gpu) { if (++slowN >= 4) { slowN = 0; pxr = Math.max(.7, pxr * .8); renderer.setPixelRatio(pxr); resize(); } } else slowN = 0;
    // Recover sharpness after sustained headroom. Hysteresis prevents resize churn.
    const ceiling = Math.min(devicePixelRatio, 2);
    if (S.fps >= 55 && pxr < ceiling) {
      if (++fastN >= 10) { fastN = 0; pxr = Math.min(ceiling, pxr * 1.1); renderer.setPixelRatio(pxr); resize(); }
    } else fastN = 0;
    drawHud();
  }
}

// ───────────────────────── boot
syncSettingsUI();
addEventListener('resize', resize);
resize();
if (S.glowOn) initPost();
setTod(S.tod); S.torch = S.tod === 2;
if (S.menuTab === 'camp') { let k = 0; while (k < CAMP.length - 1 && S.stars[k] > 0) k++; setMission(k); } else if (S.menuTab === 'sk') setSkirmish(); else if (S.menuTab === 'act') setActivity(S.act); else setLevel(0);
initRift(() => setLevel(SCENES.findIndex(s=>s.name==='Cascade')),reset,drawMenu);
async function enterSpace(universe=false){
  const lab=universe==='perigee';
  if(inSpace||rift.on)return;
  inSpace=true;document.body.classList.add('inSpace');
  const exit=()=>{
    inSpace=false;document.body.classList.remove('inSpace');
    if(['#cosmos','#universe','#perigee'].includes(location.hash))history.replaceState(null,'',location.pathname+location.search);
    resize();drawMenu();document.getElementById(lab?'openPerigee':universe?'openUniverse':'openCosmos').focus({preventScroll:true});
  };
  try{
    if(lab){
      const {openPerigee}=await import('./perigee.js');
      openPerigee(exit);return;
    }
    if(universe){
      const {openUniverse}=await import('./universe.js');
      openUniverse(exit);return;
    }
    const {openCosmos}=await import('./cosmos.js');openCosmos(exit,(name,resume)=>{
    inSpace=false;document.body.classList.remove('inSpace');
    rift.relay(name,()=>{
      inSpace=true;document.body.classList.add('inSpace');resume();
    });
  });}catch(err){exit();throw err;}
}
document.getElementById('openPerigee').onclick=()=>enterSpace('perigee');
if(location.hash==='#perigee')enterSpace('perigee');
document.getElementById('openCosmos').onclick=()=>enterSpace();
document.getElementById('openUniverse').onclick=()=>enterSpace(true);
if(location.hash==='#universe')enterSpace(true);
if(location.hash==='#cosmos')enterSpace();
if (location.hash.startsWith('#lot=')) sandRead(location.hash.slice(5)).then(a => {   // a shared Sandbox lot in the address: it is asked for before it takes the place of the one kept here
  history.replaceState(null, '', location.pathname + location.search);
  if (!a) { say('THAT LINK DOES NOT HOLD A LOT', 3); return; }
  if (SBOX.ops.length && !confirm('Open the shared Sandbox lot? It takes the place of the one kept in this browser.')) return;
  SBOX.ops = a; sandKeep(); S.menuTab = 'act'; setActivity(ACTV.findIndex(x => SCENES[x.site].sand));
});
requestAnimationFrame(frame);

// ───────────────────────── console / test hooks (100% backward-compatible window.DEMO)
window.DEMO = {
  pl, chunks, charges, shots, titan, jet, eng, tick: dt => tick(dt, true), strike, damageSphere, plantChargeAt, detonate, explode, setLevel, reset, solve, renderer, VS, OX, OZ, NY,
  get NX() { return W.NX; },
  get NZ() { return W.NZ; },
  get mat() { return W.mat; },
  SCENES,
  shoot, airstrike, meteors, nukeCall, nukeDetonate, titanSpawn, titanHit, boardJet, jetNuke, brute, bruteToggle, tankToggle, myTank, hole, holeOpen,
  mission, hero, turrets, vehicles, hurt, dropFlare, jetRoll, npcBlast, npcKill, npcHear, matter, hose: k => { S.hoseKind = k; }, ids: { AIR, CONC, BRICK, WOOD, GLASS, RUB, STEEL, FUEL, SAND, WATER, LAVA }, PREFAB, sandbox: SBOX, sandDo, sandFits, build, buildDo, buildToggle, BUILDS, mines, SQ, fire, WAVES, addSoldier,
  npc: getNpcArray,
  mates, squad, squadOrder,
  gibs: getGibs,
  setMission, setTod, CAMP, setActivity, ACTV, setSkirmish: o => { Object.assign(S.sk, o); setSkirmish(); }, sk: () => S.sk,
  camp: () => S.camp,
  stars: () => S.stars,
  engineer, toggleReplay, aim, aimP, camera, highrise, tower,
  get settings() { return { ...settings }; },
  audioInit,
  audio: getAudioInfo,
  viewmodels: { hammer, gun, sgun, mgun, hands, radio, uplink, cosmic }, fxCount,
  sapM,
  fldH: getFldH,
  markers: getMarkers,
  updateMarkers,
  get stressView() { return S.stressView; },
  stressAllowed,
  setStressView,
  stressStats: () => {
    const st = LS.stress, n = LS.m.count;
    let nonZero = 0, max = 0;
    for (let i = 0; i < n; i++) { const v = st[i]; if (v > 0) { nonZero++; if (v > max) max = v; } }
    return { active: rift.on ? !!stressU.value : S.stressView, allowed: rift.on || stressAllowed(), count: n, nonZero, max, uStressOn: stressU.value };
  },
  check: () => { let bad = 0, n = 0; for (const L of LAYERS) for (let c = 0; c < L.m.count; c++, n++) { const i = L.cell[c]; if (!W.mat[i] || inst(i) !== c || ((i / W.NXZ) | 0) >= W.yUse) bad++; } return { bad, voxels: n, table: W.ihN }; },
  set: o => {
    if ('weapon' in o) S.weapon = o.weapon;
    if ('firing' in o) S.firing = o.firing;
    if ('cine' in o) S.autoCine = o.cine;
    if ('peek' in o) S.peek = o.peek;
    let su = false;
    if ('sens' in o && typeof o.sens === 'number' && Number.isFinite(o.sens)) { settings.sens = clampv(o.sens, .2, 3); su = true; }
    if ('invY' in o && typeof o.invY === 'boolean') { settings.invY = o.invY; su = true; }
    if ('vol' in o && typeof o.vol === 'number' && Number.isFinite(o.vol)) { settings.vol = clampv(o.vol, 0, 1); applyVolume(); su = true; }
    if ('mute' in o && typeof o.mute === 'boolean') { settings.mute = o.mute; applyVolume(); su = true; }
    if (su) { syncSettingsUI(); save(); }
  },
  stats: () => ({
    scene: inSpace?(document.getElementById('perigee')?'Perigee':document.getElementById('universe')?'Universe':'Cosmos'):rift.on ? (rift.city?'Storm':'Rift') : SCENES[S.level].name, gravity: G, shadows: S.shadows, voxels: LS.m.count + LG.m.count, glass: LG.m.count, bodies: chunks.length, fragments: getPc(), solveMs: S.solveMs, fps: S.fps, load: S.peakLoad,
    mode: S.mode, weapon: S.weapon, glow: !!(R.post && S.glowOn), tod: TOD[S.tod].name, layers: W.yUse, caps: [LS.cap, LG.cap], table: W.ihK.length >> 1, shots: shots.length, nuke: !!S.nuke,
    mission: mission.on ? { begun: mission.begun, over: mission.over, win: mission.win, hp: Math.round(hero.hp), flares: hero.flares, targets: mission.targets.map(T => T.name + ' ' + Math.round(T.pct * 100) + '%' + (T.done ? ' done' : '')), soldiers: getNpcN(), guns: turrets.length, vehicles: vehicles.filter(V => V.hp > 0).length } : null,
    hole: hole.on, swallowed: hole.ate, titan: titan.on ? T_NAME[titan.state] : '', titanHp: titan.hp / titan.hp0, timeScale: S.timeScale, cine: !!S.cine, replayFrames: S.recN, fires: fires.length,
  }),
};
