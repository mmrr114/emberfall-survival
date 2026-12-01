// Keyboard + mouse state. `pressed` holds codes that went down since the last
// endFrame() call, so the game can react to taps (build, eat, pause) distinctly
// from held keys (movement, gathering).
const GAME_CODES = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyF', 'KeyB', 'KeyP',
  'KeyM', 'KeyR', 'KeyQ', 'KeyX', 'KeyC', 'ShiftLeft', 'ShiftRight', 'Escape', 'Enter',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6',
  // the keeper's craft: J strikes, G works the campfire forge, K opens the
  // skill tree, digits 7–9 finish the forge's rows — and the tree panel is
  // read by letter, so its node keys ride along too
  'KeyG', 'KeyH', 'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyN', 'KeyO',
  'KeyT', 'KeyU', 'KeyV', 'KeyY', 'KeyZ',
  'Digit7', 'Digit8', 'Digit9', 'Digit0',
  'Tab', // turns the build menu's page, like G turns the forge's
]);

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false, clickX: 0, clickY: 0 };

  window.addEventListener('keydown', (e) => {
    if (GAME_CODES.has(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); });
  window.addEventListener('blur', () => { keys.clear(); mouse.down = false; });

  const toLocal = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (canvas.width / r.width),
      y: (e.clientY - r.top) * (canvas.height / r.height),
    };
  };
  canvas.addEventListener('mousemove', (e) => {
    const p = toLocal(e);
    mouse.x = p.x; mouse.y = p.y;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toLocal(e);
    mouse.x = p.x; mouse.y = p.y;
    mouse.down = true; mouse.clicked = true;
    mouse.clickX = p.x; mouse.clickY = p.y;
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    keys, mouse,
    down: (code) => keys.has(code),
    wasPressed: (code) => pressed.has(code),
    endFrame() { pressed.clear(); mouse.clicked = false; },
  };
}
