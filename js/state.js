// ───────────────────────── shared simulation state & persistence
import { TOD, clampv } from './constants.js';

export const touchUI = matchMedia('(pointer:coarse)').matches || /[?&]touch\b/.test(location.search);   // phones and tablets (or ?touch to force it)

export const settings = { sens: 1, invY: false, vol: 1, mute: false };

export const pl = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: Math.PI, pitch: 0, ground: true, camY: 1.6 };
export const keys = {};

export const mission = {
  on: false, begun: false, over: false, win: false, t: 0, targets: [],
  kills: 0, guns: 0, wrecks: 0, men0: 0, guns0: 0, veh0: 0, chk: 0, score: 0, war: false, fell: 0, side0: 1, resB: 0, resR: 0, redQ: 0, rq: [], dc: null,
  c: null, hull: true, limit: 0, waves: false, zom: false, wave: 0, age: 0, foe: 0, rest: 0, cash: 200, q: [], hq: null, spT: 0, told: false,
  ammo: -1, dryT: 0,   // shots and charges left on a job that rations them (-1: no ration), and when you ran dry
  wn: 8, thin: 0, broke: false, boss: 0,   // waves on this site; sirens silenced; all of them silenced; the last wave's titan: 1 due, 2 here
};
export const hero = { hp: 100, flares: 8, lockT: 0, hitT: 0, dirT: 0, markT: 0, beepT: 0, debrisT: 0 };
export const build = { on: false, item: 0, ok: false, vx: 0, vz: 0, ax: true, cd: 0, tap: null, free: false, size: 1, kind: 0, gar: 0, hold: false };   // free: the builder where nothing is at stake; size: its brush, in blocks; kind: which building; hold: the button is still down   // tap: where on the screen a finger asked for the thing to go

export const cool = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
export const fuelQ = [];
export const lamps = [];   // street lamps on the site: [x, y, z in metres, the block that is the lamp's glass]

// Black hole shared state; Three.js meshes are attached by weapons.js on init
export const hole = {
  on: false, t: 0, x: 0, y: 0, z: 0, r: 0, r2: 0, c2: 0, ate: 0, tick: 0, wt: -1,
  g: null, light: null, core: null, rim: null, halo: null, disc: null, wave: null,
};

// Shared mutable simulation scalars (cross-module read/write)
export const S = {
  tod: 0,
  level: 0,
  camp: -1,
  menuTab: 'camp', deck: false, speed: 1,
  stars: [],
  glowOn: !touchUI,
  musicOn: true,
  act: 0, actC: null,   // the activity you last chose, and its job
  sk: { mode: 0, site: 4, diff: 1, squad: 3, ride: 0, boss: 0, army: 60 }, skKey: '', skC: null,   // the skirmish you last set up, the name its best is kept under, and its job
  best: {},      // the best score on each wave site, by its number

  structDirty: false,
  peakLoad: 0,
  groanX: 0,
  groanY: 0,
  groanZ: 0,
  groanT: 0,
  crushT: 0,
  hitSeed: 0,
  stressView: false, trackStress: false, gravity: 'Site', shadows: 'Auto',

  power: 1,
  shake: 0,
  swing: null,
  detT: 0,
  blast: null,

  tF: 0,
  tS: 0,
  tHold: false,
  clearTouch: () => {},
  walkT: 0,

  freeLook: false,
  setsDrag: false,
  statsOn: false,
  msgT: 0,

  weapon: 0,
  hoseKind: 0,   // what the matter hose gives: sand, water, lava or the torch
  firing: false,
  mode: 'foot',
  beamT: 0,
  recoil: 0,
  kick: 0,       // how far the guns have thrown the view up and not yet given back
  drawT: 0,      // seconds left of a weapon coming up into the hand
  view: 0,       // where the picture is taken from: 0 your own eyes, 1 overhead, 2 the director
  wheel: false,  // the weapon wheel is open: the game crawls and the pointer steers the wheel
  heat: 0,       // how hot the machine gun's barrel is, 0 to 1
  ads: false,    // the machine gun is held up to the eye (right mouse button); adsT eases toward it
  adsT: 0,
  nuke: null,

  stopT: 0,
  feedT: 0,
  feedN: 0,
  feedS: '',
  tickT: 0,

  timeScale: 1,
  cine: null,
  autoCine: true,
  cineCool: 0,

  recI: 0,
  recN: 0,
  recT: 0,
  hot: 0,
  replay: null,

  fps: 0,
  solveMs: 0,
  clock: 0,   // seconds of real time the simulation has run
  shadowDirty: true,
  solveWait: 0,
  peek: null,
  wasPaused: true,
};

// Late-bound upward callbacks wired by main.js before boot (breaks all cross-layer cycles)
export const hooks = {
  getSceneExt: () => 27,
  resize: () => {},
  drawHud: () => {},
  drawBar: () => {},
  drawMenu: () => {},
  shed: () => {},
  fx: () => {},
  onGridResize: () => {},
  npcBlast: () => {},
  npcKill: () => {},
  npcScare: () => {},
  npcHear: () => {},
  vehDie: () => {},
  hurt: () => {},
  blastHero: () => {},
  heroPos: out => out,
  getCombat: () => ({ npcN: 0, nP: null, vehicles: [], flares: [], any: 0 }),
  mateRay: () => -1,
  mateShot: () => {},
  bigFall: () => {},
  addTurret: () => {},
  addSoldier: () => false,
  addMate: () => {},
  sandMark: () => {},
  addVehicle: () => {},
  say: () => {},
  isActionHot: () => false,
  titanHit: () => 0,
  titanTouch: () => false,
  isTitanOn: () => false,
  jetModel: () => null,
  getJet: () => null,
  jetCrash: () => {},
  press: () => {},
  roar: () => {},
  active: () => false,
  onPause: () => {},
  reset: () => {},
  setLevel: () => {},
  setMission: () => {},
  setSkirmish: () => {},
  setActivity: () => {},
};

// Timers
export const timers = [];
export const later = (t, f) => timers.push({ t, f });
export function runTimers(dt) {
  for (let i = timers.length - 1; i >= 0; i--) if ((timers[i].t -= dt) <= 0) timers.splice(i, 1)[0].f();
}

// Load persisted progress & settings from localStorage
try {
  const sv = JSON.parse(localStorage.getItem('voxdemo') || '{}');
  if (sv && typeof sv === 'object') {
    if (Array.isArray(sv.stars)) { const o = sv.stars.map(v => v > 0 ? Math.min(3, v | 0) : 0); S.stars = o; if (sv.cv !== 2) { const n = []; [0, 1, 3, 7, 4, 5, 6, 10].forEach((to, from) => { if (o[from] > 0) n[to] = o[from]; }); S.stars = n; } }   // cv: the campaign's order. Before 2 there were eight jobs. Whole stars from 0 to 3 only: the menu draws 3 - n empty ones, and a larger number stopped the game from starting
    if (sv.tab === 'free' || sv.tab === 'sk' || sv.tab === 'act' || sv.tab === 'ub') S.menuTab = sv.tab;
    if (Number.isInteger(sv.act) && sv.act >= 0) S.act = sv.act;
    if (sv.sk && typeof sv.sk === 'object') for (const key of Object.keys(S.sk)) if (Number.isFinite(sv.sk[key])) S.sk[key] = sv.sk[key];
    if (['Auto','High','Low','Off'].includes(sv.shadows)) S.shadows = sv.shadows;
    if (typeof sv.cine === 'boolean') S.autoCine = sv.cine;
    if (typeof sv.glow === 'boolean') S.glowOn = sv.glow;
    if (typeof sv.music === 'boolean') S.musicOn = sv.music;
    if (sv.best && typeof sv.best === 'object' && !Array.isArray(sv.best)) S.best = sv.best;
    if (typeof sv.tod === 'number' && Number.isFinite(sv.tod) && sv.tod >= 0 && sv.tod < TOD.length) S.tod = sv.tod | 0;
    if (typeof sv.sens === 'number' && Number.isFinite(sv.sens)) settings.sens = clampv(sv.sens, .2, 3);
    if (typeof sv.invY === 'boolean') settings.invY = sv.invY;
    if (typeof sv.vol === 'number' && Number.isFinite(sv.vol)) settings.vol = clampv(sv.vol, 0, 1);
    if (typeof sv.mute === 'boolean') settings.mute = sv.mute;
  }
} catch (e) {}

export function save() {
  try {
    localStorage.setItem('voxdemo', JSON.stringify({
      stars: S.stars, cv: 2, cine: S.autoCine, shadows: S.shadows, tab: S.menuTab, sk: S.sk, act: S.act, glow: S.glowOn, music: S.musicOn, best: S.best, tod: S.todWas ?? S.tod,
      sens: settings.sens, invY: settings.invY, vol: settings.vol, mute: settings.mute,
    }));
  } catch (e) {}
}
