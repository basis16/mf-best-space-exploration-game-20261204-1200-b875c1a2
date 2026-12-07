// input.js — keyboard and mouse, kept apart from the simulation so the
// controls can be remapped here without touching the game logic.
export function createInput() {
  return {
    up: false, down: false, left: false, right: false,
    scanHeld: false,
    // Mouse: screen pixels, plus a queue of clicks for the game to consume.
    mouseX: 0, mouseY: 0,
    clicks: [],
    // Edge-triggered keys, consumed once by the game loop.
    pressed: new Set(),
  };
}

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyE: 'scanHeld',
  Space: 'scanHeld',
};

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const action = KEYMAP[event.code];
    if (action) {
      input[action] = true;
      if (event.code === 'Space') event.preventDefault();
    }
    input.pressed.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    const action = KEYMAP[event.code];
    if (action) input[action] = false;
  });
  window.addEventListener('blur', () => {
    input.up = input.down = input.left = input.right = input.scanHeld = false;
  });
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = event.clientX - rect.left;
    input.mouseY = event.clientY - rect.top;
  });
  canvas.addEventListener('mousedown', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = event.clientX - rect.left;
    input.mouseY = event.clientY - rect.top;
    input.clicks.push({ x: input.mouseX, y: input.mouseY, button: event.button });
  });
  // Touch: one finger steers toward the touch point, like a click target.
  canvas.addEventListener('touchstart', (event) => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const t = event.touches[0];
    input.clicks.push({ x: t.clientX - rect.left, y: t.clientY - rect.top, button: 0 });
  }, { passive: false });
}

// Read and clear one edge-triggered key press.
export function wasPressed(input, code) {
  if (input.pressed.has(code)) {
    input.pressed.delete(code);
    return true;
  }
  return false;
}

export function drainClicks(input) {
  const clicks = input.clicks;
  input.clicks = [];
  return clicks;
}
