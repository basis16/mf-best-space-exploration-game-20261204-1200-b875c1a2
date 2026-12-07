// config.js — every tuning number and colour in one place, so the feel of
// Ember Drift can be changed here without touching the simulation or art.
export const CONFIG = {
  // World: one star system, measured in kilometres of empty space.
  worldWidth: 4200,
  worldHeight: 3000,
  defaultSeed: 20261204,

  // Ship flight model.
  shipAccel: 150,          // units / s^2 while thrusting
  shipMaxSpeed: 285,       // units / s
  shipDrag: 0.10,          // exponential velocity decay per second
  shipRadius: 14,
  fuelMax: 100,
  fuelBurnPerSecond: 2.4, // while any thrust is applied
  fuelLowWarn: 25,

  // Autopilot: click a site (or empty space) and the ship flies there itself.
  autopilotArriveDistance: 110,
  autopilotMaxSpeed: 250,

  // Time: one real second is this many game minutes. A sol is 24 game hours.
  minutesPerRealSecond: 12,
  cometLeavesAfterSol: 4,  // Ilyra's Tear drifts out of the sector after Sol 4

  // Scanning and discovery.
  scanChannelSeconds: 2.0, // hold the beam on a site this long to chart it
  scanRangeBonus: 120,     // scan from site radius + this many units away
  dockRange: 170,          // close enough to Lantern Anchorage to trade

  // Mining the Shatter Belt.
  mineRange: 80,
  mineSpeedMax: 70,        // must be drifting slower than this to chip ore
  mineSecondsPerOre: 1.2,
  cargoMax: 12,
  oreSellPrice: 8,         // credits per unit of ore at the Anchorage
  fuelPrice: 0.5,          // credits per unit of fuel (1 credit = 2 fuel)

  // Gas-giant scooping at Nym.
  scoopRangeBonus: 60,
  scoopSpeedMax: 90,
  scoopFuelPerSecond: 1.6,

  // Stranded: out of fuel, adrift, nowhere near help.
  strandedSpeed: 8,
  rescueCost: 50,
  rescueFuel: 30,

  // Camera and view.
  cameraZoom: 1,
  minimapWidth: 208,
  minimapHeight: 148,
};

// Palette: deep-space blues, ember oranges, and the pale gold of the log.
export const PALETTE = {
  spaceTop: '#070b1d',
  spaceBottom: '#02030a',
  starWhite: '#e8ecff',
  starBlue: '#9db8ff',
  starGold: '#ffd9a0',
  hudPanel: 'rgba(6, 12, 28, 0.78)',
  hudBorder: 'rgba(140, 170, 255, 0.35)',
  hudText: '#dfe7ff',
  hudDim: '#8fa0c8',
  hudGold: '#ffc46b',
  hudGreen: '#7fe3a8',
  hudRed: '#ff7d6b',
  fuelFull: '#7fe3a8',
  fuelLow: '#ff7d6b',
  shipHull: '#cfd8ef',
  shipTrim: '#ff9a3c',
  shipGlass: '#9fe8ff',
  thrustCore: '#ffe9a8',
  thrustOuter: '#ff7a2e',
  scanRing: '#8fe3ff',
  targetLine: 'rgba(143, 227, 255, 0.55)',
};
