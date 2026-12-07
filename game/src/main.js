// main.js — the bootstrap and the game loop: it owns the canvas, the clock,
// the particles, and the wiring between input, simulation and rendering.
// The rules live in ship.js and scan.js; the pictures live in render.js.
import { CONFIG } from './config.js';
import { attachInput, createInput, drainClicks, wasPressed } from './input.js';
import { createAudio, playClick, playDiscovery, playDock, playMine, playScanTick, playWarning, setMuted, setThrustHum, unlockAudio } from './audio.js';
import { addLog, advanceClock, applyChoice, buyFuel, createState, openDock, rescue, resolveScan, sellOre, setToast } from './scan.js';
import { createShip, isDocked, updateComet, updateShip } from './ship.js';
import { applyShot, readShotParams } from './shots.js';
import { buildWorld, siteById } from './world.js';
import { createView, drawGame, modalLayout, updateCamera } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const view = createView();
const input = createInput();
const audio = createAudio();
attachInput(input, canvas);

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  view.w = window.innerWidth;
  view.h = window.innerHeight;
  canvas.width = Math.floor(view.w * dpr);
  canvas.height = Math.floor(view.h * dpr);
  canvas.style.width = `${view.w}px`;
  canvas.style.height = `${view.h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function newGame() {
  const params = readShotParams();
  const seed = params.seed ?? CONFIG.defaultSeed;
  const world = buildWorld(seed);
  const ship = createShip(world);
  const state = createState();
  const fx = { particles: [], rings: [] };
  const game = { world, ship, state, fx, view, time: 0, cometGoneLogged: false, lastLogLength: 0 };
  if (params.shot) applyShot(params.shot, world, ship, state);
  updateCamera(view, ship, state);
  return game;
}

let game = newGame();
let lastNow = performance.now();

function announceLog() {
  if (!statusEl) return;
  if (game.state.log.length !== game.lastLogLength) {
    game.lastLogLength = game.state.log.length;
    const latest = game.state.log[0];
    if (latest) statusEl.textContent = latest.text;
  }
}

// --- particles ---
function emitThrust(game, dt) {
  const { ship, fx } = game;
  if (!ship.thrusting) return;
  const bx = ship.x - Math.cos(ship.heading) * 14;
  const by = ship.y - Math.sin(ship.heading) * 14;
  for (let i = 0; i < 2; i++) {
    fx.particles.push({
      x: bx + (Math.random() - 0.5) * 6,
      y: by + (Math.random() - 0.5) * 6,
      vx: -ship.thrustDirX * 90 + (Math.random() - 0.5) * 40,
      vy: -ship.thrustDirY * 90 + (Math.random() - 0.5) * 40,
      life: 0.45,
      maxLife: 0.45,
      size: 2 + Math.random() * 2.5,
      color: Math.random() < 0.5 ? '#ff9a3c' : '#ffe9a8',
    });
  }
}

function emitMining(game) {
  const { ship, fx } = game;
  if (!ship.mining || !ship.miningRock) return;
  const rock = ship.miningRock;
  fx.particles.push({
    x: rock.x + (Math.random() - 0.5) * rock.r,
    y: rock.y + (Math.random() - 0.5) * rock.r,
    vx: (Math.random() - 0.5) * 60,
    vy: (Math.random() - 0.5) * 60,
    life: 0.5,
    maxLife: 0.5,
    size: 1.5 + Math.random() * 2,
    color: '#ffc46b',
  });
}

function updateFx(game, dt) {
  const { fx } = game;
  for (const p of fx.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  fx.particles = fx.particles.filter((p) => p.life > 0);
  for (const r of fx.rings) r.life -= dt;
  fx.rings = fx.rings.filter((r) => r.life > 0);
  if (fx.particles.length > 400) fx.particles.splice(0, fx.particles.length - 400);
}

// --- clicks ---
function handleClick(game, click) {
  const { world, ship, state, view } = game;
  unlockAudio(audio);
  if (state.phase === 'title') {
    state.phase = 'playing';
    addLog(state, 'Departed Lantern Anchorage. The survey begins.', 'info');
    playClick(audio);
    return;
  }
  if (state.modal) {
    const layout = modalLayout(view, state.modal, state);
    for (const b of layout.buttons) {
      if (b.disabled) continue;
      if (click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h) {
        activateModalButton(game, b.id);
        return;
      }
    }
    return; // clicks outside a modal do nothing while it is open
  }
  if (state.phase !== 'playing' || state.paused) return;
  if (click.button === 2) {
    ship.navTarget = null;
    return;
  }
  // World coordinates of the click.
  const wx = click.x + view.x;
  const wy = click.y + view.y;
  // A click on a site plots a course to it; anywhere else plots a point.
  let targetSite = null;
  let targetD = Infinity;
  for (const site of world.sites) {
    if (site.gone) continue;
    const d = Math.hypot(site.x - wx, site.y - wy);
    if (d < site.radius + 50 && d < targetD) {
      targetD = d;
      targetSite = site;
    }
  }
  if (targetSite) {
    ship.navTarget = { x: targetSite.x, y: targetSite.y, siteId: targetSite.id };
    setToast(state, `Course plotted — ${targetSite.name}`);
  } else {
    ship.navTarget = { x: wx, y: wy };
  }
  playClick(audio);
}

function activateModalButton(game, id) {
  const { state, ship, world } = game;
  const modal = state.modal;
  if (!modal) return;
  playClick(audio);
  if (modal.kind === 'choice') {
    const index = Number(id.split('-')[1]);
    applyChoice(state, modal.site, index);
    playDiscovery(audio);
  } else if (modal.kind === 'docked') {
    if (id === 'buy-25') buyFuel(state, 25);
    else if (id === 'buy-50') buyFuel(state, 50);
    else if (id === 'sell-ore') sellOre(state);
    else if (id === 'undock') state.modal = null;
    playDock(audio);
  } else if (modal.kind === 'stranded') {
    if (id === 'rescue') {
      if (rescue(state, ship, world)) playDock(audio);
    } else if (id === 'abandon') {
      state.modal = null;
      state.phase = 'gameover';
      playWarning(audio);
    }
  }
}

// --- keyboard ---
// Returns the game to keep using: R restarts, so it may return a fresh one.
function handleKeys(g) {
  const { state, ship, world } = g;
  if (wasPressed(input, 'Enter')) {
    unlockAudio(audio);
    if (state.phase === 'title') {
      state.phase = 'playing';
      addLog(state, 'Departed Lantern Anchorage. The survey begins.', 'info');
    } else if (state.phase === 'victory') {
      state.phase = 'playing';
    }
  }
  if (wasPressed(input, 'KeyR')) {
    if (state.phase !== 'title') {
      return newGame();
    }
  }
  if (wasPressed(input, 'KeyP') && state.phase === 'playing' && !state.modal) {
    state.paused = !state.paused;
  }
  if (wasPressed(input, 'KeyM')) {
    state.muted = !state.muted;
    setMuted(audio, state.muted);
  }
  if (wasPressed(input, 'KeyE') && state.phase === 'playing' && !state.modal && !state.paused) {
    if (isDocked(ship, world)) {
      openDock(state, world);
      playDock(audio);
    }
  }
  if (wasPressed(input, 'Escape') && state.modal) {
    if (state.modal.kind === 'docked') state.modal = null;
  }
  // Modal shortcuts.
  if (state.modal) {
    if (state.modal.kind === 'choice') {
      if (wasPressed(input, 'Digit1')) activateModalButton(g, 'choice-0');
      if (wasPressed(input, 'Digit2')) activateModalButton(g, 'choice-1');
    } else if (state.modal.kind === 'docked') {
      if (wasPressed(input, 'Digit1')) activateModalButton(g, 'buy-25');
      if (wasPressed(input, 'Digit2')) activateModalButton(g, 'buy-50');
      if (wasPressed(input, 'Digit3')) activateModalButton(g, 'sell-ore');
      if (wasPressed(input, 'Digit4')) activateModalButton(g, 'undock');
    } else if (state.modal.kind === 'stranded') {
      if (wasPressed(input, 'Digit1')) activateModalButton(g, 'rescue');
      if (wasPressed(input, 'Digit2')) activateModalButton(g, 'abandon');
    }
  }
  return g;
}

// --- ship events ---
function handleShipEvents(game, events) {
  const { state, ship, world } = game;
  for (const event of events) {
    if (event.type === 'fuel-empty') {
      addLog(state, 'Fuel exhausted — drifting on momentum.', 'warning');
      setToast(state, 'OUT OF FUEL — drift to a station or call a tug');
      playWarning(audio);
    } else if (event.type === 'arrived' && event.siteId) {
      const site = siteById(world, event.siteId);
      if (site) setToast(state, `Arrived at ${site.name}`);
    } else if (event.type === 'scan-complete') {
      const site = event.site;
      game.fx.rings.push({ x: site.x, y: site.y, r0: site.radius, r1: site.radius + 120, life: 0.9, maxLife: 0.9, color: '#8fe3ff' });
      const hadEvent = resolveScan(state, world, site);
      playDiscovery(audio);
      if (!hadEvent && site.id === 'comet') {
        // The comet is a find worth remembering.
        setToast(state, `Charted ${site.name}  ·  +${site.data} data, +${site.credits} credits`);
      }
    } else if (event.type === 'mined') {
      playMine(audio);
      emitMining(game);
    } else if (event.type === 'scoop-start') {
      setToast(state, 'Scooping fuel from Nym’s clouds…');
    } else if (event.type === 'stranded') {
      state.modal = { kind: 'stranded' };
      addLog(state, 'Adrift, out of fuel. The Anchorage can send a tug.', 'warning');
      playWarning(audio);
    }
  }
}

// --- the loop ---
function frame(now) {
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  game.time += dt;

  for (const click of drainClicks(input)) handleClick(game, click);
  game = handleKeys(game);

  const { state, ship, world } = game;
  const simulating = state.phase === 'playing' && !state.paused && !state.modal;
  if (simulating) {
    advanceClock(state, dt);
    updateComet(world, state, dt);
    const comet = siteById(world, 'comet');
    if (comet && comet.gone && !game.cometGoneLogged) {
      game.cometGoneLogged = true;
      addLog(state, "Ilyra's Tear has left the sector, tail and all.", 'info');
    }
    const events = updateShip(ship, world, state, dt, input);
    handleShipEvents(game, events);
    // A scan tick sound while the beam is held.
    if (ship.scanTarget && Math.random() < dt * 6) playScanTick(audio);
    emitThrust(game, dt);
    emitMining(game);
  }
  updateFx(game, dt);
  setThrustHum(audio, simulating && ship.thrusting && !state.muted);
  updateCamera(view, ship, state);
  drawGame(ctx, game);
  announceLog();
  requestAnimationFrame(frame);
}

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

// A small hook for automated play-testing (and for curious players poking
// around in the console): the live game object, read-only by convention.
window.__emberDrift = {
  get game() {
    return game;
  },
};

requestAnimationFrame(frame);
