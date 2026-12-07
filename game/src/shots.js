// shots.js — URL presets for reproducible screenshots (?shot=start|play|
// discovery|end, ?seed=N). These are not cheats: they only place the ship,
// set the resources and write the log entries a real play session would
// have produced by that point, then let the game's own code render the frame.
// Real play never reads these parameters.
import { resolveScan } from './scan.js';
import { siteById } from './world.js';

function setLog(state, entries) {
  state.log = entries.map(([sol, time, text, kind]) => ({ sol, time, text, kind }));
}

function chartQuietly(state, world, id) {
  const site = siteById(world, id);
  if (!site || site.charted) return;
  site.charted = true;
  state.discoveries += 1;
  state.data += site.data;
  state.credits += site.credits;
}

export function readShotParams() {
  const q = new URLSearchParams(window.location.search);
  return {
    shot: q.get('shot') || null,
    seed: q.get('seed') ? Number(q.get('seed')) : null,
  };
}

// Apply a preset to a fresh {world, ship, state}. Returns the shot name.
export function applyShot(shot, world, ship, state) {
  if (shot === 'start') {
    state.phase = 'playing';
    state.fuel = 96;
    state.credits = 40;
    state.ore = 0;
    state.data = 0;
    state.sol = 1;
    state.solMinutes = 6 * 60 + 22;
    ship.navTarget = { x: siteById(world, 'kess').x, y: siteById(world, 'kess').y, siteId: 'kess' };
    setLog(state, [
      [1, 'Sol 1 · 06:22', 'Departed Lantern Anchorage. Course laid for Kess.', 'info'],
      [1, 'Sol 1 · 06:05', 'Survey orders received: chart all ten sites of the Ember Reach.', 'info'],
    ]);
    return 'start';
  }

  if (shot === 'play') {
    // Mid-flight: three sites charted, hauling ore, burning toward Virelle.
    // The ship sits between Kess and Virelle so both planets are in frame.
    state.phase = 'playing';
    state.fuel = 62;
    state.credits = 40;
    state.ore = 4;
    state.data = 0;
    state.sol = 1;
    state.solMinutes = 14 * 60 + 30;
    chartQuietly(state, world, 'kess');
    chartQuietly(state, world, 'belt');
    chartQuietly(state, world, 'thren');
    const virelle = siteById(world, 'virelle');
    ship.x = virelle.x - 260;
    ship.y = virelle.y + 200;
    ship.vx = 155;
    ship.vy = -120;
    ship.heading = Math.atan2(-120, 155);
    ship.navTarget = { x: virelle.x, y: virelle.y, siteId: 'virelle' };
    setLog(state, [
      [1, 'Sol 1 · 14:30', 'Charted Thren — a green glint far below the ice.', 'discovery'],
      [1, 'Sol 1 · 11:12', 'Mined 4 ore in the Shatter Belt. Holds are filling.', 'info'],
      [1, 'Sol 1 · 09:40', 'Charted Kess — buried riverbeds under the rust dunes.', 'discovery'],
      [1, 'Sol 1 · 06:22', 'Departed Lantern Anchorage. Course laid for Kess.', 'info'],
    ]);
    return 'play';
  }

  if (shot === 'discovery') {
    // The scan of the Pale Anomaly has just completed and its choice is open.
    state.phase = 'playing';
    state.fuel = 71;
    state.credits = 210;
    state.ore = 2;
    state.data = 128;
    state.sol = 2;
    state.solMinutes = 9 * 60 + 5;
    chartQuietly(state, world, 'kess');
    chartQuietly(state, world, 'virelle');
    chartQuietly(state, world, 'ostra');
    chartQuietly(state, world, 'nym');
    const anomaly = siteById(world, 'anomaly');
    ship.x = anomaly.x - anomaly.radius - 150;
    ship.y = anomaly.y + 90;
    ship.vx = 0;
    ship.vy = 0;
    ship.heading = Math.atan2(anomaly.y - ship.y, anomaly.x - ship.x);
    // Chart it through the real resolution path, then reopen the choice
    // the scan produced, so the frame shows the event as the game shows it.
    resolveScan(state, world, anomaly);
    state.modal = { kind: 'choice', site: anomaly, event: anomaly.event };
    state.phase = 'playing';
    setLog(state, [
      [2, 'Sol 2 · 09:05', 'Charted The Pale Anomaly — it answers a scan with a scan of its own.', 'discovery'],
      [2, 'Sol 2 · 07:48', 'Scooped fuel from Nym’s high clouds. The tanks thank the winds.', 'info'],
      [1, 'Sol 1 · 16:20', 'Charted Ostra — fresh lava fields cooling into glass.', 'discovery'],
      [1, 'Sol 1 · 09:40', 'Charted Kess — buried riverbeds under the rust dunes.', 'discovery'],
    ]);
    return 'discovery';
  }

  if (shot === 'end') {
    // The survey is complete: every site charted, the victory panel up.
    state.phase = 'playing';
    state.fuel = 48;
    state.credits = 486;
    state.ore = 6;
    state.data = 262;
    state.sol = 3;
    state.solMinutes = 18 * 60 + 20;
    for (const site of world.sites) {
      if (!site.charted) chartQuietly(state, world, site.id);
    }
    const anchorage = siteById(world, 'anchorage');
    ship.x = anchorage.x + 260;
    ship.y = anchorage.y - 140;
    ship.vx = 0;
    ship.vy = 0;
    ship.heading = Math.PI;
    state.victoryShown = true;
    state.phase = 'victory';
    setLog(state, [
      [3, 'Sol 3 · 18:20', 'Survey complete — every site in the Ember Reach is charted.', 'discovery'],
      [3, 'Sol 3 · 15:02', "Charted Ilyra's Tear — volatiles the labs have never seen.", 'discovery'],
      [3, 'Sol 3 · 11:40', 'Sold 6 ore for 48 credits at the Anchorage.', 'info'],
      [2, 'Sol 2 · 09:05', 'Charted The Pale Anomaly — it answers a scan with a scan of its own.', 'discovery'],
      [1, 'Sol 1 · 16:20', 'Charted Ostra — fresh lava fields cooling into glass.', 'discovery'],
      [1, 'Sol 1 · 09:40', 'Charted Kess — buried riverbeds under the rust dunes.', 'discovery'],
    ]);
    return 'end';
  }

  return null;
}
