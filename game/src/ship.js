// ship.js — the survey skiff itself: Newtonian thrust and drift, fuel burn,
// autopilot steering, and the slow work of mining ore and scooping gas.
// It knows nothing about drawing; render.js handles that.
import { CONFIG } from './config.js';
import { nearestSite, siteById } from './world.js';

export function createShip(world) {
  const home = siteById(world, 'anchorage');
  return {
    x: home.x + home.radius + 120,
    y: home.y,
    vx: 0,
    vy: 0,
    heading: 0,          // radians; the nose follows the velocity when moving
    thrusting: false,
    thrustDirX: 0,
    thrustDirY: 0,
    navTarget: null,     // {x, y, siteId?} — click to fly there
    scanTarget: null,    // site currently being scanned, or null
    scanProgress: 0,     // 0..1 while the beam is held on a site
    mining: false,
    miningProgress: 0,
    miningRock: null,
    scooping: false,
    stranded: false,
  };
}

// One simulation step. Returns a list of small events for the log/sound layer:
// {type: 'fuel-empty' | 'docked' | 'mined' | 'scoop-start' | 'scoop-stop' | ...}
export function updateShip(ship, world, state, dt, input) {
  const events = [];
  const cfg = CONFIG;

  // --- Steering: manual keys beat the autopilot while they are held. ---
  let ax = 0;
  let ay = 0;
  const kx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const ky = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  const manual = kx !== 0 || ky !== 0;
  if (manual) {
    const len = Math.hypot(kx, ky);
    ax = (kx / len) * cfg.shipAccel;
    ay = (ky / len) * cfg.shipAccel;
    ship.navTarget = null; // taking the stick cancels the plotted course
  } else if (ship.navTarget) {
    const dx = ship.navTarget.x - ship.x;
    const dy = ship.navTarget.y - ship.y;
    const dist = Math.hypot(dx, dy);
    const stopAt = ship.navTarget.siteId
      ? siteById(world, ship.navTarget.siteId).radius + cfg.autopilotArriveDistance
      : cfg.autopilotArriveDistance;
    const speedNow = Math.hypot(ship.vx, ship.vy);
    if (dist <= stopAt && speedNow < 40) {
      const arrivedSiteId = ship.navTarget.siteId;
      ship.navTarget = null;
      events.push({ type: 'arrived', siteId: arrivedSiteId });
    } else {
      // Desired speed shrinks to zero at the stopping point, so the ship
      // brakes into a halt beside its target instead of sailing past it.
      const want = Math.min(cfg.autopilotMaxSpeed, Math.max(0, (dist - stopAt) * 0.9));
      const tx = (dx / dist) * want;
      const ty = (dy / dist) * want;
      const steerX = tx - ship.vx;
      const steerY = ty - ship.vy;
      const steerLen = Math.hypot(steerX, steerY);
      if (steerLen > 1) {
        const power = Math.min(cfg.shipAccel, steerLen * 2.2);
        ax = (steerX / steerLen) * power;
        ay = (steerY / steerLen) * power;
      }
    }
  }

  const thrusting = (ax !== 0 || ay !== 0) && state.fuel > 0;
  ship.thrusting = thrusting;
  if (thrusting) {
    const len = Math.hypot(ax, ay);
    ship.thrustDirX = ax / len;
    ship.thrustDirY = ay / len;
    ship.vx += ax * dt;
    ship.vy += ay * dt;
    state.fuel = Math.max(0, state.fuel - cfg.fuelBurnPerSecond * dt);
    if (state.fuel <= 0) events.push({ type: 'fuel-empty' });
  }

  // Drag and the speed cap, then move.
  const drag = Math.exp(-cfg.shipDrag * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > cfg.shipMaxSpeed) {
    ship.vx = (ship.vx / speed) * cfg.shipMaxSpeed;
    ship.vy = (ship.vy / speed) * cfg.shipMaxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.x = Math.max(40, Math.min(cfg.worldWidth - 40, ship.x));
  ship.y = Math.max(40, Math.min(cfg.worldHeight - 40, ship.y));
  if (speed > 12) ship.heading = Math.atan2(ship.vy, ship.vx);

  // --- Scanning: hold the beam on a site inside scan range. Once the beam
  // locks, it holds on a wider leash, so a slow target such as the comet
  // cannot wriggle out of a scan that has already begun. ---
  const near = nearestSite(world, ship.x, ship.y);
  const inScanRange = near.site && near.edgeDistance <= cfg.scanRangeBonus && !near.site.charted;
  let scanSite = null;
  if (ship.scanTarget) {
    const d = Math.hypot(ship.scanTarget.x - ship.x, ship.scanTarget.y - ship.y) - ship.scanTarget.radius;
    if (d <= cfg.scanRangeBonus + 80 && !ship.scanTarget.charted) scanSite = ship.scanTarget;
    else {
      ship.scanTarget = null;
      ship.scanProgress = 0;
    }
  } else if (inScanRange) {
    scanSite = near.site;
  }
  if (input.scanHeld && scanSite && !state.modal) {
    if (ship.scanTarget !== scanSite) {
      ship.scanTarget = scanSite;
      ship.scanProgress = 0;
    }
    ship.scanProgress += dt / cfg.scanChannelSeconds;
    if (ship.scanProgress >= 1) {
      events.push({ type: 'scan-complete', site: scanSite });
      ship.scanTarget = null;
      ship.scanProgress = 0;
    }
  } else if (!input.scanHeld) {
    ship.scanTarget = null;
    ship.scanProgress = 0;
  }

  // --- Mining: drift slow through the Shatter Belt and chip ore. ---
  ship.mining = false;
  const belt = siteById(world, 'belt');
  const inBelt = Math.hypot(ship.x - belt.x, ship.y - belt.y) < belt.radius + 40;
  if (inBelt && speed < cfg.mineSpeedMax && state.ore < cfg.cargoMax && !state.modal) {
    let rock = null;
    let rockD = Infinity;
    for (const a of world.asteroids) {
      if (a.ore <= 0) continue;
      const d = Math.hypot(a.x - ship.x, a.y - ship.y) - a.r;
      if (d < cfg.mineRange && d < rockD) {
        rockD = d;
        rock = a;
      }
    }
    if (rock) {
      ship.mining = true;
      ship.miningRock = rock;
      ship.miningProgress += dt / cfg.mineSecondsPerOre;
      if (ship.miningProgress >= 1) {
        ship.miningProgress = 0;
        rock.ore -= 1;
        state.ore += 1;
        events.push({ type: 'mined', rock });
      }
    }
  }
  if (!ship.mining) ship.miningProgress = 0;

  // --- Scooping: drift slow through Nym's high clouds for free fuel. ---
  const nym = siteById(world, 'nym');
  const nymDist = Math.hypot(ship.x - nym.x, ship.y - nym.y) - nym.radius;
  const wasScooping = ship.scooping;
  ship.scooping = nymDist < cfg.scoopRangeBonus && speed < cfg.scoopSpeedMax && state.fuel < cfg.fuelMax && !state.modal;
  if (ship.scooping) {
    state.fuel = Math.min(cfg.fuelMax, state.fuel + cfg.scoopFuelPerSecond * dt);
    if (!wasScooping) events.push({ type: 'scoop-start' });
  } else if (wasScooping) {
    events.push({ type: 'scoop-stop' });
  }

  // --- Stranded: no fuel, barely moving, nowhere near the Anchorage. ---
  const home = siteById(world, 'anchorage');
  const homeDist = Math.hypot(ship.x - home.x, ship.y - home.y) - home.radius;
  const adrift = state.fuel <= 0 && speed < cfg.strandedSpeed && homeDist > cfg.dockRange;
  if (adrift && !ship.stranded) {
    ship.stranded = true;
    events.push({ type: 'stranded' });
  } else if (!adrift) {
    ship.stranded = false;
  }

  return events;
}

// Docking: close to the Anchorage and slow. Trading happens in scan.js.
export function isDocked(ship, world) {
  const home = siteById(world, 'anchorage');
  const d = Math.hypot(ship.x - home.x, ship.y - home.y) - home.radius;
  return d < CONFIG.dockRange && Math.hypot(ship.vx, ship.vy) < 90;
}

// Move the comet a little each step; it leaves the sector after Sol 4.
export function updateComet(world, state, dt) {
  const comet = siteById(world, 'comet');
  if (!comet || comet.gone) return;
  comet.x += comet.vx * dt;
  comet.y += comet.vy * dt;
  if (state.sol > CONFIG.cometLeavesAfterSol) {
    comet.gone = true;
  }
}
