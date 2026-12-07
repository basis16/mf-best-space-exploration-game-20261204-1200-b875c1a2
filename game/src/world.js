// world.js — builds the Ember Reach: one star system with ten places worth
// reaching, a belt of mineable rock, a wandering comet, and the sky around it.
// Everything is placed by the seeded generator, so the sector never changes
// between runs and a screenshot can be reproduced from its seed.
import { CONFIG } from './config.js';
import { hashString, mulberry32, randFloat, randInt } from './random.js';

// What a site is, and what charting it is worth. Names, colours and stories
// are invented for this game; nothing is borrowed from another work.
const SITE_DEFS = [
  {
    id: 'anchorage', kind: 'station', name: 'Lantern Anchorage', x: 600, y: 1500,
    radius: 64, data: 0, credits: 0, charted: true, // home is known from the start
    blurb: 'Home port. Fuel, ore buyers and a warm light in the dark.',
    detail: 'The Anchorage keeps the lantern lit for every drifter in the Reach. Dock here to buy fuel and sell ore.',
  },
  {
    id: 'kess', kind: 'planet', name: 'Kess', x: 1250, y: 620, radius: 58,
    data: 26, credits: 40,
    palette: ['#c96b2e', '#e8a04c', '#7a3a16'],
    blurb: 'An arid world of rust-red dunes and buried riverbeds.',
    detail: 'Kess once had rivers. The survey drone found their beds under the dunes — and the foundations of something that drank from them.',
  },
  {
    id: 'virelle', kind: 'planet', name: 'Virelle', x: 2050, y: 480, radius: 72,
    data: 30, credits: 45,
    palette: ['#2e7fc9', '#5fb8e8', '#123f6b'],
    blurb: 'A blue ocean world, unbroken cloud spirals over deep water.',
    detail: 'Virelle has no land at all. The scan found a warm current that runs against the wind, circling something large and slow below.',
  },
  {
    id: 'thren', kind: 'planet', name: 'Thren', x: 3100, y: 700, radius: 62,
    data: 28, credits: 42,
    palette: ['#bcd6e8', '#7fa8c9', '#4a6b8a'],
    blurb: 'An ice world, white plains split by blue crevasses.',
    detail: 'Thren’s ice is a kilometre thick and perfectly clear in places. The beam caught a green glint far below the surface — life, or a light left on.',
  },
  {
    id: 'ostra', kind: 'planet', name: 'Ostra', x: 3550, y: 1650, radius: 56,
    data: 32, credits: 48,
    palette: ['#d84a2e', '#ff8a3c', '#5c1508'],
    blurb: 'A volcanic world, lava rivers glowing through black rock.',
    detail: 'Ostra is still being born. Fresh lava fields cool into glass, and the seismics say the crust is thinner on the night side than it should be.',
  },
  {
    id: 'nym', kind: 'gasgiant', name: 'Nym', x: 2750, y: 2250, radius: 110,
    data: 34, credits: 50,
    palette: ['#d8a04c', '#a86b8a', '#6b4a7a'],
    blurb: 'A banded gas giant. Skim its upper clouds to scoop fuel.',
    detail: 'Nym wears its storms like sashes. Drift slow through the high clouds and the scoops fill themselves — free fuel, if you mind the winds.',
  },
  {
    id: 'bhal', kind: 'derelict', name: 'Bhal Wreck', x: 1500, y: 2350, radius: 46,
    data: 20, credits: 30,
    blurb: 'A derelict hauler, dark and tumbling, its beacon still ticking.',
    detail: 'The hauler Bhal broke apart a decade ago and nobody came back for her. Her beacon ticks on, patient as a heartbeat.',
    event: {
      title: 'The Bhal Wreck',
      text: 'The airlock is jammed but the cargo bay is open to space. What do you do?',
      options: [
        { label: 'Board the wreck', desc: '+35 data, +20 credits, −1.5 h', data: 35, credits: 20, hours: 1.5, fuel: 0 },
        { label: 'Tow its beacon home', desc: '+50 credits, +10 data', data: 10, credits: 50, hours: 0.5, fuel: 0 },
      ],
    },
  },
  {
    id: 'anomaly', kind: 'anomaly', name: 'The Pale Anomaly', x: 3350, y: 2600, radius: 52,
    data: 24, credits: 36,
    blurb: 'A point of light that is not a star, humming on no known band.',
    detail: 'The Pale Anomaly hums. It is not a star, not a ship, and it answers a scan with a scan of its own — polite, curious, and very old.',
    event: {
      title: 'The Pale Anomaly',
      text: 'It notices you. A pattern unfolds in the static — almost a question.',
      options: [
        { label: 'Study the signal', desc: '+50 data, −2 h', data: 50, credits: 0, hours: 2, fuel: 0 },
        { label: 'Harvest its particles', desc: '+30 credits, +15 data, −8 fuel', data: 15, credits: 30, hours: 1, fuel: -8 },
      ],
    },
  },
  {
    id: 'belt', kind: 'belt', name: 'Shatter Belt', x: 900, y: 2600, radius: 150,
    data: 22, credits: 35,
    blurb: 'A shattered moon’s remains. Drift slow here to chip ore.',
    detail: 'The Shatter Belt is a moon that lost an argument with something large. Its rocks are rich, and they do not mind being collected.',
  },
  {
    id: 'comet', kind: 'comet', name: "Ilyra's Tear", x: 2300, y: 1450, radius: 30,
    data: 40, credits: 60,
    blurb: 'A bright comet, passing through. It leaves after Sol 4.',
    detail: "Ilyra's Tear visits once a generation. Its tail carries volatiles the labs have never seen — scan it before it goes.",
  },
];

export function buildWorld(seed) {
  const rng = mulberry32(seed);
  const sites = SITE_DEFS.map((def) => ({
    ...def,
    charted: def.charted ?? false, // home starts charted; the rest must be found
    eventDone: false,
    angle: rng() * Math.PI * 2,
    spin: randFloat(rng, 0.02, 0.12) * (rng() < 0.5 ? -1 : 1),
  }));

  // Mineable rocks scattered through the Shatter Belt.
  const belt = sites.find((s) => s.id === 'belt');
  const asteroids = [];
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2;
    const d = randFloat(rng, 0, belt.radius);
    const verts = [];
    const n = randInt(rng, 6, 9);
    for (let v = 0; v < n; v++) verts.push(randFloat(rng, 0.7, 1.15));
    asteroids.push({
      x: belt.x + Math.cos(a) * d,
      y: belt.y + Math.sin(a) * d,
      r: randFloat(rng, 7, 20),
      verts,
      rot: rng() * Math.PI * 2,
      spin: randFloat(rng, -0.3, 0.3),
      ore: randInt(rng, 1, 3),
    });
  }

  // The sky: three parallax layers of stars, plus soft nebula clouds.
  const stars = [];
  for (let layer = 0; layer < 3; layer++) {
    const count = [150, 90, 45][layer];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: randFloat(rng, -400, CONFIG.worldWidth + 400),
        y: randFloat(rng, -400, CONFIG.worldHeight + 400),
        layer,
        size: randFloat(rng, 0.6, 1.6 + layer * 0.5),
        twinkle: randFloat(rng, 0, Math.PI * 2),
        tint: ['#e8ecff', '#9db8ff', '#ffd9a0'][randInt(rng, 0, 2)],
      });
    }
  }
  const nebulae = [];
  const nebulaColours = ['rgba(90, 60, 160, 0.16)', 'rgba(30, 110, 130, 0.14)', 'rgba(160, 70, 60, 0.12)', 'rgba(60, 90, 180, 0.13)'];
  for (let i = 0; i < 9; i++) {
    nebulae.push({
      x: randFloat(rng, 200, CONFIG.worldWidth - 200),
      y: randFloat(rng, 200, CONFIG.worldHeight - 200),
      r: randFloat(rng, 260, 520),
      colour: nebulaColours[i % nebulaColours.length],
    });
  }

  // The comet drifts slowly across the sector, away from its starting point.
  const comet = sites.find((s) => s.id === 'comet');
  comet.vx = 14;
  comet.vy = -9;
  comet.homeX = comet.x;
  comet.homeY = comet.y;

  return {
    seed,
    sites,
    asteroids,
    stars,
    nebulae,
    // A stable per-site decoration seed, so craters and bands never move.
    decorationSeed: (id) => hashString(id),
  };
}

export function siteById(world, id) {
  return world.sites.find((s) => s.id === id);
}

export function chartedCount(world) {
  return world.sites.filter((s) => s.charted).length;
}

export function chartableCount(world) {
  return world.sites.length;
}

// Sites still in the sector: the comet leaves after Sol 4, and the survey
// is complete when everything still here is charted.
export function remainingCount(world) {
  return world.sites.filter((s) => !s.gone).length;
}

// Distance from a point to the nearest site, and that site.
export function nearestSite(world, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const s of world.sites) {
    if (s.gone) continue;
    const d = Math.hypot(s.x - x, s.y - y) - s.radius;
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return { site: best, edgeDistance: bestD };
}
