// random.js — a small seeded generator (mulberry32) so the Ember Reach sector
// is the same for every player, and so screenshots can be reproduced exactly
// by passing the same seed in the URL.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integer in [min, max] inclusive.
export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

// Float in [min, max).
export function randFloat(rng, min, max) {
  return min + rng() * (max - min);
}

// Pick one element of an array.
export function randPick(rng, array) {
  return array[Math.floor(rng() * array.length)];
}

// A stable hash of a short string, used to seed per-site decoration.
export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
