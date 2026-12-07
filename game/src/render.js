// render.js — everything the eye sees, drawn on one canvas: the sector, the
// ship, the HUD with its resource figures and the ship's log, the minimap,
// and the title, choice, dock, victory and game-over overlays.
// It never changes game state; main.js owns the simulation.
import { CONFIG, PALETTE } from './config.js';
import { chartedCount, nearestSite, remainingCount, siteById } from './world.js';
import { mulberry32, randFloat } from './random.js';
import { clockText, rankTitle, score } from './scan.js';

// ---- view: world coordinates to screen pixels ----
export function createView() {
  return { x: 0, y: 0, w: 1280, h: 800 };
}

export function updateCamera(view, ship, state) {
  // While a modal is open, frame the ship to the lower right of it so the
  // ship and the site it is visiting stay visible beside the panel.
  const cx = state && state.modal ? ship.x - 360 : ship.x;
  const cy = state && state.modal ? ship.y - 140 : ship.y;
  view.x = Math.max(0, Math.min(CONFIG.worldWidth - view.w, cx - view.w / 2));
  view.y = Math.max(0, Math.min(CONFIG.worldHeight - view.h, cy - view.h / 2));
  if (CONFIG.worldWidth < view.w) view.x = (CONFIG.worldWidth - view.w) / 2;
  if (CONFIG.worldHeight < view.h) view.y = (CONFIG.worldHeight - view.h) / 2;
}

function wrap(v, m) {
  return ((v % m) + m) % m;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ---- the sector ----

function drawBackground(ctx, view, world, time) {
  const g = ctx.createLinearGradient(0, 0, 0, view.h);
  g.addColorStop(0, PALETTE.spaceTop);
  g.addColorStop(1, PALETTE.spaceBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, view.w, view.h);

  // Nebula clouds, fixed in the world.
  for (const n of world.nebulae) {
    const sx = n.x - view.x;
    const sy = n.y - view.y;
    if (sx < -n.r || sx > view.w + n.r || sy < -n.r || sy > view.h + n.r) continue;
    const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r);
    rg.addColorStop(0, n.colour);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(sx - n.r, sy - n.r, n.r * 2, n.r * 2);
  }

  // Stars, three parallax layers that drift slower than the world.
  for (const s of world.stars) {
    const par = [0.25, 0.5, 1][s.layer];
    const sx = wrap(s.x - view.x * par, view.w + 80) - 40;
    const sy = wrap(s.y - view.y * par, view.h + 80) - 40;
    const tw = 0.55 + 0.45 * Math.sin(time * 1.6 + s.twinkle);
    ctx.globalAlpha = tw * (0.5 + s.layer * 0.25);
    ctx.fillStyle = s.tint;
    ctx.beginPath();
    ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlanet(ctx, site, sx, sy, time) {
  const r = site.radius;
  const rng = mulberry32(worldSeed(site));
  const [c1, c2, c3] = site.palette;
  const g = ctx.createRadialGradient(sx - r * 0.4, sy - r * 0.45, r * 0.1, sx, sy, r * 1.05);
  g.addColorStop(0, c2);
  g.addColorStop(0.55, c1);
  g.addColorStop(1, c3);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();

  // Atmosphere glow.
  ctx.strokeStyle = hexWithAlpha(c2, 0.5);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(sx, sy, r + 2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.clip();
  if (site.kind === 'gasgiant') {
    // Horizontal storm bands.
    for (let i = 0; i < 7; i++) {
      const by = sy - r + ((i + 0.5) / 7) * r * 2 + Math.sin(time * 0.1 + i) * 2;
      ctx.fillStyle = i % 2 ? hexWithAlpha(c3, 0.35) : hexWithAlpha('#ffffff', 0.10);
      ctx.fillRect(sx - r, by - r * 0.09, r * 2, r * 0.18);
    }
    // The great storm: one pale oval that slowly circles.
    const stormX = sx + Math.cos(time * 0.05) * r * 0.45;
    const stormY = sy + r * 0.35;
    ctx.fillStyle = hexWithAlpha('#ffe9c9', 0.5);
    ctx.beginPath();
    ctx.ellipse(stormX, stormY, r * 0.28, r * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Craters and dark patches, placed by the site's own seed.
    for (let i = 0; i < 9; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * r * 0.75;
      const cx = sx + Math.cos(a) * d;
      const cy = sy + Math.sin(a) * d;
      const cr = r * (0.06 + rng() * 0.1);
      ctx.fillStyle = hexWithAlpha(c3, 0.55);
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hexWithAlpha('#ffffff', 0.14);
      ctx.beginPath();
      ctx.arc(cx - cr * 0.25, cy - cr * 0.25, cr * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    // A terminator: the night side darkens on the lower right.
    const night = ctx.createLinearGradient(sx - r, sy - r, sx + r, sy + r);
    night.addColorStop(0.45, 'rgba(0,0,0,0)');
    night.addColorStop(1, 'rgba(2,4,12,0.5)');
    ctx.fillStyle = night;
    ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
  }
  ctx.restore();

  // Nym's ring.
  if (site.kind === 'gasgiant') {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.35);
    ctx.strokeStyle = 'rgba(232, 200, 150, 0.55)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.65, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 200, 150, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.85, r * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function worldSeed(site) {
  let h = 2166136261;
  for (let i = 0; i < site.id.length; i++) {
    h ^= site.id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hexWithAlpha(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function drawStation(ctx, site, sx, sy, time) {
  const r = site.radius;
  // Rotating docking ring.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(time * 0.15);
  ctx.strokeStyle = '#8fa0c8';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffc46b';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Hub and spokes.
  ctx.strokeStyle = '#5d6f96';
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(a) * r * 0.72, sy + Math.sin(a) * r * 0.72);
    ctx.stroke();
  }
  const hg = ctx.createRadialGradient(sx - 8, sy - 8, 2, sx, sy, r * 0.34);
  hg.addColorStop(0, '#e8ecff');
  hg.addColorStop(1, '#5d6f96');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(sx, sy, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  // The lantern: a slow, warm blink.
  const blink = 0.5 + 0.5 * Math.sin(time * 2.2);
  ctx.fillStyle = `rgba(255, 196, 107, ${0.55 + blink * 0.45})`;
  ctx.beginPath();
  ctx.arc(sx, sy, 5 + blink * 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawDerelict(ctx, site, sx, sy, time) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.sin(time * site.spin * 4) * 0.35);
  ctx.fillStyle = '#6b5a4a';
  ctx.strokeStyle = '#3d332a';
  ctx.lineWidth = 2;
  // Broken hull: two plates drifting apart.
  roundRect(ctx, -30, -12, 46, 24, 4);
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, 4, 4, 34, 16, 4);
  ctx.fill();
  ctx.stroke();
  // A dead antenna, and the one light that still ticks.
  ctx.strokeStyle = '#8fa0c8';
  ctx.beginPath();
  ctx.moveTo(18, -8);
  ctx.lineTo(30, -26);
  ctx.stroke();
  const tick = Math.sin(time * 3) > 0.6;
  ctx.fillStyle = tick ? '#ff7d6b' : '#5c2a24';
  ctx.beginPath();
  ctx.arc(30, -26, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAnomaly(ctx, site, sx, sy, time) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 1.4);
  for (let i = 3; i >= 1; i--) {
    const rr = site.radius * (0.35 + i * 0.28) * (0.9 + pulse * 0.12);
    ctx.strokeStyle = `rgba(190, 220, 255, ${0.5 - i * 0.12})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, rr, time * 0.3, time * 0.3 + Math.PI * 1.4);
    ctx.stroke();
  }
  const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 16);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.4, 'rgba(180,210,255,0.55)');
  g.addColorStop(1, 'rgba(180,210,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sx, sy, 16 + pulse * 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawComet(ctx, site, sx, sy) {
  const tx = -site.vx * 6;
  const ty = -site.vy * 6;
  const g = ctx.createLinearGradient(sx, sy, sx + tx, sy + ty);
  g.addColorStop(0, 'rgba(200,230,255,0.7)');
  g.addColorStop(1, 'rgba(200,230,255,0)');
  ctx.strokeStyle = g;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + tx, sy + ty);
  ctx.stroke();
  ctx.fillStyle = '#e8f4ff';
  ctx.beginPath();
  ctx.arc(sx, sy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,210,255,0.6)';
  ctx.beginPath();
  ctx.arc(sx, sy, 15, 0, Math.PI * 2);
  ctx.fill();
}

function drawAsteroids(ctx, world, view, time) {
  for (const a of world.asteroids) {
    const sx = a.x - view.x;
    const sy = a.y - view.y;
    if (sx < -30 || sx > view.w + 30 || sy < -30 || sy > view.h + 30) continue;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a.rot + time * a.spin);
    ctx.beginPath();
    for (let i = 0; i < a.verts.length; i++) {
      const ang = (i / a.verts.length) * Math.PI * 2;
      const rr = a.r * a.verts[i];
      if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = '#7a6a58';
    ctx.fill();
    ctx.strokeStyle = '#4a4036';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    if (a.ore > 0) {
      ctx.fillStyle = '#ffc46b';
      ctx.beginPath();
      ctx.arc(sx + a.r * 0.3, sy - a.r * 0.3, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSiteLabel(ctx, site, sx, sy, ship) {
  const d = Math.hypot(site.x - ship.x, site.y - ship.y);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = site.charted ? PALETTE.hudGold : PALETTE.hudText;
  ctx.fillText(site.name.toUpperCase(), sx, sy + site.radius + 18);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  const tag = site.charted ? 'CHARTED ✓' : `${Math.round(d)} km — press E to scan`;
  ctx.fillText(tag, sx, sy + site.radius + 33);
}

function drawShip(ctx, ship, time) {
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.heading);
  // Engine flame, flickering while thrusting.
  if (ship.thrusting) {
    const flick = 0.75 + Math.random() * 0.5;
    const len = 26 * flick;
    const g = ctx.createLinearGradient(-12, 0, -12 - len, 0);
    g.addColorStop(0, PALETTE.thrustCore);
    g.addColorStop(0.5, PALETTE.thrustOuter);
    g.addColorStop(1, 'rgba(255,122,46,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-12, -5);
    ctx.lineTo(-12 - len, 0);
    ctx.lineTo(-12, 5);
    ctx.closePath();
    ctx.fill();
  }
  // The skiff: a long dart with swept wings, a gold keel line, glass nose.
  ctx.fillStyle = PALETTE.shipHull;
  ctx.strokeStyle = '#5d6f96';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(-8, -7);
  ctx.lineTo(-14, -14);
  ctx.lineTo(-10, -4);
  ctx.lineTo(-14, 0);
  ctx.lineTo(-10, 4);
  ctx.lineTo(-14, 14);
  ctx.lineTo(-8, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = PALETTE.shipTrim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-12, 0);
  ctx.stroke();
  ctx.fillStyle = PALETTE.shipGlass;
  ctx.beginPath();
  ctx.arc(8, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();
  // Nav light, blinking.
  if (Math.sin(time * 4) > 0) {
    ctx.fillStyle = '#ff5d5d';
    ctx.beginPath();
    ctx.arc(-12, -13, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Particles and scan rings, drawn in world space (the caller has already
// translated by the camera), so positions are used as they stand.
function drawFx(ctx, fx) {
  for (const p of fx.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const r of fx.rings) {
    const t = 1 - r.life / r.maxLife;
    ctx.globalAlpha = Math.max(0, 1 - t);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * t, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ---- HUD ----

function drawTopBar(ctx, view, state, world) {
  const W = view.w;
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.fillRect(0, 0, W, 46);
  ctx.fillStyle = PALETTE.hudBorder;
  ctx.fillRect(0, 46, W, 1);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudGold;
  ctx.fillText('EMBER DRIFT', 14, 24);

  // Fuel gauge.
  const fx = 150;
  const fw = 170;
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('FUEL', fx, 15);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  roundRect(ctx, fx, 22, fw, 12, 6);
  ctx.fill();
  const fuelFrac = state.fuel / CONFIG.fuelMax;
  const low = state.fuel <= CONFIG.fuelLowWarn;
  ctx.fillStyle = low && Math.sin(state.elapsedReal * 6) > 0 ? '#ff9d8a' : (low ? PALETTE.fuelLow : PALETTE.fuelFull);
  if (fuelFrac > 0) {
    roundRect(ctx, fx, 22, Math.max(8, fw * fuelFrac), 12, 6);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '600 13px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`${Math.round(state.fuel)}`, fx + fw + 8, 29);

  // Resource figures, monospace so they read at a glance.
  const figures = [
    ['CREDITS', `${state.credits}`, PALETTE.hudGold],
    ['ORE', `${state.ore}/${CONFIG.cargoMax}`, '#d8b48a'],
    ['DATA', `${state.data}`, PALETTE.hudGreen],
    ['CHARTED', `${chartedCount(world)}/${remainingCount(world)}`, PALETTE.hudText],
    ['TIME', clockText(state), PALETTE.hudText],
  ];
  let x = fx + fw + 70;
  for (const [label, value, colour] of figures) {
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(label, x, 15);
    ctx.font = '600 14px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = colour;
    ctx.fillText(value, x, 32);
    x += ctx.measureText(label).width + 46;
  }
}

function drawObjective(ctx, view, state, world) {
  const comet = siteById(world, 'comet');
  let line = `Survey the Ember Reach — ${chartedCount(world)} of ${remainingCount(world)} sites charted.`;
  if (comet && !comet.charted && !comet.gone) {
    const solsLeft = Math.max(0, CONFIG.cometLeavesAfterSol - state.sol + 1);
    line += `  ·  Ilyra's Tear leaves in ${solsLeft} sol${solsLeft === 1 ? '' : 's'}!`;
  } else if (comet && comet.gone && !comet.charted) {
    line += `  ·  Ilyra's Tear has left the sector.`;
  }
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(line, 14, 62);
}

function drawLog(ctx, view, state) {
  const w = 288;
  const x = view.w - w - 12;
  const y = 56;
  const maxEntries = 8;
  const entries = state.log.slice(0, maxEntries);
  const lineH = 15;
  const titleH = 26;
  const rowH = 44; // time line + two wrapped text lines, with air between rows
  const h = titleH + entries.length * rowH + 10;
  ctx.fillStyle = PALETTE.hudPanel;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudBorder;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 8);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudGold;
  ctx.fillText("SHIP'S LOG", x + 12, y + 14);

  ctx.font = '12px system-ui, sans-serif';
  entries.forEach((entry, i) => {
    const ey = y + titleH + i * rowH;
    const colour = entry.kind === 'discovery' ? PALETTE.hudGreen
      : entry.kind === 'warning' ? PALETTE.hudRed : PALETTE.hudText;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x + 12, ey + 6, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(entry.time, x + 22, ey + 4);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '12px system-ui, sans-serif';
    const lines = wrapText(ctx, entry.text, w - 34);
    lines.slice(0, 2).forEach((ln, li) => ctx.fillText(ln, x + 22, ey + 18 + li * 13));
  });
}

function drawMinimap(ctx, view, world, ship) {
  const w = CONFIG.minimapWidth;
  const h = CONFIG.minimapHeight;
  const x = view.w - w - 12;
  const y = view.h - h - 12;
  ctx.fillStyle = PALETTE.hudPanel;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudBorder;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 8);
  ctx.stroke();
  const sx = (wx) => x + (wx / CONFIG.worldWidth) * w;
  const sy = (wy) => y + (wy / CONFIG.worldHeight) * h;
  for (const site of world.sites) {
    if (site.gone) continue;
    ctx.fillStyle = site.charted ? PALETTE.hudGold : 'rgba(223,231,255,0.75)';
    ctx.beginPath();
    ctx.arc(sx(site.x), sy(site.y), site.id === 'anchorage' ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // View rectangle.
  ctx.strokeStyle = 'rgba(223,231,255,0.35)';
  ctx.strokeRect(sx(view.x), sy(view.y), (view.w / CONFIG.worldWidth) * w, (view.h / CONFIG.worldHeight) * h);
  // The ship.
  ctx.fillStyle = '#ffffff';
  ctx.save();
  ctx.translate(sx(ship.x), sy(ship.y));
  ctx.rotate(ship.heading);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -4);
  ctx.lineTo(-4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('SECTOR MAP', x + 8, y + 13);
}

function drawHints(ctx, view, state, ship, world) {
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PALETTE.hudDim;
  let hint = 'WASD / arrows — thrust   ·   Click — plot course   ·   E — scan   ·   P — pause   ·   M — sound';
  const near = nearestSite(world, ship.x, ship.y);
  if (near.site && near.edgeDistance <= CONFIG.scanRangeBonus && !near.site.charted) {
    hint = `In range of ${near.site.name} — hold E to scan`;
  }
  ctx.fillText(hint, 14, view.h - 14);
  if (ship.scooping) {
    ctx.fillStyle = PALETTE.hudGreen;
    ctx.fillText('SCOOPING FUEL FROM NYM…', 14, view.h - 34);
  } else if (ship.mining) {
    ctx.fillStyle = PALETTE.hudGold;
    ctx.fillText('MINING ORE…', 14, view.h - 34);
  }
}

function drawToast(ctx, view, state) {
  if (!state.toast || state.elapsedReal > state.toast.until) return;
  ctx.font = '600 14px system-ui, sans-serif';
  const tw = ctx.measureText(state.toast.text).width + 28;
  const x = (view.w - tw) / 2;
  const y = 74;
  ctx.fillStyle = PALETTE.hudPanel;
  roundRect(ctx, x, y, tw, 30, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudBorder;
  roundRect(ctx, x, y, tw, 30, 8);
  ctx.stroke();
  ctx.fillStyle = PALETTE.hudGold;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.toast.text, view.w / 2, y + 16);
  ctx.textAlign = 'left';
}

function drawScanProgress(ctx, ship, view) {
  if (!ship.scanTarget) return;
  const site = ship.scanTarget;
  const sx = site.x - view.x;
  const sy = site.y - view.y;
  ctx.strokeStyle = 'rgba(143,227,255,0.25)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(sx, sy, site.radius + 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.scanRing;
  ctx.beginPath();
  ctx.arc(sx, sy, site.radius + 16, -Math.PI / 2, -Math.PI / 2 + ship.scanProgress * Math.PI * 2);
  ctx.stroke();
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.scanRing;
  ctx.textAlign = 'center';
  ctx.fillText(`SCANNING ${site.name.toUpperCase()}…`, sx, sy - site.radius - 26);
  ctx.textAlign = 'left';
}

function drawNavTarget(ctx, ship, view) {
  if (!ship.navTarget) return;
  const sx = ship.x - view.x;
  const sy = ship.y - view.y;
  const tx = ship.navTarget.x - view.x;
  const ty = ship.navTarget.y - view.y;
  ctx.strokeStyle = PALETTE.targetLine;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = PALETTE.scanRing;
  ctx.beginPath();
  ctx.arc(tx, ty, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tx - 14, ty);
  ctx.lineTo(tx + 14, ty);
  ctx.moveTo(tx, ty - 14);
  ctx.lineTo(tx, ty + 14);
  ctx.stroke();
}

// ---- overlays and modals ----

// One layout function for every modal, shared by the drawing code and the
// click handling in main.js: buttons are {id, label, sub, disabled, x, y, w, h}.
export function modalLayout(view, modal, state) {
  const w = 560;
  const buttons = [];
  let lines = [];
  let title = '';
  let height = 210;
  if (modal.kind === 'choice') {
    title = modal.event.title;
    lines = wrapTextLines(modal.event.text, w - 64);
    height = 150 + lines.length * 18 + modal.event.options.length * 58;
    modal.event.options.forEach((opt, i) => {
      buttons.push({
        id: `choice-${i}`,
        label: opt.label,
        sub: opt.desc,
        key: `${i + 1}`,
        disabled: false,
      });
    });
  } else if (modal.kind === 'docked') {
    title = 'Lantern Anchorage — Docked';
    lines = [
      `Fuel ${Math.round(state.fuel)} / ${CONFIG.fuelMax}  ·  Credits ${state.credits}  ·  Ore ${state.ore} (${state.ore * CONFIG.oreSellPrice} cr if sold)`,
      'The Anchorage buys ore and sells fuel. Top up before the long haul out.',
    ];
    height = 150 + lines.length * 18 + 4 * 52;
    buttons.push(
      { id: 'buy-25', label: 'Buy 25 fuel', sub: '13 credits', key: '1', disabled: state.credits < 13 || state.fuel >= CONFIG.fuelMax },
      { id: 'buy-50', label: 'Buy 50 fuel', sub: '25 credits', key: '2', disabled: state.credits < 25 || state.fuel >= CONFIG.fuelMax },
      { id: 'sell-ore', label: `Sell all ore (${state.ore})`, sub: `${state.ore * CONFIG.oreSellPrice} credits`, key: '3', disabled: state.ore <= 0 },
      { id: 'undock', label: 'Undock', sub: 'back to the drift', key: '4', disabled: false },
    );
  } else if (modal.kind === 'stranded') {
    title = 'Adrift';
    lines = [
      'Out of fuel, drifting, nowhere near help. A tug from the Anchorage can tow you home — for a price.',
      state.credits >= CONFIG.rescueCost
        ? `You have ${state.credits} credits. The tow costs ${CONFIG.rescueCost}.`
        : `You have ${state.credits} credits. The tow costs ${CONFIG.rescueCost} — not enough.`,
    ];
    height = 150 + lines.length * 18 + 2 * 58;
    buttons.push(
      { id: 'rescue', label: 'Call a tug', sub: `${CONFIG.rescueCost} credits, ${CONFIG.rescueFuel} fuel aboard`, key: '1', disabled: state.credits < CONFIG.rescueCost },
      { id: 'abandon', label: 'Abandon the run', sub: 'the survey ends here', key: '2', disabled: false },
    );
  }
  const x = (view.w - w) / 2;
  const y = (view.h - height) / 2;
  let by = y + 96 + lines.length * 18;
  for (const b of buttons) {
    b.x = x + 24;
    b.y = by;
    b.w = w - 48;
    b.h = 46;
    by += 56;
  }
  return { x, y, w, h: height, title, lines, buttons };
}

function wrapTextLines(text, maxWidth) {
  // A tiny canvas is enough to measure with; the real draw uses the same font.
  const c = wrapTextLines.canvas || (wrapTextLines.canvas = document.createElement('canvas'));
  const ctx = c.getContext('2d');
  ctx.font = '14px system-ui, sans-serif';
  return wrapText(ctx, text, maxWidth);
}

function drawModal(ctx, view, state) {
  const modal = state.modal;
  if (!modal) return;
  ctx.fillStyle = 'rgba(2, 4, 12, 0.6)';
  ctx.fillRect(0, 0, view.w, view.h);
  const layout = modalLayout(view, modal, state);
  ctx.fillStyle = PALETTE.hudPanel;
  roundRect(ctx, layout.x, layout.y, layout.w, layout.h, 12);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudBorder;
  ctx.lineWidth = 1.5;
  roundRect(ctx, layout.x, layout.y, layout.w, layout.h, 12);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudGold;
  ctx.fillText(layout.title, layout.x + 24, layout.y + 34);
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudText;
  layout.lines.forEach((line, i) => {
    ctx.fillText(line, layout.x + 24, layout.y + 66 + i * 18);
  });
  for (const b of layout.buttons) {
    ctx.fillStyle = b.disabled ? 'rgba(255,255,255,0.05)' : 'rgba(143,227,255,0.10)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.fill();
    ctx.strokeStyle = b.disabled ? 'rgba(140,170,255,0.15)' : PALETTE.hudBorder;
    roundRect(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.stroke();
    ctx.fillStyle = b.disabled ? PALETTE.hudDim : PALETTE.hudText;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(`[${b.key}]  ${b.label}`, b.x + 14, b.y + 15);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(b.sub, b.x + 14, b.y + 33);
  }
}

function drawCentredPanel(ctx, view, title, subtitle, lines, footer) {
  ctx.fillStyle = 'rgba(2, 4, 12, 0.72)';
  ctx.fillRect(0, 0, view.w, view.h);
  const w = 640;
  const h = 120 + lines.length * 24 + 60;
  const x = (view.w - w) / 2;
  const y = (view.h - h) / 2;
  ctx.fillStyle = PALETTE.hudPanel;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudBorder;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 14);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 40px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudGold;
  ctx.fillText(title, view.w / 2, y + 52);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(subtitle, view.w / 2, y + 88);
  ctx.font = '14px system-ui, sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, view.w / 2, y + 124 + i * 24));
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudGold;
  ctx.fillText(footer, view.w / 2, y + h - 30);
  ctx.textAlign = 'left';
}

// ---- the whole frame ----

export function drawGame(ctx, game) {
  const { world, ship, state, fx, view, time } = game;
  ctx.clearRect(0, 0, view.w, view.h);
  drawBackground(ctx, view, world, time);

  // World space: everything positioned by the camera.
  ctx.save();
  ctx.translate(-view.x, -view.y);
  drawAsteroids(ctx, world, view, time);
  for (const site of world.sites) {
    if (site.gone) continue;
    const sx = site.x;
    const sy = site.y;
    if (sx < view.x - 220 || sx > view.x + view.w + 220 || sy < view.y - 220 || sy > view.y + view.h + 220) continue;
    if (site.kind === 'station') drawStation(ctx, site, sx, sy, time);
    else if (site.kind === 'derelict') drawDerelict(ctx, site, sx, sy, time);
    else if (site.kind === 'anomaly') drawAnomaly(ctx, site, sx, sy, time);
    else if (site.kind === 'comet') drawComet(ctx, site, sx, sy);
    else if (site.kind === 'belt') {
      // The belt itself is its asteroids; mark its heart faintly.
      ctx.strokeStyle = 'rgba(216,180,138,0.25)';
      ctx.setLineDash([4, 8]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, site.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else drawPlanet(ctx, site, sx, sy, time);
  }
  drawFx(ctx, fx);
  drawShip(ctx, ship, time);
  // Site labels and scan ring are screen-space text, so draw them translated.
  for (const site of world.sites) {
    if (site.gone || site.kind === 'belt') continue;
    if (site.x < view.x - 220 || site.x > view.x + view.w + 220 || site.y < view.y - 220 || site.y > view.y + view.h + 220) continue;
    drawSiteLabel(ctx, site, site.x, site.y, ship);
  }
  ctx.restore();

  // Screen-space overlays.
  drawNavTarget(ctx, ship, view);
  drawScanProgress(ctx, ship, view);
  drawTopBar(ctx, view, state, world);
  drawObjective(ctx, view, state, world);
  drawLog(ctx, view, state);
  drawMinimap(ctx, view, world, ship);
  drawHints(ctx, view, state, ship, world);
  drawToast(ctx, view, state);

  if (state.modal) drawModal(ctx, view, state);
  if (state.phase === 'title') {
    drawCentredPanel(ctx, view, 'EMBER DRIFT', 'A survey of the Ember Reach',
      [
        'Chart all ten sites of the sector. Fly with WASD or the arrow keys,',
        'click anywhere to plot a course, hold E near a site to scan it.',
        'Fuel burns when you thrust — mine ore in the Shatter Belt, sell it at',
        'Lantern Anchorage, and skim Nym’s clouds for free fuel. Mind the clock:',
        "Ilyra's Tear leaves the sector after Sol 4.",
      ],
      'Press ENTER or click to launch');
  } else if (state.phase === 'victory') {
    const points = score(state);
    drawCentredPanel(ctx, view, 'SECTOR SURVEY COMPLETE', 'Every site in the Ember Reach is charted',
      [
        `Score ${points}  ·  ${rankTitle(points)}`,
        `Credits ${state.credits}  ·  Data ${state.data}  ·  Fuel ${Math.round(state.fuel)}  ·  Ore ${state.ore}`,
        `Finished on ${clockText(state)} after ${state.discoveries} discoveries.`,
      ],
      'Press ENTER to keep drifting  ·  R for a new survey');
  } else if (state.phase === 'gameover') {
    const points = score(state);
    drawCentredPanel(ctx, view, 'LOST IN THE REACH', 'The skiff drifts silent among the stars',
      [
        `Score ${points}  ·  ${chartedCount(world)} of ${remainingCount(world)} sites charted.`,
        'The survey is over — but the Reach will still be there tomorrow.',
      ],
      'Press R to try again');
  } else if (state.paused) {
    drawCentredPanel(ctx, view, 'PAUSED', 'The drift waits for no one — except now',
      ['Press P to resume.'],
      '');
  }
}
