// scan.js — what the survey means: the ship's log, the rewards for charting
// a site, the choice events at the wreck and the anomaly, trading at the
// Anchorage, and the score when the sector is fully charted.
import { CONFIG } from './config.js';
import { chartedCount, remainingCount, siteById } from './world.js';

export function createState() {
  return {
    phase: 'title', // title | playing | victory | gameover
    paused: false,
    fuel: CONFIG.fuelMax,
    credits: 40,    // enough for a first top-up; the rest must be earned
    ore: 0,
    data: 0,
    sol: 1,
    solMinutes: 6 * 60, // the survey starts at 06:00 on Sol 1
    log: [],
    modal: null,     // {kind: 'choice'|'stranded'|'docked'|'victory', ...} or null
    toast: null,     // {text, until} — a short banner under the top bar
    victoryShown: false,
    muted: false,
    elapsedReal: 0,
    discoveries: 0,
  };
}

// The clock: minutesPerRealSecond game-minutes pass per real second.
export function advanceClock(state, dt) {
  state.elapsedReal += dt;
  state.solMinutes += CONFIG.minutesPerRealSecond * dt;
  while (state.solMinutes >= 24 * 60) {
    state.solMinutes -= 24 * 60;
    state.sol += 1;
    addLog(state, `Sol ${state.sol} begins. The Reach keeps turning.`, 'info');
  }
}

export function clockText(state) {
  const h = Math.floor(state.solMinutes / 60);
  const m = Math.floor(state.solMinutes % 60);
  return `Sol ${state.sol} · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function addLog(state, text, kind = 'info') {
  state.log.unshift({ sol: state.sol, time: clockText(state), text, kind });
  if (state.log.length > 40) state.log.length = 40;
}

export function setToast(state, text, seconds = 3.5) {
  state.toast = { text, until: state.elapsedReal + seconds };
}

// Charting a site: the scan completes, the rewards land, and the log records
// what was found. Sites with an event open a choice instead of paying out
// their full reward at once — the choice pays the rest.
export function resolveScan(state, world, site) {
  site.charted = true;
  state.discoveries += 1;
  state.data += site.data;
  state.credits += site.credits;
  addLog(state, `Charted ${site.name} — ${site.detail}`, 'discovery');
  setToast(state, `Charted ${site.name}  ·  +${site.data} data, +${site.credits} credits`);
  if (site.event && !site.eventDone) {
    state.modal = { kind: 'choice', site, event: site.event };
  }
  if (chartedCount(world) === remainingCount(world) && !state.victoryShown) {
    state.victoryShown = true;
    state.phase = 'victory';
    addLog(state, 'Survey complete — every site in the Ember Reach is charted.', 'discovery');
  }
  return site.event && !site.eventDone;
}

// A choice at a site event: apply the option's effects and close the modal.
export function applyChoice(state, site, optionIndex) {
  const option = site.event.options[optionIndex];
  if (!option) return;
  site.eventDone = true;
  state.data += option.data;
  state.credits += option.credits;
  state.fuel = Math.max(0, Math.min(CONFIG.fuelMax, state.fuel + option.fuel));
  state.solMinutes += option.hours * 60;
  addLog(state, `${site.name}: ${option.label} — +${option.data} data, +${option.credits} credits.`, 'discovery');
  setToast(state, `${option.label}  ·  +${option.data} data, +${option.credits} credits`);
  state.modal = null;
}

// Trading at Lantern Anchorage. Docked means close and slow (see ship.js).
export function openDock(state, world) {
  state.modal = { kind: 'docked' };
}

export function buyFuel(state, amount) {
  const cost = Math.ceil(amount * CONFIG.fuelPrice);
  const room = CONFIG.fuelMax - state.fuel;
  const buy = Math.min(amount, room);
  const pay = Math.ceil(buy * CONFIG.fuelPrice);
  if (buy <= 0 || state.credits < pay) return false;
  state.fuel += buy;
  state.credits -= pay;
  addLog(state, `Bought ${buy} fuel for ${pay} credits at the Anchorage.`, 'info');
  return true;
}

export function sellOre(state) {
  if (state.ore <= 0) return false;
  const earned = state.ore * CONFIG.oreSellPrice;
  addLog(state, `Sold ${state.ore} ore for ${earned} credits at the Anchorage.`, 'info');
  state.credits += earned;
  state.ore = 0;
  return true;
}

// Rescue when stranded: a tug tows the skiff home for a fee.
export function rescue(state, ship, world) {
  if (state.credits < CONFIG.rescueCost) return false;
  state.credits -= CONFIG.rescueCost;
  state.fuel = CONFIG.rescueFuel;
  const home = siteById(world, 'anchorage');
  ship.x = home.x + home.radius + 120;
  ship.y = home.y;
  ship.vx = 0;
  ship.vy = 0;
  ship.stranded = false;
  ship.navTarget = null;
  state.modal = null;
  addLog(state, `Tug towed the skiff home — ${CONFIG.rescueCost} credits, ${CONFIG.rescueFuel} fuel aboard.`, 'warning');
  return true;
}

export function score(state) {
  return Math.round(state.credits + state.data * 2 + state.fuel + state.ore * CONFIG.oreSellPrice);
}

export function rankTitle(points) {
  if (points >= 1200) return 'Master Surveyor of the Reach';
  if (points >= 800) return 'Seasoned Chart-Maker';
  if (points >= 450) return 'Journeyman Drifter';
  return 'Greenhorn Stargazer';
}
