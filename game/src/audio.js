// audio.js — every sound is synthesized with WebAudio oscillators, so the
// game ships no sound files and needs no network. The context is created
// on the first user gesture; M toggles mute.
export function createAudio() {
  return {
    ctx: null,
    master: null,
    muted: false,
    thrustOsc: null,
    thrustGain: null,
  };
}

function ensureContext(audio) {
  if (audio.ctx) return true;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.35;
    audio.master.connect(audio.ctx.destination);
    return true;
  } catch {
    return false;
  }
}

export function unlockAudio(audio) {
  if (ensureContext(audio) && audio.ctx.state === 'suspended') {
    audio.ctx.resume().catch(() => {});
  }
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master) audio.master.gain.value = muted ? 0 : 0.35;
}

function blip(audio, freq, duration, type, volume, slideTo) {
  if (!ensureContext(audio) || audio.muted || !audio.ctx) return;
  try {
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  } catch {
    // Sound is garnish; a failure here must never stop the game.
  }
}

export function playClick(audio) {
  blip(audio, 660, 0.07, 'sine', 0.25);
}

export function playScanTick(audio) {
  blip(audio, 880, 0.12, 'sine', 0.2, 1320);
}

export function playDiscovery(audio) {
  blip(audio, 523, 0.18, 'triangle', 0.3);
  setTimeout(() => blip(audio, 784, 0.22, 'triangle', 0.3), 110);
  setTimeout(() => blip(audio, 1046, 0.3, 'triangle', 0.25), 230);
}

export function playMine(audio) {
  blip(audio, 220, 0.08, 'square', 0.12, 160);
}

export function playWarning(audio) {
  blip(audio, 196, 0.25, 'sawtooth', 0.2, 147);
}

export function playDock(audio) {
  blip(audio, 392, 0.15, 'sine', 0.25);
  setTimeout(() => blip(audio, 587, 0.2, 'sine', 0.25), 120);
}

// A soft filtered-noise hum while the engine burns, started and stopped
// by the game loop each frame.
export function setThrustHum(audio, on) {
  if (!ensureContext(audio) || !audio.ctx) return;
  try {
    if (on && !audio.thrustOsc) {
      const osc = audio.ctx.createOscillator();
      const gain = audio.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 55;
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(audio.muted ? 0 : 0.06, audio.ctx.currentTime + 0.1);
      osc.connect(gain);
      gain.connect(audio.master);
      osc.start();
      audio.thrustOsc = osc;
      audio.thrustGain = gain;
    } else if (!on && audio.thrustOsc) {
      const osc = audio.thrustOsc;
      const gain = audio.thrustGain;
      gain.gain.linearRampToValueAtTime(0, audio.ctx.currentTime + 0.15);
      setTimeout(() => { try { osc.stop(); } catch { /* already stopped */ } }, 200);
      audio.thrustOsc = null;
      audio.thrustGain = null;
    }
  } catch {
    audio.thrustOsc = null;
    audio.thrustGain = null;
  }
}
