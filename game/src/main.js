// EMBERFALL: Last Light of the Hollow — game loop, rules and sound.
// Gather by day, build by dusk, keep the light alive by night.
import {
  VIEW_W, VIEW_H, WORLD_W, WORLD_H, DAY_LENGTH, PLAYER_SPEED, SPRINT_SPEED,
  INTERACT_RANGE, BUILD_RANGE, COSTS, LIGHT, COOK_RANGE, FOOD,
  HUNGER_DRAIN, STARVE_DPS, SHADE_TOUCH_DAMAGE, SHELTER_HEAL, WARMTH_HEAL,
} from './config.js';
import { RNG } from './random.js';
import { createInput } from './input.js';
import { generateWorld, updateWorld, nearestResource, inPond, dist } from './world.js';
import { draw } from './render.js';
import { stageStart, stagePlay, stageEnd } from './shots.js';

// ---------------- tiny WebAudio synth ----------------
const SFX = {
  ctx: null, master: null, muted: false, noiseBuf: null,
  ensure() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
        const len = this.ctx.sampleRate * 0.5;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(freq, dur, { type = 'sine', gain = 0.14, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(24, freq + slide), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  },
  noise(dur, { gain = 0.16, freq = 900, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  },
  chop() { this.noise(0.07, { gain: 0.22, freq: 750 }); this.tone(150, 0.08, { type: 'triangle', gain: 0.18, slide: -60 }); },
  mine() { this.tone(1240, 0.05, { type: 'square', gain: 0.07 }); this.noise(0.045, { gain: 0.1, freq: 2600 }); },
  pickup() { this.tone(620, 0.07, { gain: 0.11 }); this.tone(930, 0.09, { gain: 0.11, delay: 0.055 }); },
  eat() { this.tone(300, 0.06, { type: 'triangle', gain: 0.14 }); this.tone(235, 0.08, { type: 'triangle', gain: 0.12, delay: 0.09 }); },
  cook() { this.noise(0.28, { gain: 0.05, freq: 3200 }); this.tone(520, 0.1, { gain: 0.09, delay: 0.06 }); },
  build() { this.tone(190, 0.09, { type: 'triangle', gain: 0.2 }); this.tone(285, 0.13, { type: 'triangle', gain: 0.16, delay: 0.08 }); this.noise(0.1, { gain: 0.09, freq: 520, delay: 0.02 }); },
  hurt() { this.tone(220, 0.24, { type: 'sawtooth', gain: 0.18, slide: -140 }); },
  growl() { this.tone(82, 0.5, { type: 'sawtooth', gain: 0.06, slide: 18 }); this.tone(61, 0.5, { type: 'square', gain: 0.045, delay: 0.05 }); },
  dawn() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.24, { gain: 0.09, delay: i * 0.09 })); },
  dusk() { [392, 330, 262].forEach((f, i) => this.tone(f, 0.27, { gain: 0.09, delay: i * 0.1 })); },
  death() { [330, 262, 196, 131].forEach((f, i) => this.tone(f, 0.4, { type: 'triangle', gain: 0.13, delay: i * 0.16 })); },
  shard() { [880, 1175, 1568].forEach((f, i) => this.tone(f, 0.22, { gain: 0.1, delay: i * 0.07 })); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.34, { type: 'triangle', gain: 0.11, delay: i * 0.11 })); },
  blip() { this.tone(720, 0.055, { type: 'triangle', gain: 0.07 }); this.tone(990, 0.05, { type: 'triangle', gain: 0.05, delay: 0.045 }); },
};

// ---------------- state ----------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function newRun(seed) {
  const world = generateWorld(seed);
  return {
    mode: 'title', frozen: false, seed,
    world,
    rng: new RNG('shades-' + seed),
    time: 0, day: 1, tod: 0.10, prevTod: 0.10,
    daylight: 1, darkness: 0, warm: 0,
    player: {
      x: WORLD_W / 2, y: WORLD_H / 2, dir: 1, moving: false, walk: 0,
      hp: 100, hunger: 100, invuln: 0, actCd: 0,
    },
    inv: { wood: 0, stone: 0, berries: 0, roast: 0, moonpetal: 0 },
    shards: 0,
    charm: false, brooch: false,
    dialogue: null, nearNpc: null,
    npc: {
      metMoss: false, questMoss: 'none', // none | active | done
      metSera: false, questSera: 'none', seraTalk: 0,
      moss: {
        x: world.mossHome.x + 6, y: world.mossHome.y + 10,
        tx: world.mossHome.x + 6, ty: world.mossHome.y + 10,
        wait: 1.2, dir: -1, moving: false, walk: 0,
      },
    },
    structures: [], shades: [], particles: [], ambient: [], floaters: [],
    buildMode: null, ghost: null, target: null,
    nearFire: false, inShelter: false,
    cam: { x: WORLD_W / 2 - VIEW_W / 2, y: WORLD_H / 2 - VIEW_H / 2 },
    spawnTimer: 4, hurtFlash: 0, msg: null, msgT: 0,
    stats: { wood: 0, stone: 0, berries: 0, roast: 0, built: 0, time: 0 },
    overStats: null, wonStats: null,
  };
}

let S = newRun(seedParam !== null ? seedParam : Math.floor(Math.random() * 1e9));
const shot = params.get('shot');
if (shot === 'start') { stageStart(S); S.frozen = true; }
else if (shot === 'play') { stagePlay(S); S.frozen = true; }
else if (shot === 'end') { stageEnd(S); S.frozen = true; }
snapCamera(S);

function snapCamera(s) {
  s.cam.x = clamp(s.player.x - VIEW_W / 2, 0, WORLD_W - VIEW_W);
  s.cam.y = clamp(s.player.y - VIEW_H / 2, 0, WORLD_H - VIEW_H);
}

function updateSky(s) {
  const sunEl = Math.sin(s.tod * Math.PI * 2);
  const t = clamp((sunEl + 0.12) / 0.4, 0, 1);
  s.daylight = t * t * (3 - 2 * t);
  s.darkness = 1 - s.daylight;
  s.warm = clamp(1 - Math.abs(sunEl) / 0.3, 0, 1);
}
const isNight = (s) => s.tod > 0.53 && s.tod < 0.985;

function announce(s, text) { s.msg = text; s.msgT = 3.2; }

function addFloater(s, x, y, text, color = '#ffe9a8') {
  s.floaters.push({ x, y, text, color, life: 1 });
}
function burst(s, x, y, color, n = 7, speed = 60) {
  for (let i = 0; i < n; i++) {
    const a = s.rng.range(0, Math.PI * 2), v = s.rng.range(speed * 0.3, speed);
    s.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 24,
      life: s.rng.range(0.3, 0.6), maxLife: 0.6, color, size: s.rng.range(2, 4.5),
    });
  }
}

// ---------------- the Hollow's people ----------------
// Presence follows the light: Moss keeps daylight hours, Bram walks only the
// night, and the Duchess holds court from dusk until the deep dark lifts.
const mossPresent = (s) => !isNight(s);
const bramPresent = (s) => isNight(s);
const seraPresent = (s) => s.tod >= 0.46 && s.tod < 0.985;
const bramPos = (s) => ({ x: s.world.beacon.x + 48, y: s.world.beacon.y + 18 });
// The Ember Charm, once earned, makes the lantern burn a quarter brighter.
const lanternR = (s) => LIGHT.lantern * (s.charm ? 1.25 : 1);

const COMPASS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];
function shardDirection(s) {
  const b = s.world.beacon;
  let best = null, bd = Infinity;
  for (const sh of s.world.shards) {
    if (sh.taken) continue;
    const d = dist(b.x, b.y, sh.x, sh.y);
    if (d < bd) { bd = d; best = sh; }
  }
  if (!best) return 'east';
  const deg = ((Math.atan2(-(best.y - b.y), best.x - b.x) * 180) / Math.PI + 360) % 360;
  return COMPASS[Math.round(deg / 45) % 8];
}

const TABLET_LINES = [
  [
    'Here stood the Ember Court, where the Hollow’s nobles kept the Long Flame burning through every winter of the world.',
    'On the last night of the old age the Flame was not stolen, nor slain. One by one, its tenders simply stopped coming — and the dark walked in, like a tide through an open door.',
    'What was scattered may be gathered. What was gathered may burn again. — cut by the last Keeper but one',
  ],
  [
    'Bram was Keeper of the Hollow for forty years, and never once let the lantern die in his hands.',
    'But when the Flame scattered into three shards, his courage scattered with it. He gathered none, and hid from the gathering.',
    'The Hollow keeps him by the beacon still — too ashamed to leave, too weary to try. Speak gently of him. Speak gently to him.',
  ],
  [
    'When the Court fled the dark, one duchess would not go. “A court is not its walls,” she said, and had her chair carried out to the ruins.',
    'Seraphine keeps her court there still — brazier lit, fan in hand — waiting for a keeper worth tolerating.',
    'The Shades were her courtiers once. They keep their distance from her. Mostly.',
  ],
];
const SERA_ROTATE = [
  'The Shades were courtiers once. Rude ones.',
  'Bram still mopes by the beacon, I suppose. Some never learn to leave a stage.',
  '…Your light is steadier than his was. Do not make me regret noticing.',
];

// ---------------- dialogue ----------------
// While a dialogue is open the world holds its breath (update() is skipped);
// E walks the lines, and the last E closes the box and runs its errand.
function openDialogue(s, name, color, lines, onDone = null) {
  s.dialogue = { name, color, lines, idx: 0, onDone };
  SFX.blip();
}
function advanceDialogue(s) {
  const d = s.dialogue;
  if (!d) return;
  d.idx++;
  if (d.idx >= d.lines.length) {
    s.dialogue = null;
    s.player.actCd = Math.max(s.player.actCd, 0.25); // swallow the closing press
    if (d.onDone) d.onDone(s);
  } else {
    SFX.blip();
  }
}

function talkMoss(s) {
  const n = s.npc;
  if (!n.metMoss) {
    openDialogue(s, 'MOSS', '#7dd87d', [
      'Oh! A living keeper. I’m Moss — I gather what the Hollow still gives.',
      'Bring me 3 berries for my pot, and I’ll share the old charm of this place.',
    ], (st) => { st.npc.metMoss = true; st.npc.questMoss = 'active'; });
    return;
  }
  if (n.questMoss === 'active') {
    if (s.inv.berries >= 3) {
      openDialogue(s, 'MOSS', '#7dd87d', [
        'There — the Ember Charm. Your lantern will burn the brighter for it.',
      ], (st) => {
        st.inv.berries -= 3;
        st.charm = true;
        st.npc.questMoss = 'done';
        burst(st, st.player.x, st.player.y - 14, '#ffb347', 14, 60);
        addFloater(st, st.player.x, st.player.y - 44, 'Ember Charm — lantern +25%', '#ffd23d');
        SFX.shard();
      });
    } else {
      openDialogue(s, 'MOSS', '#7dd87d', [
        'Three berries, keeper. The bushes by the pond are generous.',
      ]);
    }
    return;
  }
  // the quest is done: her stew is always on, at two sticks a bowl
  if (s.inv.wood >= 2) {
    openDialogue(s, 'MOSS', '#7dd87d', [
      'Two sticks of wood for a bowl of my stew, whenever you’re peckish.',
    ], (st) => {
      st.inv.wood -= 2;
      st.player.hunger = 100;
      st.player.hp = Math.min(100, st.player.hp + 10);
      addFloater(st, st.player.x, st.player.y - 44, 'Moss’s stew — hunger restored', '#ffd98a');
      SFX.eat();
    });
  } else {
    openDialogue(s, 'MOSS', '#7dd87d', [
      'No wood, no stew, keeper. Two sticks is all I ask.',
    ]);
  }
}

function talkBram(s) {
  let stateLine;
  if (s.shards >= 3) stateLine = 'Then finish it. Set the crown alight, and let an old man rest.';
  else if (s.shards === 0) stateLine = 'Three shards I failed to gather. Do not fail as I did.';
  else stateLine = `A shard sings to the ${shardDirection(s)} of here. Follow its voice before the dark deepens.`;
  openDialogue(s, 'BRAM', '#c7d6ea', [
    'You hold my lantern now, child of the Hollow.',
    stateLine,
  ]);
}

function talkSera(s) {
  const n = s.npc;
  if (!n.metSera) {
    openDialogue(s, 'SERAPHINE', '#e56bb1', [
      'Hmph. Another keeper? How the Hollow has fallen.',
      'Still… your lantern has a certain persistence. I am Seraphine, Duchess of the Ember Court — retired, not ruined.',
      'Bring me a dish fit for a duchess — roasted, warm, and sweet.',
    ], (st) => { st.npc.metSera = true; st.npc.questSera = 'active'; });
    return;
  }
  if (n.questSera === 'active') {
    if (s.inv.roast >= 1) {
      openDialogue(s, 'SERAPHINE', '#e56bb1', [
        '…Acceptable. You may consider yourself tolerated, keeper.',
      ], (st) => {
        st.inv.roast -= 1;
        st.brooch = true;
        st.npc.questSera = 'done';
        burst(st, st.player.x, st.player.y - 14, '#bfeaff', 14, 60);
        addFloater(st, st.player.x, st.player.y - 44, 'Starlight Brooch — it points to the shards', '#cfe9ff');
        SFX.shard();
      });
    } else {
      openDialogue(s, 'SERAPHINE', '#e56bb1', [
        'A duchess does not repeat herself. Roasted. Warm. Sweet.',
      ]);
    }
    return;
  }
  const line = SERA_ROTATE[n.seraTalk % SERA_ROTATE.length];
  openDialogue(s, 'SERAPHINE', '#e56bb1', [line], (st) => { st.npc.seraTalk++; });
}

function startTalk(s, near) {
  if (near.kind === 'moss') talkMoss(s);
  else if (near.kind === 'bram') talkBram(s);
  else if (near.kind === 'sera') talkSera(s);
  else if (near.kind === 'tablet') {
    openDialogue(s, 'KEEPER’S TABLET', '#aab0b9', TABLET_LINES[near.tablet.id]);
  }
}

function computeNearNpc(s) {
  const p = s.player;
  if (mossPresent(s) && dist(p.x, p.y, s.npc.moss.x, s.npc.moss.y) < 58) return { kind: 'moss' };
  if (seraPresent(s)) {
    const seat = s.world.pavilion.seat;
    if (dist(p.x, p.y, seat.x, seat.y) < 64) return { kind: 'sera' };
  }
  if (bramPresent(s)) {
    const bp = bramPos(s);
    if (dist(p.x, p.y, bp.x, bp.y) < 58) return { kind: 'bram' };
  }
  for (const t of s.world.tablets) {
    if (dist(p.x, p.y, t.x, t.y) < 58) return { kind: 'tablet', tablet: t };
  }
  return null;
}

// Moss potters about her clearing at herbalist speed, basket on her arm.
function updateMoss(s, dt) {
  const m = s.npc.moss, home = s.world.mossHome;
  if (!mossPresent(s)) { m.moving = false; return; }
  if (m.wait > 0) { m.wait -= dt; m.moving = false; return; }
  const d = dist(m.x, m.y, m.tx, m.ty);
  if (d < 4) {
    m.wait = s.rng.range(1.6, 4.2);
    const a = s.rng.range(0, Math.PI * 2), r = s.rng.range(8, 44);
    m.tx = home.x + Math.cos(a) * r;
    m.ty = home.y + Math.sin(a) * r * 0.8;
    m.moving = false;
    return;
  }
  m.moving = true;
  m.dir = m.tx >= m.x ? 1 : -1;
  m.x += ((m.tx - m.x) / d) * 26 * dt;
  m.y += ((m.ty - m.y) / d) * 26 * dt;
  m.walk += dt * 3.4;
}

// ---------------- interactions ----------------
function doGather(s, e) {
  const p = s.player;
  p.actCd = e.kind === 'bush' ? 0.26 : 0.34;
  e.hitT = 0.35;
  p.dir = e.x >= p.x ? 1 : -1;
  if (e.kind === 'tree') {
    s.inv.wood++; s.stats.wood++;
    burst(s, e.x, e.y - 22, '#7a5a34', 6);
    addFloater(s, e.x, e.y - 52, '+1 Wood');
    SFX.chop();
    e.hp--;
    if (e.hp <= 0) {
      s.inv.wood++; s.stats.wood++;
      burst(s, e.x, e.y - 16, '#3c8542', 16, 90);
      addFloater(s, e.x, e.y - 66, 'Pine felled! +1 Wood', '#b8e6a0');
      s.world.trees.splice(s.world.trees.indexOf(e), 1);
      s.target = null;
    }
  } else if (e.kind === 'rock') {
    s.inv.stone++; s.stats.stone++;
    burst(s, e.x, e.y - 8, '#a7adb5', 6);
    addFloater(s, e.x, e.y - 34, '+1 Stone');
    SFX.mine();
    e.hp--;
    if (e.hp <= 0) {
      burst(s, e.x, e.y, '#8d9299', 14, 90);
      s.world.rocks.splice(s.world.rocks.indexOf(e), 1);
      s.target = null;
    }
  } else if (e.kind === 'bush' && e.berries > 0) {
    e.berries--;
    s.inv.berries++; s.stats.berries++;
    burst(s, e.x, e.y - 10, '#d63b47', 5, 44);
    addFloater(s, e.x, e.y - 36, '+1 Berry', '#f3a0a8');
    SFX.pickup();
  }
}

function tryEatOrCook(s) {
  const p = s.player;
  if (s.nearFire && s.inv.berries > 0) {
    s.inv.berries--; s.inv.roast++; s.stats.roast++;
    addFloater(s, p.x, p.y - 40, '+1 Roast Berry', '#f0b27a');
    SFX.cook();
    return;
  }
  // F eats the best of what's carried: a roast first, then a moonpetal
  // (which also mends), and raw berries last — they're worth more cooked,
  // or traded to a certain herbalist.
  const kind = s.inv.roast > 0 ? 'roast' : s.inv.moonpetal > 0 ? 'moonpetal' : s.inv.berries > 0 ? 'berry' : null;
  if (!kind) return;
  if (kind === 'roast') s.inv.roast--;
  else if (kind === 'moonpetal') s.inv.moonpetal--;
  else s.inv.berries--;
  const f = FOOD[kind];
  p.hunger = Math.min(100, p.hunger + f.hunger);
  p.hp = Math.min(100, p.hp + f.health);
  addFloater(s, p.x, p.y - 40, `+${f.hunger} Hunger`, '#ffd98a');
  SFX.eat();
}

function ghostAt(s, wx, wy) {
  const kind = s.buildMode;
  const cost = COSTS[kind];
  const affordable = s.inv.wood >= cost.wood && s.inv.stone >= cost.stone;
  let valid = dist(s.player.x, s.player.y, wx, wy) <= BUILD_RANGE
    && wx > 40 && wx < WORLD_W - 40 && wy > 40 && wy < WORLD_H - 40
    && !inPond(s.world, wx, wy, 22);
  if (valid) {
    const solids = [...s.structures, ...s.world.trees, ...s.world.rocks, s.world.beacon];
    for (const o of solids) {
      if (dist(wx, wy, o.x, o.y) < (o.r || 15) + 24) { valid = false; break; }
    }
  }
  return { kind, x: wx, y: wy, valid, affordable };
}

function placeStructure(s) {
  const g = s.ghost;
  if (!g || !g.valid || !g.affordable) return;
  const cost = COSTS[g.kind];
  s.inv.wood -= cost.wood;
  s.inv.stone -= cost.stone;
  s.structures.push({ kind: g.kind, x: g.x, y: g.y, r: g.kind === 'campfire' ? 16 : g.kind === 'torch' ? 10 : 30 });
  s.stats.built++;
  burst(s, g.x, g.y, '#c9b18a', 12, 70);
  const label = g.kind === 'campfire' ? 'Campfire lit' : g.kind === 'torch' ? 'Torch planted' : 'Shelter raised';
  addFloater(s, g.x, g.y - 44, label, '#ffe9a8');
  SFX.build();
  s.buildMode = null;
}

// ---------------- shades ----------------
function spawnShade(s) {
  const p = s.player;
  let x = 0, y = 0, ok = false;
  for (let i = 0; i < 14 && !ok; i++) {
    const side = s.rng.int(0, 3);
    if (side === 0) { x = s.rng.range(50, WORLD_W - 50); y = 50; }
    else if (side === 1) { x = s.rng.range(50, WORLD_W - 50); y = WORLD_H - 50; }
    else if (side === 2) { x = 50; y = s.rng.range(50, WORLD_H - 50); }
    else { x = WORLD_W - 50; y = s.rng.range(50, WORLD_H - 50); }
    ok = dist(x, y, p.x, p.y) > 430 && !inPond(s.world, x, y, 0);
  }
  if (!ok) { x = p.x > WORLD_W / 2 ? 60 : WORLD_W - 60; y = p.y > WORLD_H / 2 ? 60 : WORLD_H - 60; }
  // From night 2 the Hollow also sends stalkers: smaller, quicker shades with
  // a violet cast that cannot take as much light (or dish out as much hurt).
  const stalker = s.day >= 2 && s.rng.chance(0.35);
  const maxHp = Math.round((26 + s.day * 8) * (stalker ? 0.6 : 1));
  const baseSpeed = 92 + s.day * 5;
  s.shades.push({
    x, y, kind: stalker ? 'stalker' : 'shade', hp: maxHp, maxHp,
    speed: stalker ? Math.min(196, baseSpeed * 1.38) : Math.min(148, baseSpeed),
    scale: stalker ? 0.78 : 1,
    dmg: stalker ? 6 : SHADE_TOUCH_DAMAGE,
    dir: p.x >= x ? 1 : -1, fade: 1, phase: s.rng.range(0, 6.28),
    lunging: 0, lungeCd: s.rng.range(2, 4.5),
  });
  if (dist(x, y, p.x, p.y) < 640) SFX.growl();
}

function updateShades(s, dt) {
  const p = s.player;
  const pav = s.world.pavilion;
  const lights = [
    { x: p.x, y: p.y, r: lanternR(s), burn: 4, push: 300 },
    { x: pav.brazier.x, y: pav.brazier.y, r: 122, burn: 11, push: 380 }, // the court's brazier never goes out
    ...s.structures.map((st) => st.kind === 'campfire'
      ? { x: st.x, y: st.y, r: LIGHT.campfire, burn: 11, push: 380 }
      : st.kind === 'torch'
        ? { x: st.x, y: st.y, r: LIGHT.torch, burn: 6, push: 320 }
        : { x: st.x, y: st.y, r: LIGHT.shelter, burn: 16, push: Infinity }),
  ];
  for (let i = s.shades.length - 1; i >= 0; i--) {
    const sh = s.shades[i];
    if (s.daylight > 0.3) { // dawn burns them away
      sh.hp -= 34 * dt;
      sh.fade = clamp(sh.hp / sh.maxHp, 0, 1);
      if (sh.hp <= 0) { burst(s, sh.x, sh.y - 6, '#3a3f4a', 10, 50); s.shades.splice(i, 1); }
      continue;
    }
    sh.lungeCd -= dt;
    const dP = dist(sh.x, sh.y, p.x, p.y);
    if (sh.lunging <= 0 && sh.lungeCd <= 0 && dP < 250 && dP > 30) {
      sh.lunging = 0.55;
      sh.lungeCd = s.rng.range(2.6, 4.6);
      if (dP < 520) SFX.growl();
    }
    let vx = (p.x - sh.x) / (dP || 1), vy = (p.y - sh.y) / (dP || 1);
    let speed = sh.speed;
    if (sh.lunging > 0) { sh.lunging -= dt; speed *= 2.15; }
    else {
      for (const L of lights) {
        const d = dist(sh.x, sh.y, L.x, L.y);
        if (d < L.r + 26) {
          if (L.push === Infinity) { // shelter: a wall, not a suggestion
            const pushBack = (L.r + 12 - d);
            sh.x += ((sh.x - L.x) / (d || 1)) * pushBack;
            sh.y += ((sh.y - L.y) / (d || 1)) * pushBack;
          } else {
            const w = (1 - d / (L.r + 26)) * L.push;
            vx += ((sh.x - L.x) / (d || 1)) * w / 100;
            vy += ((sh.y - L.y) / (d || 1)) * w / 100;
          }
        }
        if (d < L.r) sh.hp -= L.burn * dt;
      }
    }
    const vl = Math.hypot(vx, vy) || 1;
    sh.x += (vx / vl) * speed * dt;
    sh.y += (vy / vl) * speed * dt;
    sh.x = clamp(sh.x, 24, WORLD_W - 24);
    sh.y = clamp(sh.y, 24, WORLD_H - 24);
    sh.dir = p.x >= sh.x ? 1 : -1;
    sh.fade = clamp(sh.hp / sh.maxHp, 0, 1);
    if (sh.hp <= 0) {
      burst(s, sh.x, sh.y - 6, '#454b58', 12, 60);
      addFloater(s, sh.x, sh.y - 30, 'Shade banished', '#b9c4de');
      s.shades.splice(i, 1);
      continue;
    }
    if (dP < 25 && p.invuln <= 0) {
      p.hp -= sh.dmg ?? SHADE_TOUCH_DAMAGE;
      p.invuln = 0.6;
      s.hurtFlash = 1;
      const ka = Math.atan2(p.y - sh.y, p.x - sh.x);
      p.x = clamp(p.x + Math.cos(ka) * 26, 16, WORLD_W - 16);
      p.y = clamp(p.y + Math.sin(ka) * 26, 16, WORLD_H - 16);
      sh.x -= Math.cos(ka) * 42; sh.y -= Math.sin(ka) * 42;
      sh.lunging = 0; sh.lungeCd = 2.2;
      SFX.hurt();
    }
  }
}

// ---------------- ambient particles: embers & fireflies ----------------
// A separate, cheap list from the burst particles: warm embers drift up from
// the lantern and the campfires, and fireflies blink in the dark away from
// light. Capped hard so it can never grow teeth; spawned only from update(),
// so a frozen shot scene simply has none.
const AMBIENT_CAP = 90;
const FIREFLY_MAX = 14;

function spawnAmbient(s) {
  if (s.ambient.length >= AMBIENT_CAP) return;
  const p = s.player;
  if (s.rng.chance(0.35)) { // lantern embers
    s.ambient.push({
      kind: 'ember', x: p.x + p.dir * 13 + s.rng.range(-2, 2), y: p.y - 7,
      vx: s.rng.range(-5, 5), vy: s.rng.range(-30, -16),
      life: s.rng.range(0.5, 1.1), maxLife: 1.1, size: s.rng.range(1.2, 2.4),
      phase: s.rng.range(0, 6.28),
    });
  }
  for (const st of s.structures) { // campfire embers, slower and longer-lived; torches shed fewer
    if ((st.kind === 'campfire' || st.kind === 'torch') && s.rng.chance(st.kind === 'campfire' ? 0.3 : 0.16)) {
      s.ambient.push({
        kind: 'ember', x: st.x + s.rng.range(-7, 7), y: st.y - 10,
        vx: s.rng.range(-5, 5), vy: s.rng.range(-38, -22),
        life: s.rng.range(0.6, 1.3), maxLife: 1.3, size: s.rng.range(1.3, 2.6),
        phase: s.rng.range(0, 6.28),
      });
    }
  }
  if (s.rng.chance(0.22)) { // the pavilion brazier breathes embers too
    const bz = s.world.pavilion.brazier;
    s.ambient.push({
      kind: 'ember', x: bz.x + s.rng.range(-6, 6), y: bz.y - 12,
      vx: s.rng.range(-5, 5), vy: s.rng.range(-36, -20),
      life: s.rng.range(0.6, 1.2), maxLife: 1.2, size: s.rng.range(1.3, 2.4),
      phase: s.rng.range(0, 6.28),
    });
  }
  if (s.darkness > 0.45) { // fireflies keep their distance from every light
    let flies = 0;
    for (const a of s.ambient) if (a.kind === 'fly') flies++;
    if (flies < FIREFLY_MAX && s.rng.chance(0.25)) {
      const x = clamp(s.cam.x + s.rng.range(-40, VIEW_W + 40), 20, WORLD_W - 20);
      const y = clamp(s.cam.y + s.rng.range(-40, VIEW_H + 40), 20, WORLD_H - 20);
      let clear = dist(x, y, p.x, p.y) > lanternR(s) + 46;
      if (clear) {
        for (const st of s.structures) {
          const r = st.kind === 'campfire' ? LIGHT.campfire : st.kind === 'torch' ? LIGHT.torch : LIGHT.shelter;
          if (dist(x, y, st.x, st.y) < r + 34) { clear = false; break; }
        }
      }
      if (clear) {
        s.ambient.push({
          kind: 'fly', x, y, vx: s.rng.range(-7, 7), vy: s.rng.range(-5, 5),
          life: s.rng.range(4, 8), maxLife: 8, size: s.rng.range(1.4, 2.2),
          phase: s.rng.range(0, 6.28),
        });
      }
    }
  }
}

function updateAmbient(s, dt) {
  for (let i = s.ambient.length - 1; i >= 0; i--) {
    const a = s.ambient[i];
    a.life -= dt;
    if (a.life <= 0) { s.ambient.splice(i, 1); continue; }
    if (a.kind === 'ember') {
      a.vy -= 24 * dt; // buoyant: embers keep drifting up as they cool
      a.vx += Math.sin(s.time * 4 + a.phase) * 9 * dt;
    } else { // fireflies wander on slow sine drifts, never in a hurry
      a.vx += Math.sin(s.time * 0.9 + a.phase) * 13 * dt;
      a.vy += Math.cos(s.time * 0.7 + a.phase * 1.7) * 11 * dt;
      const sp = Math.hypot(a.vx, a.vy);
      if (sp > 15) { a.vx = (a.vx / sp) * 15; a.vy = (a.vy / sp) * 15; }
    }
    a.x += a.vx * dt;
    a.y += a.vy * dt;
  }
}

// ---------------- per-frame update ----------------
function update(s, dt) {
  const p = s.player;
  s.stats.time += dt;
  if (s.msgT > 0) s.msgT -= dt;

  // clock & calendar
  s.prevTod = s.tod;
  s.tod += dt / DAY_LENGTH;
  if (s.tod >= 1) {
    s.tod -= 1;
    s.day++;
    announce(s, `Day ${s.day} — you survived the night`);
    SFX.dawn();
  } else if (s.prevTod < 0.5 && s.tod >= 0.5) {
    announce(s, `Night ${s.day} — the Shades stir`);
    SFX.dusk();
  }
  updateSky(s);

  // movement
  let mx = 0, my = 0;
  if (input.down('KeyA') || input.down('ArrowLeft')) mx -= 1;
  if (input.down('KeyD') || input.down('ArrowRight')) mx += 1;
  if (input.down('KeyW') || input.down('ArrowUp')) my -= 1;
  if (input.down('KeyS') || input.down('ArrowDown')) my += 1;
  const sprinting = (input.down('ShiftLeft') || input.down('ShiftRight')) && (mx !== 0 || my !== 0);
  p.moving = mx !== 0 || my !== 0;
  if (p.moving) {
    const len = Math.hypot(mx, my);
    const sp = sprinting ? SPRINT_SPEED : PLAYER_SPEED;
    let nx = p.x + (mx / len) * sp * dt;
    let ny = p.y + (my / len) * sp * dt;
    if (!inPond(s.world, nx, p.y, -4)) p.x = nx;
    if (!inPond(s.world, p.x, ny, -4)) p.y = ny;
    p.x = clamp(p.x, 16, WORLD_W - 16);
    p.y = clamp(p.y, 16, WORLD_H - 16);
    for (const o of [...s.world.trees, ...s.world.rocks, ...s.structures, s.world.beacon]) {
      const d = dist(p.x, p.y, o.x, o.y), min = (o.r || 15) * 0.72 + 10;
      if (d > 0 && d < min) { p.x = o.x + ((p.x - o.x) / d) * min; p.y = o.y + ((p.y - o.y) / d) * min; }
    }
    p.dir = mx !== 0 ? Math.sign(mx) : p.dir;
    p.walk += dt * sp * 0.055;
  }

  // hunger & health
  let drain = sprinting ? HUNGER_DRAIN.sprint : HUNGER_DRAIN.base;
  if (isNight(s)) drain *= HUNGER_DRAIN.nightMul;
  p.hunger = Math.max(0, p.hunger - drain * dt);
  if (p.hunger <= 0) { p.hp -= STARVE_DPS * dt; s.hurtFlash = Math.max(s.hurtFlash, 0.25); }
  p.invuln = Math.max(0, p.invuln - dt);
  p.actCd = Math.max(0, p.actCd - dt);
  s.hurtFlash = Math.max(0, s.hurtFlash - dt * 2.2);

  // context
  s.target = nearestResource(s.world, p.x, p.y, INTERACT_RANGE);
  s.nearNpc = computeNearNpc(s);
  updateMoss(s, dt);
  s.nearFire = s.structures.some((st) => st.kind === 'campfire' && dist(p.x, p.y, st.x, st.y) < COOK_RANGE + st.r);
  s.inShelter = s.structures.some((st) => st.kind === 'shelter' && dist(p.x, p.y, st.x, st.y) < LIGHT.shelter);
  if (isNight(s) && s.inShelter) p.hp = Math.min(100, p.hp + SHELTER_HEAL * dt);

  // warmth: firelight and the shelter's glow mend the keeper, bite by bite,
  // so long as there is food in their belly to burn. Lantern and torch
  // light alone are too thin to heal by.
  const byFireLight = s.structures.some((st) => st.kind === 'campfire' && dist(p.x, p.y, st.x, st.y) < LIGHT.campfire);
  if ((byFireLight || s.inShelter) && p.hunger > 0) p.hp = Math.min(100, p.hp + WARMTH_HEAL * dt);

  // ember shards: walk over one to take it up
  for (const sh of s.world.shards) {
    if (!sh.taken && dist(p.x, p.y, sh.x, sh.y) < 27) {
      sh.taken = true;
      s.shards++;
      burst(s, sh.x, sh.y - 6, '#ffb347', 14, 70);
      addFloater(s, sh.x, sh.y - 40, `Ember Shard ${s.shards}/3`, '#ffd23d');
      SFX.shard();
      if (s.shards >= 3) announce(s, 'All three shards hum — return to the beacon!');
    }
  }

  // moonpetals open only after dark: brush one and it comes away in your hand
  if (isNight(s)) {
    for (const mp of s.world.moonpetals) {
      if (!mp.taken && dist(p.x, p.y, mp.x, mp.y) < 24) {
        mp.taken = true;
        s.inv.moonpetal++;
        burst(s, mp.x, mp.y - 4, '#cfe0ff', 9, 44);
        addFloater(s, mp.x, mp.y - 30, '+1 Moonpetal', '#dfe9ff');
        SFX.pickup();
      }
    }
  }

  // the win: all three shards, standing at the beacon, relight the Hollow
  if (s.shards >= 3 && dist(p.x, p.y, s.world.beacon.x, s.world.beacon.y) < 58) {
    s.mode = 'won';
    s.wonStats = {
      days: s.day, time: s.stats.time,
      wood: s.stats.wood, stone: s.stats.stone, berries: s.stats.berries,
      roast: s.stats.roast, built: s.stats.built,
    };
    burst(s, s.world.beacon.x, s.world.beacon.y - 30, '#ffd23d', 30, 120);
    SFX.win();
  }

  // actions — a person nearby outranks a pine tree: E talks first
  if (input.wasPressed('KeyE') && !s.buildMode && s.nearNpc) startTalk(s, s.nearNpc);
  else if (input.down('KeyE') && p.actCd <= 0 && s.target && !s.buildMode) doGather(s, s.target);
  if (input.wasPressed('KeyF') && !s.buildMode) tryEatOrCook(s);

  // building
  if (input.wasPressed('KeyB')) s.buildMode = s.buildMode ? null : 'campfire';
  if (s.buildMode) {
    if (input.wasPressed('Digit1')) s.buildMode = 'campfire';
    if (input.wasPressed('Digit2')) s.buildMode = 'shelter';
    if (input.wasPressed('Digit3')) s.buildMode = 'torch';
    if (input.wasPressed('Escape')) s.buildMode = null;
    const wx = input.mouse.x + s.cam.x, wy = input.mouse.y + s.cam.y;
    s.ghost = ghostAt(s, wx, wy);
    if (input.mouse.clicked) placeStructure(s);
  } else if (input.mouse.clicked) {
    const wx = input.mouse.x + s.cam.x, wy = input.mouse.y + s.cam.y;
    // clicking a person (or a tablet) talks, just as E does
    let talked = false;
    if (s.nearNpc) {
      const nearPos = s.nearNpc.kind === 'moss' ? s.npc.moss
        : s.nearNpc.kind === 'sera' ? s.world.pavilion.seat
        : s.nearNpc.kind === 'bram' ? bramPos(s)
        : s.nearNpc.tablet;
      if (dist(wx, wy, nearPos.x, nearPos.y) < 48) { startTalk(s, s.nearNpc); talked = true; }
    }
    // click-to-gather: the click must land near the target resource
    if (!talked && s.target
      && dist(wx, wy, s.target.x, s.target.y) < 44 && p.actCd <= 0) doGather(s, s.target);
  }

  // shades
  if (isNight(s)) {
    s.spawnTimer -= dt;
    const cap = 2 + s.day * 2;
    if (s.spawnTimer <= 0 && s.shades.length < cap) {
      spawnShade(s);
      s.spawnTimer = Math.max(2.4, 5.6 - s.day * 0.4);
    }
  }
  updateShades(s, dt);
  updateWorld(s.world, dt);

  // fireflies of the fire: campfire and torch embers
  for (const st of s.structures) {
    if ((st.kind === 'campfire' || st.kind === 'torch') && s.rng.chance(0.3)) {
      s.particles.push({
        x: st.x + s.rng.range(-6, 6), y: st.y - 8, vx: s.rng.range(-6, 6), vy: s.rng.range(-34, -20),
        life: s.rng.range(0.5, 0.9), maxLife: 0.9, color: '#f7a83d', size: s.rng.range(1.6, 2.8),
      });
    }
  }

  // particles & floaters
  spawnAmbient(s);
  updateAmbient(s, dt);
  for (let i = s.particles.length - 1; i >= 0; i--) {
    const pt = s.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { s.particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 130 * dt;
  }
  for (let i = s.floaters.length - 1; i >= 0; i--) {
    const f = s.floaters[i];
    f.life -= dt * 0.8; f.y -= 26 * dt;
    if (f.life <= 0) s.floaters.splice(i, 1);
  }
  for (const list of [s.world.trees, s.world.rocks]) {
    for (const e of list) if (e.hitT > 0) e.hitT = Math.max(0, e.hitT - dt);
  }

  // death
  if (p.hp <= 0) {
    p.hp = 0;
    s.mode = 'over';
    s.overStats = {
      days: s.day - 1, time: s.stats.time,
      wood: s.stats.wood, stone: s.stats.stone, berries: s.stats.berries,
      roast: s.stats.roast, built: s.stats.built,
    };
    SFX.death();
  }
}

function updateCamera(s, dt) {
  if (s.frozen) { snapCamera(s); return; }
  const tx = clamp(s.player.x - VIEW_W / 2, 0, WORLD_W - VIEW_W);
  const ty = clamp(s.player.y - VIEW_H / 2, 0, WORLD_H - VIEW_H);
  const k = Math.min(1, dt * 7);
  s.cam.x += (tx - s.cam.x) * k;
  s.cam.y += (ty - s.cam.y) * k;
}

// ---------------- mode keys & loop ----------------
function handleModeKeys() {
  if (input.wasPressed('KeyM')) { SFX.muted = !SFX.muted; }
  if (S.frozen) return;
  if (S.dialogue) { // conversation first: E turns the page, nothing else moves
    if (input.wasPressed('KeyE')) advanceDialogue(S);
    return;
  }
  if (S.mode === 'title') {
    if (input.wasPressed('Enter') || input.mouse.clicked) {
      SFX.ensure();
      S.mode = 'play';
      announce(S, 'Day 1 — gather before dark');
    }
  } else if (S.mode === 'over' || S.mode === 'won') {
    if (input.wasPressed('KeyR')) {
      const seed = seedParam !== null ? seedParam : Math.floor(Math.random() * 1e9);
      S = newRun(seed);
      S.mode = 'play';
      snapCamera(S);
      announce(S, 'Day 1 — gather before dark');
    }
  } else if (S.mode === 'play') {
    if (input.wasPressed('KeyP') || (input.wasPressed('Escape') && !S.buildMode)) S.mode = 'pause';
    else if (input.wasPressed('Enter')) SFX.ensure();
  } else if (S.mode === 'pause') {
    if (input.wasPressed('KeyP') || input.wasPressed('Escape')) S.mode = 'play';
  }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  handleModeKeys();
  S.time += dt;
  if (!S.frozen) {
    if (S.mode === 'play' && !S.dialogue) update(S, dt);
    else if (S.mode === 'play') { /* dialogue open: the world holds its breath */ }
    else { // title / over / pause: keep embers and floaters drifting
      for (let i = S.particles.length - 1; i >= 0; i--) {
        const pt = S.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) { S.particles.splice(i, 1); continue; }
        pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 130 * dt;
      }
      for (let i = S.floaters.length - 1; i >= 0; i--) {
        const f = S.floaters[i];
        f.life -= dt * 0.8; f.y -= 26 * dt;
        if (f.life <= 0) S.floaters.splice(i, 1);
      }
      updateAmbient(S, dt);
    }
  }
  updateSky(S);
  updateCamera(S, dt);
  draw(ctx, S);
  input.endFrame();
}
updateSky(S);
requestAnimationFrame(frame);
