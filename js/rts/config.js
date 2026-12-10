// ───────────────────────── battle simulator: map size, teams, unit types and weapons
import { VS } from '../constants.js';

export const GRID = 480;                 // voxels per side: 96 m of battlefield
export const MAP_M = GRID * VS;
export const CELL = 5;                   // one navigation cell is 5 × 5 voxels, a metre square
export const NC = GRID / CELL;
export const ZZ = [6, 90];               // both deployment zones run this far north and south (metres)
export const ZONES = [[4, 25], [71, 92]];// west for blue, east for red (metres along x)

export const TEAMS = [
  { key: 'blue', name: 'Blue', ui: '#5b9cff', ring: 0x4f8ff7, face: 1,
    pal: { uni: 0x3d63a8, dark: 0x1f2d47, helm: 0x2d4a80, top: 0x7fb6ff, body: 0x4d6e9c, bodyDark: 0x34506f, accent: 0x9cc8ff } },
  { key: 'red', name: 'Red', ui: '#ff6a4a', ring: 0xf0603f, face: -1,
    pal: { uni: 0xa8402f, dark: 0x4a1f17, helm: 0x7c2a1e, top: 0xff8f63, body: 0x9a5a3e, bodyDark: 0x6c3d2a, accent: 0xffb08a } },
];

// cost is for one placement: a squad of infantry, or one vehicle or gun
export const TYPES = {
  rifle:  { name: 'Riflemen', short: 'Rifles', cost: 240, squad: 6, hp: 100, speed: 2.7, range: 24, sight: 34, rof: 1.05, kind: 'inf', r: .35, blurb: 'Six men. Cheap, quick, chip at walls.' },
  rocket: { name: 'Rocket team', short: 'Rockets', cost: 270, squad: 3, hp: 100, speed: 2.4, range: 29, sight: 34, rof: 4.2, kind: 'inf', r: .35, blurb: 'Three launchers. Kill tanks, open walls.' },
  tank:   { name: 'Tank', short: 'Tank', cost: 650, squad: 1, hp: 1100, speed: 3.4, range: 40, sight: 42, rof: 3.6, kind: 'tank', r: 1.9, blurb: 'Heavy gun and a machine gun. Rams through.' },
  arty:   { name: 'Howitzer', short: 'Howitzer', cost: 480, squad: 1, hp: 300, speed: 1.3, range: 92, min: 14, sight: 22, rof: 6.5, kind: 'gun', r: 1.4, blurb: 'Shells anything its side can see.' },
  sniper: { name: 'Sniper team', short: 'Snipers', cost: 300, squad: 2, hp: 100, speed: 2.4, range: 70, sight: 60, rof: 3.0, kind: 'inf', r: .35, blurb: 'Two marksmen. See far, kill with one shot.' },
};
export const ORDER = ['rifle', 'rocket', 'tank', 'arty', 'sniper'];

// what each weapon does: to the blocks (r, pw), and to units (dmg at the centre, falling to nothing at splash)
export const WPN = {
  bullet: { speed: 150, grav: 0, r: .26, pw: 16, dmg: 24, splash: 0, vs: { inf: 1, tank: .02, gun: .25 } },
  snipe:  { speed: 320, grav: 0, r: .26, pw: 30, dmg: 140, splash: 0, vs: { inf: 1, tank: .02, gun: .3 } },
  mg:     { speed: 150, grav: 0, r: .26, pw: 14, dmg: 16, splash: 0, vs: { inf: 1, tank: .02, gun: .25 } },
  rocket: { speed: 36, grav: 1.2, r: 1.25, pw: 190, dmg: 120, splash: 3.2, vs: { inf: 1, tank: 3.2, gun: 2 }, crater: [.9, .35] },
  shell:  { speed: 120, grav: 2.5, r: 1.6, pw: 280, dmg: 170, splash: 3.8, vs: { inf: 1, tank: 1.9, gun: 1.6 }, crater: [1.1, .45] },
  arty:   { speed: 0, grav: 9.81, r: 2.3, pw: 340, dmg: 190, splash: 5.2, vs: { inf: 1, tank: 1.3, gun: 1.4 }, crater: [1.75, .75] },   // crater: [radius, depth] dug when it bursts on the ground
};

export const BUDGETS = [{ v: 2000, n: '2k' }, { v: 4000, n: '4k' }, { v: 8000, n: '8k' }, { v: 1e9, n: '∞' }];
