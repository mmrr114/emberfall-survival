// EMBERFALL: Last Light of the Hollow — game loop, rules and sound.
// Gather by day, build by dusk, keep the light alive by night.
import {
  VIEW_W, VIEW_H, WORLD_W, WORLD_H, DAY_LENGTH, PLAYER_SPEED, SPRINT_SPEED,
  INTERACT_RANGE, BUILD_RANGE, COSTS, LIGHT, COOK_RANGE, FOOD,
  HUNGER_DRAIN, STARVE_DPS, SHADE_TOUCH_DAMAGE, SHELTER_HEAL, WARMTH_HEAL,
  EMBER_MAX, BOLT_COST, SURGE_COST, SURGE_CD, FIRE_REGEN, BIOME_NAMES,
} from './config.js';
import { RNG } from './random.js';
import { createInput } from './input.js';
import { generateWorld, updateWorld, nearestResource, inPond, dist, biomeAt } from './world.js';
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
  bolt() { this.tone(340, 0.16, { type: 'sawtooth', gain: 0.08, slide: 880 }); this.tone(1180, 0.1, { gain: 0.06, delay: 0.02 }); },
  surge() { [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', gain: 0.09, delay: i * 0.05 })); this.noise(0.35, { gain: 0.05, freq: 2400 }); },
  rain() { this.noise(0.5, { gain: 0.035, freq: 1800 }); }, // a breath of patter as the rain sets in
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
    inv: { wood: 0, stone: 0, berries: 0, roast: 0, moonpetal: 0, tea: 0, cake: 0, glass: 0 },
    shards: 0,
    charm: false, brooch: false, frostbell: false,
    teaT: 0, dawnFlash: 0, // Spirit Tea swiftness, and the Sunshard Glass's afterglow
    dialogue: null, nearNpc: null,
    npc: {
      metMoss: false, questMoss: 'none', // none | active | done
      metSera: false, questSera: 'none', seraTalk: 0,
      metBram: false,
      metYuki: false, questYuki: 'none', yukiTalk: 0,
      metSally: false, sallyTraded: false, sallyTalk: 0,
      moss: {
        x: world.mossHome.x + 6, y: world.mossHome.y + 10,
        tx: world.mossHome.x + 6, ty: world.mossHome.y + 10,
        wait: 1.2, dir: -1, moving: false, walk: 0,
      },
    },
    // the turning world: weather, the land underfoot, and the lantern's arts
    weather: 'clear', weatherT: 75, fireMul: 1,
    biome: 'emberwood', biomeSeen: { emberwood: true }, toast: null,
    ember: 50, surgeCd: 0, surgeUnlocked: false, tabletsRead: [false, false, false, false, false],
    bolts: [], surge: null, spellCd: 0,
    critters: [], pip: null,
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
if (shot) { // staged scenes always sit under a clear sky
  S.weather = 'clear'; S.weatherT = 1e9; S.fireMul = 1;
}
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
  if (s.weather === 'fog') s.darkness = clamp(s.darkness + 0.12 * (1 - s.darkness), 0, 1);
  s.warm = clamp(1 - Math.abs(sunEl) / 0.3, 0, 1);
}
const isNight = (s) => s.tod > 0.53 && s.tod < 0.985;
// Every third night the moon rises red and the Hollow grows bold.
const isBloodMoon = (s) => s.day % 3 === 0;

function announce(s, text) { s.msg = text; s.msgT = 3.2; }
// A larger, slower word across the middle of the screen: a land's name, a
// moon's warning, a sky changing its mind.
function showToast(s, title, sub = '') { s.toast = { title, sub, t: 0, dur: 3.1 }; }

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
// Yuki keeps her shrine at every hour — its lantern keeps her, in return.
// Sally trades by day and dusk; at night the tent is shut and she is asleep.
const yukiPresent = () => true;
const sallyPresent = (s) => !isNight(s);
const yukiPos = (s) => s.world.shrine.stand;
const sallyPos = (s) => s.world.sallyCamp.stand;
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
  [
    'Four Lanterns once stood at the Hollow’s corners — frost, dune, fen and ember — and the Keeper’s road ran between them, lit end to end.',
    'In those days no road in the Hollow was safe. But no road in the Hollow was dark.',
    'The Lanterns are down to one now, and it is in your hand. Walk gently past where the others stood.',
  ],
  [
    'On the night the Ember Court fell, the music stopped between one note and the next.',
    'The dancers kept their poses for a hundred years, and the dark wore their shapes thin — and that, keeper, is where the Shades come from.',
    'One person in the hall refused the pose. She sat down, opened her fan, and waited to be angry at someone again.',
  ],
];
const SERA_ROTATE = [
  'The Shades were courtiers once. Rude ones.',
  'Bram still mopes by the beacon, I suppose. Some never learn to leave a stage.',
  '…Your light is steadier than his was. Do not make me regret noticing.',
];
const YUKI_ROTATE = [
  'The Duchess still writes to the shrine. Her letters are all complaints, and all kind.',
  'Frostmere is not cruel, keeper. It is only slow to forgive.',
  'When the frost rings true, even the Shades keep their distance. Ring it kindly.',
  'Bram’s candle leans toward the beacon, whatever the wind. Even wax remembers duty.',
];
const SALLY_ROTATE = [
  'Old Bram? Sold him a lantern in ’62. He still owes me.',
  'Everything in the dunes is for sale, keeper. Even the silence — but that costs extra.',
  'Bottled dawn, cakes that bite back sweet — Sally provides, Sally provides.',
  'Empty pockets, full heart? Come back with stones, keeper.',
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
        pipCelebrate(st);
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
  const lines = [
    'You hold my lantern now, child of the Hollow.',
    stateLine,
  ];
  if (!s.npc.metBram) {
    // The first conversation ends with a gift that has wings.
    lines.push('Take Pip. Even a ghost grows tired of talking to himself.');
    openDialogue(s, 'BRAM', '#c7d6ea', lines, (st) => {
      st.npc.metBram = true;
      recruitPip(st);
    });
  } else {
    openDialogue(s, 'BRAM', '#c7d6ea', lines);
  }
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
        pipCelebrate(st);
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

function talkYuki(s) {
  const n = s.npc;
  if (!n.metYuki) {
    openDialogue(s, 'YUKI', '#bcd8f5', [
      'The shrine keeps one candle for every keeper. Yours still burns.',
      'Moonpetals remember the night kindly. Bring me 2, and I will ring the frost for you.',
    ], (st) => { st.npc.metYuki = true; st.npc.questYuki = 'active'; });
    return;
  }
  if (n.questYuki === 'active') {
    if (s.inv.moonpetal >= 2) {
      openDialogue(s, 'YUKI', '#bcd8f5', [
        'There. Walk softly, keeper — the dark will walk softer still.',
      ], (st) => {
        st.inv.moonpetal -= 2;
        st.frostbell = true;
        st.npc.questYuki = 'done';
        st.inv.tea++;
        burst(st, st.player.x, st.player.y - 14, '#cfe4ff', 14, 60);
        addFloater(st, st.player.x, st.player.y - 44, 'Frostbell — shades slow in your light · +1 Spirit Tea', '#dceeff');
        SFX.shard();
        pipCelebrate(st);
      });
    } else {
      openDialogue(s, 'YUKI', '#bcd8f5', [
        'Two moonpetals, keeper. They open only where the night is honest.',
      ]);
    }
    return;
  }
  // the bell is rung: now the shrine brews — one petal, one pot of tea
  if (s.inv.moonpetal >= 1) {
    openDialogue(s, 'YUKI', '#bcd8f5', [
      'Sit a moment. One petal, one pot — the shrine brews for keepers.',
    ], (st) => {
      st.inv.moonpetal -= 1;
      st.inv.tea++;
      addFloater(st, st.player.x, st.player.y - 44, '+1 Spirit Tea', '#dceeff');
      SFX.cook();
    });
    return;
  }
  const line = YUKI_ROTATE[n.yukiTalk % YUKI_ROTATE.length];
  openDialogue(s, 'YUKI', '#bcd8f5', [line], (st) => { st.npc.yukiTalk++; });
}

function talkSally(s) {
  const n = s.npc;
  if (!n.metSally) {
    openDialogue(s, 'SALLY', '#f0a35e', [
      'Well, well — a keeper with pockets! Sally trades fair, mostly.',
      'Three stones for a piece of the sun itself. You’ll thank me at midnight.',
    ], (st) => { st.npc.metSally = true; });
    return;
  }
  if (!n.sallyTraded) {
    if (s.inv.stone >= 3) {
      openDialogue(s, 'SALLY', '#f0a35e', [
        'Hold it up when the night won’t end. X marks the dawn, keeper.',
      ], (st) => {
        st.inv.stone -= 3;
        st.inv.glass++;
        st.npc.sallyTraded = true;
        burst(st, st.player.x, st.player.y - 14, '#ffd98a', 14, 60);
        addFloater(st, st.player.x, st.player.y - 44, '+1 Sunshard Glass — X at night calls the dawn', '#ffe9a8');
        SFX.shard();
        pipCelebrate(st);
      });
    } else {
      openDialogue(s, 'SALLY', '#f0a35e', [
        'Three stones, keeper. The dunes are made of them, and so is my patience — mostly.',
      ]);
    }
    return;
  }
  // the glass is sold: now it's cakes, two stones a slice, while stones last
  if (s.inv.stone >= 2) {
    openDialogue(s, 'SALLY', '#f0a35e', [
      'Two stones, one Spice Cake. Warm as a dune at noon, keeper.',
    ], (st) => {
      st.inv.stone -= 2;
      st.inv.cake++;
      addFloater(st, st.player.x, st.player.y - 44, '+1 Spice Cake', '#ffd98a');
      SFX.pickup();
    });
    return;
  }
  const line = SALLY_ROTATE[n.sallyTalk % SALLY_ROTATE.length];
  openDialogue(s, 'SALLY', '#f0a35e', [line], (st) => { st.npc.sallyTalk++; });
}

function startTalk(s, near) {
  if (near.kind === 'moss') talkMoss(s);
  else if (near.kind === 'bram') talkBram(s);
  else if (near.kind === 'sera') talkSera(s);
  else if (near.kind === 'yuki') talkYuki(s);
  else if (near.kind === 'sally') talkSally(s);
  else if (near.kind === 'tablet') {
    const id = near.tablet.id;
    const lines = [...TABLET_LINES[id]];
    const firstRead = !s.tabletsRead[id];
    // The third distinct tablet read wakes the lantern's oldest art.
    const completes = firstRead && s.tabletsRead.filter(Boolean).length === 2;
    if (completes) lines.push('…and the last keeper’s art wakes in your lantern: SURGE.');
    openDialogue(s, 'KEEPER’S TABLET', '#aab0b9', lines, (st) => {
      st.tabletsRead[id] = true;
      if (completes) {
        st.surgeUnlocked = true;
        addFloater(st, st.player.x, st.player.y - 48, 'Lantern Surge learned — Space', '#ffe9a8');
        burst(st, st.player.x, st.player.y - 12, '#ffd98a', 16, 70);
        SFX.surge();
      }
    });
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
  if (yukiPresent(s)) {
    const yp = yukiPos(s);
    if (dist(p.x, p.y, yp.x, yp.y) < 58) return { kind: 'yuki' };
  }
  if (sallyPresent(s)) {
    const sp = sallyPos(s);
    if (dist(p.x, p.y, sp.x, sp.y) < 60) return { kind: 'sally' };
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

// ---------------- the Hollow's wildlife ------------------------------------
// Passive creatures, one kind to a land. They graze, they startle, they run —
// nothing in the Hollow hunts them, and the keeper cannot touch them.
const CRITTER_DEFS = {
  deer: { biome: 'emberwood', speed: 32, flee: 118, fleeR: 80 },
  hare: { biome: 'frostmere', speed: 38, flee: 152, fleeR: 72 },
  fox: { biome: 'dunes', speed: 45, flee: 164, fleeR: 86 },
  tortoise: { biome: 'mirefen', speed: 11, flee: 24, fleeR: 46 },
};

function critterSpot(s, kind, nearX, nearY, minD, maxD) {
  const def = CRITTER_DEFS[kind];
  for (let t = 0; t < 48; t++) {
    const a = s.rng.range(0, Math.PI * 2), d = s.rng.range(minD, maxD);
    const x = nearX + Math.cos(a) * d, y = nearY + Math.sin(a) * d;
    if (x < 50 || x > WORLD_W - 50 || y < 50 || y > WORLD_H - 50) continue;
    if (inPond(s.world, x, y, 10)) continue;
    if (biomeAt(s.world, x, y) !== def.biome) continue;
    return { x, y };
  }
  return null;
}

function spawnCritters(s) {
  s.critters = [];
  for (const kind of Object.keys(CRITTER_DEFS)) {
    for (let i = 0; i < 3; i++) {
      const spot = critterSpot(s, kind, WORLD_W / 2, WORLD_H / 2, 260, 1150);
      if (!spot) continue;
      s.critters.push({
        kind, x: spot.x, y: spot.y, tx: spot.x, ty: spot.y,
        wait: s.rng.range(0.5, 3), dir: 1, walk: 0, moving: false,
        phase: s.rng.range(0, Math.PI * 2),
      });
    }
  }
}

function updateCritters(s, dt) {
  const p = s.player;
  for (const c of s.critters) {
    const def = CRITTER_DEFS[c.kind];
    // Long-forgotten wildlife drifts home: respawn it at its land's edge.
    if (dist(c.x, c.y, p.x, p.y) > 1080) {
      const spot = critterSpot(s, c.kind, p.x, p.y, 480, 680);
      if (spot) { c.x = spot.x; c.y = spot.y; c.tx = spot.x; c.ty = spot.y; c.wait = 1; }
    }
    // What startles it: the keeper, or anything with burning eyes.
    let threat = null, td = Infinity;
    const pd = dist(c.x, c.y, p.x, p.y);
    if (pd < def.fleeR) { threat = p; td = pd; }
    for (const sh of s.shades) {
      const d = dist(c.x, c.y, sh.x, sh.y);
      if (d < 92 && d < td) { threat = sh; td = d; }
    }
    if (threat) {
      const d = td || 1;
      const nx = c.x + ((c.x - threat.x) / d) * def.flee * dt;
      const ny = c.y + ((c.y - threat.y) / d) * def.flee * dt;
      if (!inPond(s.world, nx, c.y, -2)) c.x = nx;
      if (!inPond(s.world, c.x, ny, -2)) c.y = ny;
      c.x = clamp(c.x, 20, WORLD_W - 20);
      c.y = clamp(c.y, 20, WORLD_H - 20);
      c.dir = c.x >= threat.x ? 1 : -1;
      c.moving = true;
      c.walk += dt * def.flee * 0.09;
      c.wait = Math.max(c.wait, 0.4);
      continue;
    }
    if (c.wait > 0) { c.wait -= dt; c.moving = false; continue; }
    const d = dist(c.x, c.y, c.tx, c.ty);
    if (d < 5) {
      c.wait = s.rng.range(1.2, 3.6);
      c.moving = false;
      for (let t = 0; t < 6; t++) { // wander, but stay in its own land
        const a = s.rng.range(0, Math.PI * 2), r = s.rng.range(30, 130);
        const x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r;
        if (x < 40 || x > WORLD_W - 40 || y < 40 || y > WORLD_H - 40) continue;
        if (inPond(s.world, x, y, 8)) continue;
        if (biomeAt(s.world, x, y) !== def.biome) continue;
        c.tx = x; c.ty = y;
        break;
      }
      continue;
    }
    c.moving = true;
    c.dir = c.tx >= c.x ? 1 : -1;
    const nx = c.x + ((c.tx - c.x) / d) * def.speed * dt;
    const ny = c.y + ((c.ty - c.y) / d) * def.speed * dt;
    if (!inPond(s.world, nx, c.y, -2)) c.x = nx;
    if (!inPond(s.world, c.x, ny, -2)) c.y = ny;
    c.walk += dt * def.speed * 0.075;
  }
}

// ---------------- Pip, the firefly sprite ----------------------------------
// Bram's parting gift: a small winged light who follows the keeper, points
// her glow at interesting things, and celebrates every small victory.
function recruitPip(s) {
  const bp = bramPos(s);
  s.pip = {
    x: bp.x, y: bp.y, vx: 0, vy: 0, mode: 'follow',
    tx: bp.x, ty: bp.y, wait: s.rng.range(3, 5), hover: 0, sparkle: 0,
    phase: s.rng.range(0, Math.PI * 2),
  };
  burst(s, bp.x, bp.y - 8, '#d8f79a', 12, 55);
  addFloater(s, s.player.x, s.player.y - 48, 'Pip joins you', '#d8f79a');
  SFX.shard();
}

function pipCelebrate(s) {
  if (!s.pip) return;
  s.pip.sparkle = 1.2;
  burst(s, s.pip.x, s.pip.y, '#ffe98a', 9, 46);
}

function pipFindTarget(s) {
  const p = s.player;
  let best = null, bd = Infinity;
  const consider = (x, y, maxD) => {
    const d = dist(p.x, p.y, x, y);
    if (d < maxD && d < bd) { bd = d; best = { x, y }; }
  };
  for (const sh of s.world.shards) if (!sh.taken) consider(sh.x, sh.y - 8, 760);
  if (isNight(s)) for (const mp of s.world.moonpetals) if (!mp.taken) consider(mp.x, mp.y - 6, 760);
  for (const c of s.critters) consider(c.x, c.y - 10, 520);
  return best;
}

function updatePip(s, dt) {
  const pip = s.pip;
  if (!pip) return;
  const p = s.player;
  pip.phase += dt;
  if (pip.sparkle > 0) pip.sparkle -= dt;
  let tx, ty, stiff, damp;
  if (pip.mode === 'dart') {
    tx = pip.tx; ty = pip.ty; stiff = 130; damp = 11;
    if (dist(pip.x, pip.y, tx, ty) < 16) {
      pip.hover += dt;
      if (s.rng.chance(0.3)) {
        s.particles.push({
          x: pip.x + s.rng.range(-8, 8), y: pip.y + s.rng.range(-6, 6),
          vx: s.rng.range(-8, 8), vy: s.rng.range(-16, -4),
          life: 0.45, maxLife: 0.45, color: '#ffe98a', size: s.rng.range(1.4, 2.4),
        });
      }
      if (pip.hover > 0.85) { pip.mode = 'follow'; pip.hover = 0; pip.wait = s.rng.range(3.5, 6.5); }
    }
  } else {
    tx = p.x - p.dir * 23 + Math.sin(pip.phase * 1.7) * 4;
    ty = p.y - 31 + Math.sin(pip.phase * 2.3) * 3.5;
    stiff = 55; damp = 8.5;
    pip.wait -= dt;
    if (pip.wait <= 0) {
      const tgt = pipFindTarget(s);
      if (tgt) { pip.mode = 'dart'; pip.tx = tgt.x; pip.ty = tgt.y; pip.hover = 0; }
      else pip.wait = 2.5;
    }
  }
  pip.vx += ((tx - pip.x) * stiff - pip.vx * damp) * dt;
  pip.vy += ((ty - pip.y) * stiff - pip.vy * damp) * dt;
  const sp = Math.hypot(pip.vx, pip.vy);
  if (sp > 330) { pip.vx = (pip.vx / sp) * 330; pip.vy = (pip.vy / sp) * 330; }
  pip.x += pip.vx * dt;
  pip.y += pip.vy * dt;
  if (s.rng.chance(0.22)) { // a trail of pleased sparks
    s.particles.push({
      x: pip.x, y: pip.y + 2, vx: s.rng.range(-5, 5), vy: s.rng.range(2, 10),
      life: 0.4, maxLife: 0.4, color: '#cfe89a', size: s.rng.range(1.1, 2),
    });
  }
}

// ---------------- the Ember Arts ---------------------------------------------
function spellFail(s, text) {
  if (s.spellCd > 0) return;
  s.spellCd = 0.9;
  addFloater(s, s.player.x, s.player.y - 46, text, '#b9c4de');
}

function castBolt(s) {
  if (s.ember < BOLT_COST) { spellFail(s, 'Not enough Emberlight'); return; }
  s.ember -= BOLT_COST;
  const p = s.player;
  let best = null, bd = 340;
  for (const sh of s.shades) {
    const d = dist(p.x, p.y, sh.x, sh.y);
    if (d < bd) { bd = d; best = sh; }
  }
  let vx, vy;
  if (best) { const d = bd || 1; vx = (best.x - p.x) / d; vy = (best.y - p.y) / d; }
  else { vx = p.dir; vy = -0.06; }
  s.bolts.push({ x: p.x + p.dir * 13, y: p.y - 6, vx: vx * 470, vy: vy * 470, life: 0.85 });
  burst(s, p.x + p.dir * 13, p.y - 6, '#ffd98a', 4, 40);
  SFX.bolt();
}

function updateBolts(s, dt) {
  for (let i = s.bolts.length - 1; i >= 0; i--) {
    const b = s.bolts[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (s.rng.chance(0.55)) {
      s.particles.push({
        x: b.x, y: b.y, vx: s.rng.range(-6, 6), vy: s.rng.range(-6, 6),
        life: 0.28, maxLife: 0.28, color: '#ffce6a', size: s.rng.range(1.4, 2.6),
      });
    }
    let dead = b.life <= 0 || b.x < 8 || b.x > WORLD_W - 8 || b.y < 8 || b.y > WORLD_H - 8;
    if (!dead) {
      for (const sh of s.shades) {
        if (dist(b.x, b.y, sh.x, sh.y - 4) < 25) {
          // Half a shade's strength in one bolt; a stalker cannot take even that.
          sh.hp -= sh.maxHp * (sh.kind === 'stalker' ? 1 : 0.5);
          sh.flash = 0.18;
          const kl = Math.hypot(b.vx, b.vy) || 1;
          sh.x += (b.vx / kl) * 34;
          sh.y += (b.vy / kl) * 34;
          burst(s, b.x, b.y, '#ffe9a8', 9, 70);
          SFX.mine();
          dead = true;
          break;
        }
      }
    }
    if (dead) s.bolts.splice(i, 1);
  }
}

function castSurge(s) {
  if (!s.surgeUnlocked) { spellFail(s, 'The lantern keeps an older art, still sleeping.'); return; }
  if (s.surgeCd > 0) { spellFail(s, 'The Surge is still gathering itself'); return; }
  if (s.ember < SURGE_COST) { spellFail(s, 'Not enough Emberlight'); return; }
  s.ember -= SURGE_COST;
  s.surgeCd = SURGE_CD;
  s.surge = { r: 12, t: 0 };
  burst(s, s.player.x, s.player.y - 8, '#ffd98a', 18, 90);
  SFX.surge();
}

function updateSurge(s, dt) {
  if (!s.surge) return;
  const sg = s.surge;
  sg.t += dt;
  const k = Math.min(1, sg.t / 0.55);
  sg.r = 12 + 228 * (1 - (1 - k) * (1 - k));
  const p = s.player;
  for (const sh of s.shades) {
    const d = dist(sh.x, sh.y, p.x, p.y);
    if (d < sg.r + 26) {
      const dd = d || 1;
      sh.x = p.x + ((sh.x - p.x) / dd) * (sg.r + 26);
      sh.y = p.y + ((sh.y - p.y) / dd) * (sg.r + 26);
      sh.hp -= 42 * dt;
      sh.flash = Math.max(sh.flash || 0, 0.08);
      sh.lunging = 0;
    }
  }
  if (sg.t >= 0.55) s.surge = null;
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
  // F eats the best of what's carried, in this order: a roast first, then a
  // Spice Cake, then a moonpetal (which also mends), then Spirit Tea (a full
  // belly and thirty swift seconds), and raw berries last — they're worth
  // more cooked, or traded to a certain herbalist.
  const kind = s.inv.roast > 0 ? 'roast'
    : s.inv.cake > 0 ? 'cake'
    : s.inv.moonpetal > 0 ? 'moonpetal'
    : s.inv.tea > 0 ? 'tea'
    : s.inv.berries > 0 ? 'berry' : null;
  if (!kind) return;
  if (kind === 'roast') s.inv.roast--;
  else if (kind === 'cake') s.inv.cake--;
  else if (kind === 'moonpetal') s.inv.moonpetal--;
  else if (kind === 'tea') s.inv.tea--;
  else s.inv.berries--;
  const f = FOOD[kind];
  p.hunger = Math.min(100, p.hunger + f.hunger);
  p.hp = Math.min(100, p.hp + f.health);
  if (kind === 'tea') {
    s.teaT = 30; // the shrine's blessing: light feet for half a minute
    addFloater(s, p.x, p.y - 40, 'Spirit Tea — swift for 30s', '#dceeff');
  } else {
    addFloater(s, p.x, p.y - 40, `+${f.hunger} Hunger`, '#ffd98a');
  }
  SFX.eat();
}

// The Sunshard Glass: a piece of the sun itself, and it keeps the sun's
// hours. Held up at night (X), it spends itself to call the dawn early.
function useSunshard(s) {
  if (s.inv.glass <= 0) return;
  if (!isNight(s)) {
    if (s.spellCd <= 0) {
      s.spellCd = 0.9;
      addFloater(s, s.player.x, s.player.y - 46, 'The glass sleeps until nightfall.', '#b9c4de');
    }
    return;
  }
  s.inv.glass--;
  s.day++;
  s.tod = 0.03;
  s.prevTod = 0.03;
  s.spawnTimer = 4;
  s.dawnFlash = 1;
  announce(s, `Day ${s.day} — the glass calls the dawn`);
  burst(s, s.player.x, s.player.y - 10, '#ffe9a8', 22, 95);
  SFX.shard();
  SFX.dawn();
  pipCelebrate(s);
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
  // Under a blood moon they come far more readily.
  const stalker = s.day >= 2 && s.rng.chance(isBloodMoon(s) ? 0.55 : 0.35);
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
  const fm = s.fireMul; // rain shrinks every fire's reach
  const lights = [
    { x: p.x, y: p.y, r: lanternR(s), burn: 4, push: 300 },
    { x: pav.brazier.x, y: pav.brazier.y, r: 122 * fm, burn: 11, push: 380 }, // the court's brazier never goes out
    { x: s.world.shrine.lantern.x, y: s.world.shrine.lantern.y, r: 72, burn: 6, push: 280 }, // the shrine keeps its own counsel, and its own light
    { x: s.world.sallyCamp.lantern.x, y: s.world.sallyCamp.lantern.y, r: 56, burn: 4, push: 240 }, // Sally's lantern burns whether she's awake for it or not
    ...s.structures.map((st) => st.kind === 'campfire'
      ? { x: st.x, y: st.y, r: LIGHT.campfire * fm, burn: 11, push: 380 }
      : st.kind === 'torch'
        ? { x: st.x, y: st.y, r: LIGHT.torch * fm, burn: 6, push: 320 }
        : { x: st.x, y: st.y, r: LIGHT.shelter, burn: 16, push: Infinity }),
  ];
  if (s.pip) lights.push({ x: s.pip.x, y: s.pip.y, r: 42, burn: 2, push: 130 }); // Pip's small brave glow
  for (const b of s.bolts) lights.push({ x: b.x, y: b.y, r: 46, burn: 5, push: 220 });
  for (let i = s.shades.length - 1; i >= 0; i--) {
    const sh = s.shades[i];
    if (sh.flash > 0) sh.flash -= dt;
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
    // The Frostbell, once Yuki has rung it: a shade inside the keeper's own
    // light walks as if through new snow — a quarter slower, lunge and all.
    if (s.frostbell && dP < lanternR(s)) speed *= 0.75;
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
  if (s.weather === 'emberfall') { // the sky itself sheds slow sparks and ash
    if (s.rng.chance(0.55)) {
      s.ambient.push({
        kind: 'ash', x: s.cam.x + s.rng.range(-20, VIEW_W + 20), y: s.cam.y - 14,
        vx: s.rng.range(-9, 3), vy: s.rng.range(13, 26),
        life: s.rng.range(6, 10), maxLife: 10, size: s.rng.range(1.3, 2.6),
        phase: s.rng.range(0, 6.28),
      });
    }
  }
  if (s.darkness > 0.45) { // fireflies keep their distance from every light
    let flies = 0;
    for (const a of s.ambient) if (a.kind === 'fly') flies++;
    const flyMax = s.weather === 'emberfall' ? 26 : FIREFLY_MAX;
    if (flies < flyMax && s.rng.chance(s.weather === 'emberfall' ? 0.42 : 0.25)) {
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
    } else if (a.kind === 'ash') { // ash does the opposite: a slow, tired fall
      a.vx += Math.sin(s.time * 0.8 + a.phase) * 7 * dt;
      a.vy = Math.min(30, a.vy + 2 * dt);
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
    if (isBloodMoon(s)) showToast(s, '— BLOOD MOON —', 'The Shades hunger tonight');
  }
  updateSky(s);

  // the turning world: rain on the fires, weather on its own slow schedule,
  // and the land changing its name under the keeper's feet
  s.fireMul = s.weather === 'rain' ? 0.8 : 1;
  s.weatherT -= dt;
  if (s.weatherT <= 0) {
    const roll = s.rng.next();
    const next = roll < 0.40 ? 'clear' : roll < 0.62 ? 'rain' : roll < 0.82 ? 'fog' : 'emberfall';
    s.weatherT = s.rng.range(60, 100);
    if (next !== s.weather) {
      s.weather = next;
      showToast(s,
        next === 'rain' ? 'Rain sets in' : next === 'fog' ? 'Fog rolls in'
        : next === 'emberfall' ? 'Embers fall' : 'The sky clears');
      if (next === 'rain') SFX.rain();
    }
  }
  if (s.toast) { s.toast.t += dt; if (s.toast.t >= s.toast.dur) s.toast = null; }
  const here = biomeAt(s.world, p.x, p.y);
  if (here !== s.biome) {
    s.biome = here;
    if (!s.biomeSeen[here]) {
      s.biomeSeen[here] = true;
      showToast(s, `— ${BIOME_NAMES[here].toUpperCase()} —`);
    }
  }
  s.surgeCd = Math.max(0, s.surgeCd - dt);
  s.spellCd = Math.max(0, s.spellCd - dt);
  s.teaT = Math.max(0, s.teaT - dt); // the tea's swiftness, wearing off
  s.dawnFlash = Math.max(0, s.dawnFlash - dt * 1.3);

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
    const sp = (sprinting ? SPRINT_SPEED : PLAYER_SPEED) * (s.teaT > 0 ? 1.2 : 1); // Spirit Tea: light feet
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

  // Emberlight: the lantern drinks from friendly fire — a campfire, the
  // court's brazier or the lit beacon fill it quickly; a torch only sips.
  {
    let regen = 0;
    const bz = s.world.pavilion.brazier;
    if (s.structures.some((st) => st.kind === 'campfire' && dist(p.x, p.y, st.x, st.y) < LIGHT.campfire * s.fireMul)) regen = FIRE_REGEN.strong;
    else if (dist(p.x, p.y, bz.x, bz.y) < 122 * s.fireMul) regen = FIRE_REGEN.strong;
    else if (s.shards >= 3 && dist(p.x, p.y, s.world.beacon.x, s.world.beacon.y) < 132) regen = FIRE_REGEN.strong;
    else if (s.structures.some((st) => st.kind === 'torch' && dist(p.x, p.y, st.x, st.y) < LIGHT.torch * s.fireMul)) regen = FIRE_REGEN.torch;
    if (regen > 0) s.ember = Math.min(EMBER_MAX, s.ember + regen * dt);
  }

  // ember shards: walk over one to take it up
  for (const sh of s.world.shards) {
    if (!sh.taken && dist(p.x, p.y, sh.x, sh.y) < 27) {
      sh.taken = true;
      s.shards++;
      burst(s, sh.x, sh.y - 6, '#ffb347', 14, 70);
      addFloater(s, sh.x, sh.y - 40, `Ember Shard ${s.shards}/3`, '#ffd23d');
      SFX.shard();
      pipCelebrate(s);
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
  if (input.wasPressed('KeyX')) useSunshard(s);
  // the Ember Arts: a bolt of caught light, and the Surge the tablets teach
  if (input.wasPressed('KeyQ')) castBolt(s);
  if (input.wasPressed('Space')) castSurge(s);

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
        : s.nearNpc.kind === 'yuki' ? yukiPos(s)
        : s.nearNpc.kind === 'sally' ? sallyPos(s)
        : s.nearNpc.tablet;
      if (dist(wx, wy, nearPos.x, nearPos.y) < 48) { startTalk(s, s.nearNpc); talked = true; }
    }
    // click-to-gather: the click must land near the target resource
    if (!talked && s.target
      && dist(wx, wy, s.target.x, s.target.y) < 44 && p.actCd <= 0) doGather(s, s.target);
  }

  // shades — under a blood moon they come half again as eagerly
  if (isNight(s)) {
    s.spawnTimer -= dt;
    const blood = isBloodMoon(s);
    const cap = Math.round((2 + s.day * 2) * (blood ? 1.5 : 1));
    if (s.spawnTimer <= 0 && s.shades.length < cap) {
      spawnShade(s);
      s.spawnTimer = Math.max(2.4, 5.6 - s.day * 0.4) / (blood ? 1.5 : 1);
    }
  }
  updateShades(s, dt);
  updateWorld(s.world, dt);
  updateBolts(s, dt);
  updateSurge(s, dt);
  updateCritters(s, dt);
  updatePip(s, dt);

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
      spawnCritters(S);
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
spawnCritters(S); // after every declaration: the wildlife tables live below
if (shot) S.critters = S.stagedCritters || []; // staged scenes pose only the wildlife shots.js placed
requestAnimationFrame(frame);
