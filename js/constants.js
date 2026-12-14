// ───────────────────────── constants & pure helpers
export const VS = 0.2;                                           // voxel size (m)
export const INV = 1 / VS;
export const HALF = VS / 2;
export const H = 15;                                             // storey height in voxels
export const NY = 300;
export const NX0 = 320;
export const NZ0 = 320;
export const OX = (NX0 - 180) >> 1;                              // the single-building scenes sit in the middle of the standard grid
export const OZ = (NZ0 - 120) >> 1;

export const AIR = 0, CONC = 1, BRICK = 2, WOOD = 3, GLASS = 4, RUB = 5, STEEL = 6, FUEL = 7, SAND = 8, WATER = 9, LAVA = 10;
export const LOOSE = [0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1];         // rubble and the three kinds of loose matter: they prop up what sits on them and carry nothing sideways
export const HP0   = [0, 100, 60, 26, 4, 16, 45, 5, 4, 2, 2];            // hammer toughness
export const DENS  = [0, 2.4, 1.9, 0.7, 1.0, 1.6, 0.9, 0.6, 1.5, 1, 2.6];    // mass per voxel
export const HCOST = [0, 1, 2, 3, 9, 0, 1, 1, 0, 0, 0];                  // support lost per sideways voxel (bending weakness)
export const CAP   = [0, 9000, 4200, 1300, 80, 5000, 2200, 200, 3000, 60, 400];// crush capacity under a falling body (force per voxel)
export const BEAR  = [0, 2.2, 1, 0, 0, 0, 6, 0, 0, 0, 0];                // relative bearing strength of standing structure (0 = carries no load)
export const STRENGTH = 1200;
export const WREST = CAP[BRICK] / (BEAR[BRICK] * STRENGTH * 9.81);
export const SUP_MAX = 22;
// Live ES binding shared by debris, rigid bodies and airborne actors.
export let G = 9.81;
export function setGravity(g) { G = g; }
export const TAU = 0.02;
export const STEP = 1 / 90;
export const FRACT_V = 3;
export const MAX_CHUNKS = 70;

export const CX0 = NX0 * VS / 2;                                 // the middle of the standard grid, where the skyline was laid out
export const CZ0 = NZ0 * VS / 2;
export const YTOP = (NY - 1) * VS;
export const TIP_TOL = 1;

export const TILE = 80;
export const AO_F = [.56, .64, .73, .82, .91, .97];
export const DX = [1, -1, 0, 0];
export const DZ = [0, 0, 1, -1];

export const BRICKS = [[.60, .29, .21], [.68, .53, .34], [.43, .26, .21], [.52, .49, .46], [.72, .60, .50], [.50, .22, .18]];
export const LOT = [29, 125, 221];
export const LOTW = 70;
export const CARS = [[.78, .1, .08], [.1, .25, .6], [.85, .85, .87], [.12, .12, .14], [.9, .65, .1], [.15, .45, .3], [.55, .57, .6]];

// Time of day presets: sun/moon, sky light, haze, exposure, linear sky colours, stars, lit windows
export const TOD = [
  { name: 'Afternoon', dir: [-26, 27, -21], sun: [0xffe2bd, 3.3], hemi: [0xc8dcff, 0x9a8a74, 1.75], fog: 0xcdd5d9, exp: 1.16, hor: [.62, .66, .68], zen: [.035, .15, .58], halo: [1, .62, .3], cloud: [.9, .88, .84], disc: [9, 7, 4.5], star: 0, win: 0 },
  { name: 'Dusk', dir: [-40, 9, -24], sun: [0xffa568, 4.2], hemi: [0xabc5ff, 0x897263, 1.72], fog: 0xdc9d76, exp: 1.14, hor: [.95, .4, .13], zen: [.05, .06, .26], halo: [1.2, .5, .15], cloud: [.7, .36, .28], disc: [10, 5, 2], star: .25, win: .9 },
  { name: 'Night', dir: [-20, 30, -18], sun: [0x9db4ff, .75], hemi: [0x3a4c86, 0x18161e, .8], fog: 0x0c1222, exp: 1.32, hor: [.03, .045, .09], zen: [.004, .008, .03], halo: [.22, .27, .4], cloud: [.05, .06, .09], disc: [2.4, 2.5, 2.7], star: 1, win: 1.7 },
];

export const PW = .28;
export const PH = 1.75;

export const WEAP = ['HAMMER', 'ROCKETS', 'AIRSTRIKE', 'METEORS', 'ORBITAL BEAM', 'NUKE', 'BLACK HOLE', 'HAND BEAMS', 'SHOTGUN', 'HOSE', 'MACHINE GUN', 'LIGHTNING', 'RAIL LANCE', 'SEISMIC', 'PLASMA', 'SLICER'];
export const CD = [0, .4, 6, 8, 0, 25, 12, 0, .8, 0, .085, .55, 3, 6, 1.4, .7];
export const AIM = [0, 52, 50, 54, 46, 50, 56, 56, 56, 0, 46, 52, 48, 50, 54, 56];   // the field of view each weapon narrows to when it is aimed; 0 for the two whose second button does something else
export const WNAME = ['Hammer', 'Rockets', 'Airstrike', 'Meteors', 'Orbital beam', 'Nuke', 'Black hole', 'Hand beams', 'Shotgun', 'Matter hose', 'Machine gun', 'Lightning', 'Rail lance', 'Seismic charge', 'Plasma charge', 'Slicer'];
export const WICON = ['hammer', 'rocket', 'strike', 'meteor', 'orbit', 'nuke', 'hole', 'beams', 'shotgun', 'hose', 'mg', 'bolt', 'lance', 'quake', 'plasma', 'slice'];
export const SITE_NOTE = ['29k blocks', '18k blocks', '29k blocks', '11k blocks', '239k blocks', '614k blocks', 'Strike mission', 'Fortress assault', 'Wave defence', 'Sand, water, fire', 'Zombie waves', 'Ten waves, a squad, a fortress'];

export const HOLE_T = 5;
export const HOLE_W = [0, .5, .8, 1, 1, 1, .55, 1, 1, 1, 1];

export const NKR = 11;
export const NKMAX = 62;
export const NKB = Math.ceil((NKMAX - NKR) * 2);
export const NKW = [0, .5, .9, 1.2, 9, 2, .4, 9, 9, 9, 9];

export const BRP = [0x3f6f9e, 0x23272e, 0x2c4d70, 0xf2c230, 0x5d8fbd, 0x4a4f57];
export const SOLP = [0x66704f, 0x4d5a3c, 0xc99872, 0x1e2124, 0x2a2622, 0x3e4a30, 0x7d7250];

export const WAVES = [[8, 0], [12, 0], [16, 1], [20, 1], [26, 1], [30, 2], [36, 2], [42, 2]];
export const ZWAVES = [12, 18, 26, 36, 48, 62, 78, 96];   // the dead in each wave of an outbreak: as many waves as WAVES
export const DWAVES = [16, 22, 30, 38, 48, 58, 70, 82, 96, 110];   // the dead in each of the ten waves of the long night
export const WSP = [[.5, .95], [.95, .5], [.5, .05], [.05, .5]];
export const BUILDS = [
  { name: 'Gun post', cost: 120, icon: 'post', w: 1.4, h: 2.4 },
  { name: 'Wall', cost: 20, icon: 'wall', w: 3.8, h: 1.6 },
  { name: 'Mine', cost: 30, icon: 'mine', w: .5, h: .16 },
  { name: 'Fuel drum', cost: 25, icon: 'drum', w: .6, h: 1 },
  { name: 'Fire pit', cost: 45, icon: 'pit', w: 2.6, h: .22 },
];
// What the builder offers where nothing is at stake (Free play, the toys, the Sandbox): a block of each material, the
// three kinds of loose matter, a whole building, and a way to take things away again. c: the colour its icon is drawn in.
export const SBUILDS = [
  { name: 'Concrete', icon: 'block', m: CONC, c: '#c3c0b6' }, { name: 'Brick', icon: 'block', m: BRICK, c: '#cf6a4c' }, { name: 'Timber', icon: 'block', m: WOOD, c: '#e2cf9f' },
  { name: 'Glass', icon: 'block', m: GLASS, c: '#93c8ec' }, { name: 'Steel', icon: 'block', m: STEEL, c: '#8894a6' }, { name: 'Fuel', icon: 'drum', m: FUEL, c: '#e0432f' },
  { name: 'Sand', icon: 'grain', k: 0, c: '#dcb967' }, { name: 'Water', icon: 'drop', k: 1, c: '#4d8df0' }, { name: 'Lava', icon: 'flame', k: 2, c: '#ff7a1a' },
  { name: 'Building', icon: 'house', pre: true, c: '' }, { name: 'Erase', icon: 'erase', del: true, c: '' },
  { name: 'Defenders', icon: 'squad', gar: true, c: '#ff5a48' },   // the Sandbox only: who the fight there is against, and with
];

export const NPC = 160;
export const NS = 18;

export const MV = .8;
export const TS = MV / VS;
export const T_RISE = 0, T_SEEK = 1, T_SMASH = 2, T_ROAR = 3, T_DEAD = 4;
export const T_NAME = ['RISING', 'HUNTING', 'SMASHING', 'ROARING', 'DYING'];

export const RW = 400, RH = 225, RN = 160, RCOL = 16;

// ───────────────────────── pure helpers
export const clampv = (v, a, b) => v < a ? a : v > b ? b : v;
export const wrapA = a => a - Math.round(a / 6.2832) * 6.2832;
export function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const ease = t => t * t * (3 - 2 * t);
export const lerp = (a, b, t) => a + (b - a) * t;
