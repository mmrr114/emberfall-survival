// EMBERFALL: Last Light of the Hollow — game loop, rules and sound.
// Gather by day, build by dusk, keep the light alive by night.
import {
  VIEW_W, VIEW_H, WORLD_W, WORLD_H, DAY_LENGTH, PLAYER_SPEED, SPRINT_SPEED,
  INTERACT_RANGE, BUILD_RANGE, COSTS, LIGHT, COOK_RANGE, FOOD,
  HUNGER_DRAIN, STARVE_DPS, SHADE_TOUCH_DAMAGE, SHELTER_HEAL, WARMTH_HEAL,
  EMBER_MAX, BOLT_COST, QUIVER_BOLT_COST, SURGE_COST, SURGE_CD, FIRE_REGEN, BIOME_NAMES, LOST_ONES,
  FACTIONS, NPC_SOCIAL, AFFINITY_IDS, affTierName, standingName,
  TERRITORY_R, TOWER_TERRITORY_R, STRUCT_HP, SPIKE_CHARGES, SPIKE_DAMAGE, DITCH_CHARGES, DITCH_DAMAGE,
  RECIPES, CRAFTS, armorReduction,
  ELEMENT_NAMES, ELEMENT_COLORS, elementMul, HOSTILE_ELEMENTS, LOST_ELEMENTS,
  WEAPON_TYPE_NAMES, CLASS_BY_ID, WEAPON_CLASS,
  GEAR, GEAR_ORDER, WEAPON_STYLE, FORGE_PAGES, SKILLS, TREE_NODES,
  RACES, NPC_RACE, LOST_RACE, NPC_TRAITS, TRAIT_BY_ID, PICKABLE_TRAITS, TRAIT_KEYS, keeperMaxHp,
  FACTION_RELATIONS, BONDS, BOND_LINES, AID, AID_COST, AID_COOLDOWN,
  INV_NAMES, KAELITH_PAGES, NPC_STOCKS, SELL_GOODS, GARDEN_GROW, PROFESSIONS, FEATS,
  LEVEL_CAP, xpNext, XP_GAIN, ATTRIBUTES, ATTUNE_ORDER, ALLY_LEVEL_CAP, allyXpNext, RELIC_TIERS, RELIC_IDS,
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
  siren() { [587, 740, 880, 740].forEach((f, i) => this.tone(f, 0.34, { gain: 0.045, delay: i * 0.16 })); },
  boom() { this.noise(0.3, { gain: 0.18, freq: 520 }); this.tone(92, 0.3, { gain: 0.18, slide: -42 }); },
  bell() { // the alarm bell: a struck rim and its bright partial, twice over
    this.tone(1318, 0.55, { gain: 0.11 }); this.tone(1975, 0.3, { gain: 0.045 });
    this.tone(1318, 0.7, { gain: 0.09, delay: 0.24 }); this.tone(2637, 0.22, { gain: 0.03, delay: 0.24 });
  },
};

// ---------------- state ----------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The web's keys: a pair of names, sorted, joined — so 'sera|lunara' is the
// only spelling of that account, whoever asks about it first.
const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
const seedBonds = () => {
  const out = {};
  for (const bd of BONDS) out[pairKey(bd.a, bd.b)] = bd.v;
  return out;
};
const seedRel = () => {
  const out = {};
  for (const r of FACTION_RELATIONS) out[pairKey(r.a, r.b)] = r.level;
  return out;
};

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
      atkT: 0, swingT: 0, swingAng: 0, swingElem: 'light', // the weapon in hand, mid-blow
    },
    inv: {
      wood: 0, stone: 0, berries: 0, roast: 0, moonpetal: 0, tea: 0, cake: 0, glass: 0, draught: 0,
      mushroom: 0, // the fen's glow-caps, gathered by hand — half the new cooking starts here
      skewer: 0, pie: 0, herbalstew: 0, spiced: 0, moontea: 0, fish: 0, grilled: 0, moonkoi: 0, // the cook-fire's dishes, and the pond's
      chowder: 0, smoked: 0, tonic: 0, // the late pot: a chowder, a smoked moonkoi, and a brewed tonic
      bandage: 0, antidote: 0, oil: 0, kit: 0, bait: 0, candle: 0, // the keeper's kit (forge, page III)
      flask: 0, elixir: 0, // the kit's newest pockets: bottled emberfall, and the dawn in a vial
      coins: 0, // Ember Coins — the Hollow's light currency, earned at stalls, spent at stalls
    },
    shards: 0,
    charm: false, brooch: false, frostbell: false,
    moonveil: false, quiver: false, feather: false, // the new peoples' gifts, worn the same way
    glimmer: false, dscale: false, serpent: false, // the fairy's dust, the dragonborn's regard, and the lamia's blessing
    boltKills: 0, // shades, wraiths and lurkers felled by the keeper's own Ember Bolt
    teaT: 0, dawnFlash: 0, // Spirit Tea swiftness, and the Sunshard Glass's afterglow
    dialogue: null, nearNpc: null,
    npc: {
      metMoss: false, questMoss: 'none', mossTalk: 0, // none | active | done
      metSera: false, questSera: 'none', seraTalk: 0,
      metBram: false, bramTalk: 0,
      metYuki: false, questYuki: 'none', yukiTalk: 0,
      metSally: false, sallyTraded: false, sallyTalk: 0,
      metLunara: false, questLunara: 'none', lunaraTalk: 0,
      metSylvaris: false, questSylvaris: 'none', sylvarisTalk: 0, boltBase: 0,
      metKaelith: false, kaelithTalk: 0,
      metAurelia: false, questAurelia: 'none', aureliaTalk: 0,
      metFaylith: false, questFaylith: 'none', faylithTalk: 0,
      metKaida: false, questKaida: 'none', kaidaTalk: 0, // none | active | ready | done
      metSessha: false, questSessha: 'none', sesshaTalk: 0,
      moss: {
        x: world.mossHome.x + 6, y: world.mossHome.y + 10,
        tx: world.mossHome.x + 6, ty: world.mossHome.y + 10,
        wait: 1.2, dir: -1, moving: false, walk: 0,
      },
    },
    // the turning world: weather, the land underfoot, and the lantern's arts
    weather: 'clear', weatherT: 75, fireMul: 1,
    biome: 'emberwood', biomeSeen: { emberwood: true }, toast: null,
    ember: 50, surgeCd: 0, surgeUnlocked: false, tabletsRead: [false, false, false, false, false, false, false, false],
    bolts: [], surge: null, spellCd: 0,
    critters: [], pip: null,
    // the Hollow's society: how each person feels about the keeper, and how
    // each of its factions does. Bram is a ghost — he stands outside both.
    affinity: { moss: 10, sera: 5, yuki: 10, sally: 10, lunara: 5, sylvaris: 10, kaelith: 5, aurelia: 10, faylith: 10, kaida: 5, sessha: 10 },
    rep: { wilds: 0, court: 0, shrine: 0, altar: 0, rangers: 0, scavengers: 0, umbral: 0, sky: 0, glimmer: 0, emberkin: 0 },
    talkDay: {}, // npcId → the last day a conversation warmed them (+2, once a day)
    npcGiftDay: {}, // npcId → the last day they pressed a gift on the keeper
    socialDay: {}, // npcId → the last day their warmer lines were heard
    devoted: {}, // npcId → true once the Devoted reward is claimed (its buff rides on this)
    kaelithDealt: false, // his first bargain is a diplomatic event, not just a trade
    // the web beneath the society: how the Hollow's people stand with each
    // other (bonds, keyed 'a|b' with the pair sorted) and how its factions do
    // (rel, likewise) — seeded from config, drifted by the keeper's deeds
    bonds: seedBonds(), rel: seedRel(),
    aidCd: {}, // factionId → the day it last answered a call for aid
    aidOpen: false, aidRows: [], // the horn's menu (I), rebuilt while it stands open
    trade: null, // the open stall: { npc, page, rows } — rows rebuilt while it stands open
    // the keeper's second education: five trades learned from the Hollow's
    // own masters, the feats the Hollow remembers, and the pond's patience
    profs: { herbalist: 0, cook: 0, engineer: 0, merchant: 0, fisher: 0 }, // practice, by trade — ranks come off config's thresholds
    profTaught: {}, // trade id → true once its master has taught it
    cooked: {}, fine: {}, // every dish ever cooked (the Gourmet's ledger), and the Fine ones still in the pack
    feats: {}, eventSeen: {}, reactDay: {}, // feats struck · one-time remarks spent · the day of each person's last topical word
    hulkFelled: false, aidCalled: false, bramLoreDay: 0,
    fishing: null, fishSpot: null, nearGarden: null, feastT: 0, tideT: 0,
    elemwardT: 0, smokedT: 0, // the Frostward Tonic's ward, and a smoked moonkoi's long patience
    // the keeper's condition, the night's new hunters, and the Lost Ones
    statuses: { gloom: 0, songbound: 0, nightsight: 0, stung: 0, dry: 0 }, // timed ill-effects (and two blessings), in seconds
    // the newer works' weather: the bandage's slow mending, the oil's long
    // burn, the dishes' blessings, the bell's brief courage — and the small
    // furniture of bait and candles, placed in the world and spent by it
    bandageT: 0, oilT: 0, firedT: 0, moonteaT: 0, stewWarmT: 0, bellBuffT: 0,
    infirmaryOn: false, repairCredit: false, // the workshop's every-second-patch, remembered
    bait: null, candles: [], nearShroom: null,
    buildPage: 0, cook: false, // the build menu's second page, and the cook-fire's open pot
    chillBuild: 0, chilledT: 0, warmthOn: false, statusList: [],
    panel: false, panelPage: 0, // the character status panel (C) — the world waits behind it
    // the keeper's calling, and everything it carries: a class chosen at the
    // title's far side, the arms and armour they own and wear, how surely
    // each kind of weapon sits in their hands, and what the Tree has taught
    // the keeper's own growth (part 4): who they are, how far the road has
    // carried them, the four attributes their levels feed, the element
    // their lantern currently burns in (and those it has learned), and
    // the regalia's shared awakening. Pip keeps his own small ledger.
    gender: null, // 'f' or 'm' — chosen before the calling, worn by the painter
    level: 1, xp: 0, attrPts: 0,
    attrs: { might: 5, swift: 5, vigor: 5, spirit: 5 },
    attune: 'fire', attuned: ['fire'], attuneCd: 0,
    relicTier: 0, // an index into RELIC_TIERS: 0 Dormant … 3 Dawnforged
    pipLevel: 1, pipXp: 0, pipMoteT: 5,
    cls: null, secondSig: [], classEvent: null, pendingChoice: null,
    traits: [], // the keeper's chosen nature: two traits, taken beside the calling
    prof: { blade: 0, spear: 0, bow: 0, staff: 0, dagger: 0, hammer: 0 },
    gear: { owned: {}, weapon: null, armour: null, charm: null },
    drops: [], // gear the Hollow has left lying in the grass
    skills: [], skillCd: {}, skillPts: 0, tree: {}, treeOpen: false,
    forge: null, // the campfire forge: null, or the page being read (0…2 gear, 3 the kit)
    galeT: 0, stoneT: 0, skillFx: null, // Gale Step's wind, Stone Skin's patience, and a skill made visible
    projectiles: [], // what the night throws back: shadow bolts, ember bombs
    wraithT: 11, lurkerT: 16, // the new hunters keep their own slow clocks
    revenantT: 21, spitterT: 18, stingerT: 9, hulkNight: 0, // …and so do the newer ones still
    nearStruct: null, // the nearest of the keeper's own works that wants mending
    lostState: { mireille: 'waiting', nerissa: 'waiting', lilith: 'waiting' },
    lostActive: null, lostNight: 0, allies: [],
    structures: [], shades: [], particles: [], ambient: [], floaters: [],
    buildMode: null, ghost: null, target: null,
    nearFire: false, inShelter: false,
    cam: { x: WORLD_W / 2 - VIEW_W / 2, y: WORLD_H / 2 - VIEW_H / 2 },
    spawnTimer: 4, hurtFlash: 0, shake: 0, msg: null, msgT: 0,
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
  // Night Sight: Kaelith's draught does not move the sun — it persuades the
  // keeper's eyes that the dark is shallower than it is.
  if (s.statuses && s.statuses.nightsight > 0) s.darkness *= 0.42;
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

// One road for everything that hurts the keeper: invulnerability frames, the
// red at the edge of sight, and a shove away from whatever did it. `pierce`
// is the share of the armour's turning-aside the blow ignores outright —
// venom and spat gloom slip half of it; the Hulk's slam, a quarter.
// `elemSrc` marks the blow as an elemental one (spat gloom, the slam's
// fire, a revenant's chill touch, a shadow bolt, an ember bomb): against
// those, the Keeper's Mantle — when it is the armour worn — turns aside a
// further share of its own, by its awakening tier.
function hurtPlayer(s, dmg, fromX, fromY, pierce = 0, elemSrc = false) {
  const p = s.player;
  if (p.invuln > 0 || s.mode !== 'play') return false;
  let taken = dmg * damageTakenMul(s, pierce); // the class, the armour and the Stone Skin all take their share first
  if (elemSrc && s.gear && s.gear.armour === 'keeper-mantle') taken *= 1 - RELIC_TIERS[s.relicTier || 0].mantleResist;
  // a lesser ward, worn the same way: a suit woven against the elements
  // (the Gossamer Wrap, Sessha's Scaleweave) turns its own share aside
  if (elemSrc) { const ag = s.gear && GEAR[s.gear.armour]; if (ag && ag.elemResist) taken *= 1 - ag.elemResist; }
  if (elemSrc && s.elemwardT > 0) taken *= 0.6; // the Frostward Tonic: the elements blunt themselves on the drinker
  p.hp -= taken;
  p.invuln = 0.6;
  s.hurtFlash = 1;
  s.shake = Math.max(s.shake || 0, 2.6); // a blow taken lands in the knees as much as the flesh
  const ka = Math.atan2(p.y - fromY, p.x - fromX);
  p.x = clamp(p.x + Math.cos(ka) * 22, 16, WORLD_W - 16);
  p.y = clamp(p.y + Math.sin(ka) * 22, 16, WORLD_H - 16);
  SFX.hurt();
  return true;
}

// ---------------- the keeper's condition -------------------------------------
// Every special state the keeper can be under, gathered in one place as
// plain data: the HUD chips and the status panel both read this list, and a
// new blessing or curse is one more entry here plus the rule that feeds it.
function buildStatusList(s) {
  const p = s.player;
  const out = [];
  if (s.warmthOn) out.push({ id: 'warmth', name: 'Warmth', color: '#ffb35c', remain: 'by the fire', desc: 'Firelight mends you: +2 health/s while fed' });
  if (s.teaT > 0) out.push({ id: 'tea', name: 'Tea Swiftness', color: '#bcd8f5', remain: `${Math.ceil(s.teaT)}s`, desc: 'The shrine’s tea: movement +20%' });
  if (p.hunger >= 80) out.push({ id: 'wellfed', name: 'Well-Fed', color: '#a8d86a', remain: 'hunger ≥ 80', desc: 'A full belly: movement +10%' });
  if (s.chilledT > 0) out.push({ id: 'chilled', name: 'Chilled', color: '#9fc6e8', remain: `${Math.ceil(s.chilledT)}s`, desc: 'Frostmere has you: movement −15%' });
  else if (s.chillBuild > 0.15) out.push({ id: 'chilling', name: 'Chilling', color: '#9fc6e8', remain: `${Math.round(s.chillBuild * 100)}%`, desc: 'The frost is taking hold — find a fire' });
  if (s.weather === 'rain' && !s.inShelter && s.statuses.dry <= 0) out.push({ id: 'drenched', name: 'Drenched', color: '#7fb2e0', remain: 'while it rains', desc: 'Rain on the keeper: Emberlight refills at half rate' });
  if (s.statuses.dry > 0) out.push({ id: 'dry', name: 'Waterproofed', color: '#7fb2e0', remain: `${Math.ceil(s.statuses.dry)}s`, desc: 'The antidote’s wax on your skin: the rain cannot soak you' });
  if (s.statuses.gloom > 0) out.push({ id: 'gloom', name: 'Gloom-Touched', color: '#8a7fd6', remain: `${Math.ceil(s.statuses.gloom)}s`, desc: 'A wraith’s touch: hunger drains twice as fast' });
  if (s.statuses.songbound > 0) out.push({ id: 'song', name: 'Song-Bound', color: '#7fd6c9', remain: `${s.statuses.songbound.toFixed(1)}s`, desc: 'The siren’s song: movement −55%' });
  if (s.statuses.stung > 0) out.push({ id: 'stung', name: 'Stung', color: '#d8c95c', remain: `${Math.ceil(s.statuses.stung)}s`, desc: 'A stinger’s venom: movement −30%' });
  if (s.serpent) out.push({ id: 'serpent', name: 'Serpent’s Blessing', color: '#63c98a', remain: 'the coil’s gift', desc: 'Sessha’s blessing: a stinger’s venom can no longer touch you' });
  if (s.statuses.nightsight > 0) out.push({ id: 'nightsight', name: 'Night Sight', color: '#b9aef0', remain: `${Math.ceil(s.statuses.nightsight)}s`, desc: 'Kaelith’s draught: the dark lifts to a violet dusk' });
  if (s.galeT > 0) out.push({ id: 'gale', name: 'Gale Step', color: '#9ad8a8', remain: `${Math.ceil(s.galeT)}s`, desc: 'The wind carries you: movement +30%' });
  if (s.stoneT > 0) out.push({ id: 'stone', name: 'Stone Skin', color: '#c8a468', remain: `${Math.ceil(s.stoneT)}s`, desc: 'Skin of the mountain: harm taken falls by half' });
  // the cook-fire's and the kit's blessings, worn the same open way
  if (s.firedT > 0) out.push({ id: 'fired', name: 'Fired Up', color: '#f0782e', remain: `${Math.ceil(s.firedT)}s`, desc: 'A spiced roast in the blood: weapon damage +12%' });
  if (s.moonteaT > 0) out.push({ id: 'moontea', name: 'Moonpetal Tea', color: '#c9bff0', remain: `${Math.ceil(s.moonteaT)}s`, desc: 'The altar’s tea, still warm: Emberlight refills half again as fast' });
  if (s.tideT > 0) out.push({ id: 'tide', name: 'Tide-Blessed', color: '#5fa8d8', remain: `${Math.ceil(s.tideT)}s`, desc: 'Grilled emberfish: while the pond’s taste lasts, the fires give half again as much Emberlight' });
  if (s.feastT > 0) out.push({ id: 'feast', name: 'Keeper’s Feast', color: '#f0a35e', remain: 'at the table', desc: 'Fed at your own table: strikes land harder, a slow mending, and the fires give more' });
  if (s.stewWarmT > 0) out.push({ id: 'stewwarm', name: 'Herbal Warmth', color: '#8fce62', remain: `${Math.ceil(s.stewWarmT)}s`, desc: 'A fen stew’s warmth, working slowly: health returns' });
  if (s.bandageT > 0) out.push({ id: 'bandage', name: 'Bandaged', color: '#e8e2d2', remain: `${Math.ceil(s.bandageT)}s`, desc: 'Bound and mending: +5 health/s while no hunter is near' });
  if (s.oilT > 0) out.push({ id: 'oil', name: 'Lantern Oil', color: '#ffd98a', remain: `${Math.ceil(s.oilT)}s`, desc: 'Good oil in the lamp: the lantern reaches a quarter farther' });
  if (s.bellBuffT > 0) out.push({ id: 'bell', name: 'Alarm Rung', color: '#ffe98a', remain: `${Math.ceil(s.bellBuffT)}s`, desc: 'The bell has spoken: companions strike faster and harder, and Pip burns brighter' });
  if (s.elemwardT > 0) out.push({ id: 'elemward', name: 'Elemental Ward', color: '#9fc6e8', remain: `${Math.ceil(s.elemwardT)}s`, desc: 'The Frostward Tonic’s ward: elemental harm falls by two-fifths' });
  if (s.smokedT > 0) out.push({ id: 'smoked', name: 'Smoked Satiety', color: '#d8b25c', remain: `${Math.ceil(s.smokedT)}s`, desc: 'A smoked moonkoi’s patience: hunger fades half as fast' });
  const coilN = serpentSetCount(s);
  if (coilN >= 2) out.push({ id: 'coilset', name: 'Coil’s Accord', color: '#63c98a', remain: `${coilN} of Sessha’s 3 worn`, desc: coilN >= 3 ? 'The lamia’s set, whole: strikes land 8% harder, and the feet run 5% quicker' : 'Two of the lamia’s set together: strikes land 8% harder — the third piece completes it' });
  if (s.infirmaryOn) out.push({ id: 'infirmary', name: 'Infirmary Care', color: '#7fd6a8', remain: 'at the infirmary', desc: 'Quiet hands and clean linen: +2 health/s while no hunter is near' });
  return out;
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
// The other peoples keep their own hours: the moon-elf and the night
// merchant belong to the dark, the ranger to the green daylight, and the
// winged folk to the morning sky — roosting from dusk onward.
const lunaraPresent = (s) => isNight(s);
const lunaraPos = (s) => s.world.moonAltar.stand;
const sylvarisPresent = (s) => !isNight(s);
const sylvarisPos = (s) => s.world.rangerCamp.stand;
const kaelithPresent = (s) => isNight(s);
const kaelithPos = (s) => s.world.kaelithStall.stand;
const aureliaPresent = (s) => s.tod < 0.46 || s.tod >= 0.985;
const aureliaPos = (s) => s.world.ruinedTower.perch;
// The last two households: the fairy keeps the glade's own hours — every
// hour but the deep of the night, when even fireflies sleep — and the
// dragonborn keeps ember hours, waking at dusk and holding the small hours.
const faylithPresent = (s) => s.tod < 0.72 || s.tod >= 0.985;
const faylithPos = (s) => s.world.fairyGlade.stand;
const kaidaPresent = (s) => s.tod >= 0.44;
const kaidaPos = (s) => s.world.emberRoost.stand;
// The lamia keeps the fen's hours: she is coiled at her pool from dawn
// until the late evening, and gone below the water in the deep dark.
const sesshaPresent = (s) => s.tod < 0.80 || s.tod >= 0.985;
const sesshaPos = (s) => s.world.lamiaPool.stand;
// The keeper's nature, read everywhere the class multipliers are: two
// traits, chosen on the road in, riding on state beside the calling.
const hasTrait = (s, id) => (s.traits || []).includes(id);
// The Ember Charm, once earned, makes the lantern burn a quarter brighter;
// the Moonveil wraps it in moonlight after dark, a little wider still — and
// wider again for a keeper the Moon Altar holds Devoted. The fairy's dust
// and the Glade's Blessing widen it further, and a Moon-Kissed keeper's
// light borrows the night's own silver.
const lanternR = (s) => LIGHT.lantern * (s.charm ? 1.25 : 1) * (s.moonveil && isNight(s) ? (s.devoted.lunara ? 1.25 : 1.15) : 1) * (s.tree && s.tree.lightkeeper ? 1.12 : 1)
  * (s.glimmer ? 1.1 : 1) * (s.devoted.faylith ? 1.1 : 1)
  * (hasTrait(s, 'moonkissed') && isNight(s) ? 1.1 : 1)
  * (s.oilT > 0 ? 1.25 : 1); // good oil, while it lasts: a quarter farther, until the dawn

// ---------------- the keeper's craft: class, arms & the Tree -------------------
// A keeper is a calling before they are a pair of hands. The class sets the
// body's terms (health, pace, how harm lands, how the fire answers); the
// signature arm deals its full listed damage in those hands, and every other
// arm starts at 55% — the off-path penalty — which proficiency in that kind
// of weapon buys back, point by point, until at mastery there is no penalty
// left at all. Everything below reads state; nothing here reaches outside it.
const clsOf = (s) => (s.cls && CLASS_BY_ID[s.cls]) || null;
// One sum for the body's size — class frame, the Tree's Sturdy Frame, and
// Fragile Grace's trade — shared with render.js so the bars never disagree.
// Part 4 adds the keeper's growth to the same sum: levels and Vigor (see
// keeperMaxHp in config.js for the exact rates).
const maxHpOf = (s) => keeperMaxHp(s.cls, !!(s.tree && s.tree.sturdy), s.traits, s.level || 1, s.attrs ? s.attrs.vigor : 5);
const isSignature = (s, type) => !!((clsOf(s) && clsOf(s).sig === type) || (s.secondSig || []).includes(type));
const penaltyMul = (s, type) => (isSignature(s, type) ? 1 : 1 - 0.45 * (1 - clamp(s.prof[type] || 0, 0, 100) / 100));
const critChOf = (s) => (clsOf(s) ? clsOf(s).crit : 0.05) + (s.tree && s.tree.keeneye ? 0.10 : 0) + (hasTrait(s, 'deadeye') ? 0.08 : 0)
  + Math.max(0, ((s.attrs && s.attrs.swift) || 5) - 5) * 0.004; // Swift: a keener wrist, four tenths of a chance a point
const hostileElem = (sh) => HOSTILE_ELEMENTS[sh.kind] || 'dark';
// One road for harm landing on the keeper, worn over the class: their own
// toughness, the armour's share turned aside, Stone Skin's patience, and
// the Tree's Iron Skin — multiplied, never stacked into immunity. The
// armour's share is read off its Armor value (armorReduction in config.js),
// and a piercing blow (pierce 0–1) ignores that share of the turning-aside:
// damageTakenMul(s, 0.5) halves what the armour would have stopped.
function damageTakenMul(s, pierce = 0) {
  let m = clsOf(s) ? clsOf(s).def : 1;
  const arm = s.gear && s.gear.armour && GEAR[s.gear.armour];
  if (arm) m *= 1 - armorReduction(arm.armor) * (1 - pierce);
  if (s.stoneT > 0) m *= 0.45;
  if (s.tree && s.tree.ironskin) m *= 0.9;
  if (hasTrait(s, 'thickskin')) m *= 0.92; // Thick Skin: a hide that argues with everything
  if (hasTrait(s, 'secondwind') && s.player.hp < maxHpOf(s) / 3) m *= 0.9; // Second Wind: a cornered keeper is harder to finish
  return m;
}
const structHpMul = (s) => (s.gear && s.gear.charm === 'wardstone' ? 1.3 : 1) * (s.tree && s.tree.builder ? 1.3 : 1) * (hasTrait(s, 'hoarder') ? 1.15 : 1); // a Hoarder's timber, chosen slow and stacked dry

// The Coil's Accord: Sessha's three pieces — her fang hafted, her scales
// woven, her shed eye at the throat — know each other when they are worn
// together. Two of them sharpen every strike the keeper lands; all three
// quicken the feet as well (see weaponBaseDamage and the pace sum).
const SERPENT_SET = ['serpentfang-spear', 'scaleweave', 'serpent-eye'];
const serpentSetCount = (s) => SERPENT_SET.filter((id) => s.gear && GEAR[id]
  && (s.gear.weapon === id || s.gear.armour === id || s.gear.charm === id)).length;

// Skill points arrive at a legible rate, and say so when they land.
function awardPoint(s, why) {
  s.skillPts++;
  addFloater(s, s.player.x, s.player.y - 62, `+1 Skill Point — ${why} (K)`, '#ffe98a');
  // an errand done is a lesson learned: quest completions teach the keeper
  // (the dawns, conversions and the Hulk pay their experience at their own
  // sites, beside the deeds themselves)
  if (why === 'an errand done') gainXP(s, XP_GAIN.quest);
}

// ---------------- the keeper's growth: levels & attributes (part 4) -----------
// Experience arrives through one door, so the Heart of the Hollow's regard
// (+15% and more, by its awakening) is counted once, in one place. A level
// brings an attribute point to spend on the panel's gear page (keys 5–8)
// and a small mending — the road's own toughness is already in maxHpOf.
function gainXP(s, amt) {
  if (!amt || amt <= 0) return;
  let gain = amt;
  if (s.gear && s.gear.charm === 'heart-of-hollow') gain *= 1 + RELIC_TIERS[s.relicTier || 0].heartXp; // the Heart leans toward every lesson
  if (s.gear && s.gear.charm === 'pilgrim-charm') gain *= 1.2; // the Pilgrim's Charm: the road itself teaches faster
  gain = Math.max(1, Math.round(gain));
  // the company learns by standing close: a quarter-share to every
  // won-over soul, and to Pip, for as long as they are recruited
  shareAllyXp(s, Math.floor(gain * 0.25));
  if ((s.level || 1) >= LEVEL_CAP) return;
  s.xp = (s.xp || 0) + gain;
  while (s.level < LEVEL_CAP && s.xp >= xpNext(s.level)) {
    s.xp -= xpNext(s.level);
    s.level++;
    s.attrPts = (s.attrPts || 0) + 1;
    const p = s.player;
    p.hp = Math.min(maxHpOf(s), p.hp + 3); // a small mending rides the moment itself
    announce(s, `Level ${s.level} — the Hollow knows your step a little better`);
    addFloater(s, p.x, p.y - 66, `LEVEL ${s.level} — an attribute point waits (C, then T: keys 5–8)`, '#ffe98a');
    burst(s, p.x, p.y - 12, '#ffe98a', 18, 75);
    SFX.shard();
    checkAwaken(s); // the tenth level is one of Dawnforged's two roads
  }
}

// Spending a point: one keypress on the panel, one attribute fed. Vigor's
// gift is felt at once (the ceiling rises; the body keeps its share).
function spendAttr(s, id) {
  if (!s.panel || (s.attrPts || 0) <= 0 || !s.attrs || !(id in s.attrs)) return;
  const share = s.player.hp / Math.max(1, maxHpOf(s));
  s.attrs[id]++;
  s.attrPts--;
  if (id === 'vigor') s.player.hp = Math.max(1, Math.round(maxHpOf(s) * share));
  const A = ATTRIBUTES.find((a) => a.id === id);
  addFloater(s, s.player.x, s.player.y - 58, `${A ? A.name : id} ${s.attrs[id]} — ${A ? A.line : ''}`, '#ffe98a');
  SFX.blip();
}

// ---------------- ally cultivation (part 4) -----------------------------------
// A won-over soul grows by her own hand (a killing blow, priced like the
// keeper's) and by the keeper's company (the quarter-share above). Pip
// grows the same way, on his own small ledger. Borrowed arms never grow:
// the horn's fighters go home at dawn, as they came.
const ALLY_MILESTONES = {
  mireille: {
    3: 'Mireille’s bolts have learned to twin — now and then, two fly where one did',
    5: 'Mireille’s crits bite half again as deep — the Blood Hunter, ripened',
  },
  nerissa: {
    3: 'Nerissa’s song reaches farther — the dark slows in a wider ring',
    5: 'Nerissa’s nearness lifts the gloom and the frost from your skin',
  },
  lilith: {
    3: 'Lilith’s fire splashes — what she hits, she shares with its neighbour',
    5: 'Lilith’s fire lingers — what she burns, keeps burning',
  },
  pip: {
    3: 'Pip has learned the drifting motes — now and then, he brings one home',
    5: 'Pip’s glow feeds the lantern — stand close, and the ember refills',
  },
};

function gainAllyXp(s, a, amt) {
  if (!a || a.aid || !amt || amt <= 0) return;
  a.level = a.level || 1;
  if (a.level >= ALLY_LEVEL_CAP) return;
  a.xp = (a.xp || 0) + amt;
  while (a.level < ALLY_LEVEL_CAP && a.xp >= allyXpNext(a.level)) {
    a.xp -= allyXpNext(a.level);
    a.level++;
    addFloater(s, a.x, a.y - 58, `${a.def ? a.def.name : 'Your companion'} — level ${a.level}`, '#ffd98a');
    burst(s, a.x, a.y - 8, '#ffd98a', 10, 55);
    const mile = ALLY_MILESTONES[a.id] && ALLY_MILESTONES[a.id][a.level];
    if (mile) announce(s, mile);
    SFX.shard();
  }
}

function gainPipXp(s, amt) {
  if (!s.pip || !amt || amt <= 0) return;
  s.pipLevel = s.pipLevel || 1;
  if (s.pipLevel >= ALLY_LEVEL_CAP) return;
  s.pipXp = (s.pipXp || 0) + amt;
  while (s.pipLevel < ALLY_LEVEL_CAP && s.pipXp >= allyXpNext(s.pipLevel)) {
    s.pipXp -= allyXpNext(s.pipLevel);
    s.pipLevel++;
    addFloater(s, s.pip.x, s.pip.y - 30, `Pip — level ${s.pipLevel}`, '#cfe8a8');
    burst(s, s.pip.x, s.pip.y, '#cfe8a8', 8, 45);
    const mile = ALLY_MILESTONES.pip[s.pipLevel];
    if (mile) announce(s, mile);
    SFX.shard();
  }
}

// The quarter-share, dealt out: every recruited companion, never the
// horn's borrowed arms (they are filtered by their aid flag inside).
function shareAllyXp(s, amt) {
  if (!amt || amt <= 0) return;
  for (const a of s.allies || []) gainAllyXp(s, a, amt);
  if (s.pip) gainPipXp(s, amt);
}

// ---------------- attunement (part 4) ------------------------------------------
// The lantern learns new tempers at the Hollow's milestones. Each waking
// is announced where the keeper stands, and read back on the status page.
function unlockAttune(s, elem) {
  s.attuned = s.attuned || ['fire'];
  if (s.attuned.includes(elem)) return;
  s.attuned.push(elem);
  const p = s.player;
  announce(s, `Attunement learned — ${ELEMENT_NAMES[elem]} (R turns the lantern’s temper)`);
  addFloater(s, p.x, p.y - 70, `${ELEMENT_NAMES[elem]} attunement wakes`, ELEMENT_COLORS[elem] || '#ffe9a8');
  burst(s, p.x, p.y - 10, ELEMENT_COLORS[elem] || '#ffe9a8', 16, 70);
  SFX.shard();
}

// R in the field: turn the lantern's temper forward through what it has
// learned. A breath of cooldown keeps the turning deliberate.
function cycleAttune(s) {
  const list = ATTUNE_ORDER.filter((e) => (s.attuned || ['fire']).includes(e));
  if (list.length < 2 || (s.attuneCd || 0) > 0) return;
  const next = list[(list.indexOf(s.attune) + 1) % list.length];
  s.attune = next;
  s.attuneCd = 0.35;
  syncRelics(s); // the Arm burns in whatever temper the heart is in
  const p = s.player;
  addFloater(s, p.x, p.y - 56, `${ELEMENT_NAMES[next]} attunement`, ELEMENT_COLORS[next] || '#ffe9a8');
  burst(s, p.x, p.y - 8, ELEMENT_COLORS[next] || '#ffe9a8', 7, 45);
  SFX.bolt();
}

// ---------------- the regalia & its awakening (part 4) --------------------------
// GEAR is shared, static data — but the regalia is the keeper's own, and
// its numbers are a function of the run: the Arm's shape follows the
// calling, its element follows the attunement, and all three pieces step
// up as the shared tier wakes. syncRelics rewrites the three entries from
// run state; it is called wherever any of those inputs change (choosing a
// calling, Bram's door, an attunement turn, an awakening), so every reader
// — the forge of formulas in this file, the panel and painters in
// render.js — sees the same pieces.
function syncRelics(s) {
  const tier = RELIC_TIERS[s.relicTier || 0];
  const arm = GEAR['dawnkeeper-arm'], mantle = GEAR['keeper-mantle'], heart = GEAR['heart-of-hollow'];
  if (!arm || !mantle || !heart) return;
  arm.type = clsOf(s) ? clsOf(s).sig : 'blade'; // the Arm is always the calling's own signature shape
  arm.elem = s.attune || 'fire';
  arm.dmg = tier.armDmg;
  arm.name = `Dawnkeeper’s Arm · ${tier.name}`;
  mantle.armor = tier.mantleArmor;
  mantle.name = `Keeper’s Mantle · ${tier.name}`;
  heart.name = `Heart of the Hollow · ${tier.name}`;
}

// The tiers climb in order, each on its own condition; a waking is a small
// ceremony, and at the higher tiers the Heart pays a skill point into the
// keeper's hand as it wakes.
function relicTierWanted(s) {
  let t = 0;
  if ((s.shards || 0) >= 1) t = 1; // II Kindled: the first shard
  if ((s.shards || 0) >= 3) t = 2; // III Radiant: the third shard
  if (t >= 2 && ((s.level || 1) >= 10 || s.hulkFelled)) t = 3; // IV Dawnforged: the tenth level, or the mountain's fall — whichever road opens first
  return t;
}

function checkAwaken(s) {
  const want = relicTierWanted(s);
  while ((s.relicTier || 0) < want) {
    s.relicTier++;
    const tier = RELIC_TIERS[s.relicTier];
    syncRelics(s);
    const p = s.player;
    announce(s, `The regalia wakes — ${tier.name}`);
    addFloater(s, p.x, p.y - 74, `REGALIA · ${tier.name.toUpperCase()}`, '#ffe98a');
    burst(s, p.x, p.y - 10, '#ffe98a', 22, 85);
    burst(s, p.x, p.y - 10, ELEMENT_COLORS[s.attune || 'fire'] || '#ffd98a', 12, 60);
    if (s.relicTier >= 2) { // the Heart, at its higher tiers, pays in Tree-light
      s.skillPts++;
      addFloater(s, p.x, p.y - 88, '+1 Skill Point — the Heart of the Hollow wakes generous (K)', '#ffe98a');
    }
    SFX.surge();
  }
}

// The Hollow leaves its best arms lying where their owners fell.
function dropGear(s, x, y, id) {
  if (!GEAR[id] || (s.gear && s.gear.owned[id])) return;
  s.drops.push({ id, x, y, phase: s.rng.range(0, 6.28) });
  addFloater(s, x, y - 46, `${GEAR[id].name} lies in the grass`, ELEMENT_COLORS[GEAR[id].elem] || '#ffe9a8');
}

// Proficiency: every landed blow with a kind of weapon teaches the hands.
// At 100 in a kind that is not the keeper's signature, the Hollow offers a
// door — Bram, who walked every path in forty years, holds it open.
function gainProf(s, type, amt = 1.2) {
  if (!type || !s.prof) return;
  const before = s.prof[type] || 0;
  if (before >= 100) return;
  const gain = amt * (s.gear && s.gear.charm === 'mooncharm' ? 1.5 : 1) * (s.tree && s.tree.adept ? 1.5 : 1)
    * RACES.human.prof * (hasTrait(s, 'lorekeeper') ? 1.25 : 1); // the keeper's own blood learns a tenth faster; a Lorekeeper, faster still
  s.prof[type] = Math.min(100, before + gain);
  if (s.prof[type] >= 100) onProfMastered(s, type);
}

function onProfMastered(s, type) {
  if (isSignature(s, type)) return; // already the hand's own language
  if (s.classEvent || s.pendingChoice) return; // one vision at a time
  s.classEvent = type;
  announce(s, `Mastery — the ${WEAPON_TYPE_NAMES[type]} sings in your hands…`);
  showToast(s, '— A VISION STIRS —', 'Speak with Bram by the beacon, at night');
  SFX.shard();
}

// Taking up a calling: the path's birthright arm in hand, the keeper's own
// cloak on the back, and the body's terms rewritten by the class.
function chooseClass(s, id) {
  const c = CLASS_BY_ID[id];
  if (!c) return;
  s.cls = id;
  s.gear.owned[c.starter] = true;
  s.gear.owned['keeper-cloak'] = true;
  s.gear.armour = 'keeper-cloak';
  // the regalia wakes with the keeper: all three pieces are theirs from
  // the first step, and the Dawnkeeper's Arm — shaped to the calling the
  // moment it is chosen — is what the hand closes on. The path's own
  // starter stays in the pack, a forge-and-fallback arm like any other.
  for (const rid of RELIC_IDS) s.gear.owned[rid] = true;
  s.gear.weapon = 'dawnkeeper-arm';
  syncRelics(s);
  s.player.hp = maxHpOf(s);
}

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
  [
    'The Peoples of the Hollow: moon elves who keep the night’s accounts, wood elves who keep its roads, blood elves who kept its hunts — and one who keeps hunting.',
    'Dark elves trade in what the dark is worth; the winged folk carry letters and gossip between the towers; the deep-sea folk sing the pond’s old songs; demons, small and great, warm their hands at whatever fire is left; the fairies keep a glade that keeps its own light; one dragonborn keeps the ember road and counts her hoard; and the demi-humans, fox-eared and otherwise, simply get on with living.',
    'A hundred years of darkness, and not one of them has left. Whatever else the Hollow is, keeper — it is home, to all of them. Make it bright enough to deserve them.',
  ],
  [
    'The Guilds of the Hollow: herbalists who kept the fen gardens, cooks who kept the road-houses, engineers who kept the walls standing, merchants who kept the coins honest, and fishers who kept the pond’s old songs.',
    'Every keeper held two callings: the lantern, and a trade. For the lantern dies in untrained hands — but a trade cannot burn, and so it waited, in its masters, for hands to come back to it.',
    'Learn from the Hollow’s own, keeper. The guilds are gone. The masters are not.',
  ],
  [
    'There was no War of the Queue, whatever the old songs call it. There was a queue — for one flame, in one winter, and every faction of the Hollow standing in it, each certain the others had been served first.',
    'The Court blamed the Market’s scales. The Market blamed the Altar’s patience. The Altar blamed the Court’s pride. Nobody blamed the dark, which was the only one eating.',
    'The queue never truly ended, keeper. It only learned manners. Let everyone hold the lantern a while, and it may yet.',
  ],
];
const SERA_ROTATE = [
  'The Shades were courtiers once. Rude ones.',
  'Bram still mopes by the beacon, I suppose. Some never learn to leave a stage.',
  '…Your light is steadier than his was. Do not make me regret noticing.',
  'Kaida of the Kin keeps sending the court warm rocks “as tribute”. Dragonborn humour. I keep them — they are excellent in winter.',
  'On red-moon nights my courtiers sharpen themselves on the dark. Even ghosts observe the season, keeper. So should you.',
  'The keepers of old held trades as well as lanterns — guilds, keeper, with masters and ranks. The Hollow remembers how. Ask its people.',
];
const YUKI_ROTATE = [
  'The Duchess still writes to the shrine. Her letters are all complaints, and all kind.',
  'Frostmere is not cruel, keeper. It is only slow to forgive.',
  'When the frost rings true, even the Shades keep their distance. Ring it kindly.',
  'Bram’s candle leans toward the beacon, whatever the wind. Even wax remembers duty.',
  'Lunara’s petals reach the shrine on the night wind sometimes. The frost keeps them. It keeps everything, in the end.',
  'The red moon frightens the novices. Kaida of the Kin writes that it only warms her. The shrine believes her, and rings the bell anyway.',
  'Rain on the frost is the shrine’s one argument, keeper. We let it win, and ring the bell softer.',
];
const SALLY_ROTATE = [
  'Old Bram? Sold him a lantern in ’62. He still owes me.',
  'Everything in the dunes is for sale, keeper. Even the silence — but that costs extra.',
  'Bottled dawn, cakes that bite back sweet — Sally provides, Sally provides.',
  'Fox ears, keeper. Demi-human — and proud of the tail, too.',
  'Empty pockets, full heart? Come back with stones, keeper.',
  'That stall-keeper Kaelith tried to undercut my cakes once. Once. The Market has rules, keeper, and I am several of them.',
  'Moss says cooking is just herbalism that admits it. Moss is right, and I’ll deny saying so.',
  'Blood moon over the dunes, keeper — everything casts two shadows and both of them are buyers. Mind your purse.',
];
const LUNARA_ROTATE = [
  'My cousin Seraphine writes to the moon-court still. The moon, being polite, does not answer her tone.',
  'The moon keeps a ledger of every light ever lit in the Hollow. Yours is a short page, keeper — but growing.',
  'Moonpetals are the moon’s small change. Spend them where they shine longest.',
  'We moon elves did not hide from the dark. We simply agreed to meet it on our own hours.',
  'Seraphine’s courtesies are sharp enough to cut silk, keeper. Mine are merely accurate. The family resemblance ends there.',
  'On red-moon nights the ledger balances itself in blood-red ink. I keep those pages closed, and so should you.',
  'The pond keeps one silver fish the moon planted long ago — a Moonkoi. It surfaces for patient hands, keeper. Aurelia could tell you more.',
];
const SYLVARIS_ROTATE = [
  'The wood remembers every keeper. It is deciding about you. Walk softly and it may decide well.',
  'A bolt spent true is a story the trees tell for a week. Spend them true, keeper.',
  'Mireille walked my paths before she was lost to them. The wood still says her name kindly, keeper. So do I.',
  'Aurelia’s letters come down from the tower by wind and gull. The rangers read them aloud. Even the trees listen.',
  'Fog is the wood keeping its own counsel. Walk where it thinks least, keeper, and carry your light low.',
];
const KAELITH_ROTATE = [
  'The siren owes me a song. They all owe me something.',
  'Moonpetals, keeper. Three for sight — two, for family. Shrewd is not the same as stingy.',
  'I do not sell dawn — the dune lady has that market sewn up. I sell the hours before it.',
  'Ash-grey skin, white hair, honest prices. Two of those are true.',
  'Seraphine corrected my invoice once — in front of a customer. I framed it. Enemies with standards are worth more than friends without.',
  'Sally and I have an arrangement now: her cakes, my stall, split honest. The Market calls it peace. I call it margin.',
  'The emberfall sky, keeper — even the weather here is trying to sell you something. I respect it.',
];
const AURELIA_ROTATE = [
  'From the tower I can see all four lands at once — frost, dune, fen, and your little wood. It looks almost peaceful. It lies beautifully.',
  'The wind tells me everything the roads are too slow to carry. Today it says: a keeper, walking. It approves.',
  'Bram’s light still burns by the beacon at night. From above, it is the second-politest light in the Hollow.',
  'If you ever grow wings, keeper, mind the frost up high. The sky over Frostmere bites.',
  'From the tower, your claim looks like a constellation that fell and decided to stay. The sky approves of constellations with roofs.',
  'Kaida stokes her hoard-fire on red nights until the whole south-east glows. Even the mountain keeps its distance from a warm dragon.',
  'Faylith writes to me in firefly-code, and Lunara in ledgers. I answer both. The wind is an excellent secretary.',
];
const FAYLITH_ROTATE = [
  'The fireflies keep a court too, keeper. You are discussed. Favourably. Mostly.',
  'A hundred years I have kept this glade lit with nothing but spite and phosphor. Your lantern is a relief, honestly.',
  'Lunara and I exchange letters by firefly. Hers are all ledgers. Mine are all gossip. Balance, keeper. Balance.',
  'The Market offered to buy my fireflies once, bottled. I sent back a wasp. Diplomacy.',
  'Lunara reads my fireflies like a ledger, keeper. Every flicker accounted. It is very flattering and slightly alarming.',
  'The Market sent a second offer for the fireflies. I sent two wasps. Escalation is also diplomacy.',
  'Rain, keeper! The fireflies sulk, the toadstools celebrate, and the glade smells of green birthdays. I adore it. I am also soaked.',
];
const KAIDA_ROTATE = [
  'The frost shrine writes to me every winter. I burn the letters for warmth. We are both content with the arrangement.',
  'Seraphine offered to buy my hoard once. I offered to buy her court. We understand each other, she and I.',
  'Walk tall, keeper. The road respects it. So do I.',
  'Everything I own, I can name. Everything I have lost, I can name faster. That is the whole of dragon philosophy.',
  'Yuki’s last letter I did not burn. Her handwriting is… careful. The Kin keep such things. Do not make it a story, keeper.',
  'Seraphine had my hoard priced by three appraisers. Three. I have never respected her more.',
  'An engineer’s hands are a dragon’s compliment, keeper: they make things that outlast the maker. The Kin notice such hands.',
];
const SESSHA_ROTATE = [
  'The fen is not dangerous, keeper. It is *honest*. Everything here that can bite you, glows first.',
  'Moss gardens above the water; I garden below it. Between us, the Wilds want for nothing.',
  'A stinger wears its heart on its tail, keeper. Watch the tail, and you need never learn the rest of it.',
  'I was old when the Court’s columns were new. The fen keeps what the world drops, keeper. It kept me.',
  'The mushrooms glow for the same reason I do, keeper: the dark is easier to argue with when you are lit.',
];
// Moss's own small rotation — she had none before the trades came: her
// daily talk used to go straight to the stew. The garden talks, too.
const MOSS_ROTATE = [
  'The garden keeps a ledger too, keeper — in roots. Everything you plant here, it remembers. Everything you take, it forgives. Mostly.',
  'Sally says my stews taste of flowers. Sally lies beautifully — but she buys the mushrooms, so the garden forgives her.',
  'When the emberfall comes, the caps open early. Even the fen looks up, keeper. Even the fen.',
];
// Bram's deeper memories, offered one a night after his first gift — the
// guilds the keepers kept, and the war that was a queue.
const BRAM_LORE = [
  'The keepers of my day held trades, keeper — guilds, with masters. Herbalist, cook, engineer, merchant, fisher. A lantern dies in untrained hands. A trade cannot burn. Learn from the Hollow’s own, while its masters still stand.',
  'They call it the War of the Queue now. It was a queue, keeper — one flame, one winter, and every faction certain the others had been served first. I stood in it. I remember whose elbows those were.',
  'I walked every road in this Hollow with a lit lantern, once. Frost, dune, fen, ember. The roads remember a keeper who walks them. Walk them, keeper — all of them.',
];

// ---------------- affinity & diplomacy ---------------------------------------
// Two ledgers run beneath every conversation. Affinity is personal: it warms
// by talk, gifts, trades and finished errands, and pays out in warmer words,
// daily kindnesses and — at Devoted — a favour that lasts. Reputation is
// political: each person's faction watches what the keeper does, factions
// have rivals, and a faction that hates the keeper will not parley at all.
// Bram keeps neither ledger: the dead do not hold opinions, only regrets.
const GIFT_LABELS = {
  berries: 'some fresh berries', roast: 'a roast berry, still warm',
  moonpetal: 'a moonpetal', tea: 'a cup of Spirit Tea', cake: 'a Spice Cake',
  moonkoi: 'a Moonkoi, silver and impossible',
  grilled: 'a grilled fish, still steaming', moontea: 'a cup of Moonpetal Tea',
};
const AFFINITY_DATA = {
  moss: {
    liked: ['moonpetal', 'cake'],
    friendLine: 'You know, keeper, you’re the first person in a hundred years to ask how the garden is. It’s… nice. Being asked.',
    giftLines: ['Oh! For the pot? No — for me? …Thank you, keeper.', 'Here, sit a moment. Even herbalists get lonely among the leaves.'],
    closeGiftLine: 'I gathered more than I need. Take these — a garden shared is a garden kept.',
    closeGift: { key: 'berries', n: 2, label: '+2 Berries — Moss gathers for two now' },
    devotedLines: ['A hundred years I’ve kept this garden for ghosts and strangers. It’s yours now too, keeper — all of it.', 'Take these petals, and know it: while I breathe, you will not go hungry in the Hollow.'],
    devotedItems: [['moonpetal', 2]],
    devotedNote: '+2 Moonpetals · Moss’s Blessing — hunger fades 10% slower',
    refusal: 'Moss turns her back, basket clutched tight. “Not today, keeper. The garden has told me things about you.”',
    alliedGreeting: 'Keeper! The garden saved you the best of everything. It does that, for family.',
  },
  sera: {
    liked: ['roast', 'cake'],
    friendLine: '…You may sit, keeper. Briefly. The brazier is warm, and I am — not entirely opposed to company.',
    giftLines: ['Hmph. A gift? …It is acceptable. More than acceptable. Do not let it go to your head.', 'The court thanks you. I — thank you. There. It is said.'],
    closeGiftLine: 'The court’s kitchen sent too much again. Take it. A duchess does not eat leftovers — she bestows them.',
    closeGift: { key: 'roast', n: 1, label: '+1 Roast Berry — the court’s kitchen, via the Duchess' },
    devotedLines: ['Keeper. When the Court returns — and it will — there will be a seat kept warm for you. Mine is the only promise in this ruin that has never broken.', 'Until then: eat. A duchess’s favour is not a small thing, whatever the moon-court says.'],
    devotedItems: [['roast', 1], ['cake', 1]],
    devotedNote: '+1 Roast, +1 Spice Cake · the Court’s Favour — Emberlight refills 25% faster',
    refusal: 'The Duchess raises her fan like a wall. “The court does not receive you. Not anymore.”',
    alliedGreeting: 'Ah — my favourite subject arrives. The brazier burns brighter for you, keeper. Everything here does.',
  },
  yuki: {
    liked: ['moonpetal', 'cake'],
    friendLine: 'The shrine keeps a candle for every keeper, but yours, I find I tend first. Forgive the favouritism.',
    giftLines: ['For the shrine? …For me? Then the frost will remember your kindness, keeper.', 'I will ring the small bell for you tonight. It is not much. It is what I have.'],
    closeGiftLine: 'I brewed too much again — the shrine insists. Take a pot, keeper, and walk warm.',
    closeGift: { key: 'tea', n: 1, label: '+1 Spirit Tea — the shrine brews for friends' },
    devotedLines: ['Keeper, the shrine has a second candle now. It is not for a keeper. It is for a friend.', 'While my bell rings true, the frost will never quite take you. That is my promise, and the shrine’s.'],
    devotedItems: [['tea', 2]],
    devotedNote: '+2 Spirit Tea · the Shrine’s Blessing — Chilled lasts half as long',
    refusal: 'Yuki bows, and the bow is a door closing. “The shrine cannot receive you, keeper. I am sorry. I am also firm.”',
    alliedGreeting: 'Keeper. The candle was lit before you arrived — the shrine knew your step. It always does, now.',
  },
  sally: {
    liked: ['roast', 'berries'],
    friendLine: 'You’re alright, keeper. And I don’t say that to just anyone with pockets. Well — not only to them.',
    giftLines: ['A gift? For Sally? No haggling, no catch? …Careful, keeper, you’ll ruin my reputation.', 'Fox ears up, keeper — that’s my pleased face. Don’t tell the dunes.'],
    closeGiftLine: 'Baked too many again — a merchant’s tragedy. One’s yours, keeper. Family price: free.',
    closeGift: { key: 'cake', n: 1, label: '+1 Spice Cake — Sally’s family price' },
    devotedLines: ['Right. Listen close, because Sally says this once: you’re not a customer anymore. You’re the reason the tent stays open.', 'One more piece of the sun, on the house. If the night takes you, it’ll have to pay me first.'],
    devotedItems: [['glass', 1], ['cake', 1]],
    devotedNote: '+1 Sunshard Glass, +1 Spice Cake — Sally’s family rate',
    refusal: 'Sally snaps the tent flap shut. “Shop’s closed, keeper. Permanently, for you.”',
    alliedGreeting: 'If it isn’t my favourite keeper! Everything’s half price for you today. (It isn’t. But I’ll throw in the smile free.)',
  },
  lunara: {
    liked: ['moonpetal', 'tea', 'moonkoi'],
    friendLine: 'The moon’s ledger has a new page for you, keeper. It is no longer under “debts”. It is under “names I say kindly”.',
    giftLines: ['The moon accepts your offering — and Lunara, less formally, thanks you.', 'I shall enter it in the ledger under “kindnesses, repaid in kind”.'],
    closeGiftLine: 'The altar gathered more than the rites require. One petal is yours, keeper — spend it where it shines longest.',
    closeGift: { key: 'moonpetal', n: 1, label: '+1 Moonpetal — the altar’s surplus' },
    devotedLines: ['Keeper, when the moon is full I read the names of those it watches over. Yours is written first now, in the silver hand.', 'Walk veiled always. The dark will keep mistaking you for its own — I have seen to it.'],
    devotedItems: [['moonpetal', 2]],
    devotedNote: '+2 Moonpetals · the Moon’s Regard — Moonveil shines wider (+25%)',
    refusal: 'Lunara closes the ledger. “The moon does not keep your name kindly, keeper. Do not ask it to.”',
    alliedGreeting: 'The moon kept your light in its accounts all night, keeper. It balances in your favour.',
  },
  sylvaris: {
    liked: ['berries', 'roast'],
    friendLine: 'The wood has decided about you, keeper. It decided well. Walk where you like — the paths will open.',
    giftLines: ['…For me? Rangers don’t take gifts. We take… provisions. Thank you, keeper.', 'The wood thanks you. So do I. That’s twice the thanks you’ll get from anyone here.'],
    closeGiftLine: 'Foraged more than my belt holds. Take them. A fed keeper shoots straighter.',
    closeGift: { key: 'berries', n: 2, label: '+2 Berries — the ranger’s surplus' },
    devotedLines: ['Keeper. My quiver, my road, my bow — the wood lends them all to friends, and you are the wood’s friend now.', 'Your bolts will fly cheaper still. The trees insist on it.'],
    devotedItems: [['roast', 1]],
    devotedNote: '+1 Roast Berry · the Wood’s Regard — Ember Bolt costs 5 less',
    refusal: 'Sylvaris is simply not there. A note on the stump reads: “The wood is closed to you.”',
    alliedGreeting: 'Keeper. The paths opened before you reached them — the wood does that for its own.',
  },
  kaelith: {
    liked: ['moonpetal', 'cake'],
    friendLine: 'You’re becoming my favourite customer, keeper. Don’t tell the others. There are no others. Don’t tell anyone.',
    giftLines: ['A gift, freely given, in the Umbral Market? Keeper, you’ll start a panic. …Thank you.', 'No contract, no catch, no clause? I checked twice. It’s just kindness. How exotic.'],
    closeGiftLine: 'A merchant’s sample, keeper — first one’s free, as the old law says. The second one, we discuss.',
    closeGift: { key: 'moonpetal', n: 1, label: '+1 Moonpetal — a merchant’s sample' },
    devotedLines: ['Keeper. In my ledger you are no longer an account. You are — and I do not say this in the Market — family.', 'Drink deep when you take my draught. For you, the sight will linger longer. Family rates, family measures.'],
    devotedItems: [['draught', 1]],
    devotedNote: '+1 Umbral Draught · Family Measure — Night Sight lasts 90s',
    refusal: 'Kaelith’s stall is shuttered, the violet lamp dark. A sign: “Closed. You know why.”',
    alliedGreeting: 'Ah, family. Come, come — the night is prettier at my prices. For you, prettier still.',
  },
  aurelia: {
    liked: ['tea', 'cake'],
    friendLine: 'I told the wind about you, keeper. It has started carrying your name kindly, tower to tower.',
    giftLines: ['For me? Oh — the wind will hear of this, keeper. It hears of everything kind.', 'A gift from the ground! I shall treasure it at altitude.'],
    closeGiftLine: 'I traded two letters and a secret for this in the dunes. It’s yours, keeper — picnics are better shared.',
    closeGift: { key: 'cake', n: 1, label: '+1 Spice Cake — a picnic from the tower' },
    devotedLines: ['Keeper, I have flown a hundred years of other people’s words. Yours are the first I carry for free.', 'Walk like the wind owes you money. I have taught your feet everything I know — they will not forget.'],
    devotedItems: [['tea', 1]],
    devotedNote: '+1 Spirit Tea · the Wind’s Regard — Featherfall quickens you further',
    refusal: 'Only an empty perch, and a feather turning slowly in the wind. She is not receiving you.',
    alliedGreeting: 'Keeper! I saw you three hills away and hurried down. The wind sends its regards — it travels with you now.',
  },
  faylith: {
    liked: ['cake', 'tea'],
    friendLine: 'You are the glade’s favourite giant, keeper. The fireflies voted. I chaired, obviously.',
    giftLines: ['For the queen? Oh — oh, keeper, you may stay for the whole evening.', 'The glade accepts your tribute, and its queen accepts your company. Both are pleased.'],
    closeGiftLine: 'The glade gathered more than its rites require. Glade-berries, keeper — they taste of the hour before dawn.',
    closeGift: { key: 'berries', n: 3, label: '+3 Berries — the glade’s surplus' },
    devotedLines: ['Keeper, the fireflies spell your name over the glade now, on the long nights. I did not teach them. They simply know.', 'Walk in double light, always. The glade and I will see to it — that is a queen’s promise, and we keep those.'],
    devotedItems: [['moonpetal', 2]],
    devotedNote: '+2 Moonpetals · the Glade’s Blessing — your lantern shines 10% wider still',
    refusal: 'The glade is dark, and its queen is not in it. A small sign on a toadstool reads, in firefly script: “No.”',
    alliedGreeting: 'Keeper! The whole glade lit up when you stepped in. It does that now. I taught it.',
  },
  kaida: {
    liked: ['roast', 'cake'],
    friendLine: 'You walk my road like you pay rent on it, keeper. …That was nearly a compliment. Take it and go, before I reconsider.',
    giftLines: ['Tribute? …Accepted. The hoard grows, and so — quietly — does my opinion of you.', 'Hmph. Dragons are not given gifts. We are… appeased. I am appeased.'],
    closeGiftLine: 'From the hoard, keeper. Do not make a ceremony of it. It is only food, and you are only — hm. Eat.',
    closeGift: { key: 'roast', n: 1, label: '+1 Roast Berry — from the hoard' },
    devotedLines: ['Keeper. The Kin keep one law: what is ours, we defend. You are ours now. I will say it once, so remember it.', 'Let every fire in this Hollow burn a little faster for you. I have spoken to them. They listen to me.'],
    devotedItems: [['roast', 1], ['cake', 1]],
    devotedNote: '+1 Roast, +1 Spice Cake · the Kin’s Ember — fires refill your Emberlight 15% faster',
    refusal: 'A wall of warm stone stands where the road was. Kaida’s voice, from somewhere above it: “Not for you. Not anymore.”',
    alliedGreeting: 'Kin walks my road. The hoard is open to you, keeper — the small shelf. The rest is sentiment.',
  },
  sessha: {
    liked: ['grilled', 'moontea'],
    friendLine: 'You walk the fen like you read it first, keeper. The water approves. So — quietly — does the coil.',
    giftLines: ['For me? The fen provides, keeper, but it never provides company. …Thank you.', 'Sss. A gift, with no hook in it. I checked. Old habits. Thank you.'],
    closeGiftLine: 'The pool provides more than one serpent needs. Fen-caps, keeper — mind that the bright ones are the kind ones.',
    closeGift: { key: 'mushroom', n: 2, label: '+2 Mirefen Mushrooms — the pool’s surplus' },
    devotedLines: ['Keeper. A lamia’s regard is not given; it is coiled — slowly, and around something worth keeping. You are kept.', 'Walk the fen as my own skin, keeper. What bites the water will not bite you. That is the coil’s promise, and we keep those.'],
    devotedItems: [['moontea', 1]],
    devotedNote: '+1 Moonpetal Tea · the Coil’s Embrace — the fen’s mushrooms yield double in your hands',
    refusal: 'The pool is still, and the coil beneath it does not rise. Whatever you were to her, the water has closed over it.',
    alliedGreeting: 'Keeper. The pool kept your place warm. It does that now — I taught it.',
  },
};
// What an Allied faction will trade its own for — one standing offer each,
// made through its member, whenever the keeper carries the price.
const ALLIED_TRADES = {
  moss: { costKey: 'roast', costN: 1, gainKey: 'moonpetal', gainN: 2, note: '+2 Moonpetals — the garden’s own exchange', line: 'For family, the fen gives up its secrets. Your roast for my petals, keeper — the garden’s own exchange.' },
  sera: { costKey: 'wood', costN: 2, ember: 40, note: '+40 Emberlight — the brazier’s heart, shared', line: 'The brazier’s heart, shared with family. Hold your lantern close, keeper.' },
  yuki: { costKey: 'berries', costN: 2, gainKey: 'tea', gainN: 1, note: '+1 Spirit Tea — the shrine trades gladly', line: 'Berries for the offering box, tea for the road. The shrine trades gladly with friends.' },
  sally: { costKey: 'cake', costN: 1, gainKey: 'stone', gainN: 3, note: '+3 Stone — desert prices, family rates', line: 'Cake, in the dunes, is worth its weight in stone. Three, and don’t tell the other merchants.' },
  lunara: { costKey: 'tea', costN: 1, gainKey: 'moonpetal', gainN: 2, note: '+2 Moonpetals — the moon approves', line: 'Your tea for the altar’s petals, keeper. The moon approves the exchange.' },
  sylvaris: { costKey: 'wood', costN: 3, gainKey: 'roast', gainN: 1, note: '+1 Roast Berry — trail rations', line: 'Trail rations, keeper. Wood for the fire, a roast for the road — the rangers’ way.' },
  kaelith: { costKey: 'roast', costN: 1, gainKey: 'draught', gainN: 1, note: '+1 Umbral Draught — the Market’s family rate', line: 'A roast for a draught — the Market’s family rate. No clause. Well. One clause: enjoy.' },
  aurelia: { costKey: 'cake', costN: 1, gainKey: 'tea', gainN: 1, note: '+1 Spirit Tea — a picnic above the clouds', line: 'A picnic above the clouds, keeper: your cake, my tea, the wind’s compliments.' },
  faylith: { costKey: 'cake', costN: 1, gainKey: 'moonpetal', gainN: 3, note: '+3 Moonpetals — the glade pays in petals', line: 'Cake for the queen, petals for the keeper. The glade’s exchange rate is generous, and entirely made up.' },
  kaida: { costKey: 'stone', costN: 4, ember: 50, note: '+50 Emberlight — the hoard trades stone for fire', line: 'Stone for the hoard, fire for the lantern. The Kin have traded so since the first winter.' },
  sessha: { costKey: 'mushroom', costN: 3, gainKey: 'antidote', gainN: 1, note: '+1 Antidote Draught — the coil’s own pharmacy', line: 'Three caps for a draught, keeper — the fen’s own exchange rate, and older than coins.' },
};

const affTier = (v) => (v >= 75 ? 3 : v >= 50 ? 2 : v >= 25 ? 1 : 0);
const factionOf = (id) => NPC_SOCIAL[id].faction;
const repOf = (s, id) => s.rep[factionOf(id)];
const isHostileTo = (s, id) => repOf(s, id) <= -50;
const isWaryTo = (s, id) => repOf(s, id) > -50 && repOf(s, id) <= -10;
const isFriendlyTo = (s, id) => repOf(s, id) >= 30;
const isAlliedTo = (s, id) => repOf(s, id) >= 70;

function gainAffinity(s, id, amt) {
  let a = amt;
  if (hasTrait(s, 'kindheart')) a *= 1.25; // a Kind Heart is simply easier to love
  if (id === 'sera') a *= s.affinity[id] >= 25 ? 1.5 : 0.5; // her Pride: slow to warm — then warmer than anyone in the Hollow
  const before = affTier(s.affinity[id]);
  s.affinity[id] = clamp(s.affinity[id] + Math.round(a), 0, 100);
  if (affTier(s.affinity[id]) > before) {
    addFloater(s, s.player.x, s.player.y - 58, `${NPC_SOCIAL[id].name} — ${affTierName(s.affinity[id])}`, NPC_SOCIAL[id].color);
    SFX.shard();
  }
}

// One road for every shift in the political weather: { court: 15, umbral: -5 }
// applies the lot and speaks it once, on the notice line, standings and all.
function changeRep(s, deltas) {
  const parts = [];
  for (const fid of Object.keys(deltas)) {
    const amt = deltas[fid];
    if (!amt) continue;
    const before = standingName(s.rep[fid]);
    s.rep[fid] = clamp(s.rep[fid] + amt, -100, 100);
    const after = standingName(s.rep[fid]);
    const fname = FACTIONS.find((f) => f.id === fid).name;
    parts.push(`${fname} ${amt > 0 ? '+' : ''}${amt}${after !== before ? ` — now ${after}` : ''}`);
  }
  if (parts.length) announce(s, parts.join(' · '));
}

// ---- the web: bonds between people, relations between factions -----------------
// The matrix and the bonds, read and drifted. relOf answers how two factions
// stand (−2…2); bondOf how two people do (−50…50). Both drift by single
// steps from named deeds, announced like any other shift in the weather.
const relOf = (s, a, b) => s.rel[pairKey(a, b)] || 0;
const bondOf = (s, a, b) => s.bonds[pairKey(a, b)] || 0;
const leaderOf = (fid) => AFFINITY_IDS.find((id) => factionOf(id) === fid);
function shiftRel(s, a, b, d) {
  const k = pairKey(a, b);
  const before = s.rel[k] || 0;
  const after = clamp(before + d, -2, 2);
  if (after === before) return;
  s.rel[k] = after;
  const fa = FACTIONS.find((f) => f.id === a).name, fb = FACTIONS.find((f) => f.id === b).name;
  announce(s, after >= 2 ? `${fa} and ${fb} — sworn allies now`
    : after === 1 ? `${fa} and ${fb} warm toward each other`
    : after === -1 ? `${fa} and ${fb} cool into rivalry`
    : after <= -2 ? `${fa} and ${fb} — open enmity`
    : `${fa} and ${fb} settle back to no account`);
}
function shiftBond(s, a, b, d) {
  const k = pairKey(a, b);
  s.bonds[k] = clamp((s.bonds[k] || 0) + d, -50, 50);
}
// A person's friends, by the web's own measure: bonds of +20 or warmer,
// with the bond itself, strongest first.
const bondFriends = (s, id) => BONDS
  .filter((bd) => bd.a === id || bd.b === id)
  .map((bd) => ({ other: bd.a === id ? bd.b : bd.a, v: bondOf(s, bd.a, bd.b) }))
  .filter((f) => f.v >= 20)
  .sort((x, y) => y.v - x.v);

// The general rivalry rule — and where it does NOT run. Scripted paths
// (quests, conversions, banishes, Kaelith's first bargain) already carry
// their authored rivalry penalties inside changeRep, exactly as written;
// charging them again would double the bill. So the rule lives only here,
// on the small repeatable gains — gifts, repeat barters — that no script
// has priced: gain a little with a faction, and each of its rivals notes
// it, at a fifth of the gain, never less than a point.
function gainRepEcho(s, fid, amt) {
  const deltas = { [fid]: amt };
  if (amt > 0) {
    for (const f of FACTIONS) {
      if (f.id === fid || deltas[f.id] !== undefined) continue;
      if (relOf(s, fid, f.id) <= -1) deltas[f.id] = -Math.max(1, Math.round(amt * 0.2));
    }
  }
  changeRep(s, deltas);
}

// Word travels along the web: an errand done for one person warms their
// friends toward the keeper a little — +2 affinity apiece, spoken once.
function bondEcho(s, id) {
  const friends = bondFriends(s, id).filter((f) => AFFINITY_IDS.includes(f.other));
  if (!friends.length) return;
  for (const f of friends) gainAffinity(s, f.other, 2);
  const names = friends.map((f) => NPC_SOCIAL[f.other].name).join(' and ');
  announce(s, `Word of it reaches ${names} — ${NPC_SOCIAL[id].name}’s friends think better of you`);
}
// And when someone takes the keeper for Devoted, their friends hear of
// that too — a warmer echo, once, at the scene itself.
function devotedBondBoost(s, id) {
  const friends = bondFriends(s, id).filter((f) => AFFINITY_IDS.includes(f.other));
  if (!friends.length) return;
  for (const f of friends) gainAffinity(s, f.other, 5);
  const names = friends.map((f) => NPC_SOCIAL[f.other].name).join(' and ');
  addFloater(s, s.player.x, s.player.y - 58, `${names} — ${NPC_SOCIAL[id].name}’s friends, warmed by her word`, '#ffd98a');
}
// A Lost One's fate moves her bonds, both ways: her friends among the
// Hollow's people warm to the keeper who freed her (+3), or cool on the
// one who banished her (−4) — and the bond itself shifts with the deed.
function lostBondShift(s, lostId, freed) {
  for (const bd of BONDS) {
    if (bd.a !== lostId && bd.b !== lostId) continue;
    const other = bd.a === lostId ? bd.b : bd.a;
    shiftBond(s, lostId, other, freed ? 5 : -10);
    if (!AFFINITY_IDS.includes(other)) continue;
    gainAffinity(s, other, freed ? 3 : -4);
    addFloater(s, s.player.x, s.player.y - 58,
      freed ? `${NPC_SOCIAL[other].name} hears who freed her friend — +3`
        : `${NPC_SOCIAL[other].name} hears who banished her friend — −4`,
      NPC_SOCIAL[other].color);
  }
}

// The alliance web's one hard rule: a faction will not give its Allied
// favours — the standing trade, the answered call — to a keeper who stands
// Allied with its rival or enemy. Neutrality costs nothing; a sworn friend
// of the Umbral is not served by the Court.
function allianceBlocked(s, fid) {
  for (const f of FACTIONS) {
    if (f.id !== fid && s.rep[f.id] >= 70 && relOf(s, fid, f.id) <= -1) return f;
  }
  return null;
}

// The one-time scene at Devoted: a promise, a bundle, and a favour that
// lasts (each buff reads s.devoted[id] where it already lives).
function devotedScene(s, id) {
  if (s.affinity[id] < 75 || s.devoted[id]) return false;
  const d = AFFINITY_DATA[id], soc = NPC_SOCIAL[id];
  openDialogue(s, soc.name.toUpperCase(), soc.color, d.devotedLines, (st) => {
    st.devoted[id] = true;
    for (const [key, n] of d.devotedItems) st.inv[key] += n;
    devotedBondBoost(st, id); // her friends hear what she has sworn, and warm
    addFloater(st, st.player.x, st.player.y - 44, d.devotedNote, soc.color);
    burst(st, st.player.x, st.player.y - 14, soc.color, 16, 70);
    SFX.shard();
    pipCelebrate(st);
  });
  return true;
}

// A gift, freely given: if the keeper carries something this person loves,
// the conversation becomes the giving of it. The item is spent; the warmth
// (and a little of their faction's regard) is not.
function giftScene(s, id) {
  const d = AFFINITY_DATA[id], soc = NPC_SOCIAL[id];
  const key = d.liked.find((k) => s.inv[k] > 0
    && (k !== 'moonkoi' || profRank(s, 'fisher') >= 3)); // the silver fish is a gift only a master Fisher may give
  if (!key) return false;
  openDialogue(s, soc.name.toUpperCase(), soc.color, [
    `You offer ${soc.name} ${GIFT_LABELS[key]}…`,
    ...d.giftLines,
  ], (st) => {
    st.inv[key]--;
    gainAffinity(st, id, 8);
    gainRepEcho(st, factionOf(id), 3);
    // a gift of the kind her friend gives is known for what it is: +2 more
    const fromFriend = bondFriends(st, id).some((f) => AFFINITY_IDS.includes(f.other)
      && AFFINITY_DATA[f.other].closeGift.key === key);
    if (fromFriend) {
      gainAffinity(st, id, 2);
      addFloater(st, st.player.x, st.player.y - 58, 'She knows where this came from — +2', '#ffd98a');
    }
    addFloater(st, st.player.x, st.player.y - 44, `${soc.name} +8 — a gift, gladly given`, soc.color);
    SFX.pickup();
  });
  return true;
}

// At Close, they start giving back: once a day, when talked to, something
// small from their own stores finds its way into the keeper's hands.
function npcGiftScene(s, id) {
  if (s.affinity[id] < 50 || (s.npcGiftDay[id] || 0) >= s.day) return false;
  const d = AFFINITY_DATA[id], soc = NPC_SOCIAL[id];
  openDialogue(s, soc.name.toUpperCase(), soc.color, [d.closeGiftLine], (st) => {
    st.npcGiftDay[id] = st.day;
    st.inv[d.closeGift.key] += d.closeGift.n;
    addFloater(st, st.player.x, st.player.y - 44, d.closeGift.label, soc.color);
    SFX.pickup();
  });
  return true;
}

// The Allied standing offer: one trade per faction, through its member.
// The web's rule applies: no Allied favours from a faction whose rival
// holds the keeper Allied (see allianceBlocked) — the scene simply does
// not open; the panel and the horn's menu say why.
function alliedTradeScene(s, id) {
  if (!isAlliedTo(s, id)) return false;
  if (allianceBlocked(s, factionOf(id))) return false;
  const t = ALLIED_TRADES[id], soc = NPC_SOCIAL[id];
  if (s.inv[t.costKey] < t.costN) return false;
  openDialogue(s, soc.name.toUpperCase(), soc.color, [t.line], (st) => {
    st.inv[t.costKey] -= t.costN;
    if (t.ember) st.ember = Math.min(EMBER_MAX, st.ember + t.ember);
    else st.inv[t.gainKey] += t.gainN;
    gainAffinity(st, id, 2);
    addFloater(st, st.player.x, st.player.y - 44, t.note, soc.color);
    SFX.pickup();
  });
  return true;
}

// ---- the call for aid ------------------------------------------------------------
// The horn (I): a menu of the Hollow's factions and whether each will
// answer tonight. A faction answers when its standing is Friendly or
// better, it is not resting from a recent call (two nights), it has not
// already sent its company, and the web's rule does not forbid it — a
// faction sends no arms to a keeper who stands Allied with its rival.
// Answering costs 8 of its regard, paid on the call. By day the menu still
// opens — knowledge is free — but every row says why the dark is required.
function aidBlocker(s, fid) {
  const rep = s.rep[fid];
  if (rep < 30) return `${standingName(rep)} — they answer only friends (standing 30+)`;
  const blocker = allianceBlocked(s, fid);
  if (blocker) return `they will not serve a friend of the ${blocker.name}`;
  if (s.allies.some((a) => a.aid === fid)) return 'their company is already at your side';
  const last = s.aidCd[fid];
  if (last !== undefined && s.day - last < AID_COOLDOWN) {
    const left = AID_COOLDOWN - (s.day - last);
    return `resting — they march again in ${left} night${left === 1 ? '' : 's'}`;
  }
  if (!isNight(s)) return 'they come only in the dark';
  return null;
}
function buildAidRows(s) {
  return FACTIONS.map((f) => {
    const def = AID[f.id], leader = NPC_SOCIAL[leaderOf(f.id)];
    const why = aidBlocker(s, f.id);
    return {
      fid: f.id, can: !why, why: why || '',
      label: `${def.name} — ${f.name}`,
      sub: why || `−${aidCostOf(s)} standing · ${def.note}`,
      color: leader.color,
    };
  });
}
// Where borrowed arms stand: the nearest of the keeper's own works the
// player is holding, or the keeper's own side when the field is bare.
function aidPost(s) {
  let best = null, bd = 1e9;
  for (const st of s.structures) {
    if (!TERRITORY_ANCHORS.has(st.kind)) continue;
    const d = dist(s.player.x, s.player.y, st.x, st.y);
    if (d < bd) { bd = d; best = st; }
  }
  return best && bd <= anchorR(best) + 60 ? { x: best.x, y: best.y } : { x: s.player.x, y: s.player.y };
}
function callAid(s, fid) {
  const def = AID[fid], f = FACTIONS.find((x) => x.id === fid);
  const leaderId = leaderOf(fid), leader = NPC_SOCIAL[leaderId];
  const wasAllied = s.rep[fid] >= 70;
  changeRep(s, { [fid]: -aidCostOf(s) }); // the price of the call, paid in regard — a scripted cost, no echo (a Merchant III is charged less)
  s.aidCd[fid] = s.day;
  s.aidCalled = true; // the Hollow's talk remembers a horn blown (see extraLines)
  unlockFeat(s, 'horn');
  // the web notices a call: the answering leader's rivals cool toward her
  // keeper a little, and the leaders' own bonds strain by a thread
  const cooled = [];
  for (const g of FACTIONS) {
    if (g.id === fid || relOf(s, fid, g.id) > -1) continue;
    const gl = leaderOf(g.id);
    if (AFFINITY_IDS.includes(gl)) { gainAffinity(s, gl, -2); cooled.push(NPC_SOCIAL[gl].name); }
    shiftBond(s, leaderId, gl, -3);
  }
  if (cooled.length) announce(s, `The call is noted elsewhere — ${cooled.join(' and ')} cool${cooled.length === 1 ? 's' : ''} toward you`);
  if (def.kind === 'material') {
    s.inv.wood += 6; s.inv.stone += 4; s.inv.cake++;
    burst(s, s.player.x, s.player.y - 10, def.color, 14, 60);
    addFloater(s, s.player.x, s.player.y - 44, '+6 Wood · +4 Stone · +1 Spice Cake — the caravan provides', def.color);
    showToast(s, def.name, def.arrive);
    SFX.pickup();
    return;
  }
  const count = wasAllied ? def.allied : def.count;
  let power = (def.power || 0) * (1 + s.affinity[leaderId] / 400); // a leader who loves the keeper sends her best
  if (s.devoted[leaderId]) power *= 1.15; // a Devoted friend's company fights like it means it
  const slotBase = s.allies.filter((a) => a.aid).length;
  for (let i = 0; i < count; i++) {
    const ang = (i / Math.max(1, count)) * Math.PI * 2 + 0.7;
    s.allies.push({
      id: 'aid-' + fid + '-' + i, aid: fid, aidName: def.name, color: def.color,
      elem: def.elem, power, cadence: def.cadence, healer: def.kind === 'healer',
      state: 'ally', x: s.player.x + Math.cos(ang) * 46, y: s.player.y + Math.sin(ang) * 46,
      vx: 0, vy: 0, atkCd: 1 + i * 0.3, healCd: 1, phase: s.rng.range(0, 6), dir: 1, flash: 0,
      slot: slotBase + i,
    });
    burst(s, s.player.x + Math.cos(ang) * 46, s.player.y + Math.sin(ang) * 46 - 10, def.color, 10, 55);
  }
  showToast(s, `${def.name} answers`, def.arrive + (s.devoted[leaderId] ? ' They fight the harder for a Devoted friend.' : ''));
  SFX.shard();
}

// ---- the stalls: Ember Coins and the trade panel ----------------------------------
// The systematic layer over the Hollow's barters: T beside any of its
// people opens their stall in the forge panel's manner. Kaelith keeps the
// general stall — arms and armour, then kit and table, then two pages
// where the keeper sells: goods by the bundle, and spare arms at a price
// read off the piece. Every other trader keeps a small specialty stock.
// Two of the general stall's wares are marked down each day — the Market's
// specials, chosen by a seeded hand that never touches the night's luck.
function tradeSpecials(s) {
  const rng = new RNG(`trade-${s.seed}-${s.day}`);
  const all = [];
  KAELITH_PAGES.forEach((page, p) => page.forEach((e, i) => all.push(p + ':' + i)));
  const picks = new Set();
  const want = profRank(s, 'merchant') >= 3 ? 3 : 2; // a Merchant of the third rank talks a third special out of the day
  while (picks.size < want && picks.size < all.length) picks.add(all[Math.floor(rng.next() * all.length)]);
  return picks;
}
// The till's arithmetic: diplomacy first, then the heart's own discount.
function tradePrice(s, npcId, base) {
  let p = base;
  const rep = repOf(s, npcId);
  if (rep >= 70) p *= 0.8;
  else if (rep >= 30) p *= 0.9;
  else if (rep <= -10) p *= 1.25;
  if (s.affinity[npcId] >= 75) p *= 0.9;
  else if (s.affinity[npcId] >= 50) p *= 0.95;
  if (profRank(s, 'merchant') >= 2) p *= 0.9; // a Merchant's eye: a tenth off, under all the rest
  return Math.max(1, Math.round(p));
}
const gearSellPrice = (id) => {
  const g = GEAR[id];
  if (g.cost) return Math.max(3, Math.floor((g.cost.wood + 2 * g.cost.stone) / 2));
  if (g.slot === 'weapon') return Math.max(3, Math.floor(g.dmg * 0.6));
  if (g.slot === 'armour') return Math.max(3, g.armor);
  return 8; // charms
};
function openTrade(s, npcId) {
  if (isHostileTo(s, npcId)) {
    addFloater(s, s.player.x, s.player.y - 44, `${NPC_SOCIAL[npcId].name} will not trade with you — not at any price`, '#e06a5a');
    SFX.hurt();
    return;
  }
  s.trade = { npc: npcId, page: 0, rows: [] };
  s.forge = null; s.cook = false; s.aidOpen = false;
  refreshTrade(s);
  SFX.blip();
}
// The stall's rows, rebuilt whenever the panel stands open — coins move,
// packs empty, and the keeper should never be offered yesterday's shelf.
// A Wary trader shows only the first half of any stock (rounded up).
function refreshTrade(s) {
  const t = s.trade;
  if (!t) return;
  const npcId = t.npc, soc = NPC_SOCIAL[npcId];
  const wary = isWaryTo(s, npcId);
  const rows = [];
  const buyRow = (entry, special) => {
    const isGear = !!entry.gear;
    const name = isGear ? GEAR[entry.gear].name : INV_NAMES[entry.inv];
    const owned = isGear && s.gear.owned[entry.gear];
    const price = tradePrice(s, npcId, special ? Math.round(entry.price * 0.7) : entry.price);
    rows.push({
      label: name + (special ? ' ★' : ''), note: owned ? 'already yours' : (isGear ? GEAR[entry.gear].kind : 'a good, spent and gone'),
      price: owned ? '—' : price + 'c', can: !owned && s.inv.coins >= price,
      act: { type: 'buy', gear: entry.gear || null, inv: entry.inv || null, price },
    });
  };
  if (npcId === 'kaelith') {
    const specials = tradeSpecials(s);
    t.pages = ['Arms & armour', 'Kit & table', 'Sell — your goods', 'Sell — spare arms'];
    if (t.page <= 1) {
      let stock = KAELITH_PAGES[t.page];
      if (wary) stock = stock.slice(0, Math.ceil(stock.length / 2));
      stock.forEach((e, i) => buyRow(e, specials.has(t.page + ':' + i)));
    } else if (t.page === 2) {
      for (const g of SELL_GOODS) {
        const total = Math.round(g.rate * g.n * (profRank(s, 'merchant') >= 1 ? 1.2 : 1)); // a Merchant's goods fetch a fifth more
        rows.push({
          label: `${g.n} ${INV_NAMES[g.key]}`, note: `you carry ${s.inv[g.key] || 0}`,
          price: '+' + total + 'c', can: (s.inv[g.key] || 0) >= g.n,
          act: { type: 'sellgood', key: g.key, n: g.n, total },
        });
      }
    } else {
      // the regalia is never spare: what woke with the keeper is not sold
      const spare = GEAR_ORDER.filter((id) => s.gear.owned[id] && !GEAR[id].relic
        && s.gear.weapon !== id && s.gear.armour !== id && s.gear.charm !== id);
      if (!spare.length) rows.push({ label: 'Nothing spare to sell', note: 'what you wear and wield stays yours', price: '', can: false, act: null });
      for (const id of spare.slice(0, 9)) {
        const price = Math.round(gearSellPrice(id) * (profRank(s, 'merchant') >= 1 ? 1.2 : 1));
        rows.push({
          label: GEAR[id].name, note: GEAR[id].kind + ' — spare',
          price: '+' + price + 'c', can: true,
          act: { type: 'sellgear', id, price },
        });
      }
    }
  } else {
    t.pages = [`${soc.name}’s stock`];
    let stock = NPC_STOCKS[npcId] || [];
    if (wary) stock = stock.slice(0, Math.ceil(stock.length / 2));
    stock.forEach((e) => buyRow(e, false));
  }
  t.rows = rows;
}
function tradeAct(s, row) {
  if (!row || !row.can || !row.act) { SFX.hurt(); return; }
  const a = row.act, p = s.player;
  if (a.type === 'buy') {
    if (s.inv.coins < a.price) { SFX.hurt(); return; }
    s.inv.coins -= a.price;
    if (a.gear) {
      s.gear.owned[a.gear] = true;
      addFloater(s, p.x, p.y - 44, `${GEAR[a.gear].name} — yours (C, then T, to wear it)`, '#ffd98a');
    } else {
      s.inv[a.inv]++;
      addFloater(s, p.x, p.y - 44, `+1 ${INV_NAMES[a.inv]}`, '#ffd98a');
    }
    SFX.pickup();
  } else if (a.type === 'sellgood') {
    if ((s.inv[a.key] || 0) < a.n) { SFX.hurt(); return; }
    s.inv[a.key] -= a.n;
    s.inv.coins += a.total;
    addFloater(s, p.x, p.y - 44, `+${a.total} Ember Coins`, '#ffd98a');
    SFX.pickup();
  } else if (a.type === 'sellgear') {
    if (!s.gear.owned[a.id]) { SFX.hurt(); return; }
    delete s.gear.owned[a.id];
    s.inv.coins += a.price;
    addFloater(s, p.x, p.y - 44, `${GEAR[a.id].name} sold — +${a.price} Ember Coins`, '#ffd98a');
    SFX.pickup();
  }
  // the till teaches: a Merchant practices by the coin's volume, either way
  if (a.type === 'buy') gainProfXp(s, 'merchant', Math.max(1, Math.round(a.price / 8)));
  else gainProfXp(s, 'merchant', Math.max(1, Math.round((a.type === 'sellgood' ? a.total : a.price) / 8)));
  refreshTrade(s);
}

// Who is speaking, worn under their name in the dialogue header: their
// people, and the nature they bring — the same trait table the keeper
// chose from, on the road in. Bram and the Lost Ones wear theirs too.
function raceLineFor(id) {
  const race = RACES[NPC_RACE[id] || LOST_RACE[id] || ''];
  if (!race) return '';
  const traits = (NPC_TRAITS[id] || []).map((t) => (TRAIT_BY_ID[t] ? TRAIT_BY_ID[t].name : '')).filter(Boolean);
  return traits.length ? `${race.name} · ${traits.join(' · ')}` : race.name;
}

// The warmer words, heard once a day: an Allied greeting, and the personal
// line a Friend unlocks, ahead of whatever they would have said anyway.
function socialLines(s, id, base) {
  const out = [];
  if (s.socialDay[id] !== s.day) {
    if (isAlliedTo(s, id)) out.push(AFFINITY_DATA[id].alliedGreeting);
    if (s.affinity[id] >= 25) out.push(AFFINITY_DATA[id].friendLine);
    if (BOND_LINES[id]) out.push(BOND_LINES[id]); // the day's word about their own people
  }
  out.push(...extraLines(s, id)); // the day's topical word — red moons, felled mountains, new trades
  out.push(base);
  return out;
}

// ---------------- the keeper's second education: five trades -------------------
// Beside the calling, a keeper may learn a trade — from a master, and only
// from a friend: each of the Hollow's people teaches theirs once the
// keeper stands Friend (affinity 25) with them. Experience comes from
// doing the work itself; ranks come at the thresholds in config, and each
// rank's perk is wired into the system it names — the garden, the pot,
// the works, the till, the pond.
const PROF_BY_ID = {};
for (const p of PROFESSIONS) PROF_BY_ID[p.id] = p;
function profRank(s, id) {
  const P = PROF_BY_ID[id];
  if (!P || !s.profTaught[id]) return 0;
  const xp = s.profs[id] || 0;
  let r = 0;
  for (const t of P.xp) if (xp >= t) r++;
  return r;
}
function gainProfXp(s, id, amt) {
  if (!s.profTaught[id] || amt <= 0) return;
  const P = PROF_BY_ID[id];
  const before = profRank(s, id);
  s.profs[id] = (s.profs[id] || 0) + amt;
  const after = profRank(s, id);
  if (after > before) {
    const soc = NPC_SOCIAL[P.mentor];
    announce(s, `${P.name} — rank ${after} of 3: ${P.perks[after - 1]}`);
    addFloater(s, s.player.x, s.player.y - 62, `${P.name} rank ${after} — ${soc.name}’s teaching bears fruit`, P.color);
    burst(s, s.player.x, s.player.y - 12, P.color, 12, 60);
    SFX.shard();
  }
}
// The teaching itself: a short scene in the mentor's own talk flow,
// offered once — at the first conversation after the keeper stands Friend
// with them. It outranks small talk and gifts, and yields to quests.
function learnProfScene(s, id) {
  const P = PROF_BY_ID[id];
  if (!P || s.profTaught[id] || s.affinity[P.mentor] < 25) return false;
  const soc = NPC_SOCIAL[P.mentor];
  openDialogue(s, soc.name.toUpperCase(), soc.color, P.teach, (st) => {
    st.profTaught[id] = true;
    addFloater(st, st.player.x, st.player.y - 58, `Trade learned — ${P.name} (learn it by doing: ${P.activity})`, P.color);
    burst(st, st.player.x, st.player.y - 12, P.color, 12, 60);
    SFX.shard();
    pipCelebrate(st);
  });
  return true;
}
// The horn's price, read by the menu and the call alike: a Merchant of
// the third rank is owed less standing by everyone — the Market sees to it.
const aidCostOf = (s) => AID_COST - (profRank(s, 'merchant') >= 3 ? 3 : 0);

// ---------------- feats: what the Hollow remembers ------------------------------
function unlockFeat(s, id) {
  const f = FEATS.find((x) => x.id === id);
  if (!f || s.feats[id]) return;
  s.feats[id] = true;
  announce(s, `Feat — ${f.name}: ${f.desc}`);
  addFloater(s, s.player.x, s.player.y - 70, `✦ Feat — ${f.name}`, '#ffd23d');
  SFX.shard();
}
// The state-shaped feats are swept once a frame: cheap, and impossible to
// miss a threshold crossed in someone else's code.
function checkFeats(s) {
  if (s.shards >= 1) unlockFeat(s, 'shardbearer');
  if (s.structures.length >= 10) unlockFeat(s, 'masterbuilder');
  if (AFFINITY_IDS.some((id) => s.affinity[id] >= 75)) unlockFeat(s, 'devoted');
  if (FACTIONS.some((f) => s.rep[f.id] >= 70)) unlockFeat(s, 'allied');
  if ((s.inv.coins || 0) >= 100) unlockFeat(s, 'coinpurse');
  if (RECIPES.every((r) => s.cooked[r.id])) unlockFeat(s, 'gourmet');
  if (PROFESSIONS.some((p) => profRank(s, p.id) >= 3)) unlockFeat(s, 'mastertrade');
  if (['metMoss', 'metSera', 'metYuki', 'metSally', 'metLunara', 'metSylvaris', 'metKaelith', 'metAurelia', 'metFaylith', 'metKaida', 'metSessha']
    .every((k) => s.npc[k])) unlockFeat(s, 'polyglot');
}

// ---------------- the day's topical word -----------------------------------------
// Beyond the rotation, the Hollow's people notice the world: a red moon, a
// felled mountain, a horn blown in the dark, the weather, the keeper's new
// trade. One such word a day each (see socialLines), and the two great
// events — the Hulk's fall, the third shard — are remarked once, ever, by
// the people they concern.
const REACTIVE = {
  moss: [
    { when: (s) => profRank(s, 'herbalist') >= 1, text: 'Your hands are learning the green trade, keeper. The garden approves — I can tell by how it leans toward you.' },
    { when: (s) => s.weather === 'rain', text: 'Rain, keeper. The garden drinks and I rest. Even herbalists are allowed weather.' },
    { when: (s) => isBloodMoon(s) && isNight(s), text: 'A red moon tonight. The garden will keep its leaves shut, and so will I. Walk home by your light, keeper.' },
  ],
  sera: [
    { once: 'hulk', when: (s) => s.hulkFelled, text: 'Word reached the court before you did, keeper: the mountain is felled. Even my fan is impressed. Do not let it go to your head.' },
    { once: 'end', when: (s) => s.shards >= 3, text: 'Three shards, keeper. The court can count. Finish it — and when the beacon burns, remember who tolerated you first.' },
    { when: (s) => isBloodMoon(s) && isNight(s), text: 'A red moon over my ruins. Hold your light high tonight — the court is watching, and the court does not watch just anyone.' },
    { when: (s) => s.aidCalled, text: 'You blew the horn, and the Hollow answered. Even the moon-court heard it. Power, keeper, is mostly being owed favours.' },
    { when: (s) => profRank(s, 'cook') >= 1, text: 'They tell me you cook now, keeper. A keeper with a trade is a keeper who stays. How… settled of you.' },
  ],
  yuki: [
    { when: (s) => isBloodMoon(s), text: 'The moon is red tonight. I shall ring the bell twice — once for the frost, and once for whoever is walking in it. That is you, keeper.' },
    { when: (s) => s.weather === 'fog', text: 'Fog on the shrine road. The frost does not mind being unseen, keeper. It minds being unheard. Ring something.' },
    { when: (s) => profRank(s, 'fisher') >= 1, text: 'Aurelia writes that you fish now. The shrine approves of patience, keeper. It is most of what we practice.' },
  ],
  sally: [
    { when: (s) => profRank(s, 'cook') >= 1, text: 'Smelled your cooking from the dunes, keeper. Getting better. The pot promotes those who feed it — I taught you that.' },
    { when: (s) => s.aidCalled, text: 'Heard the horn, keeper. Even my caravan stood still for it. The Hollow answers its friends — and charges the rest double.' },
    { when: (s) => s.weather === 'emberfall', text: 'Embers falling, keeper! The dunes sweep them up for tinder. Free stock, falling from the sky — my favourite kind.' },
  ],
  lunara: [
    { once: 'end', when: (s) => s.shards >= 3, text: 'Three shards, keeper. The moon’s ledger is nearly balanced. Carry them home — I should like to watch the beacon learn your name.' },
    { when: (s) => profRank(s, 'fisher') >= 3, text: 'You fish the pond with a master’s patience now. If the silver one comes to your line, keeper — the moon would not begrudge me a gift of it.' },
    { when: (s) => isBloodMoon(s), text: 'A red moon is the moon in a temper, keeper. I keep its accounts on such nights, and I keep them closed.' },
  ],
  sylvaris: [
    { once: 'hulk', when: (s) => s.hulkFelled, text: 'The wood felt the mountain fall, keeper — a silence where its footsteps were. The rangers will drink to you. Quietly. We do everything quietly.' },
    { when: (s) => profRank(s, 'engineer') >= 1, text: 'Your works stand straighter these days, keeper. The wood notices carpentry. It notices everything, eventually.' },
    { when: (s) => s.weather === 'fog', text: 'Fog in Emberwood is the wood thinking, keeper. Walk where it thinks least.' },
  ],
  kaelith: [
    { when: (s) => profRank(s, 'merchant') >= 1, text: 'Word in the Market: the keeper trades like family now. My teaching, keeper. I take full credit, and a small commission of pride.' },
    { when: (s) => s.aidCalled, text: 'The horn, keeper. Even the Market stopped haggling to listen. A call answered is a debt the whole Hollow cosigns.' },
    { when: (s) => isBloodMoon(s) && isNight(s), text: 'Red moon, red prices, keeper. Everything costs more when the mountain walks. Everything except my regard, which is priceless and therefore unsold.' },
  ],
  aurelia: [
    { when: (s) => profRank(s, 'fisher') >= 1, text: 'From the tower I watch you fish, keeper. Such patience, for a creature of the ground. The pond is deciding about you. It decides slowly.' },
    { when: (s) => s.weather === 'rain', text: 'Rain, keeper! The sky is doing its one trick again. From up here it is all silver. From down there, I gather, it is mostly wet.' },
    { when: (s) => s.aidCalled, text: 'I heard the horn from the tower, keeper. The wind carried it everywhere at once. Even the factions pretend not to listen. They listen.' },
  ],
  faylith: [
    { when: (s) => s.weather === 'emberfall', text: 'Embers are falling, keeper! The fireflies are beside themselves — cousins, visiting from the sky. The glade is hosting. I am exhausted and delighted.' },
    { when: (s) => profRank(s, 'herbalist') >= 2, text: 'You plant gardens now, keeper. The glade has Opinions about gardens. Mostly fond ones. Grow something pink for me.' },
    { when: (s) => isBloodMoon(s), text: 'The moon is red and the fireflies are hiding under the toadstools, keeper. Even queens keep small hours on red nights.' },
  ],
  kaida: [
    { once: 'hulk', when: (s) => s.hulkFelled, text: 'So. The mountain is felled, and by your hand. The Kin will hear of it from me, keeper — and the Kin do not impress easily.' },
    { when: (s) => profRank(s, 'engineer') >= 1, text: 'An engineer’s hands, keeper. I can tell by the walls. Walls are arguments the night cannot answer — make more of them.' },
    { when: (s) => isBloodMoon(s), text: 'A red night comes, keeper. Stoke your fires and walk tall. If the mountain takes my dare again, you know where it walks.' },
  ],
  sessha: [
    { once: 'nerissa', when: (s) => s.lostState.nerissa === 'converted', text: 'Nerissa sings in the pond now, and the fen hums along. You did that, keeper. The coil remembers its debts.' },
    { when: (s) => s.weather === 'rain', text: 'Rain on the pool, keeper. The fen is drinking. Walk soft — everything here is listening with its skin.' },
    { when: (s) => profRank(s, 'herbalist') >= 1, text: 'Moss writes that your hands are learning the green trade. The fen approves, keeper. It told me so in mushrooms.' },
  ],
};
// The remarks a conversation opens with, beyond the social pattern: the
// once-ever event words first, then — once a day — one topical word.
function extraLines(s, id) {
  const out = [];
  const list = REACTIVE[id] || [];
  for (const r of list) {
    if (r.once && !s.eventSeen[id + ':' + r.once] && r.when(s)) {
      s.eventSeen[id + ':' + r.once] = true;
      out.push(r.text);
    }
  }
  if (out.length < 2 && s.reactDay[id] !== s.day) {
    for (const r of list) {
      if (r.once) continue;
      if (r.when(s)) { out.push(r.text); s.reactDay[id] = s.day; break; }
    }
  }
  return out;
}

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
        gainAffinity(st, 'moss', 20);
        awardPoint(st, 'an errand done');
        changeRep(st, { wilds: 15 });
        bondEcho(st, 'moss'); // word of an errand done travels along her bonds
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
  // the quest is done: first the society scenes, then her stew — always on,
  // at two sticks a bowl (one, for a Close friend of the garden)
  if (learnProfScene(s, 'herbalist')) return;
  if (devotedScene(s, 'moss')) return;
  if (giftScene(s, 'moss')) return;
  if (npcGiftScene(s, 'moss')) return;
  if (alliedTradeScene(s, 'moss')) return;
  // once a day, before the stew, the garden talks — Moss's warmer words,
  // like everyone else's, are a daily kindness (see socialLines)
  if (s.socialDay.moss !== s.day) {
    const line = MOSS_ROTATE[s.npc.mossTalk % MOSS_ROTATE.length];
    openDialogue(s, 'MOSS', '#7dd87d', socialLines(s, 'moss', line), (st) => { st.npc.mossTalk++; st.socialDay.moss = st.day; });
    return;
  }
  if (isWaryTo(s, 'moss')) {
    openDialogue(s, 'MOSS', '#7dd87d', [
      'The pot is off the fire for you today, keeper. Word travels, even to gardens.',
    ]);
    return;
  }
  const stewCost = s.affinity.moss >= 50 ? 1 : 2;
  if (s.inv.wood >= stewCost) {
    openDialogue(s, 'MOSS', '#7dd87d', [
      stewCost === 1
        ? 'One stick for you, friend of the garden — the pot is generous to its own.'
        : 'Two sticks of wood for a bowl of my stew, whenever you’re peckish.',
    ], (st) => {
      st.inv.wood -= stewCost;
      st.player.hunger = 100;
      st.player.hp = Math.min(maxHpOf(st), st.player.hp + (isFriendlyTo(st, 'moss') ? 15 : 10) + 5); // her Warm Hearth: the pot mends more than the recipe says
      gainAffinity(st, 'moss', 3);
      gainRepEcho(st, 'wilds', 2); // a repeatable gain: the web's rivalry rule applies
      addFloater(st, st.player.x, st.player.y - 44, 'Moss’s stew — hunger restored', '#ffd98a');
      SFX.eat();
    });
  } else {
    openDialogue(s, 'MOSS', '#7dd87d', [
      stewCost === 1
        ? 'No wood, no stew, keeper. Just the one stick, for you.'
        : 'No wood, no stew, keeper. Two sticks is all I ask.',
    ]);
  }
}

function talkBram(s) {
  // The hidden door: a keeper who has mastered an arm outside their calling
  // comes to the old keeper in the night, and Bram — who walked every path
  // the Hollow offers, in forty years of carrying the light — opens it.
  if (s.classEvent) {
    const type = s.classEvent;
    const target = CLASS_BY_ID[WEAPON_CLASS[type]];
    const tn = WEAPON_TYPE_NAMES[type];
    openDialogue(s, 'BRAM', '#c7d6ea', [
      `Your hands have learned the ${tn}, child — learned it past the point your calling allows. I know that look. I wore it, four paths over.`,
      `The Hollow is offering you a door, and doors here open once. Walk it, and you are a ${target.name} from this night on — your old path behind you, your mastery kept.`,
      `Refuse it, and keep your path — but the ${tn} will sit in your hands as a second signature, full-weighted, forever. Choose when my words end: 1 for the new path, 2 for the second signature.`,
    ], (st) => {
      st.pendingChoice = { type };
      st.classEvent = null;
      addFloater(st, st.player.x, st.player.y - 58, `1 — become the ${target.name} · 2 — a second signature`, '#ffe98a');
    });
    return;
  }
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
    // on later nights the old keeper talks — of the guilds the keepers
    // kept, and of the war that was a queue — one memory a night
    if (s.bramLoreDay !== s.day) {
      lines.push(BRAM_LORE[s.npc.bramTalk % BRAM_LORE.length]);
      s.npc.bramTalk++;
      s.bramLoreDay = s.day;
    }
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
        gainAffinity(st, 'sera', 20);
        awardPoint(st, 'an errand done');
        changeRep(st, { court: 15, umbral: -5, altar: -3 }); // the Court rises; its rivals note it
        bondEcho(st, 'sera');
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
  if (devotedScene(s, 'sera')) return;
  if (giftScene(s, 'sera')) return;
  if (npcGiftScene(s, 'sera')) return;
  if (alliedTradeScene(s, 'sera')) return;
  const line = SERA_ROTATE[n.seraTalk % SERA_ROTATE.length];
  openDialogue(s, 'SERAPHINE', '#e56bb1', socialLines(s, 'sera', line), (st) => { st.npc.seraTalk++; st.socialDay.sera = st.day; });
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
        gainAffinity(st, 'yuki', 20);
        awardPoint(st, 'an errand done');
        changeRep(st, { shrine: 15 });
        bondEcho(st, 'yuki');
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
  // the bell is rung: the Devoted scene first, then the shrine brews — one
  // petal, one pot of tea (and for the Close, a moment's sitting that mends)
  if (devotedScene(s, 'yuki')) return;
  if (s.inv.moonpetal >= 1) {
    if (isWaryTo(s, 'yuki')) {
      openDialogue(s, 'YUKI', '#bcd8f5', [
        'The shrine is not brewing for you today, keeper. Come back when the frost between us thaws.',
      ]);
      return;
    }
    const closeYuki = s.affinity.yuki >= 50;
    openDialogue(s, 'YUKI', '#bcd8f5', [
      closeYuki
        ? 'Sit a moment — properly, this time. One petal, one pot, and the shrine insists you rest.'
        : 'Sit a moment. One petal, one pot — the shrine brews for keepers.',
    ], (st) => {
      st.inv.moonpetal -= 1;
      st.inv.tea++;
      if (closeYuki) st.player.hp = Math.min(maxHpOf(st), st.player.hp + 15);
      if (isFriendlyTo(st, 'yuki')) st.ember = Math.min(EMBER_MAX, st.ember + 15);
      gainAffinity(st, 'yuki', 3);
      gainRepEcho(st, 'shrine', 2); // a repeatable gain: the web's rivalry rule applies
      addFloater(st, st.player.x, st.player.y - 44, '+1 Spirit Tea', '#dceeff');
      SFX.cook();
    });
    return;
  }
  if (giftScene(s, 'yuki')) return;
  if (npcGiftScene(s, 'yuki')) return;
  if (alliedTradeScene(s, 'yuki')) return;
  const line = YUKI_ROTATE[n.yukiTalk % YUKI_ROTATE.length];
  openDialogue(s, 'YUKI', '#bcd8f5', socialLines(s, 'yuki', line), (st) => { st.npc.yukiTalk++; st.socialDay.yuki = st.day; });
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
      if (isWaryTo(s, 'sally')) {
        openDialogue(s, 'SALLY', '#f0a35e', [
          'Not today, keeper. Word travels the dunes, and the word on you is poor.',
        ]);
        return;
      }
      openDialogue(s, 'SALLY', '#f0a35e', [
        'Hold it up when the night won’t end. X marks the dawn, keeper.',
      ], (st) => {
        st.inv.stone -= 3;
        st.inv.glass++;
        st.npc.sallyTraded = true;
        gainAffinity(st, 'sally', 3);
        changeRep(st, { scavengers: 2 });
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
  // the glass is sold: the society scenes, then it's cakes — two stones a
  // slice (one, at family price), while stones last
  if (learnProfScene(s, 'cook')) return;
  if (devotedScene(s, 'sally')) return;
  if (giftScene(s, 'sally')) return;
  if (npcGiftScene(s, 'sally')) return;
  if (alliedTradeScene(s, 'sally')) return;
  const cakeCost = s.affinity.sally >= 50 ? 1 : 2;
  if (s.inv.stone >= cakeCost) {
    if (isWaryTo(s, 'sally')) {
      openDialogue(s, 'SALLY', '#f0a35e', [
        'Not today, keeper. Word travels the dunes, and the word on you is poor.',
      ]);
      return;
    }
    openDialogue(s, 'SALLY', '#f0a35e', [
      cakeCost === 1
        ? 'One stone for you, keeper — family price on the cakes. Warm as a dune at noon.'
        : 'Two stones, one Spice Cake. Warm as a dune at noon, keeper.',
    ], (st) => {
      st.inv.stone -= cakeCost;
      st.inv.cake++;
      if (isFriendlyTo(st, 'sally')) st.inv.berries++;
      gainAffinity(st, 'sally', 3);
      gainRepEcho(st, 'scavengers', 2); // a repeatable gain: the web's rivalry rule applies
      addFloater(st, st.player.x, st.player.y - 44, '+1 Spice Cake', '#ffd98a');
      SFX.pickup();
    });
    return;
  }
  const line = SALLY_ROTATE[n.sallyTalk % SALLY_ROTATE.length];
  openDialogue(s, 'SALLY', '#f0a35e', socialLines(s, 'sally', line), (st) => { st.npc.sallyTalk++; st.socialDay.sally = st.day; });
}

function talkLunara(s) {
  const n = s.npc;
  if (!n.metLunara) {
    openDialogue(s, 'LUNARA', '#c9bff0', [
      'The moon keeps what the sun forgets, keeper.',
      'Two moonpetals on my altar, and I will veil your lantern in moonlight.',
    ], (st) => { st.npc.metLunara = true; st.npc.questLunara = 'active'; });
    return;
  }
  if (n.questLunara === 'active') {
    if (s.inv.moonpetal >= 2) {
      openDialogue(s, 'LUNARA', '#c9bff0', [
        'Walk veiled. The dark will mistake you for its own.',
      ], (st) => {
        st.inv.moonpetal -= 2;
        st.moonveil = true;
        st.npc.questLunara = 'done';
        gainAffinity(st, 'lunara', 20);
        awardPoint(st, 'an errand done');
        changeRep(st, { altar: 15, court: -5 }); // the moon rises; the Court notes its rival's gain
        bondEcho(st, 'lunara');
        burst(st, st.player.x, st.player.y - 14, '#d8d2ff', 14, 60);
        addFloater(st, st.player.x, st.player.y - 44, 'Moonveil Charm — lantern +15% by night', '#ddd8ff');
        SFX.shard();
        pipCelebrate(st);
      });
    } else {
      openDialogue(s, 'LUNARA', '#c9bff0', [
        'Two moonpetals, keeper. The altar is patient; the moon taught it how.',
      ]);
    }
    return;
  }
  if (devotedScene(s, 'lunara')) return;
  if (giftScene(s, 'lunara')) return;
  if (npcGiftScene(s, 'lunara')) return;
  if (alliedTradeScene(s, 'lunara')) return;
  const line = LUNARA_ROTATE[n.lunaraTalk % LUNARA_ROTATE.length];
  openDialogue(s, 'LUNARA', '#c9bff0', socialLines(s, 'lunara', line), (st) => { st.npc.lunaraTalk++; st.socialDay.lunara = st.day; });
}

// Sylvaris's trial is counted in felled dark: shades, wraiths and lurkers
// the keeper's own Ember Bolt has unmade since she set the terms.
const sylvarisProgress = (s) => Math.min(3, s.boltKills - s.npc.boltBase);

function talkSylvaris(s) {
  const n = s.npc;
  if (!n.metSylvaris) {
    openDialogue(s, 'SYLVARIS', '#8fce62', [
      'Soft feet, keeper. The wood is listening.',
      'Show me your light bites. Fell 3 shades with your Ember Bolt, and my quiver is yours.',
    ], (st) => { st.npc.metSylvaris = true; st.npc.questSylvaris = 'active'; st.npc.boltBase = st.boltKills; });
    return;
  }
  if (n.questSylvaris === 'active') {
    if (sylvarisProgress(s) >= 3) {
      openDialogue(s, 'SYLVARIS', '#8fce62', [
        'There. Let the light fly cheaper, and oftener.',
      ], (st) => {
        st.quiver = true;
        st.npc.questSylvaris = 'done';
        gainAffinity(st, 'sylvaris', 20);
        awardPoint(st, 'an errand done');
        changeRep(st, { rangers: 15 });
        bondEcho(st, 'sylvaris');
        burst(st, st.player.x, st.player.y - 14, '#b7e39a', 14, 60);
        addFloater(st, st.player.x, st.player.y - 44, 'Ranger’s Quiver — Ember Bolt costs 15', '#cdeeb4');
        SFX.shard();
        pipCelebrate(st);
      });
    } else {
      openDialogue(s, 'SYLVARIS', '#8fce62', [
        `${sylvarisProgress(s)} of 3, keeper. The wood is patient.`,
      ]);
    }
    return;
  }
  if (devotedScene(s, 'sylvaris')) return;
  if (giftScene(s, 'sylvaris')) return;
  if (npcGiftScene(s, 'sylvaris')) return;
  if (alliedTradeScene(s, 'sylvaris')) return;
  const line = SYLVARIS_ROTATE[n.sylvarisTalk % SYLVARIS_ROTATE.length];
  openDialogue(s, 'SYLVARIS', '#8fce62', socialLines(s, 'sylvaris', line), (st) => { st.npc.sylvarisTalk++; st.socialDay.sylvaris = st.day; });
}

function talkKaelith(s) {
  const n = s.npc;
  if (!n.metKaelith) {
    openDialogue(s, 'KAELITH', '#9a86e0', [
      'Kaelith deals in what the night is worth. Tonight, keeper, that is sight.',
      'Three moonpetals buy one Umbral Draught — two, for family. Drink it, and the dark forgets how to be dark, for a while.',
    ], (st) => { st.npc.metKaelith = true; });
    return;
  }
  // the Devoted scene first; then no quest, no fuss: the trade stands
  // whenever the petals are in hand — and his first bargain is an event.
  // His Shrewdness sets the price: three petals to a stranger's keeper,
  // two to family — and one of those back besides, at Close.
  if (learnProfScene(s, 'merchant')) return;
  if (devotedScene(s, 'kaelith')) return;
  const draughtCost = s.affinity.kaelith >= 50 ? 2 : 3;
  if (s.inv.moonpetal >= draughtCost) {
    if (isWaryTo(s, 'kaelith')) {
      openDialogue(s, 'KAELITH', '#9a86e0', [
        'The stall is open, keeper, but not to you. The Market has heard things.',
      ]);
      return;
    }
    const closeKaelith = s.affinity.kaelith >= 50;
    openDialogue(s, 'KAELITH', '#9a86e0', [
      closeKaelith
        ? 'Two petals, one draught — and one petal back, for family. Drink deep, keeper.'
        : 'Three petals, one draught. Drink deep, keeper — the night is prettier than it pretends.',
    ], (st) => {
      st.inv.moonpetal -= draughtCost;
      st.inv.draught++;
      if (closeKaelith) st.inv.moonpetal++; // one back, for family
      if (isFriendlyTo(st, 'kaelith')) st.ember = Math.min(EMBER_MAX, st.ember + 25); // a taste on the house
      gainAffinity(st, 'kaelith', 3);
      if (!st.kaelithDealt) { st.kaelithDealt = true; changeRep(st, { umbral: 10, court: -4 }); }
      else gainRepEcho(st, 'umbral', 2); // repeat bargains are repeatable gains: the web's rule applies
      addFloater(st, st.player.x, st.player.y - 44, '+1 Umbral Draught — drink for Night Sight', '#cfc4ff');
      SFX.pickup();
    });
    return;
  }
  if (giftScene(s, 'kaelith')) return;
  if (npcGiftScene(s, 'kaelith')) return;
  if (alliedTradeScene(s, 'kaelith')) return;
  const line = KAELITH_ROTATE[n.kaelithTalk % KAELITH_ROTATE.length];
  openDialogue(s, 'KAELITH', '#9a86e0', socialLines(s, 'kaelith', line), (st) => { st.npc.kaelithTalk++; st.socialDay.kaelith = st.day; });
}

function talkAurelia(s) {
  const n = s.npc;
  if (!n.metAurelia) {
    openDialogue(s, 'AURELIA', '#a8d8f0', [
      'From up there, your lantern is the only polite light left.',
      'The shrine maiden’s tea, keeper. One cup, and I will teach your feet the wind.',
    ], (st) => { st.npc.metAurelia = true; st.npc.questAurelia = 'active'; });
    return;
  }
  if (n.questAurelia === 'active') {
    if (s.inv.tea >= 1) {
      openDialogue(s, 'AURELIA', '#a8d8f0', [
        'There — walk like you mean to fly.',
      ], (st) => {
        st.inv.tea -= 1;
        st.feather = true;
        st.npc.questAurelia = 'done';
        gainAffinity(st, 'aurelia', 20);
        awardPoint(st, 'an errand done');
        changeRep(st, { sky: 15 });
        bondEcho(st, 'aurelia');
        burst(st, st.player.x, st.player.y - 14, '#eaf6ff', 14, 60);
        addFloater(st, st.player.x, st.player.y - 44, 'Featherfall Charm — movement +10%', '#eaf6ff');
        SFX.shard();
        pipCelebrate(st);
      });
    } else {
      openDialogue(s, 'AURELIA', '#a8d8f0', [
        'One cup of the shrine’s tea, keeper. Yuki brews it for a moonpetal — even I pay my way, eventually.',
      ]);
    }
    return;
  }
  if (learnProfScene(s, 'fisher')) return;
  if (devotedScene(s, 'aurelia')) return;
  if (giftScene(s, 'aurelia')) return;
  if (npcGiftScene(s, 'aurelia')) return;
  if (alliedTradeScene(s, 'aurelia')) return;
  const line = AURELIA_ROTATE[n.aureliaTalk % AURELIA_ROTATE.length];
  openDialogue(s, 'AURELIA', '#a8d8f0', socialLines(s, 'aurelia', line), (st) => { st.npc.aureliaTalk++; st.socialDay.aurelia = st.day; });
}

function talkFaylith(s) {
  const n = s.npc;
  if (!n.metFaylith) {
    openDialogue(s, 'FAYLITH', '#f2a7d8', [
      'Oh! Oh my. A keeper, in my glade. The fireflies said someone tall was coming — they meant your light, of course.',
      'I am Faylith, keeper of this glade and queen of everything in it smaller than a mushroom. Which is nearly everything.',
      'Queens are hungry, keeper. Bring me a picnic fit for one: a Spice Cake, and a cup of the shrine’s Spirit Tea. Then the glade is yours, as it is mine.',
    ], (st) => { st.npc.metFaylith = true; st.npc.questFaylith = 'active'; });
    return;
  }
  if (n.questFaylith === 'active') {
    if (s.inv.cake >= 1 && s.inv.tea >= 1) {
      openDialogue(s, 'FAYLITH', '#f2a7d8', [
        'Cake AND tea. Oh, you spoil a queen.',
        'Then take the glade’s dust, keeper. The fireflies will walk with your light now — and nothing small and wild will fear you again.',
      ], (st) => {
        st.inv.cake--; st.inv.tea--;
        st.glimmer = true;
        st.npc.questFaylith = 'done';
        gainAffinity(st, 'faylith', 20);
        awardPoint(st, 'an errand done');
        changeRep(st, { glimmer: 15, umbral: -4 }); // the Glimmer Court rises; the Market, which bottles fireflies, notes it coldly
        bondEcho(st, 'faylith');
        shiftRel(st, 'glimmer', 'umbral', -1); // and the web itself remembers the quarrel
        st.inv.moonpetal++;
        burst(st, st.player.x, st.player.y - 14, '#f7c8e8', 14, 60);
        addFloater(st, st.player.x, st.player.y - 44, 'Glimmerdust — lantern +10%, and the wild things keep their calm · +1 Moonpetal', '#f7c8e8');
        SFX.shard();
        pipCelebrate(st);
      });
    } else {
      openDialogue(s, 'FAYLITH', '#f2a7d8', [
        'A Spice Cake, keeper, and the shrine’s tea. Sally bakes the one; Yuki brews the other. Even queens must wait on bakers.',
      ]);
    }
    return;
  }
  if (devotedScene(s, 'faylith')) return;
  if (giftScene(s, 'faylith')) return;
  if (npcGiftScene(s, 'faylith')) return;
  if (alliedTradeScene(s, 'faylith')) return;
  const line = FAYLITH_ROTATE[n.faylithTalk % FAYLITH_ROTATE.length];
  openDialogue(s, 'FAYLITH', '#f2a7d8', socialLines(s, 'faylith', line), (st) => { st.npc.faylithTalk++; st.socialDay.faylith = st.day; });
}

function talkKaida(s) {
  const n = s.npc;
  if (!n.metKaida) {
    openDialogue(s, 'KAIDA', '#e2603c', [
      'Stop there, little keeper. State your business on my road.',
      'I am Kaida, last of the Ember Kin on this side of the Hollow. The hoard behind me is mine. The road is mine. The mountain that walks on red nights — that, I will share.',
      'Fell the Ember Hulk, keeper, on a blood-moon night, and bring me the tale. Then we will talk of what my regard is worth.',
    ], (st) => { st.npc.metKaida = true; st.npc.questKaida = 'active'; });
    return;
  }
  if (n.questKaida === 'active') {
    openDialogue(s, 'KAIDA', '#e2603c', [
      'The mountain walks on red nights, keeper — every third one, when the moon is honest. My regard is not given for errands half-run.',
    ]);
    return;
  }
  if (n.questKaida === 'ready') {
    openDialogue(s, 'KAIDA', '#e2603c', [
      'You smell of basalt and victory. The mountain is felled, then.',
      'Take my regard, keeper. Fire will know you for kin now — yours will bite deeper, and the mountain’s kin will bite you softer.',
    ], (st) => {
      st.dscale = true;
      st.npc.questKaida = 'done';
      gainAffinity(st, 'kaida', 20);
      awardPoint(st, 'an errand done');
      changeRep(st, { emberkin: 15, shrine: -5 }); // the Kin rise; the Shrine, which has never forgiven fire, notes it
      bondEcho(st, 'kaida');
      shiftRel(st, 'shrine', 'emberkin', -1); // frost and fire, one step colder in the web
      st.inv.roast++;
      burst(st, st.player.x, st.player.y - 14, '#ff9a5c', 14, 60);
      addFloater(st, st.player.x, st.player.y - 44, 'Dragonscale — your fire bites +20%, the Hulk’s slam lands softer · +1 Roast', '#ffb98a');
      SFX.shard();
      pipCelebrate(st);
    });
    return;
  }
  if (learnProfScene(s, 'engineer')) return;
  if (devotedScene(s, 'kaida')) return;
  if (giftScene(s, 'kaida')) return;
  if (npcGiftScene(s, 'kaida')) return;
  if (alliedTradeScene(s, 'kaida')) return;
  const line = KAIDA_ROTATE[n.kaidaTalk % KAIDA_ROTATE.length];
  openDialogue(s, 'KAIDA', '#e2603c', socialLines(s, 'kaida', line), (st) => { st.npc.kaidaTalk++; st.socialDay.kaida = st.day; });
}

// Sessha, the lamia of Mirefen: the Wilds' second face, coiled at her
// steaming pool among the mushrooms. She answers to the Hollow Wilds in
// the ledgers — Moss still leads them when the horn calls — and her
// errand is a fen creature's: a taste of the pond and of the moon.
function talkSessha(s) {
  const n = s.npc;
  if (!n.metSessha) {
    openDialogue(s, 'SESSHA', '#63c98a', [
      'A keeper, come down to the water. Mind the bright caps, keeper — in my fen, what glows is either food or a warning, and I am both.',
      'I am Sessha. The coil of this pool, the keeper of its steam. Moss gardens the Wilds above the water; I am what the Wilds keep below it.',
      'A hundred years of fen-water leaves a serpent particular, keeper. Bring me a Grilled Fish from the pond, and a cup of Moonpetal Tea from the altar — a hot meal and a bright one. Then the fen is yours, as it is mine.',
    ], (st) => { st.npc.metSessha = true; st.npc.questSessha = 'active'; });
    return;
  }
  if (n.questSessha === 'active') {
    if (s.inv.grilled >= 1 && s.inv.moontea >= 1) {
      openDialogue(s, 'SESSHA', '#63c98a', [
        'Fish, still warm from the fire — and the moon, in a cup. You cook like the fen raised you, keeper.',
        'Then take the coil’s blessing. What bites in my water carries my own blood’s argument — and after today, it will not argue with you.',
      ], (st) => {
        st.inv.grilled--; st.inv.moontea--;
        st.serpent = true;
        st.npc.questSessha = 'done';
        gainAffinity(st, 'sessha', 20);
        awardPoint(st, 'an errand done');
        changeRep(st, { wilds: 12, umbral: -3 }); // the Wilds rise; the Market, which sells its antidotes dear, notes the coil's free pharmacy coldly
        bondEcho(st, 'sessha');
        st.inv.mushroom += 2;
        burst(st, st.player.x, st.player.y - 14, '#63c98a', 14, 60);
        addFloater(st, st.player.x, st.player.y - 44, 'Serpent’s Blessing — a stinger’s venom can no longer touch you · +2 Mirefen Mushrooms', '#63c98a');
        SFX.shard();
        pipCelebrate(st);
      });
    } else {
      openDialogue(s, 'SESSHA', '#63c98a', [
        'A Grilled Fish, keeper — the pond gives them, and fire finishes them — and Moonpetal Tea, brewed from a petal at any campfire. The coil is patient. The coil is also hungry.',
      ]);
    }
    return;
  }
  if (devotedScene(s, 'sessha')) return;
  if (giftScene(s, 'sessha')) return;
  if (npcGiftScene(s, 'sessha')) return;
  if (alliedTradeScene(s, 'sessha')) return;
  const line = SESSHA_ROTATE[n.sesshaTalk % SESSHA_ROTATE.length];
  openDialogue(s, 'SESSHA', '#63c98a', socialLines(s, 'sessha', line), (st) => { st.npc.sesshaTalk++; st.socialDay.sessha = st.day; });
}

// A Lost One, beaten down to wavering, can be spoken to. With her gift in
// hand the conversation ends in conversion; without it, she tells the
// keeper what she craves and kneels on until dawn.
function talkLost(s) {
  const lo = s.lostActive;
  if (!lo || lo.state !== 'wavering') return;
  const def = lo.def;
  if (s.inv[def.gift] > 0) {
    openDialogue(s, def.name.toUpperCase(), def.color, [
      def.waverLine, ...def.convertLines,
    ], (st) => convertLost(st, lo));
  } else {
    openDialogue(s, def.name.toUpperCase(), def.color, [def.waverLine, def.craveLine]);
  }
  if (s.dialogue) s.dialogue.raceLine = raceLineFor(def.id); // her blood and her nature, worn openly even kneeling
}

function convertLost(s, lo) {
  const def = lo.def;
  s.inv[def.gift]--;
  s.lostState[def.id] = 'converted';
  s.allies.push({
    id: def.id, def, color: def.color, state: 'ally',
    x: lo.x, y: lo.y, vx: 0, vy: 0, atkCd: 1.4,
    phase: lo.phase, dir: lo.dir, flash: 0,
    level: 1, xp: 0, // her own road of growth begins at the keeper's side (part 4)
  });
  s.lostActive = null;
  burst(s, lo.x, lo.y - 10, def.color, 18, 80);
  burst(s, lo.x, lo.y - 10, '#ffe9a8', 10, 60);
  addFloater(s, lo.x, lo.y - 54, `${def.name} joins you`, def.color);
  awardPoint(s, 'a soul won over');
  gainXP(s, XP_GAIN.conversion); // a soul won over is the Hollow's hardest lesson, and pays like it
  unlockAttune(s, 'earth'); // a fate decided: the Hollow notices, either way it falls
  if (LOST_ONES.every((d) => s.lostState[d.id] !== 'waiting')) unlockAttune(s, 'dark'); // all three fates written: the dark itself answers
  // and a won-over soul does not come empty-handed: each carries an arm of
  // her old hunting life, and lays it — a little sheepishly — at your feet
  const giftArm = def.id === 'mireille' ? 'crimson-bow' : def.id === 'nerissa' ? 'siren-spear' : 'cinder-rod';
  if (!s.gear.owned[giftArm]) {
    s.gear.owned[giftArm] = true;
    addFloater(s, s.player.x, s.player.y - 76, `${def.name} gives you the ${GEAR[giftArm].name}`, def.color);
  }
  // a soul won over is a diplomatic fact: her kin rejoice, her creditors
  // and old enemies take note — each of the three moves different factions
  if (def.id === 'nerissa') changeRep(s, { altar: 8, shrine: 4, umbral: -4, glimmer: 3 }); // the Glimmer Court delights in a song set free
  else if (def.id === 'mireille') changeRep(s, { rangers: 6, court: 4, altar: -3 });
  else changeRep(s, { court: 5, umbral: 5, altar: -4, shrine: -4, emberkin: 5 }); // lilith — and the Ember Kin approve of a fire-sister won over
  // the web moves with her fate: her bonds warm, and the factions her
  // freedom touches draw a step closer in their own account
  lostBondShift(s, def.id, true);
  if (def.id === 'nerissa') shiftRel(s, 'altar', 'glimmer', 1);
  else if (def.id === 'mireille') shiftRel(s, 'rangers', 'court', 1);
  else shiftRel(s, 'umbral', 'emberkin', 1);
  if (LOST_ONES.every((d) => s.lostState[d.id] === 'converted')) unlockFeat(s, 'peacemaker'); // all three souls won over: the Hollow keeps the count
  SFX.shard();
  pipCelebrate(s);
}

function banishLost(s) {
  const lo = s.lostActive;
  if (!lo) return;
  s.lostState[lo.def.id] = 'banished';
  burst(s, lo.x, lo.y - 8, '#565d6e', 16, 60);
  burst(s, lo.x, lo.y - 8, lo.def.color, 8, 44);
  addFloater(s, lo.x, lo.y - 48, `${lo.def.name} fades from the Hollow, unreconciled`, '#9aa4b5');
  // and a soul refused is a diplomatic fact too: her kin grieve it, and the
  // Wilds — who take in everything — count it plain cruelty
  if (lo.def.id === 'nerissa') changeRep(s, { altar: -10, shrine: -5, wilds: -4 });
  else if (lo.def.id === 'mireille') changeRep(s, { rangers: -8, court: -5, wilds: -4 });
  else changeRep(s, { umbral: -6, court: -4, wilds: -4 }); // lilith
  lostBondShift(s, lo.def.id, false); // her friends grieve it, and say so
  unlockFeat(s, 'banisher');
  unlockAttune(s, 'earth'); // a fate decided: the Hollow notices, either way it falls
  if (LOST_ONES.every((d) => s.lostState[d.id] !== 'waiting')) unlockAttune(s, 'dark'); // all three fates written: the dark itself answers
  s.lostActive = null;
  SFX.death();
}

function fleeLost(s) {
  const lo = s.lostActive;
  if (!lo) return;
  s.lostState[lo.def.id] = 'waiting'; // she may come hunting another night
  burst(s, lo.x, lo.y - 8, '#6a7080', 12, 55);
  addFloater(s, lo.x, lo.y - 48, `${lo.def.name} slips away with the dawn`, '#b9c4de');
  s.lostActive = null;
}

// The only road by which a Lost One takes harm. While she still hunts, no
// blow can take her past wavering — the Hollow insists the keeper choose.
// Once she kneels, though, further harm is a choice too, and final.
function damageLost(s, dmg) {
  const lo = s.lostActive;
  if (!lo) return;
  lo.flash = 0.18;
  if (lo.state === 'wavering') {
    lo.hp -= dmg;
    if (lo.hp <= 0) banishLost(s);
    return;
  }
  lo.hp -= dmg;
  if (lo.hp <= lo.maxHp * 0.25) {
    lo.hp = Math.max(lo.hp, lo.maxHp * 0.05);
    lo.state = 'wavering';
    lo.atkCd = 0; lo.songCd = 0; lo.bombCd = 0; lo.teleCd = 0;
    addFloater(s, lo.x, lo.y - 54, `${lo.def.name} wavers — her strength fails`, '#e8e2d0');
    announce(s, `${lo.def.name}, ${lo.def.title}, wavers…`);
    SFX.dusk();
  }
}

function startTalk(s, near) {
  const kind = near.kind;
  s.trade = null; s.aidOpen = false; // a conversation folds every panel away
  // Diplomacy first: a faction that hates the keeper will not parley at
  // all — no errand, no trade, no warmth, only the refusal.
  if (NPC_SOCIAL[kind] && isHostileTo(s, kind)) {
    const soc = NPC_SOCIAL[kind];
    openDialogue(s, soc.name.toUpperCase(), soc.color, [AFFINITY_DATA[kind].refusal]);
    s.dialogue.npcId = kind;
    s.dialogue.raceLine = raceLineFor(kind);
    return;
  }
  if (kind === 'lost') talkLost(s);
  else if (near.kind === 'moss') talkMoss(s);
  else if (near.kind === 'bram') talkBram(s);
  else if (near.kind === 'sera') talkSera(s);
  else if (near.kind === 'yuki') talkYuki(s);
  else if (near.kind === 'sally') talkSally(s);
  else if (near.kind === 'lunara') talkLunara(s);
  else if (near.kind === 'sylvaris') talkSylvaris(s);
  else if (near.kind === 'kaelith') talkKaelith(s);
  else if (near.kind === 'aurelia') talkAurelia(s);
  else if (near.kind === 'faylith') talkFaylith(s);
  else if (near.kind === 'kaida') talkKaida(s);
  else if (near.kind === 'sessha') talkSessha(s);
  else if (near.kind === 'tablet') {
    const id = near.tablet.id;
    const lines = [...TABLET_LINES[id]];
    const firstRead = !s.tabletsRead[id];
    // The third distinct tablet read wakes the lantern's oldest art.
    const completes = firstRead && s.tabletsRead.filter(Boolean).length === 2;
    if (completes) lines.push('…and the last keeper’s art wakes in your lantern: SURGE.');
    openDialogue(s, 'KEEPER’S TABLET', '#aab0b9', lines, (st) => {
      const firstEver = firstRead && !st.tabletsRead.some(Boolean); // the first stone the keeper ever reads
      st.tabletsRead[id] = true;
      if (firstEver) unlockAttune(st, 'water'); // the first Tablet's lesson is the tide's
      if (completes) {
        st.surgeUnlocked = true;
        addFloater(st, st.player.x, st.player.y - 48, 'Lantern Surge learned — Space', '#ffe9a8');
        burst(st, st.player.x, st.player.y - 12, '#ffd98a', 16, 70);
        SFX.surge();
      }
    });
  }
  if (kind === 'bram' && s.dialogue) s.dialogue.raceLine = raceLineFor('bram'); // a ghost wears his nature too
  // Society's bookkeeping: the dialogue wears its affinity on its header,
  // and a real conversation — the first of the day — warms a person a
  // little (+2). Everything else the ledgers earn is earned inside the talk.
  if (NPC_SOCIAL[kind] && s.dialogue) {
    s.dialogue.npcId = kind;
    s.dialogue.raceLine = raceLineFor(kind);
    if (s.talkDay[kind] !== s.day) {
      s.talkDay[kind] = s.day;
      gainAffinity(s, kind, 2);
    }
  }
}

function computeNearNpc(s) {
  const p = s.player;
  // a kneeling Lost One outranks everyone: mercy's moment is short
  if (s.lostActive && s.lostActive.state === 'wavering'
    && dist(p.x, p.y, s.lostActive.x, s.lostActive.y) < 62) return { kind: 'lost' };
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
  if (lunaraPresent(s)) {
    const lp = lunaraPos(s);
    if (dist(p.x, p.y, lp.x, lp.y) < 60) return { kind: 'lunara' };
  }
  if (sylvarisPresent(s)) {
    const rp = sylvarisPos(s);
    if (dist(p.x, p.y, rp.x, rp.y) < 58) return { kind: 'sylvaris' };
  }
  if (kaelithPresent(s)) {
    const kp = kaelithPos(s);
    if (dist(p.x, p.y, kp.x, kp.y) < 58) return { kind: 'kaelith' };
  }
  if (aureliaPresent(s)) {
    const ap = aureliaPos(s);
    if (dist(p.x, p.y, ap.x, ap.y) < 66) return { kind: 'aurelia' };
  }
  if (faylithPresent(s)) {
    const fp = faylithPos(s);
    if (dist(p.x, p.y, fp.x, fp.y) < 60) return { kind: 'faylith' };
  }
  if (kaidaPresent(s)) {
    const kp2 = kaidaPos(s);
    if (dist(p.x, p.y, kp2.x, kp2.y) < 62) return { kind: 'kaida' };
  }
  if (sesshaPresent(s)) {
    const xp2 = sesshaPos(s);
    if (dist(p.x, p.y, xp2.x, xp2.y) < 62) return { kind: 'sessha' };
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
    // Glimmerdust on the keeper — or a Beast-Friend's nature — and the
    // Hollow's wildlife simply does not read the keeper as a threat
    if (pd < def.fleeR && !s.glimmer && !hasTrait(s, 'beastfriend')) { threat = p; td = pd; }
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
  // cultivation's small dividends: a ripened Pip (level 3) gathers the
  // drifting ember motes now and then and brings them home; at level 5
  // his glow itself feeds the lantern of a keeper who stands close
  if ((s.pipLevel || 1) >= 3) {
    s.pipMoteT = (s.pipMoteT ?? 5) - dt;
    if (s.pipMoteT <= 0) {
      s.pipMoteT = 7;
      if (s.rng.chance(0.55)) {
        s.ember = Math.min(EMBER_MAX, s.ember + 6);
        addFloater(s, pip.x, pip.y - 16, '+6 Emberlight — a mote, gathered', '#ffe98a');
        burst(s, pip.x, pip.y, '#ffe98a', 5, 35);
      }
    }
  }
  if ((s.pipLevel || 1) >= 5 && dist(pip.x, pip.y, p.x, p.y) < 90) {
    s.ember = Math.min(EMBER_MAX, s.ember + 2 * dt);
  }
}

// ---------------- the Lost Ones ----------------------------------------------
// Named, shade-touched characters — a blood-elf huntress, a deep-sea siren,
// an ember imp — who come hunting on successive nights from the second. They
// are people, not shades: light does not burn them and dawn does not kill
// them; it only sends them away, to try again another night.
function spawnLost(s, def) {
  const p = s.player;
  let x = 0, y = 0, placed = false;
  if (def.id === 'nerissa') {
    // the siren rises near her own element: the pond's shore, or the fen
    const pond = s.world.pond;
    for (let t = 0; t < 30 && !placed; t++) {
      const a = s.rng.range(0, Math.PI * 2);
      const nx = pond.x + Math.cos(a) * (pond.rx + s.rng.range(46, 170));
      const ny = pond.y + Math.sin(a) * (pond.ry + s.rng.range(36, 130));
      if (nx < 50 || nx > WORLD_W - 50 || ny < 50 || ny > WORLD_H - 50) continue;
      if (inPond(s.world, nx, ny, 4) || dist(nx, ny, p.x, p.y) < 330) continue;
      x = nx; y = ny; placed = true;
    }
    for (let t = 0; t < 30 && !placed; t++) {
      const nx = s.rng.range(70, WORLD_W - 70), ny = s.rng.range(70, WORLD_H - 70);
      if (biomeAt(s.world, nx, ny) !== 'mirefen') continue;
      if (inPond(s.world, nx, ny, 4) || dist(nx, ny, p.x, p.y) < 330) continue;
      x = nx; y = ny; placed = true;
    }
  }
  if (!placed) {
    for (let t = 0; t < 24 && !placed; t++) {
      const a = s.rng.range(0, Math.PI * 2), d = s.rng.range(380, 470);
      const nx = p.x + Math.cos(a) * d, ny = p.y + Math.sin(a) * d;
      if (nx < 50 || nx > WORLD_W - 50 || ny < 50 || ny > WORLD_H - 50) continue;
      if (inPond(s.world, nx, ny, 6)) continue;
      x = nx; y = ny; placed = true;
    }
  }
  if (!placed) { const [ex, ey] = shadeSpawnPos(s); x = ex; y = ey; }
  s.lostActive = {
    id: def.id, def, x, y, hp: def.hp, maxHp: def.hp, state: 'hostile',
    atkCd: 2.2, songCd: 3.2, bombCd: 2.6, teleCd: 3,
    dir: p.x >= x ? 1 : -1, flash: 0, phase: s.rng.range(0, 6.28),
  };
  s.lostNight = s.day;
  showToast(s, def.name.toUpperCase(), `${def.title} has come hunting`);
  burst(s, x, y - 10, def.color, 16, 70);
  SFX.growl();
}

// A step toward (or away from) a point, pond-shy unless told otherwise.
function lostStep(s, lo, tx, ty, speed, dt, away = false, overWater = false) {
  const d = dist(lo.x, lo.y, tx, ty) || 1;
  const sgn = away ? -1 : 1;
  const nx = lo.x + ((tx - lo.x) / d) * speed * dt * sgn;
  const ny = lo.y + ((ty - lo.y) / d) * speed * dt * sgn;
  if (overWater || !inPond(s.world, nx, lo.y, 2)) lo.x = nx;
  if (overWater || !inPond(s.world, lo.x, ny, 2)) lo.y = ny;
  lo.x = clamp(lo.x, 24, WORLD_W - 24);
  lo.y = clamp(lo.y, 24, WORLD_H - 24);
}

function updateLost(s, dt) {
  const lo = s.lostActive;
  if (!lo) return;
  const p = s.player;
  if (lo.flash > 0) lo.flash -= dt;
  lo.phase += dt;
  if (s.daylight > 0.35) { fleeLost(s); return; } // dawn sends her home, unharmed and unbowed
  const dP = dist(lo.x, lo.y, p.x, p.y);
  lo.dir = p.x >= lo.x ? 1 : -1;
  if (lo.state === 'wavering') return; // kneeling: the next move is the keeper's
  if (lo.id === 'mireille') {
    // the huntress keeps her distance and spends shadow instead of blood
    if (dP < 175) lostStep(s, lo, p.x, p.y, lo.def.speed, dt, true);
    else if (dP > 265) lostStep(s, lo, p.x, p.y, lo.def.speed, dt);
    else { // strafe, slow and sideways, like a drawn bow circling
      const px = -(p.y - lo.y) / (dP || 1), py = (p.x - lo.x) / (dP || 1);
      const sgn = Math.sin(lo.phase * 0.6) > 0 ? 1 : -1;
      const nx = lo.x + px * sgn * lo.def.speed * 0.42 * dt;
      const ny = lo.y + py * sgn * lo.def.speed * 0.42 * dt;
      if (!inPond(s.world, nx, lo.y, 2)) lo.x = nx;
      if (!inPond(s.world, lo.x, ny, 2)) lo.y = ny;
    }
    lo.atkCd -= dt;
    if (lo.atkCd <= 0 && dP < 340) {
      const d = dP || 1;
      s.projectiles.push({
        kind: 'shadow', x: lo.x + lo.dir * 10, y: lo.y - 14,
        vx: ((p.x - lo.x) / d) * 215, vy: ((p.y - 4 - lo.y) / d) * 215, life: 2.4,
      });
      burst(s, lo.x + lo.dir * 10, lo.y - 14, '#8a7fd6', 5, 40);
      SFX.bolt();
      lo.atkCd = 2.6;
    }
  } else if (lo.id === 'nerissa') {
    // the siren drifts over water as over land, and sings the feet still
    if (dP > 128) lostStep(s, lo, p.x, p.y, lo.def.speed, dt, false, true);
    lo.songCd -= dt;
    if (lo.songCd <= 0) {
      lo.songCd = 6;
      if (dP < 175 && !s.inShelter) {
        s.statuses.songbound = 1.5;
        addFloater(s, p.x, p.y - 52, 'Song-Bound — her voice in your feet', '#a8e6df');
        for (let i = 0; i < 8; i++) {
          s.particles.push({
            x: lo.x + s.rng.range(-14, 14), y: lo.y - 20 + s.rng.range(-6, 6),
            vx: s.rng.range(-7, 7), vy: s.rng.range(-20, -9),
            life: s.rng.range(0.5, 0.9), maxLife: 0.9, color: '#7fd6c9', size: s.rng.range(1.6, 2.8),
          });
        }
        SFX.siren();
      }
    }
  } else { // lilith: hops through the dark and lobs her little suns
    if (dP > 118) lostStep(s, lo, p.x, p.y, lo.def.speed, dt);
    lo.teleCd -= dt;
    if (lo.teleCd <= 0) {
      lo.teleCd = 3.2;
      burst(s, lo.x, lo.y - 8, '#f08a3d', 10, 55);
      for (let t = 0; t < 16; t++) {
        const a = s.rng.range(0, Math.PI * 2), d = s.rng.range(125, 190);
        const nx = p.x + Math.cos(a) * d, ny = p.y + Math.sin(a) * d;
        if (nx < 40 || nx > WORLD_W - 40 || ny < 40 || ny > WORLD_H - 40) continue;
        if (inPond(s.world, nx, ny, 4)) continue;
        lo.x = nx; lo.y = ny;
        break;
      }
      burst(s, lo.x, lo.y - 8, '#f08a3d', 12, 60);
      SFX.bolt();
    }
    lo.bombCd -= dt;
    if (lo.bombCd <= 0 && dP < 390) {
      s.projectiles.push({
        kind: 'bomb', sx: lo.x, sy: lo.y - 16, tx: p.x, ty: p.y,
        x: lo.x, y: lo.y - 16, t: 0, dur: 0.85, state: 'fly', fuse: 0,
      });
      SFX.bolt();
      lo.bombCd = 2.9;
    }
  }
}

// What the night throws back at the keeper: Mireille's shadow bolts and
// Lilith's ember bombs, the latter with a ring of warning before they bloom.
function updateProjectiles(s, dt) {
  const p = s.player;
  for (let i = s.projectiles.length - 1; i >= 0; i--) {
    const pr = s.projectiles[i];
    if (pr.kind === 'shadow') {
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;
      if (s.rng.chance(0.5)) {
        s.particles.push({
          x: pr.x, y: pr.y, vx: s.rng.range(-5, 5), vy: s.rng.range(-5, 5),
          life: 0.26, maxLife: 0.26, color: '#8a7fd6', size: s.rng.range(1.3, 2.3),
        });
      }
      let dead = pr.life <= 0 || pr.x < 6 || pr.x > WORLD_W - 6 || pr.y < 6 || pr.y > WORLD_H - 6;
      if (!dead && dist(pr.x, pr.y, p.x, p.y - 4) < 17) {
        hurtPlayer(s, 6, pr.x - pr.vx * dt, pr.y - pr.vy * dt, 0, true); // a shadow bolt: dark, and elemental to the bone
        burst(s, pr.x, pr.y, '#8a7fd6', 8, 55);
        dead = true;
      }
      if (dead) s.projectiles.splice(i, 1);
    } else if (pr.kind === 'spit') {
      // the spitter's gloom, in a slow green arc — and a wall, a shelter,
      // any of the keeper's solid works, will take it in their place
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;
      if (s.rng.chance(0.4)) {
        s.particles.push({
          x: pr.x, y: pr.y, vx: s.rng.range(-4, 4), vy: s.rng.range(-4, 4),
          life: 0.24, maxLife: 0.24, color: '#8fae5c', size: s.rng.range(1.2, 2.2),
        });
      }
      let dead = pr.life <= 0 || pr.x < 6 || pr.x > WORLD_W - 6 || pr.y < 6 || pr.y > WORLD_H - 6;
      if (!dead) {
        for (const st of s.structures) {
          if (SOLID_STRUCTS.has(st.kind) && dist(pr.x, pr.y, st.x, st.y) < (st.r || 14) + 5) {
            burst(s, pr.x, pr.y, '#8fae5c', 6, 45);
            dead = true;
            break;
          }
        }
      }
      if (!dead && dist(pr.x, pr.y, p.x, p.y - 4) < 17) {
        if (hurtPlayer(s, 6, pr.x - pr.vx * dt, pr.y - pr.vy * dt, 0.5, true)) { // spat gloom seeps: half the armour's answer is no answer to it — and the blow is an elemental one
          s.statuses.gloom = Math.max(s.statuses.gloom, 12); // spat gloom clings like the wraith's touch, briefly
          addFloater(s, p.x, p.y - 54, 'Gloom-Touched — spat upon by the fen', '#b9aef0');
        }
        burst(s, pr.x, pr.y, '#8fae5c', 8, 50);
        dead = true;
      }
      if (dead) s.projectiles.splice(i, 1);
    } else { // an ember bomb: a small sun, thrown in an arc, briefly polite
      if (pr.state === 'fly') {
        pr.t += dt;
        const k = Math.min(1, pr.t / pr.dur);
        pr.x = pr.sx + (pr.tx - pr.sx) * k;
        pr.y = pr.sy + (pr.ty - pr.sy) * k - Math.sin(k * Math.PI) * 48;
        if (k >= 1) { pr.state = 'armed'; pr.fuse = 0.7; pr.x = pr.tx; pr.y = pr.ty; }
      } else {
        pr.fuse -= dt;
        if (pr.fuse <= 0) {
          burst(s, pr.x, pr.y, '#f08a3d', 16, 95);
          burst(s, pr.x, pr.y, '#ffd98a', 9, 60);
          if (dist(p.x, p.y, pr.x, pr.y) < 48) hurtPlayer(s, 8 * (hasTrait(s, 'pyrophile') ? 1.15 : 1), pr.x, pr.y, 0, true); // a Pyrophile's love of fire is not armour — and the bloom is elemental fire
          SFX.boom();
          s.projectiles.splice(i, 1);
        }
      }
    }
  }
}

// ---------------- converted allies -------------------------------------------
// The won-over Lost Ones fight as they once hunted: at the keeper's side,
// in a loose formation behind Pip, spending small bolts of caught light on
// whatever shade comes close. Nothing in the Hollow can hurt them now.
const ALLY_OFFSETS = [{ x: -38, y: 18 }, { x: 36, y: 24 }, { x: 0, y: 46 }];

function updateAllies(s, dt) {
  const p = s.player;
  s.allies.forEach((a, i) => {
    a.phase += dt;
    if (a.flash > 0) a.flash -= dt;
    // borrowed arms hold the keeper's ground, not the keeper's shadow:
    // they post at the nearest anchor of the territory (see aidPost)
    const post = a.aid ? aidPost(s) : p;
    const off = a.aid ? ALLY_OFFSETS[(a.slot || 0) % ALLY_OFFSETS.length] : ALLY_OFFSETS[i % ALLY_OFFSETS.length];
    const tx = post.x + off.x, ty = post.y + off.y + Math.sin(a.phase * 2.1 + i * 1.7) * 3;
    if (dist(a.x, a.y, tx, ty) > 720) { a.x = tx; a.y = ty; a.vx = 0; a.vy = 0; } // spirits do not run marathons
    a.vx += ((tx - a.x) * 46 - a.vx * 8) * dt;
    a.vy += ((ty - a.y) * 46 - a.vy * 8) * dt;
    // her blood moves her feet: a blood-elf is quicker, a demon quicker
    // still, and the deep-sea folk drift at the tide's own pace
    const race = RACES[LOST_RACE[a.id]] || {};
    const cap = 330 * (race.allySpeed || 1);
    const sp = Math.hypot(a.vx, a.vy);
    if (sp > cap) { a.vx = (a.vx / sp) * cap; a.vy = (a.vy / sp) * cap; }
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.dir = p.x >= a.x ? 1 : -1;
    // Nerissa's Siren Voice never entirely leaves her: the dark around
    // her hums, and slows — and a ripened siren (level 3) sings in a
    // wider ring; at level 5 her nearness itself lifts the gloom's and
    // the frost's slow gathering off the keeper's skin
    if (a.id === 'nerissa') {
      const songR = (a.level || 1) >= 3 ? 140 : 95;
      for (const sh of s.shades) {
        if (dist(a.x, a.y, sh.x, sh.y) < songR) sh.slowT = Math.max(sh.slowT || 0, 0.3);
      }
      if ((a.level || 1) >= 5 && dist(a.x, a.y, p.x, p.y) < 110) {
        if (s.statuses.gloom > 0) s.statuses.gloom = Math.max(0, s.statuses.gloom - dt * 1.5);
        s.chillBuild = Math.max(0, s.chillBuild - dt * 0.25);
      }
    }
    // the Wilds' hedgewitch fights nothing: her work is the keeper
    // herself, mended a little at a time while she stands close and hurt
    if (a.healer) {
      a.healCd = (a.healCd || 0) - dt;
      if (a.healCd <= 0) {
        if (p.hp < maxHpOf(s) && dist(a.x, a.y, p.x, p.y) < 170) {
          p.hp = Math.min(maxHpOf(s), p.hp + 6);
          burst(s, p.x, p.y - 12, '#7dd87d', 6, 40);
          a.healCd = 4;
        } else a.healCd = 0.6;
      }
      return;
    }
    a.atkCd -= dt;
    if (a.atkCd <= 0) {
      let best = null, bd = 300;
      for (const sh of s.shades) {
        const d = dist(a.x, a.y, sh.x, sh.y);
        if (d < bd) { bd = d; best = sh; }
      }
      if (best) {
        const d = bd || 1;
        // her blood weights her bolts, too — and she throws them in her
        // own element now, priced by the chart like everyone else's. A
        // Beast-Friend keeper's allies strike harder beside her. Borrowed
        // arms carry the strength their faction sent (see callAid).
        let pw = a.aid ? a.power : 0.5 * (race.allyPower || 1);
        // cultivation: a won-over soul's bolts bite 8% deeper a level and
        // come a breath quicker (3% a level) — borrowed arms do not grow
        if (!a.aid) {
          pw *= Math.pow(1.08, (a.level || 1) - 1);
        }
        if (s.structures.some((st) => st.kind === 'feast' && dist(a.x, a.y, st.x, st.y) < 95)) pw *= 1.2; // fed at the keeper's table, an ally strikes like it
        if (hasTrait(s, 'beastfriend')) pw *= 1.1;
        if (s.bellBuffT > 0) pw *= 1.5; // the bell has rung: for six heartbeats, every won-over arm swings with conviction
        if (a.id === 'lilith' && (HOSTILE_ELEMENTS[best.kind] || 'dark') !== 'fire') pw *= 1.2; // her Pyrophile blood: fire delights in what is not fire
        const throwBolt = (angOff) => {
          const ca = Math.cos(angOff), sa = Math.sin(angOff);
          const ux = (best.x - a.x) / d, uy = (best.y - 4 - a.y) / d;
          s.bolts.push({
            x: a.x + a.dir * 10, y: a.y - 12,
            vx: (ux * ca - uy * sa) * 470, vy: (ux * sa + uy * ca) * 470,
            life: 0.7, ally: true, power: pw, elem: a.elem || LOST_ELEMENTS[a.id] || 'light',
            owner: a.aid ? null : a, // whose hand threw it — killHostile pays her the kill
          });
        };
        throwBolt(0);
        // Mireille, ripened (level 3): now and then a second bolt flies
        // where one did, a hand's breadth off the first
        if (!a.aid && a.id === 'mireille' && (a.level || 1) >= 3 && s.rng.chance(0.3)) throwBolt(0.16);
        SFX.bolt();
        a.atkCd = (a.cadence || (a.id === 'mireille' ? 2.1 : 2.8))
          * (a.aid ? 1 : Math.pow(0.97, (a.level || 1) - 1))
          * (s.bellBuffT > 0 ? 0.6 : 1); // the Blood Hunter's cadence: a third again as often — and the bell shortens everyone's
      } else a.atkCd = 0.4;
    }
  });
}

// ---------------- the Ember Arts ---------------------------------------------
function spellFail(s, text) {
  if (s.spellCd > 0) return;
  s.spellCd = 0.9;
  addFloater(s, s.player.x, s.player.y - 46, text, '#b9c4de');
}

function castBolt(s) {
  const cost = (s.quiver ? QUIVER_BOLT_COST : BOLT_COST) - (s.devoted.sylvaris ? 5 : 0) + (hasTrait(s, 'deadeye') ? 5 : 0); // the quiver flies it cheaper; the wood's regard, cheaper still; a Deadeye's focus is not free
  if (s.ember < cost) { spellFail(s, 'Not enough Emberlight'); return; }
  s.ember -= cost;
  const p = s.player;
  let best = null, bd = 340;
  for (const sh of s.shades) {
    const d = dist(p.x, p.y, sh.x, sh.y);
    if (d < bd) { bd = d; best = sh; }
  }
  if (s.lostActive) { // a hunting Lost One draws the lantern's eye as surely as any shade
    const d = dist(p.x, p.y, s.lostActive.x, s.lostActive.y);
    if (d < bd) { bd = d; best = s.lostActive; }
  }
  let vx, vy;
  if (best) { const d = bd || 1; vx = (best.x - p.x) / d; vy = (best.y - p.y) / d; }
  else { vx = p.dir; vy = -0.06; }
  // the Bolt flies in the keeper's ATTUNED element now — the gift is the
  // keeper's, not the arm's (part 4) — and a Pyromancer's (or a Templar's)
  // light flies harder, deepened further by Spirit
  s.bolts.push({
    x: p.x + p.dir * 13, y: p.y - 6, vx: vx * 470, vy: vy * 470, life: 0.85,
    elem: s.attune || 'fire',
    power: (clsOf(s) ? clsOf(s).bolt : 1) * (1 + Math.max(0, ((s.attrs && s.attrs.spirit) || 5) - 5) * 0.02),
  });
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
        if (b.hitSet && b.hitSet.has(sh)) continue; // a piercing shot has already priced this hunter
        if (dist(b.x, b.y, sh.x, sh.y - 4) < 25) {
          const wasAlive = sh.hp > 0;
          if (b.flat !== undefined) {
            // a sentry ballista's bolt: no one's temper in it, just weight —
            // a flat bite priced by the element chart, a gentler shove, and
            // no kill ever counted to the keeper's Sylvaris ledger (it flies
            // with ally: true, so a Lost One is never its business either)
            sh.hp -= b.flat * elementMul(b.elem, hostileElem(sh));
            sh.lastHitBy = null; // the keeper's engine: the kill is the keeper's
            sh.flash = 0.18;
            const kl = Math.hypot(b.vx, b.vy) || 1;
            sh.x += (b.vx / kl) * 10;
            sh.y += (b.vy / kl) * 10;
            burst(s, b.x, b.y, '#d8c9a8', 7, 55);
            SFX.mine();
            dead = true;
            break;
          }
          if (b.wtype) {
            // a weapon's shot — a bow's arrow, a staff's thrown element —
            // lands for its flat weight, priced by the element's opinion,
            // and teaches the hands that threw it
            const r = rollWeaponHit(s, b.wdmg * elementMul(b.welem, hostileElem(sh)), b.welem, sh.x, sh.y, b.wid);
            sh.hp -= r.dmg;
            // the attunement rides a thrown blow exactly as it rides a swung one
            sh.hp -= b.wdmg * 0.12 * elementMul(s.attune || 'fire', hostileElem(sh));
            sh.lastHitBy = null;
            if (r.crit) addFloater(s, sh.x, sh.y - 40, 'CRIT', '#ffd23d');
            if (wasAlive) gainProf(s, b.wtype, 1.2);
            applyWeaponSpec(s, b.wid && GEAR[b.wid], sh, r.dmg, wasAlive); // the arm's own temper, thrown with the shot
            // the Nightingale's arrows do not stop at the first hunter:
            // they spend a passing and fly on, remembering the priced
            if (b.pierceLeft > 0) {
              b.pierceLeft--;
              (b.hitSet || (b.hitSet = new Set())).add(sh);
              b.passedThrough = true;
            }
          } else {
            // How much of a thing one bolt unmakes: a stalker or a wraith
            // cannot take even one; a shade takes two; the fen's brute, four.
            // The Hulk is measured differently — a flat bite of ember, or
            // bolts would unmake the mountain like a snowman.
            // An ally's bolt carries half the keeper's temper (power 0.5),
            // and every bolt wears its element against its target's nature.
            const frac = sh.kind === 'hulk' ? 34 / sh.maxHp
              : sh.kind === 'stalker' || sh.kind === 'wraith' ? 1
              : sh.kind === 'lurker' ? 0.25 : 0.5;
            let dealt = sh.maxHp * frac * (b.power ?? 1) * (b.elem ? elementMul(b.elem, hostileElem(sh)) : 1);
            // whose hand threw it: killHostile pays the experience to the
            // hand that landed the last blow (an ally object, or no one —
            // the keeper and their engines alike)
            sh.lastHitBy = b.owner || null;
            // Mireille, ripened (ally level 5): a share of her hits are
            // crits, and a Blood Hunter's crit bites half again as deep
            if (b.owner && b.owner.id === 'mireille' && (b.owner.level || 1) >= 5 && s.rng.chance(0.25)) {
              dealt *= 1.6;
              addFloater(s, sh.x, sh.y - 44, 'CRIT', '#e0564b');
            }
            sh.hp -= dealt;
            // Lilith, ripened: her fire splashes to a neighbour (level 3)
            // and lingers as a burn (level 5) — her milestones, honestly
            // wired into the bolt she threw
            if (b.owner && b.owner.id === 'lilith') {
              if ((b.owner.level || 1) >= 5) { sh.burnT = 3; sh.burnBy = b.owner; }
              if ((b.owner.level || 1) >= 3) {
                for (const other of s.shades) {
                  if (other === sh || other.hp <= 0) continue;
                  if (dist(sh.x, sh.y, other.x, other.y) < 64) {
                    other.hp -= 8 * elementMul('fire', hostileElem(other));
                    other.flash = 0.18;
                    burst(s, other.x, other.y - 6, '#f08a3d', 4, 40);
                    break; // one neighbour, no more: a splash, not a wave
                  }
                }
              }
            }
            // Sylvaris counts the keeper's own Ember Bolt kills — hers
            // alone, not an ally's, not a weapon's, and never a thing the
            // light was already finishing.
            if (!b.ally && wasAlive && sh.hp <= 0) s.boltKills++;
          }
          sh.flash = 0.18;
          const kl = Math.hypot(b.vx, b.vy) || 1;
          sh.x += (b.vx / kl) * 34;
          sh.y += (b.vy / kl) * 34;
          burst(s, b.x, b.y, '#ffe9a8', 9, 70);
          SFX.mine();
          if (b.passedThrough) b.passedThrough = false; // a piercing shot flies on through its hunter
          else dead = true;
          break;
        }
      }
    }
    if (!dead && !b.ally && s.lostActive) {
      // the keeper's own bolts can find a Lost One — a quarter of her
      // strength at a time, no more, so the choice at the end stays a choice.
      // (Allies never fire on one: what is won is not spent by friends.)
      // A weapon's shot lands for its flat weight instead — and never on one
      // who already kneels: that cruelty must be aimed, bolt by bolt.
      const lo = s.lostActive;
      if (dist(b.x, b.y, lo.x, lo.y - 8) < 27) {
        if (b.wtype) {
          if (lo.state !== 'wavering') {
            const r = rollWeaponHit(s, b.wdmg * elementMul(b.welem, LOST_ELEMENTS[lo.id] || 'dark'), b.welem, lo.x, lo.y, b.wid);
            if (r.crit) addFloater(s, lo.x, lo.y - 56, 'CRIT', '#ffd23d');
            damageLost(s, r.dmg);
            gainProf(s, b.wtype, 1.2);
            burst(s, b.x, b.y, lo.def.color, 10, 70);
            SFX.mine();
            dead = true;
          }
        } else {
          damageLost(s, lo.maxHp * 0.25 * (b.elem ? elementMul(b.elem, LOST_ELEMENTS[lo.id] || 'dark') : 1));
          burst(s, b.x, b.y, lo.def.color, 10, 70);
          SFX.mine();
          dead = true;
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
      if (sh.kind !== 'hulk') { // the Surge sears the Hulk, but the mountain does not move
        const dd = d || 1;
        sh.x = p.x + ((sh.x - p.x) / dd) * (sg.r + 26);
        sh.y = p.y + ((sh.y - p.y) / dd) * (sg.r + 26);
      }
      sh.hp -= 42 * dt;
      sh.flash = Math.max(sh.flash || 0, 0.08);
      sh.lunging = 0;
    }
  }
  // the Surge shoves a hunting Lost One back and sears her — about a
  // quarter of her strength across the ring's life — but it will not touch
  // one who already kneels: that cruelty must be aimed, bolt by bolt.
  if (s.lostActive && s.lostActive.state !== 'wavering') {
    const lo = s.lostActive;
    const d = dist(lo.x, lo.y, p.x, p.y);
    if (d < sg.r + 26) {
      const dd = d || 1;
      lo.x = p.x + ((lo.x - p.x) / dd) * (sg.r + 26);
      lo.y = p.y + ((lo.y - p.y) / dd) * (sg.r + 26);
      damageLost(s, lo.maxHp * 0.5 * dt);
    }
  }
  if (sg.t >= 0.55) s.surge = null;
}

// ---------------- the hidden door: mastery outside the calling -------------------
// Bram's offer, answered with a number. Becoming: the class changes (the
// body keeps the share of health it had), the mastered arm is the new
// path's own signature, and every proficiency is kept. Refusing: the path
// stands, and the mastered kind becomes a second signature beside it.
function applyClassChange(s, type) {
  const target = CLASS_BY_ID[WEAPON_CLASS[type]];
  if (!target) { s.pendingChoice = null; return; }
  const p = s.player;
  const share = p.hp / Math.max(1, maxHpOf(s));
  s.cls = target.id;
  syncRelics(s); // the Dawnkeeper's Arm reshapes itself to the new calling without being asked
  p.hp = Math.max(1, Math.round(maxHpOf(s) * share));
  s.pendingChoice = null;
  announce(s, `A new path — you walk as a ${target.name} now`);
  showToast(s, `— ${target.name.toUpperCase()} —`, target.stats);
  burst(s, p.x, p.y - 12, target.color, 20, 80);
  SFX.shard();
}

function applySecondSignature(s, type) {
  if (!s.secondSig.includes(type)) s.secondSig.push(type);
  s.pendingChoice = null;
  announce(s, `The ${WEAPON_TYPE_NAMES[type]} is a second signature now — full-weighted in your hands`);
  burst(s, s.player.x, s.player.y - 12, '#ffe98a', 16, 70);
  SFX.shard();
}

// ---------------- the weapon in hand ----------------------------------------------
// J strikes with whatever the keeper carries. Melee arms sweep an arc before
// them; the Bow and the Staff throw their harm downrange as bolts that carry
// the weapon's weight and element (see updateBolts). Every blow is priced
// the same way: listed damage × the signature rule × the Hunter's Charm ×
// the element's opinion of its target — and one blow in a while, by class
// and by Tree, lands half again as deep again.
function weaponBaseDamage(s) {
  const g = s.gear && GEAR[s.gear.weapon];
  if (!g) return 6; // bare hands, and the Hollow's opinion of them
  let d = g.dmg * penaltyMul(s, g.type);
  if (s.gear.charm === 'hunter-charm') d *= 1.1;
  if (g.elem === 'light' && s.cls === 'templar') d *= 1.15; // the dawn falls heavier from sworn hands
  // the keeper's nature and the dragonborn's regard ride on the same sum:
  if (g.elem === 'fire') {
    if (hasTrait(s, 'pyrophile')) d *= 1.15; // a Pyrophile's fire is a loved fire
    if (s.dscale) d *= 1.2; // Dragonscale: fire knows its kin
  }
  if (g.elem === 'lightning' && hasTrait(s, 'stormtouched')) d *= 1.1; // the storm answers its own
  if (hasTrait(s, 'kindheart')) d *= 0.95; // a Kind Heart pulls its blows, a little
  if (s.firedT > 0) d *= 1.12; // Fired Up: a spiced roast argues through the arms for a while
  if (s.feastT > 0) d *= 1.15; // fed at the keeper's own table, the arms argue harder still
  if (hasTrait(s, 'lonewolf')) {
    const p = s.player;
    const company = s.allies.some((a) => dist(a.x, a.y, p.x, p.y) < 220)
      || (s.pip && dist(s.pip.x, s.pip.y, p.x, p.y) < 220);
    d *= company ? 0.95 : 1.12; // the Lone Wolf strikes truest alone
  }
  d *= 1 + Math.max(0, ((s.attrs && s.attrs.might) || 5) - 5) * 0.02; // Might: two percent a point, on every arm alike
  if (serpentSetCount(s) >= 2) d *= 1.08; // the Coil's Accord: two of Sessha's pieces worn together sharpen every strike
  return d;
}

function rollWeaponHit(s, base, elem, tx, ty, wid) {
  // one roll for the blow: its element against its target's nature, and the
  // crit the class keeps in its wrist — deepened, for some arms, by the
  // arm itself (the Sunfall Blade's long dawn of an edge)
  let dmg = base;
  const crit = s.rng.chance(critChOf(s) + (wid && GEAR[wid] ? (GEAR[wid].crit || 0) : 0));
  if (crit) dmg *= 1.8;
  return { dmg, crit, tx, ty };
}

// The late forge's gifts, landed: whatever extra temper the arm in hand
// carries, applied where its blow has just landed — a frost that lingers
// in the legs, a venom that keeps its own counsel, blood given back, and
// a rod that drinks the storm out of the kill it makes. One road for the
// swung blow and the thrown one alike.
function applyWeaponSpec(s, g, sh, dealt, wasAlive) {
  if (!g) return;
  if (g.slow) sh.slowT = Math.max(sh.slowT || 0, g.slow); // the Rime Maul's frost, settling in
  if (g.venom) { sh.poisonT = Math.max(sh.poisonT || 0, g.venom); sh.poisonBy = null; } // the fang's venom — the keeper's kill, if it takes
  if (g.steal && dealt > 0) s.player.hp = Math.min(maxHpOf(s), s.player.hp + dealt * g.steal); // the Bloodletter's tithe, returned in blood
  if (g.emberkill && wasAlive && sh.hp <= 0) {
    s.ember = Math.min(EMBER_MAX, s.ember + g.emberkill);
    addFloater(s, sh.x, sh.y - 52, `+${g.emberkill} Emberlight — the rod drinks the kill`, '#f2e35c');
  }
}

function hitShadeWithWeapon(s, sh, base, elem, type) {
  const wasAlive = sh.hp > 0;
  const r = rollWeaponHit(s, base * elementMul(elem, hostileElem(sh)), elem, sh.x, sh.y, s.gear && s.gear.weapon);
  sh.hp -= r.dmg;
  // the attunement rides the blow: an eighth of the hit, priced a second
  // time in the attuned element's opinion of the target — the keeper's
  // unique gift, folded into every arm they swing
  sh.hp -= base * 0.12 * elementMul(s.attune || 'fire', hostileElem(sh));
  applyWeaponSpec(s, s.gear && GEAR[s.gear.weapon], sh, r.dmg, wasAlive); // the arm's own temper, landed with the blow
  sh.lastHitBy = null; // the keeper's own hand: the kill, if it comes, is the keeper's
  sh.flash = 0.18;
  const kl = Math.hypot(sh.x - s.player.x, sh.y - s.player.y) || 1;
  sh.x += ((sh.x - s.player.x) / kl) * 16;
  sh.y += ((sh.y - s.player.y) / kl) * 16;
  if (r.crit) addFloater(s, sh.x, sh.y - 40, 'CRIT', '#ffd23d');
  burst(s, sh.x, sh.y - 6, ELEMENT_COLORS[elem] || '#ffe9a8', 6, 55);
  SFX.mine();
  if (wasAlive) gainProf(s, type, 1.2);
}

function doAttack(s) {
  const p = s.player;
  if (p.atkT > 0) return;
  const g = s.gear && GEAR[s.gear.weapon];
  const type = g ? g.type : null;
  const style = type ? WEAPON_STYLE[type] : { mode: 'melee', range: 38, arc: 1.9, cd: 0.45 };
  const elem = g ? g.elem : 'light';
  p.atkT = style.cd;
  // the aim: the nearest hunter within the arm's manners, else the facing
  let aim = Math.atan2(0, p.dir);
  let best = null, bd = style.mode === 'melee' ? style.range + 46 : 400;
  for (const sh of s.shades) {
    if (sh.kind === 'stinger' && sh.state === 'buried') continue; // what is under the sand cannot be aimed at
    const d = dist(p.x, p.y, sh.x, sh.y);
    if (d < bd) { bd = d; best = sh; }
  }
  if (s.lostActive && s.lostActive.state !== 'wavering') {
    const d = dist(p.x, p.y, s.lostActive.x, s.lostActive.y);
    if (d < bd) { bd = d; best = s.lostActive; }
  }
  if (best) aim = Math.atan2(best.y - p.y, best.x - p.x);
  p.dir = Math.cos(aim) >= 0 ? 1 : -1;
  p.swingT = 0.18; p.swingAng = aim; p.swingElem = elem;
  const base = weaponBaseDamage(s);
  if (style.mode === 'shot') {
    s.bolts.push({
      x: p.x + Math.cos(aim) * 14, y: p.y - 6 + Math.sin(aim) * 14,
      vx: Math.cos(aim) * style.speed, vy: Math.sin(aim) * style.speed,
      life: style.life, wdmg: base, welem: elem, wtype: type,
      wid: s.gear.weapon, pierceLeft: (g && g.pierce) || 0, // the arm that threw it, and how many hunters it may fly through
    });
    burst(s, p.x + Math.cos(aim) * 14, p.y - 6 + Math.sin(aim) * 14, ELEMENT_COLORS[elem] || '#ffe9a8', 3, 36);
    SFX.bolt();
    return;
  }
  // the arc: everything within reach and within the swing's temper
  let struck = false;
  for (const sh of s.shades) {
    if (sh.kind === 'stinger' && sh.state === 'buried') continue;
    const d = dist(p.x, p.y, sh.x, sh.y);
    if (d > style.range + (sh.kind === 'hulk' ? 20 : 8)) continue;
    let da = Math.abs(Math.atan2(sh.y - p.y, sh.x - p.x) - aim);
    if (da > Math.PI) da = Math.PI * 2 - da;
    if (da > style.arc / 2 + 0.25) continue;
    hitShadeWithWeapon(s, sh, base, elem, type);
    struck = true;
  }
  // a hunting Lost One stands in the arc like anyone — but a kneeling one
  // is never struck by accident: that cruelty must be aimed with the Bolt
  if (s.lostActive && s.lostActive.state !== 'wavering') {
    const lo = s.lostActive;
    const d = dist(p.x, p.y, lo.x, lo.y);
    if (d <= style.range + 10) {
      let da = Math.abs(Math.atan2(lo.y - p.y, lo.x - p.x) - aim);
      if (da > Math.PI) da = Math.PI * 2 - da;
      if (da <= style.arc / 2 + 0.25) {
        const r = rollWeaponHit(s, base * elementMul(elem, LOST_ELEMENTS[lo.id] || 'dark'), elem, lo.x, lo.y, s.gear && s.gear.weapon);
        if (r.crit) addFloater(s, lo.x, lo.y - 56, 'CRIT', '#ffd23d');
        damageLost(s, r.dmg);
        gainProf(s, type, 1.2);
        struck = true;
      }
    }
  }
  if (struck) SFX.chop();
  else SFX.noise(0.05, { gain: 0.05, freq: 1400 }); // the swing, spending itself on air
}

// ---------------- the elemental skills ----------------------------------------------
// The Tree's seven arts, one to an element, cast from the number keys in the
// order they were learned. Each is priced in Emberlight, keeps its own
// cooldown, and speaks its element's opinion of whatever it touches.
function castSkill(s, id) {
  const def = SKILLS[id];
  if (!def) return;
  if ((s.skillCd[id] || 0) > 0) { spellFail(s, `${def.name} is still gathering itself`); return; }
  const cost = def.cost - (id === 'stormcall' && hasTrait(s, 'stormtouched') ? 10 : 0); // Storm-Touched: the storm asks less of its own
  if (s.ember < cost) { spellFail(s, 'Not enough Emberlight'); return; }
  s.ember -= cost;
  s.skillCd[id] = def.cd;
  const p = s.player;
  const col = ELEMENT_COLORS[def.elem];
  const hurtShade = (sh, base) => {
    // a skill keeps its own element — but burns 15% hotter when the
    // keeper's attunement agrees with it, and Spirit deepens every art
    const attuneMul = (s.attune || 'fire') === def.elem ? 1.15 : 1;
    const spiritMul = 1 + Math.max(0, ((s.attrs && s.attrs.spirit) || 5) - 5) * 0.02;
    sh.hp -= base * elementMul(def.elem, hostileElem(sh)) * attuneMul * spiritMul;
    sh.lastHitBy = null; // the keeper's own art: the kill is the keeper's
    sh.flash = 0.18;
  };
  if (id === 'flamewave') {
    const a0 = bestAim(s, Math.atan2(0, p.dir));
    s.skillFx = { kind: 'flame', t: 0.32, max: 0.32, ang: a0, elem: def.elem };
    for (const sh of s.shades) {
      if (sh.kind === 'stinger' && sh.state === 'buried') continue;
      const d = dist(p.x, p.y, sh.x, sh.y);
      if (d > 100 + (sh.kind === 'hulk' ? 18 : 0)) continue;
      let da = Math.abs(Math.atan2(sh.y - p.y, sh.x - p.x) - a0);
      if (da > Math.PI) da = Math.PI * 2 - da;
      if (da > 1.15) continue;
      hurtShade(sh, 26 * (hasTrait(s, 'pyrophile') ? 1.15 : 1)); // a Pyrophile's wave burns beloved-hot
      burst(s, sh.x, sh.y - 6, col, 7, 60);
    }
    if (s.lostActive && s.lostActive.state !== 'wavering' && dist(p.x, p.y, s.lostActive.x, s.lostActive.y) < 108) {
      damageLost(s, 26 * (hasTrait(s, 'pyrophile') ? 1.15 : 1) * elementMul(def.elem, LOST_ELEMENTS[s.lostActive.id] || 'dark'));
    }
    SFX.boom();
  } else if (id === 'frostsnare') {
    s.skillFx = { kind: 'ring', t: 0.4, max: 0.4, r: 140, elem: def.elem };
    for (const sh of s.shades) {
      if (dist(p.x, p.y, sh.x, sh.y) < 140) { sh.slowT = Math.max(sh.slowT || 0, 4); burst(s, sh.x, sh.y - 6, col, 5, 40); }
    }
    SFX.rain();
  } else if (id === 'galestep') {
    let dx = 0, dy = 0;
    if (input.down('KeyA') || input.down('ArrowLeft')) dx -= 1;
    if (input.down('KeyD') || input.down('ArrowRight')) dx += 1;
    if (input.down('KeyW') || input.down('ArrowUp')) dy -= 1;
    if (input.down('KeyS') || input.down('ArrowDown')) dy += 1;
    if (dx === 0 && dy === 0) { dx = p.dir; dy = 0; }
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl; dy /= dl;
    for (let step = 0; step < 12; step++) { // the wind carries the keeper in strides, and stops at water and walls
      const nx = p.x + dx * 10, ny = p.y + dy * 10;
      if (inPond(s.world, nx, ny, -4)) break;
      if (nx < 18 || nx > WORLD_W - 18 || ny < 18 || ny > WORLD_H - 18) break;
      p.x = nx; p.y = ny;
    }
    s.galeT = 3;
    s.skillFx = { kind: 'ring', t: 0.3, max: 0.3, r: 44, elem: def.elem };
    burst(s, p.x, p.y - 8, col, 12, 60);
    SFX.surge();
  } else if (id === 'stoneskin') {
    s.stoneT = 8;
    s.skillFx = { kind: 'ring', t: 0.4, max: 0.4, r: 40, elem: def.elem };
    addFloater(s, p.x, p.y - 52, 'Stone Skin — the mountain lends its patience', col);
    SFX.build();
  } else if (id === 'dawnray') {
    s.skillFx = { kind: 'ray', t: 0.35, max: 0.35, elem: def.elem };
    for (const sh of s.shades) {
      if (dist(p.x, p.y, sh.x, sh.y) < 215) { hurtShade(sh, 30); burst(s, sh.x, sh.y - 8, col, 8, 60); }
    }
    if (s.lostActive && s.lostActive.state !== 'wavering' && dist(p.x, p.y, s.lostActive.x, s.lostActive.y) < 215) {
      damageLost(s, 30 * elementMul(def.elem, LOST_ELEMENTS[s.lostActive.id] || 'dark'));
    }
    SFX.shard();
  } else if (id === 'umbralgrasp') {
    s.skillFx = { kind: 'ring', t: 0.45, max: 0.45, r: 125, elem: 'dark' };
    for (const sh of s.shades) {
      if (dist(p.x, p.y, sh.x, sh.y) < 125) { sh.rootT = Math.max(sh.rootT || 0, 2.5); hurtShade(sh, 10); burst(s, sh.x, sh.y - 6, col, 6, 45); }
    }
    SFX.growl();
  } else if (id === 'stormcall') {
    const near = s.shades
      .filter((sh) => !(sh.kind === 'stinger' && sh.state === 'buried'))
      .map((sh) => ({ sh, d: dist(p.x, p.y, sh.x, sh.y) }))
      .filter((e) => e.d < 275)
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    s.skillFx = { kind: 'storm', t: 0.3, max: 0.3, pts: near.map((e) => ({ x: e.sh.x, y: e.sh.y })), elem: def.elem };
    for (const e of near) { hurtShade(e.sh, 30); burst(s, e.sh.x, e.sh.y - 10, col, 9, 65); }
    if (s.lostActive && s.lostActive.state !== 'wavering' && dist(p.x, p.y, s.lostActive.x, s.lostActive.y) < 275 && near.length < 3) {
      damageLost(s, 30 * elementMul(def.elem, LOST_ELEMENTS[s.lostActive.id] || 'dark'));
    }
    SFX.boom();
  }
  pipCelebrate(s);
}

// The direction a fan of fire should face: at the nearest hunter, as the
// weapon aims, else the way the keeper is looking.
function bestAim(s, fallback) {
  const p = s.player;
  let best = null, bd = 340;
  for (const sh of s.shades) {
    const d = dist(p.x, p.y, sh.x, sh.y);
    if (d < bd) { bd = d; best = sh; }
  }
  if (s.lostActive && s.lostActive.state !== 'wavering') {
    const d = dist(p.x, p.y, s.lostActive.x, s.lostActive.y);
    if (d < bd) { bd = d; best = s.lostActive; }
  }
  return best ? Math.atan2(best.y - p.y, best.x - p.x) : fallback;
}

// ---------------- the campfire forge ---------------------------------------------------
// G at a campfire's side opens the forge: four pages now — three of arms,
// armour and charms, priced in wood and stone, and a fourth of the keeper's
// small kit, priced in whatever the Hollow provides. All worked with the
// number keys. What is already yours is struck through; what you cannot pay
// for stays cold. A workshop standing in the claim takes a quarter off every
// forge price, rounded down — the keeper's favour, kept in the rounding.
function forgeItem(s, page, idx) {
  const id = (FORGE_PAGES[page] || [])[idx];
  if (!id) return;
  const g = GEAR[id];
  if (s.gear.owned[id]) { addFloater(s, s.player.x, s.player.y - 46, 'Already yours', '#b9c4de'); return; }
  if (!g.cost) return;
  const disc = workshopActive(s) ? 0.75 : 1;
  const cost = { wood: Math.floor(g.cost.wood * disc), stone: Math.floor(g.cost.stone * disc) };
  if (s.inv.wood < cost.wood || s.inv.stone < cost.stone) {
    addFloater(s, s.player.x, s.player.y - 46, 'The forge wants more than that', '#e8a3a3');
    SFX.hurt();
    return;
  }
  s.inv.wood -= cost.wood;
  s.inv.stone -= cost.stone;
  s.gear.owned[id] = true;
  gainXP(s, XP_GAIN.make); // the forge teaches, a little, every time
  addFloater(s, s.player.x, s.player.y - 46, `Forged — ${g.name}`, '#ffd98a');
  burst(s, s.player.x, s.player.y - 10, '#ffd98a', 12, 60);
  SFX.build();
}

// The kit page: not gear but goods — bandages, draughts, oil and the like,
// spent from the same pack the gathering fills. One press, one made thing.
function craftItem(s, idx) {
  const c = CRAFTS[idx];
  if (!c) return;
  for (const [k, v] of Object.entries(c.cost)) {
    if ((s.inv[k] || 0) < v) {
      addFloater(s, s.player.x, s.player.y - 46, 'The kit wants more than that', '#e8a3a3');
      SFX.hurt();
      return;
    }
  }
  for (const [k, v] of Object.entries(c.cost)) s.inv[k] -= v;
  s.inv[c.id]++;
  gainXP(s, XP_GAIN.make); // the kit teaches, a little, every time
  addFloater(s, s.player.x, s.player.y - 46, `Made — ${c.name}`, '#ffd98a');
  burst(s, s.player.x, s.player.y - 10, '#c9e8c0', 10, 55);
  SFX.build();
}

// ---------------- territory & the keeper's works -----------------------------
// Ground the keeper has claimed: within TERRITORY_R of a campfire, a lean-to
// or a sentry brazier, the Hollow is — provisionally — theirs. The night
// still comes, but it must come from outside the claim, make for its heart,
// and chew through whatever the keeper has built in its way. Works have
// strength of their own now, and what the night has bitten, wood can mend.
const TERRITORY_ANCHORS = new Set(['campfire', 'shelter', 'brazier', 'tower']);
const SOLID_STRUCTS = new Set(['campfire', 'shelter', 'torch', 'wall', 'brazier', 'tower', 'granary', 'workshop', 'infirmary', 'totem', 'ballista', 'bell']); // spike traps and ditches are walked over, by design
const STRUCT_LABELS = {
  campfire: 'Campfire', shelter: 'Shelter', torch: 'Torch', wall: 'Wall', brazier: 'Sentry brazier', spikes: 'Spike trap',
  tower: 'Watchtower', granary: 'Granary', workshop: 'Workshop', infirmary: 'Infirmary', totem: 'Ward totem',
  ballista: 'Sentry ballista', bell: 'Alarm bell', ditch: 'Spike ditch', garden: 'Garden plot', feast: 'Keeper’s feast',
};
const structMaxHp = (kind) => STRUCT_HP[kind] || 60;
// How far a work's claim reaches: a hearth's full circle, a watchtower's
// lesser one — it sees far, but it does not warm.
const anchorR = (st) => (st.kind === 'tower' ? TOWER_TERRITORY_R : TERRITORY_R);

function ensureStruct(st) {
  if (st.hp === undefined) { st.maxHp = structMaxHp(st.kind); st.hp = st.maxHp; }
  if (st.kind === 'spikes' && st.charges === undefined) { st.charges = SPIKE_CHARGES; st.hitCd = 0; }
  if (st.kind === 'ditch' && st.charges === undefined) { st.charges = DITCH_CHARGES; st.hitCd = 0; }
  if (st.kind === 'ballista' && st.fireCd === undefined) st.fireCd = 0;
}

function inTerritory(s, x, y) {
  for (const st of s.structures) {
    if (TERRITORY_ANCHORS.has(st.kind) && dist(x, y, st.x, st.y) < anchorR(st)) return true;
  }
  return false;
}

// The claim's working buildings, read by the systems they serve: a granary
// or a workshop only does its work while it itself stands inside the claim
// — a granary alone in the wild is just a shed with ambitions.
const granaryActive = (s) => s.structures.some((st) => st.kind === 'granary' && inTerritory(s, st.x, st.y));
const workshopActive = (s) => s.structures.some((st) => st.kind === 'workshop' && inTerritory(s, st.x, st.y));
// While a granary stands in the claim, what food gives, lasts: every timed
// blessing off the plate runs half again as long.
const foodBuffMul = (s) => (granaryActive(s) ? 1.5 : 1);

function damageStructure(s, st, dmg) {
  ensureStruct(st);
  if (st.kind === 'spikes' || st.kind === 'ditch') return; // nothing hunts a trap; it spends itself
  st.hp -= dmg;
  burst(s, st.x, st.y - 6, '#a9805a', 3, 40);
  if (st.hp <= 0) {
    const i = s.structures.indexOf(st);
    if (i >= 0) s.structures.splice(i, 1);
    burst(s, st.x, st.y - 4, '#6a5a48', 16, 70);
    burst(s, st.x, st.y - 4, '#3a3f4a', 8, 50);
    addFloater(s, st.x, st.y - 42, `${STRUCT_LABELS[st.kind] || 'Structure'} destroyed!`, '#e08a6a');
    SFX.boom();
  }
}

// A hostile's bulk against the keeper's works: how wide a berth each kind
// needs, and how hard it bites what it cannot pass.
const hostRadius = (sh) => (sh.kind === 'hulk' ? 30 : sh.kind === 'lurker' ? 26
  : sh.kind === 'wraith' || sh.kind === 'stinger' ? 11 : 14);
const structDmgOf = (sh) => (sh.kind === 'hulk' ? 26 : sh.kind === 'lurker' ? 14
  : sh.kind === 'revenant' ? 7 : sh.kind === 'shade' ? 6 : sh.kind === 'stinger' ? 5
  : sh.kind === 'spitter' ? 4 : sh.kind === 'stalker' ? 4 : 3);

// Resolve a hostile's intended position against the solid works: it may be
// pushed out along the surface, but it may not pass. Returns the resolved
// position and whatever work is doing the blocking, if any.
function structCollide(s, e, nx, ny, hostR) {
  let blocker = null;
  for (const st of s.structures) {
    if (!SOLID_STRUCTS.has(st.kind)) continue;
    const d = dist(nx, ny, st.x, st.y);
    const min = (st.r || 14) + hostR;
    if (d < min) {
      blocker = st;
      const dd = d || 1;
      nx = st.x + ((nx - st.x) / dd) * min;
      ny = st.y + ((ny - st.y) / dd) * min;
    }
  }
  return [nx, ny, blocker];
}

// What a blocked hunter does about it, on its own slow clock.
function hostileAttackStruct(s, sh, st, dt) {
  sh.atkT = (sh.atkT || 0) - dt;
  if (sh.atkT <= 0) {
    sh.atkT = 0.8;
    damageStructure(s, st, structDmgOf(sh));
    if (dist(sh.x, sh.y, s.player.x, s.player.y) < 540) SFX.chop();
  }
}

// Spike traps keep their own counsel: what walks over them, bleeds — once
// per bite, six bites a setting, and then they are only sticks in the dirt
// until the keeper re-arms them (see doRepair). Their newer kin keep theirs
// the same way, each after its own fashion: the ditch grinds slowly, the
// ballista shoots, the bell speaks once a night, and the totem argues with
// the Dark-born merely by standing there.
function updateStructures(s, dt) {
  for (const st of s.structures) {
    ensureStruct(st);
    if (st.kind === 'spikes') {
      if (st.hitCd > 0) st.hitCd -= dt;
      if (st.charges <= 0 || st.hitCd > 0) continue;
      for (const sh of s.shades) {
        if (sh.kind === 'stinger' && sh.state === 'buried') continue; // under the sand is under the spikes
        if (dist(sh.x, sh.y, st.x, st.y) < 19 + (sh.kind === 'hulk' ? 14 : 0)) {
          sh.hp -= SPIKE_DAMAGE;
          sh.flash = 0.18;
          st.charges--;
          st.hitCd = 0.55;
          burst(s, sh.x, sh.y - 4, '#c8ccd4', 7, 55);
          burst(s, sh.x, sh.y - 4, '#8a2f2a', 4, 40);
          SFX.mine();
          break;
        }
      }
    } else if (st.kind === 'ditch') {
      // the spike ditch: no single bite worth naming — a grinding. Every
      // half-second it costs everything standing in it a little blood and
      // most of its stride, and spends one of its fourteen settings.
      if (st.hitCd > 0) st.hitCd -= dt;
      if (st.charges <= 0 || st.hitCd > 0) continue;
      let ground = false;
      for (const sh of s.shades) {
        if (sh.kind === 'stinger' && sh.state === 'buried') continue;
        if (dist(sh.x, sh.y, st.x, st.y) < 24 + (sh.kind === 'hulk' ? 14 : 0)) {
          sh.hp -= DITCH_DAMAGE;
          sh.flash = Math.max(sh.flash || 0, 0.1);
          sh.ditchT = 0.6; // the ditch holds the ankle a breath past the crossing
          ground = true;
        }
      }
      if (ground) {
        st.charges--;
        st.hitCd = 0.5;
        burst(s, st.x, st.y - 2, '#8a2f2a', 4, 36);
        SFX.mine();
      }
    } else if (st.kind === 'ballista') {
      // the sentry ballista works the night shift: a real bolt down the
      // existing pipeline (see updateBolts' flat branch), at the nearest
      // hunter inside 240 — never at what hides under sand, and never by day
      st.fireCd -= dt;
      if (!isNight(s) || st.fireCd > 0) continue;
      let best = null, bd = 240;
      for (const sh of s.shades) {
        if (sh.kind === 'stinger' && sh.state === 'buried') continue;
        const d = dist(st.x, st.y, sh.x, sh.y);
        if (d < bd) { bd = d; best = sh; }
      }
      if (best) {
        const d = bd || 1;
        const eng3 = profRank(s, 'engineer') >= 3; // an Engineer's ballistas: quicker, and heavier in the bolt
        s.bolts.push({
          x: st.x, y: st.y - 26,
          vx: ((best.x - st.x) / d) * 520, vy: ((best.y - 4 - st.y) / d) * 520,
          life: d / 520 + 0.06, ally: true, flat: eng3 ? 32 : 24, elem: 'earth',
        });
        st.fireCd = eng3 ? 1.1 : 1.6;
        burst(s, st.x, st.y - 26, '#d8c9a8', 4, 40);
        SFX.bolt();
      } else st.fireCd = 0.3; // nothing to shoot at: it asks again soon
    } else if (st.kind === 'bell') {
      // the alarm bell keeps one word a night: the first hunter across the
      // claim's edge after dark spends it — a ring, an announcement, and
      // six heartbeats of readiness in every won-over arm (and Pip's light)
      if (!isNight(s) || st.rungDay === s.day) continue;
      for (const sh of s.shades) {
        if (inTerritory(s, sh.x, sh.y)) {
          st.rungDay = s.day;
          s.bellBuffT = 6;
          announce(s, 'The alarm bell rings — the Hollow wakes to arms!');
          burst(s, st.x, st.y - 20, '#ffe98a', 12, 55);
          SFX.bell();
          break;
        }
      }
    } else if (st.kind === 'totem') {
      // the ward totem: the Dark-born inside its reach walk slower by two
      // fifths and burn, gently, the whole time — a candle's argument,
      // made in carved wood. It asks nothing and spends nothing. An
      // Engineer's totems (rank III) reach farther and burn deeper.
      const eng3 = profRank(s, 'engineer') >= 3;
      for (const sh of s.shades) {
        if (hostileElem(sh) !== 'dark') continue;
        if (dist(sh.x, sh.y, st.x, st.y) < (eng3 ? 165 : 130)) {
          sh.wardT = 0.3; // refreshed while it stands in the ward; slowMul reads it
          sh.hp -= (eng3 ? 4 : 3) * dt;
          sh.flash = Math.max(sh.flash || 0, 0.05);
        }
      }
    } else if (st.kind === 'garden') {
      // the garden plot: inside the claim, it raises a crop in its own
      // time — a fen cap, then berries, then a cap again — and waits,
      // patient as gardens are, for the keeper's hand (see harvestGarden)
      if (!st.crop && inTerritory(s, st.x, st.y)) {
        st.growT = (st.growT === undefined ? GARDEN_GROW : st.growT) - dt;
        if (st.growT <= 0) {
          st.crop = st.nextCrop || 'mushroom';
          st.nextCrop = st.crop === 'mushroom' ? 'berry' : 'mushroom';
          burst(s, st.x, st.y - 4, st.crop === 'mushroom' ? '#7fe8c8' : '#f3a0a8', 5, 34);
        }
      }
    } else if (st.kind === 'feast') {
      // the Keeper's Feast: while it stands, whoever of the keeper's
      // company comes near eats — the keeper's own blessing rides on
      // feastT; the allies' share is read where their bolts are priced
      st.serveT = (st.serveT === undefined ? 150 : st.serveT) - dt;
      if (dist(s.player.x, s.player.y, st.x, st.y) < 95) s.feastT = Math.max(s.feastT, 2);
      if (st.serveT <= 0) {
        st.gone = true;
        addFloater(s, st.x, st.y - 34, 'The feast is eaten — the table is bare', '#cbb98a');
      }
    }
  }
  if (s.structures.some((st) => st.gone)) s.structures = s.structures.filter((st) => !st.gone);
}

// Mend what the night has bitten: one wood, one patch, held E at a time.
// A workshop standing in the claim halves the price of the mending — every
// second patch is on the house, and the house remembers whose turn it is.
function doRepair(s) {
  const st = s.nearStruct;
  if (!st) return;
  const p = s.player;
  ensureStruct(st);
  p.actCd = 0.34;
  p.dir = st.x >= p.x ? 1 : -1;
  const housed = workshopActive(s);
  const free = housed && s.repairCredit;
  if (!free) {
    if (s.inv.wood < 1) {
      addFloater(s, st.x, st.y - 42, 'Need wood to mend it', '#e8a3a3');
      return;
    }
    s.inv.wood--;
  }
  s.repairCredit = housed ? !s.repairCredit : false;
  const eng2 = profRank(s, 'engineer') >= 2; // an Engineer's mending restores twice the work
  if (st.kind === 'spikes' || st.kind === 'ditch') {
    const cap = st.kind === 'spikes' ? SPIKE_CHARGES : DITCH_CHARGES;
    st.charges = Math.min(cap, st.charges + (eng2 ? 4 : 2));
    addFloater(s, st.x, st.y - 38, st.kind === 'spikes' ? 'Trap re-armed' : 'Ditch re-set', '#ffe9a8');
  } else {
    st.hp = Math.min(st.maxHp, st.hp + (eng2 ? 68 : 34));
    addFloater(s, st.x, st.y - 42, st.hp >= st.maxHp ? 'Made whole' : 'Mended', '#ffe9a8');
  }
  gainProfXp(s, 'engineer', 1); // mending is the Engineer's practice
  burst(s, st.x, st.y - 6, '#c9b18a', 6, 45);
  SFX.build();
}

// ---------------- interactions ----------------
// A Green Thumb, one time in four, finds the Hollow in a giving mood.
function greenThumb(s, key, x, y) {
  if (!hasTrait(s, 'greenthumb') || !s.rng.chance(0.25)) return;
  s.inv[key]++;
  if (s.stats[key] !== undefined) s.stats[key]++;
  addFloater(s, x, y - 70, '+1 more — Green Thumb', '#a8d86a');
}
// A Herbalist of the first rank reads the Hollow the way Moss reads a
// book: one time in three, there is one more where the eye expected none.
function herbalBonus(s, key, x, y) {
  if (profRank(s, 'herbalist') < 1 || !s.rng.chance(0.35)) return;
  s.inv[key]++;
  if (s.stats[key] !== undefined) s.stats[key]++;
  addFloater(s, x, y - 84, '+1 more — a Herbalist’s eye', '#a8d86a');
}

function doGather(s, e) {
  const p = s.player;
  p.actCd = (e.kind === 'bush' ? 0.26 : 0.34) * (s.tree && s.tree.forager ? 0.7 : 1); // Forager's Hands work quicker
  e.hitT = 0.35;
  p.dir = e.x >= p.x ? 1 : -1;
  if (e.kind === 'tree') {
    s.inv.wood++; s.stats.wood++;
    greenThumb(s, 'wood', e.x, e.y);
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
    greenThumb(s, 'stone', e.x, e.y);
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
    greenThumb(s, 'berries', e.x, e.y);
    herbalBonus(s, 'berries', e.x, e.y);
    gainProfXp(s, 'herbalist', 1); // the bush is the Herbalist's practice ground
    burst(s, e.x, e.y - 10, '#d63b47', 5, 44);
    addFloater(s, e.x, e.y - 36, '+1 Berry', '#f3a0a8');
    SFX.pickup();
  }
}

// ---------------- the cook-fire & the table -----------------------------------
// F at a campfire opens the pot (see the input wiring in update): a number
// chooses a recipe, the ingredients leave the pack, and the dish arrives.
// A granary standing in the claim makes the fire generous — half the time,
// the pot yields a second helping of whatever was cooked.
function cookRecipe(s, idx) {
  const r = RECIPES[idx];
  if (!r) return;
  const p = s.player;
  for (const [k, v] of Object.entries(r.needs)) {
    if ((s.inv[k] || 0) < v) {
      addFloater(s, p.x, p.y - 46, 'The pot wants more than that', '#e8a3a3');
      SFX.hurt();
      return;
    }
  }
  for (const [k, v] of Object.entries(r.needs)) s.inv[k] -= v;
  s.cooked[r.id] = true; // the Gourmet's ledger remembers every dish, once cooked
  gainProfXp(s, 'cook', 1); // the pot is the Cook's practice
  gainXP(s, XP_GAIN.make); // …and the keeper's own road counts every dish
  // a Cook of the second rank coaxes the pot, one time in three, into
  // something finer than the recipe promises — ×1.5 in the eating
  const fineDish = profRank(s, 'cook') >= 2 && s.rng.chance(0.3);
  if (fineDish) s.fine[r.gives] = (s.fine[r.gives] || 0) + 1;
  else s.inv[r.gives]++;
  if (r.gives === 'roast') s.stats.roast++;
  let extra = false;
  if (granaryActive(s) && s.rng.chance(0.5)) { // the granary's second helping, one time in two
    s.inv[r.gives]++;
    if (r.gives === 'roast') s.stats.roast++;
    extra = true;
  }
  addFloater(s, p.x, p.y - 40, extra ? `Cooked — ${r.name}, and a second helping`
    : fineDish ? `Cooked — a Fine ${r.name}!` : `Cooked — ${r.name}`, '#f0b27a');
  burst(s, p.x, p.y - 8, '#f0b27a', 8, 45);
  SFX.cook();
}

// The Cook's third rank, set on the fire like everything else: a Keeper's
// Feast — a roast, a cake and a pie laid out as one table, placed beside
// the keeper, from which the keeper and their whole company eat for as
// long as it stands (see updateStructures' feast branch, buildStatusList).
function cookFeast(s) {
  const p = s.player;
  if (profRank(s, 'cook') < 3) return;
  if (s.inv.roast < 1 || s.inv.cake < 1 || s.inv.pie < 1) {
    addFloater(s, p.x, p.y - 46, 'A Feast wants a roast, a cake and a pie', '#e8a3a3');
    SFX.hurt();
    return;
  }
  s.inv.roast--; s.inv.cake--; s.inv.pie--;
  // a place for the table: the first dry pace around the keeper wins
  let fx = p.x + p.dir * 34, fy = p.y + 8;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const nx = p.x + Math.cos(a) * 34, ny = p.y + Math.sin(a) * 34;
    if (!inPond(s.world, nx, ny, 10)) { fx = nx; fy = ny; break; }
  }
  s.structures.push({ kind: 'feast', x: fx, y: fy, r: 16, hp: 30, maxHp: 30, serveT: 150 });
  gainProfXp(s, 'cook', 2);
  addFloater(s, fx, fy - 40, 'A Keeper’s Feast is laid — eat, all of you', '#f0b27a');
  burst(s, fx, fy - 6, '#f0b27a', 12, 55);
  SFX.cook();
  pipCelebrate(s);
}

// F anywhere else eats the best of what's carried, in this order: the
// cooked dishes first (a roast, then its spiced heir, the grilled fish
// and its chowder, a cake, a pie, the smoked moonkoi, a stew, a skewer),
// then a moonpetal (which also mends), then Spirit Tea (a full belly and
// thirty swift seconds), the altar's smaller tea, raw fish and berries —
// worth more cooked, or traded to a certain herbalist — and last of all
// the drinks that are not food at all: the Umbral Draught, a way of
// seeing, and the Frostward Tonic, a way of being let alone by the sky.
// While a granary stands in the claim, every timed blessing off the plate
// lasts half again as long (foodBuffMul).
function tryEatOrCook(s) {
  const p = s.player;
  // a dish counts whether it sits in the pack plain or Fine (see cookRecipe)
  const has = (k) => (s.inv[k] || 0) + (s.fine[k] || 0) > 0;
  const kind = has('roast') ? 'roast'
    : has('spiced') ? 'spiced'
    : has('grilled') ? 'grilled'
    : has('chowder') ? 'chowder'
    : has('cake') ? 'cake'
    : has('pie') ? 'pie'
    : has('smoked') ? 'smoked'
    : has('herbalstew') ? 'herbalstew'
    : has('skewer') ? 'skewer'
    : s.inv.moonpetal > 0 ? 'moonpetal'
    : s.inv.tea > 0 ? 'tea'
    : has('moontea') ? 'moontea'
    : s.inv.fish > 0 ? 'fish'
    : s.inv.berries > 0 ? 'berry'
    : s.inv.draught > 0 ? 'draught'
    : has('tonic') ? 'tonic' : null;
  if (!kind) return;
  // a Fine dish, when the pack holds one, is eaten first — the same dish,
  // half again the dish (see cookRecipe)
  let fine = false;
  if ((s.fine[kind] || 0) > 0) { s.fine[kind]--; fine = true; }
  else s.inv[kind === 'berry' ? 'berries' : kind]--;
  const f = FOOD[kind];
  // a Cook of the first rank plates blessings that linger: every timed
  // blessing off the cook-fire runs a quarter longer in their hands
  const cookMul = profRank(s, 'cook') >= 1
    && ['skewer', 'herbalstew', 'spiced', 'moontea', 'grilled', 'chowder', 'smoked', 'tonic'].includes(kind) ? 1.25 : 1;
  const mul = foodBuffMul(s) * cookMul * (fine ? 1.5 : 1);
  p.hunger = Math.min(100, p.hunger + Math.round(f.hunger * (fine ? 1.5 : 1)));
  p.hp = Math.min(maxHpOf(s), p.hp + Math.round(f.health * (fine ? 1.5 : 1)));
  if (kind === 'tea') {
    s.teaT = 30 * mul; // the shrine's blessing: light feet for half a minute
    addFloater(s, p.x, p.y - 40, 'Spirit Tea — swift for 30s', '#dceeff');
  } else if (kind === 'draught') {
    s.statuses.nightsight = (s.devoted.kaelith ? 90 : 60) * mul; // a minute of seeing the night as the elves do — ninety heartbeats, at family measure
    addFloater(s, p.x, p.y - 40, 'Umbral Draught — the dark lifts', '#cfc4ff');
    SFX.blip();
  } else if (kind === 'skewer') {
    s.statuses.nightsight = Math.max(s.statuses.nightsight, 20 * mul); // the fen's own glow, borrowed for twenty heartbeats
    addFloater(s, p.x, p.y - 40, 'Mushroom Skewer — the fen lights your eyes', '#a8ecd8');
    SFX.blip();
  } else if (kind === 'herbalstew') {
    s.stewWarmT = 30 * mul * (profRank(s, 'herbalist') >= 3 ? 1.5 : 1); // the stew keeps mending after the bowl is empty — half again as long, from a master Herbalist's pot
    addFloater(s, p.x, p.y - 40, 'Herbal Stew — warmth that lingers', '#b9d189');
  } else if (kind === 'spiced') {
    s.firedT = 45 * mul; // spice in the blood: the arms argue harder
    addFloater(s, p.x, p.y - 40, 'Spiced Roast — Fired Up', '#f0a35e');
  } else if (kind === 'grilled') {
    s.tideT = 40 * mul; // Tide-Blessed: while the pond's taste lasts, the fires give half again as much
    addFloater(s, p.x, p.y - 40, 'Grilled Fish — Tide-Blessed', '#a8d8f0');
    SFX.blip();
  } else if (kind === 'chowder') {
    s.tideT = 50 * mul; // the chowder is the grilled fish's blessing, in a deeper bowl: Tide-Blessed, longer
    addFloater(s, p.x, p.y - 40, 'Fisherman’s Chowder — Tide-Blessed', '#a8d8f0');
    SFX.blip();
  } else if (kind === 'smoked') {
    s.smokedT = 150 * mul; // Smoked Satiety: the silver fish, kept — hunger fades half as fast while it lasts
    addFloater(s, p.x, p.y - 40, 'Smoked Moonkoi — a full belly, long kept', '#ffd98a');
  } else if (kind === 'tonic') {
    s.elemwardT = 60 * mul; // the tonic's ward: elemental harm falls by two-fifths while it runs in the blood
    addFloater(s, p.x, p.y - 40, 'Frostward Tonic — the elements blunt themselves on you', '#9fc6e8');
    SFX.blip();
  } else if (kind === 'fish') {
    addFloater(s, p.x, p.y - 40, 'Emberfish, raw off the line', '#ffd98a');
  } else if (kind === 'moontea') {
    s.ember = Math.min(EMBER_MAX, s.ember + 30); // the petal's light, drunk at once
    s.moonteaT = 40 * mul; // …and the fires give faster while it lasts
    addFloater(s, p.x, p.y - 40, 'Moonpetal Tea — the lantern drinks deep', '#d8ccff');
    SFX.blip();
  } else {
    addFloater(s, p.x, p.y - 40, `+${f.hunger} Hunger`, '#ffd98a');
  }
  SFX.eat();
}

// The fen's mushrooms, gathered by hand: a cluster gives one cap and then
// wants forty heartbeats to grow its glow back (see the context scan in
// update, and the dimmed caps in render.js while it regrows).
function gatherMushroom(s) {
  const mu = s.nearShroom;
  if (!mu) return;
  const p = s.player;
  p.actCd = 0.3;
  p.dir = mu.x >= p.x ? 1 : -1;
  mu.harvested = 40;
  s.inv.mushroom++;
  if (s.devoted.sessha) { // the Coil's Embrace: in a Devoted keeper's hands, the fen gives twice
    s.inv.mushroom++;
    addFloater(s, mu.x, mu.y - 44, 'The Coil’s Embrace — the fen gives twice', '#7dd87d');
  }
  greenThumb(s, 'mushroom', mu.x, mu.y);
  herbalBonus(s, 'mushroom', mu.x, mu.y);
  gainProfXp(s, 'herbalist', 1); // the fen is the Herbalist's practice ground
  burst(s, mu.x, mu.y - 4, '#7fe8c8', 6, 40);
  addFloater(s, mu.x, mu.y - 30, '+1 Mirefen Mushroom', '#a8ecd8');
  SFX.pickup();
}

// The garden plot's harvest: a crop raised inside the claim, taken by
// hand like everything else the Hollow gives.
function harvestGarden(s) {
  const st = s.nearGarden;
  if (!st || !st.crop) return;
  const p = s.player;
  p.actCd = 0.3;
  p.dir = st.x >= p.x ? 1 : -1;
  if (st.crop === 'mushroom') {
    s.inv.mushroom++;
    addFloater(s, st.x, st.y - 32, '+1 Mirefen Mushroom — from your own plot', '#a8ecd8');
  } else {
    s.inv.berries += 2; s.stats.berries += 2;
    addFloater(s, st.x, st.y - 32, '+2 Berries — from your own plot', '#f3a0a8');
  }
  st.crop = null;
  st.growT = GARDEN_GROW;
  gainProfXp(s, 'herbalist', 1);
  burst(s, st.x, st.y - 4, '#a8d86a', 6, 40);
  SFX.pickup();
}

// ---------------- the pond's patience: fishing ---------------------------------
// E at the pond's edge casts a line; a short, still wait later the pond
// answers — junk, mostly honest fish, and once in a while the silver
// impossibility the moon planted. All of it priced by the seeded hand,
// and a Fisher's ranks bend the odds the way ranks bend everything.
function startFishing(s) {
  const p = s.player;
  if (s.fishing || !s.fishSpot) return;
  s.fishing = { t: 2.4, x: s.fishSpot.x, y: s.fishSpot.y };
  p.actCd = 0.3;
  addFloater(s, p.x, p.y - 48, 'The line goes out…', '#a8d8f0');
  SFX.blip();
}

function resolveFishing(s) {
  const f = s.fishing;
  s.fishing = null;
  const p = s.player;
  gainProfXp(s, 'fisher', 1); // the pond teaches by the cast, catch or none
  gainXP(s, XP_GAIN.make); // …and the keeper's own road counts every cast
  const r = profRank(s, 'fisher');
  let junk = 0.35, koi = 0.08;
  if (r >= 1) { junk = 0.20; koi = 0.13; } // a Fisher's line is refused less
  const roll = s.rng.next();
  const caught = roll < koi ? 'moonkoi' : roll < 1 - junk ? 'fish' : null;
  if (!caught) {
    addFloater(s, f.x, f.y - 14, 'An old boot. The pond is laughing.', '#b9c4de');
    SFX.noise(0.12, { gain: 0.07, freq: 700 });
    return;
  }
  s.inv[caught]++;
  if (caught === 'moonkoi') {
    addFloater(s, f.x, f.y - 18, 'A MOONKOI — silver, and impossible', '#e8f0ff');
    burst(s, f.x, f.y - 4, '#dfe9ff', 12, 55);
    SFX.shard();
  } else {
    addFloater(s, f.x, f.y - 18, '+1 Emberfish', '#ffd9a8');
    burst(s, f.x, f.y - 4, '#f0a35e', 7, 45);
    SFX.pickup();
  }
  if (r >= 2 && s.rng.chance(0.25)) { // one cast in four, the pond pays twice
    s.inv[caught]++;
    addFloater(s, p.x, p.y - 62, 'Two at once — a Fisher’s luck', '#a8d8f0');
  }
}

// ---------------- the keeper's kit, spent --------------------------------------
// Six small made things, each with its own key and its own road into the
// game's systems. None of them works from inside a menu: they are spent
// standing in the world, like everything else the keeper does.

// H — a bandage: 25 health over 5 seconds, but only while no hunter is
// within 130 — the mending pauses under pressure and resumes in the quiet.
function useBandage(s) {
  if (s.inv.bandage <= 0 || s.bandageT > 0) return;
  s.inv.bandage--;
  s.bandageT = 5;
  addFloater(s, s.player.x, s.player.y - 46, 'Bandaged — keep clear of the dark', '#d8e6c8');
  SFX.eat();
}

// N — the antidote: Stung and Gloom washed out at once, and the skin waxed
// against the rain for a minute (the Drenched status reads statuses.dry).
function useAntidote(s) {
  if (s.inv.antidote <= 0) return;
  s.inv.antidote--;
  s.statuses.stung = 0;
  s.statuses.gloom = 0;
  s.statuses.dry = profRank(s, 'herbalist') >= 3 ? 120 : 60; // a master Herbalist's wax holds twice as long
  addFloater(s, s.player.x, s.player.y - 46, 'Antidote — venom, gloom and wet, washed away', '#a8ecd8');
  burst(s, s.player.x, s.player.y - 8, '#7fe8c8', 8, 45);
  SFX.blip();
}

// L — lantern oil: the lantern's reach grows by a quarter, and stays grown
// until the next dawn (oilT is counted down in update; lanternR reads it).
function useOil(s) {
  if (s.inv.oil <= 0 || s.oilT > 0) return;
  s.inv.oil--;
  s.oilT = ((1.03 - s.tod + 1) % 1) * DAY_LENGTH; // the heartbeats between now and the dawn's first light
  addFloater(s, s.player.x, s.player.y - 46, 'Lantern Oil — the light burns wider until dawn', '#ffd98a');
  SFX.blip();
}

// U — the repair kit: the nearest work that wants mending, made whole at
// once — full strength, or a trap's full set of teeth — for no wood at all.
function useKit(s) {
  if (s.inv.kit <= 0) return;
  const st = s.nearStruct;
  if (!st) {
    if (s.spellCd <= 0) { s.spellCd = 0.9; addFloater(s, s.player.x, s.player.y - 46, 'No work of yours nearby wants mending', '#b9c4de'); }
    return;
  }
  s.inv.kit--;
  ensureStruct(st);
  if (st.kind === 'spikes') st.charges = SPIKE_CHARGES;
  else if (st.kind === 'ditch') st.charges = DITCH_CHARGES;
  else st.hp = st.maxHp;
  gainProfXp(s, 'engineer', 1); // a kit well spent is practice too
  addFloater(s, st.x, st.y - 42, 'Made whole — the kit is spent', '#ffe9a8');
  burst(s, st.x, st.y - 6, '#c9b18a', 10, 50);
  SFX.build();
}

// V — beast bait: thrown a pace ahead of the keeper, and for ten seconds
// the night would rather eat it (see huntTarget). The Hulk is not fooled,
// and neither are the Lost — people are not dogs.
function useBait(s) {
  if (s.inv.bait <= 0) return;
  s.inv.bait--;
  const p = s.player;
  s.bait = { x: clamp(p.x + p.dir * 46, 20, WORLD_W - 20), y: p.y, t: 10 };
  addFloater(s, s.bait.x, s.bait.y - 30, 'Beast Bait down — the night sniffs', '#e8a3a3');
  SFX.pickup();
}

// O — a ward candle: set at the keeper's feet, a small true light (72) that
// a plain Shade will not cross — the sentry brazier's argument, pocket-sized.
// It burns until the dawn takes it (update clears the candles by daylight).
function useCandle(s) {
  if (s.inv.candle <= 0) return;
  s.inv.candle--;
  const p = s.player;
  s.candles.push({ x: clamp(p.x + p.dir * 30, 20, WORLD_W - 20), y: p.y + 6 });
  addFloater(s, p.x, p.y - 46, 'Ward Candle set — the plain dark will not cross', '#ffe9a8');
  SFX.blip();
}

// Y — an ember flask: bottled emberfall, stoppered in stone. Hurled at
// the nearest hunter within reach — or bursting a pace ahead, if the
// night has sent none close — it breaks in fire: 45 harm to everything
// the burst touches, priced in fire like everything the lantern makes.
// What lies buried under the sand is under the argument, as always.
function useFlask(s) {
  if (s.inv.flask <= 0) return;
  const p = s.player;
  let tx = p.x + p.dir * 92, ty = p.y, best = null, bd = 190;
  for (const sh of s.shades) {
    if (sh.kind === 'stinger' && sh.state === 'buried') continue;
    const d = dist(p.x, p.y, sh.x, sh.y);
    if (d < bd) { bd = d; best = sh; }
  }
  if (best) { tx = best.x; ty = best.y; }
  s.inv.flask--;
  for (const sh of s.shades) {
    if (sh.kind === 'stinger' && sh.state === 'buried') continue;
    if (dist(tx, ty, sh.x, sh.y) > 74 + (sh.kind === 'hulk' ? 18 : 0)) continue;
    sh.hp -= 45 * elementMul('fire', hostileElem(sh));
    sh.lastHitBy = null; // the keeper's own hand threw it: the kill is the keeper's
    sh.flash = 0.2;
    const kl = Math.hypot(sh.x - tx, sh.y - ty) || 1;
    sh.x += ((sh.x - tx) / kl) * 18;
    sh.y += ((sh.y - ty) / kl) * 18;
    burst(s, sh.x, sh.y - 6, '#f0782e', 6, 55);
  }
  burst(s, tx, ty - 6, '#f0782e', 20, 95);
  burst(s, tx, ty - 6, '#ffd98a', 10, 70);
  addFloater(s, tx, ty - 52, 'Ember Flask — the night blooms fire', '#f0a35e');
  SFX.boom();
}

// Z — a dawnlight elixir: the dawn, distilled and stoppered. Drunk down
// it is morning in the body and in the lantern at once — health and
// Emberlight together, no fire required and no waiting asked.
function useElixir(s) {
  if (s.inv.elixir <= 0) return;
  s.inv.elixir--;
  const p = s.player;
  p.hp = Math.min(maxHpOf(s), p.hp + 40);
  s.ember = Math.min(EMBER_MAX, s.ember + 50);
  addFloater(s, p.x, p.y - 46, 'Dawnlight Elixir — warmth, and the lantern drinks deep', '#ffe98a');
  burst(s, p.x, p.y - 8, '#ffe98a', 12, 55);
  burst(s, p.x, p.y - 8, '#f0782e', 6, 45);
  SFX.blip();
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
  if (isBloodMoon(s)) unlockFeat(s, 'bloodmoon'); // a dawn called early is still a blood night seen through
  s.day++;
  awardPoint(s, 'a dawn called early');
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
  if (kind === 'garden' && profRank(s, 'herbalist') < 2) valid = false; // the plot is Moss's teaching, not the build menu's — Herbalist II first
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
  const R_BY_KIND = {
    campfire: 16, torch: 10, shelter: 30, wall: 13, spikes: 12, brazier: 14,
    tower: 16, granary: 18, workshop: 18, infirmary: 18, totem: 10, ballista: 14, bell: 10, ditch: 20, garden: 14,
  };
  const hpMul = structHpMul(s) * (profRank(s, 'engineer') >= 1 ? 1.25 : 1); // a Wardstone at the belt, a Master Builder's hands — and an Engineer's own works stand a quarter stronger
  const st = { kind: g.kind, x: g.x, y: g.y, r: R_BY_KIND[g.kind] ?? 16, hp: Math.round(structMaxHp(g.kind) * hpMul), maxHp: Math.round(structMaxHp(g.kind) * hpMul) };
  if (g.kind === 'spikes') { st.charges = SPIKE_CHARGES; st.hitCd = 0; }
  if (g.kind === 'ditch') { st.charges = DITCH_CHARGES; st.hitCd = 0; }
  if (g.kind === 'ballista') st.fireCd = 0;
  if (g.kind === 'garden') { st.crop = null; st.growT = GARDEN_GROW; st.nextCrop = 'mushroom'; }
  s.structures.push(st);
  s.stats.built++;
  gainProfXp(s, 'engineer', 1); // building is the Engineer's practice
  gainXP(s, XP_GAIN.make); // …and the keeper's own road counts every raised work
  burst(s, g.x, g.y, '#c9b18a', 12, 70);
  const label = g.kind === 'campfire' ? 'Campfire lit' : g.kind === 'torch' ? 'Torch planted'
    : g.kind === 'wall' ? 'Wall raised' : g.kind === 'spikes' ? 'Spike trap set'
    : g.kind === 'brazier' ? 'Sentry brazier lit' : g.kind === 'shelter' ? 'Shelter raised'
    : g.kind === 'tower' ? 'Watchtower raised — the claim reaches a little farther'
    : g.kind === 'granary' ? 'Granary raised — the claim eats better now'
    : g.kind === 'workshop' ? 'Workshop raised — the forge and the mending come cheaper'
    : g.kind === 'infirmary' ? 'Infirmary raised — quiet hands, clean linen'
    : g.kind === 'totem' ? 'Ward totem planted — the Dark-born will feel it'
    : g.kind === 'ballista' ? 'Sentry ballista set — it works the night shift'
    : g.kind === 'bell' ? 'Alarm bell hung — it will speak once a night'
    : g.kind === 'garden' ? 'Garden plot dug — what the claim feeds, grows'
    : 'Spike ditch dug — mind your own step less than theirs';
  addFloater(s, g.x, g.y - 44, label, '#ffe9a8');
  SFX.build();
  s.buildMode = null;
}

// ---------------- shades ----------------
// Where the night enters from: a map edge, far from the keeper, on dry land.
function shadeSpawnPos(s) {
  const p = s.player;
  let x = 0, y = 0, ok = false;
  for (let i = 0; i < 14 && !ok; i++) {
    const side = s.rng.int(0, 3);
    if (side === 0) { x = s.rng.range(50, WORLD_W - 50); y = 50; }
    else if (side === 1) { x = s.rng.range(50, WORLD_W - 50); y = WORLD_H - 50; }
    else if (side === 2) { x = 50; y = s.rng.range(50, WORLD_H - 50); }
    else { x = WORLD_W - 50; y = s.rng.range(50, WORLD_H - 50); }
    ok = dist(x, y, p.x, p.y) > 430 && !inPond(s.world, x, y, 0) && !inTerritory(s, x, y); // the night enters from outside the claim
  }
  if (!ok) { x = p.x > WORLD_W / 2 ? 60 : WORLD_W - 60; y = p.y > WORLD_H / 2 ? 60 : WORLD_H - 60; }
  return [x, y];
}

function spawnShade(s) {
  const p = s.player;
  const [x, y] = shadeSpawnPos(s);
  // From night 2 the Hollow also sends stalkers: smaller, quicker shades with
  // a violet cast that cannot take as much light (or dish out as much hurt).
  // Under a blood moon they come far more readily.
  const stalker = s.day >= 2 && s.rng.chance(isBloodMoon(s) ? 0.55 : 0.35);
  const maxHp = Math.round((26 + s.day * 8) * (stalker ? 0.6 : 1));
  const baseSpeed = 92 + s.day * 5;
  s.shades.push({
    x, y, kind: stalker ? 'stalker' : 'shade', hp: maxHp, maxHp,
    speed: stalker ? Math.min(196, baseSpeed * 1.38) : Math.min(148, baseSpeed),
    scale: stalker ? 0.78 : 1, burnMul: 1,
    dmg: stalker ? 6 : SHADE_TOUCH_DAMAGE,
    dir: p.x >= x ? 1 : -1, fade: 1, phase: s.rng.range(0, 6.28),
    lunging: 0, lungeCd: s.rng.range(2, 4.5),
  });
  if (dist(x, y, p.x, p.y) < 640) SFX.growl();
}

// Night Wraiths come in small packs of tattered white hunger: quicker than
// any shade, and gone in a breath of light or a single bolt — but their
// touch leaves the Gloom on the keeper's appetite.
function spawnWraithPack(s) {
  const p = s.player;
  const [bx, by] = shadeSpawnPos(s);
  const n = isBloodMoon(s) ? 3 : (s.rng.chance(0.5) ? 3 : 2);
  for (let i = 0; i < n; i++) {
    const maxHp = 16 + s.day * 2;
    s.shades.push({
      x: clamp(bx + s.rng.range(-46, 46), 30, WORLD_W - 30),
      y: clamp(by + s.rng.range(-46, 46), 30, WORLD_H - 30),
      kind: 'wraith', hp: maxHp, maxHp,
      speed: Math.min(182, 130 + s.day * 4), scale: 0.95, burnMul: 2.4,
      dmg: 5,
      dir: p.x >= bx ? 1 : -1, fade: 1, phase: s.rng.range(0, 6.28),
      lunging: 0, lungeCd: s.rng.range(1.4, 3),
    });
  }
  if (dist(bx, by, p.x, p.y) < 640) SFX.growl();
}

// The Fen Lurker rises only in Mirefen and only at night: a mossy hill of a
// thing that takes four bolts to discourage, hits like a falling tree, and
// leaves the Gloom behind. By day it sinks back into the fen and is gone.
function spawnLurker(s) {
  const p = s.player;
  for (let t = 0; t < 42; t++) {
    const x = s.rng.range(80, WORLD_W - 80), y = s.rng.range(80, WORLD_H - 80);
    if (biomeAt(s.world, x, y) !== 'mirefen') continue;
    if (inPond(s.world, x, y, 0) || dist(x, y, p.x, p.y) < 360) continue;
    const maxHp = Math.round((26 + s.day * 8) * 3.2);
    s.shades.push({
      x, y, kind: 'lurker', hp: maxHp, maxHp,
      speed: 52, scale: 1.5, burnMul: 0.7, dmg: 12,
      dir: p.x >= x ? 1 : -1, fade: 1, phase: s.rng.range(0, 6.28),
      lunging: 0, lungeCd: s.rng.range(3, 5),
    });
    return;
  }
}

// ---------------- the newer hunters ------------------------------------------
// Four more mouths the Hollow has grown, one to a land and one to the red
// moon. They live in the same list as the shades, so the keeper's bolts, the
// Surge, the won-over allies and the spike traps all find them the same way;
// what differs is how each of them hunts.

// A dry place inside one land, at a ring's distance from the keeper, and
// never inside the keeper's claim — the lands keep their own borders.
function biomeSpawnPos(s, biome, minD, maxD) {
  const p = s.player;
  for (let t = 0; t < 42; t++) {
    const a = s.rng.range(0, Math.PI * 2), d = s.rng.range(minD, maxD);
    const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
    if (x < 60 || x > WORLD_W - 60 || y < 60 || y > WORLD_H - 60) continue;
    if (inPond(s.world, x, y, 0)) continue;
    if (biomeAt(s.world, x, y) !== biome) continue;
    if (inTerritory(s, x, y)) continue;
    return [x, y];
  }
  return null;
}

// The Frost Revenant: Frostmere's grief, walking. Quicker than any shade,
// and the light is crueller to it than to anything else that hunts — it
// slows in the glow and unravels in it, back into the cold it came from.
function spawnRevenant(s) {
  const pos = biomeSpawnPos(s, 'frostmere', 360, 560);
  if (!pos) return;
  const [x, y] = pos;
  const maxHp = Math.round((26 + s.day * 8) * 1.1);
  s.shades.push({
    x, y, kind: 'revenant', hp: maxHp, maxHp,
    speed: Math.min(205, 146 + s.day * 3), scale: 1.06, burnMul: 2.2, dmg: 11,
    dir: s.player.x >= x ? 1 : -1, fade: 1, phase: s.rng.range(0, 6.28),
    lunging: 0, lungeCd: 3, atkT: 0,
  });
  if (dist(x, y, s.player.x, s.player.y) < 640) SFX.growl();
}

// The Dune Stinger keeps the sun's hours as happily as the dark's: it waits
// buried in its own sand with only a tail above it, and erupts when the
// keeper walks close enough to be worth the ambush.
function spawnStinger(s) {
  const pos = biomeSpawnPos(s, 'dunes', 300, 520);
  if (!pos) return;
  const [x, y] = pos;
  const maxHp = Math.round((26 + s.day * 8) * 0.8);
  s.shades.push({
    x, y, kind: 'stinger', hp: maxHp, maxHp, state: 'buried',
    speed: 98, scale: 1, burnMul: 0, dmg: 7,
    dir: s.player.x >= x ? 1 : -1, fade: 1, phase: s.rng.range(0, 6.28),
    lunging: 0, lungeCd: 2, lungeT: 0, lungeDx: 0, lungeDy: 0, atkT: 0,
  });
}

// The Mire Spitter: the fen's artillery. It keeps its distance, minds the
// light after a fashion, and spits gloom in slow green arcs — arcs a wall
// will happily take in the keeper's place.
function spawnSpitter(s) {
  const p = s.player;
  for (let t = 0; t < 42; t++) {
    const x = s.rng.range(80, WORLD_W - 80), y = s.rng.range(80, WORLD_H - 80);
    if (biomeAt(s.world, x, y) !== 'mirefen') continue;
    if (inPond(s.world, x, y, 0) || dist(x, y, p.x, p.y) < 360) continue;
    if (inTerritory(s, x, y)) continue;
    const maxHp = Math.round((26 + s.day * 8) * 0.9);
    s.shades.push({
      x, y, kind: 'spitter', hp: maxHp, maxHp,
      speed: 64, scale: 1.15, burnMul: 1, dmg: 5,
      dir: p.x >= x ? 1 : -1, fade: 1, phase: s.rng.range(0, 6.28),
      lunging: 0, lungeCd: 3, spitCd: s.rng.range(1.6, 2.8), atkT: 0, pushX: 0, pushY: 0,
    });
    return;
  }
}

// The Ember Hulk: the red moon's champion, once a blood night. A mountain
// of basalt with a fire in its chest — light does not burn it, the Surge
// cannot move it, and its slam is announced honestly before it lands.
function spawnHulk(s) {
  const [x, y] = shadeSpawnPos(s);
  const maxHp = 380 + s.day * 30;
  s.shades.push({
    x, y, kind: 'hulk', hp: maxHp, maxHp,
    speed: 46, scale: 2.05, burnMul: 0, dmg: 16, touchR: 48,
    dir: s.player.x >= x ? 1 : -1, fade: 1, phase: s.rng.range(0, 6.28),
    lunging: 0, lungeCd: 3, telegraph: 0, slamCd: 3.5, atkT: 0,
  });
  showToast(s, '— THE EMBER HULK —', 'Something enormous has taken the red moon’s dare');
  burst(s, x, y - 14, '#e86a17', 20, 80);
  SFX.boom();
  SFX.growl();
}

// One road for everything the keeper's side unmakes: the burst, the word,
// and whatever the thing was carrying. (The caller splices.)
function killHostile(s, sh) {
  // Every unmaking pops: a breath of dark, and of the hunter's own
  // element, in the moment it comes apart. (The Revenant and the Hulk
  // keep their larger farewells, below.)
  if (sh.kind !== 'revenant' && sh.kind !== 'hulk') {
    burst(s, sh.x, sh.y - 8, '#454b58', 9, 52);
    burst(s, sh.x, sh.y - 8, ELEMENT_COLORS[hostileElem(sh)] || '#8a7fd6', 5, 40);
  }
  // experience, paid first: the deed teaches the hand that landed the
  // last blow — a won-over ally who finished it grows herself; every
  // other road (the keeper's hand, their arts, their engines) pays the
  // keeper. Kinds are priced in config's XP_GAIN; the Hulk is a mountain.
  const xpAmt = XP_GAIN[sh.kind] ?? XP_GAIN.shade;
  if (sh.lastHitBy && typeof sh.lastHitBy === 'object') gainAllyXp(s, sh.lastHitBy, xpAmt);
  else gainXP(s, xpAmt);
  // the Coinfinder's luck: what the night drops, the keeper finds — a few
  // bright coins in the grass where a hunter fell, the Hulk's own hoard
  // excepted (it already pays in the open, below)
  if (sh.kind !== 'hulk' && s.gear && s.gear.charm === 'coinfinder' && s.rng.chance(0.35)) {
    const found = 1 + Math.floor(s.rng.next() * 3);
    s.inv.coins += found;
    addFloater(s, sh.x, sh.y - 52, `+${found} Ember Coins — the Coinfinder stirs`, '#ffd98a');
  }
  if (sh.kind === 'revenant') {
    burst(s, sh.x, sh.y - 8, '#cfe4ff', 14, 65);
    burst(s, sh.x, sh.y - 8, '#7fb2e0', 8, 45);
    s.ember = Math.min(EMBER_MAX, s.ember + 18); // grief, burnt, is drinkable light
    addFloater(s, sh.x, sh.y - 34, '+18 Emberlight — the revenant unravels', '#cfe4ff');
    dropGear(s, sh.x, sh.y, 'frostspear'); // and what it carried, frozen mid-grief, is a spear of its own element
  } else if (sh.kind === 'hulk') {
    burst(s, sh.x, sh.y - 14, '#e86a17', 26, 100);
    burst(s, sh.x, sh.y - 14, '#ffd98a', 14, 70);
    burst(s, sh.x, sh.y - 14, '#3a3f4a', 12, 55);
    SFX.boom();
    awardPoint(s, 'the Hulk felled');
    s.hulkFelled = true; // the Hollow's talk remembers a fallen mountain (see extraLines)
    unlockAttune(s, 'lightning'); // the storm the mountain carried, the lantern keeps
    checkAwaken(s); // …and a fallen mountain is one of Dawnforged's two roads
    unlockFeat(s, 'dragonslayer');
    if (s.npc.questKaida === 'active') s.npc.questKaida = 'ready'; // Kaida's measure, kept — the tale is the keeper's to carry to her roost now
    dropGear(s, sh.x, sh.y, 'stormbrand'); // the mountain's blade, first of its hoard
    s.inv.kit++; // …and the tools its last keeper carried, still good
    s.inv.coins += 6; // …and the small bright currency of the Hollow, hoarded like everything else it owned
    addFloater(s, sh.x, sh.y - 74, '+1 Repair Kit · +6 Ember Coins — from the Hulk’s hoard', '#ffd9b0');
    if (s.shards < 3) { // it was carrying part of the dawn in its chest
      s.world.shards.push({ x: sh.x, y: sh.y, taken: false, phase: s.rng.range(0, Math.PI * 2) });
      addFloater(s, sh.x, sh.y - 60, 'The Hulk carried an Ember Shard!', '#ffd23d');
      SFX.shard();
    } else {
      s.ember = Math.min(EMBER_MAX, s.ember + 60);
      s.inv.roast++; s.inv.cake++;
      addFloater(s, sh.x, sh.y - 60, '+60 Emberlight, +1 Roast, +1 Spice Cake — the Hulk’s hoard', '#ffd9b0');
    }
  } else if (sh.kind === 'stinger') {
    burst(s, sh.x, sh.y - 4, '#c8a468', 12, 60);
    burst(s, sh.x, sh.y - 4, '#8a5a28', 7, 45);
    addFloater(s, sh.x, sh.y - 30, 'Stinger felled', '#e8d9a8');
    dropGear(s, sh.x, sh.y, 'venomfang'); // its own tail, kept as a dagger
    if (s.rng.chance(0.5)) { // the venom sac, drawn right, is its own antidote — one time in two
      s.inv.antidote++;
      addFloater(s, sh.x, sh.y - 48, '+1 Antidote Draught — drawn from the venom sac', '#a8ecd8');
    }
  } else if (sh.kind === 'spitter') {
    burst(s, sh.x, sh.y - 6, '#5d7a44', 12, 55);
    burst(s, sh.x, sh.y - 6, '#8fae5c', 7, 40);
    addFloater(s, sh.x, sh.y - 32, 'Spitter silenced', '#b9d189');
    dropGear(s, sh.x, sh.y, 'tide-staff'); // the fen's artillery, washed clean, is a staff of water
  } else if (sh.kind === 'lurker') {
    burst(s, sh.x, sh.y - 6, '#3d4a2e', 14, 60);
    burst(s, sh.x, sh.y - 6, '#8fae5c', 8, 45);
    addFloater(s, sh.x, sh.y - 34, 'The lurker settles — for good', '#b9d189');
    dropGear(s, sh.x, sh.y, 'lurker-hide'); // a hide like that is armour waiting to happen
  } else if (sh.kind === 'wraith') {
    burst(s, sh.x, sh.y - 6, '#8a7fd6', 14, 60);
    burst(s, sh.x, sh.y - 6, '#454b58', 8, 45);
    addFloater(s, sh.x, sh.y - 32, 'Wraith unbound', '#c9bff0');
    dropGear(s, sh.x, sh.y, 'nightingale'); // the wraith's own bow, strung with the dark it sang in
  } else {
    burst(s, sh.x, sh.y - 6, '#454b58', 12, 60);
    addFloater(s, sh.x, sh.y - 30, 'Shade banished', '#b9c4de');
  }
}

// How the Hollow's lights bear on one of its hunters: a push away from
// every flame (the shelter's ring — and, for a plain shade, a sentry
// brazier's — as a hard wall), and a burn for standing inside one. Fills
// sh.pushX/pushY with the drift; returns true if it stands in any light.
function lightPressure(s, sh, lights, dt) {
  let inLight = false;
  sh.pushX = 0; sh.pushY = 0;
  for (const L of lights) {
    const d = dist(sh.x, sh.y, L.x, L.y);
    if (d < L.r + 26) {
      if (L.push === Infinity || L.hardFor === sh.kind) {
        const pushBack = L.r + 12 - d;
        sh.x += ((sh.x - L.x) / (d || 1)) * pushBack;
        sh.y += ((sh.y - L.y) / (d || 1)) * pushBack;
      } else {
        const w = (1 - d / (L.r + 26)) * L.push;
        sh.pushX += ((sh.x - L.x) / (d || 1)) * w / 100;
        sh.pushY += ((sh.y - L.y) / (d || 1)) * w / 100;
      }
    }
    if (d < L.r) { sh.hp -= L.burn * (sh.burnMul ?? 1) * dt; inLight = true; }
  }
  return inLight;
}

// The shared melee of the new hunters: hurt the keeper (through the one
// road everything uses), feel the shove of it, and step back oneself.
// `pierce` rides along to hurtPlayer: the share of the armour's
// turning-aside this particular blow ignores. `elemSrc` rides along too,
// for the touches that are elements wearing hands (a revenant's chill).
function touchPlayer(s, sh, dmg, extra = null, pierce = 0, elemSrc = false) {
  const p = s.player;
  if (dist(sh.x, sh.y, p.x, p.y) >= (sh.touchR || 28) || p.invuln > 0) return;
  if (hurtPlayer(s, dmg, sh.x, sh.y, pierce, elemSrc) && extra) extra();
  const ka = Math.atan2(p.y - sh.y, p.x - sh.x);
  sh.x -= Math.cos(ka) * 30;
  sh.y -= Math.sin(ka) * 30;
}

// How fast a hunter may move while the keeper's arts hold it: the Frost
// Snare halves it, the Umbral Grasp ends the question entirely — and the
// newer works argue too: a ward totem's reach takes two fifths off the
// Dark-born, and a spike ditch's grip takes nearly two thirds off anyone.
const slowMul = (sh) => (sh.rootT > 0 ? 0
  : (sh.slowT > 0 ? 0.45 : 1) * (sh.wardT > 0 ? 0.6 : 1) * (sh.ditchT > 0 ? 0.35 : 1));

// What a hunter is actually walking toward: the keeper — unless the keeper
// has laid Beast Bait, and the hunter is close enough to the bait to smell
// it (280), and it is not the Hulk, whom no smell has ever fooled. The Lost
// Ones are people, and are never asked.
const huntTarget = (s, sh) => (s.bait && s.bait.t > 0 && sh.kind !== 'hulk'
  && dist(sh.x, sh.y, s.bait.x, s.bait.y) < 280) ? s.bait : s.player;

function updateRevenant(s, sh, dt, lights) {
  const p = s.player;
  const dP = dist(sh.x, sh.y, p.x, p.y);
  const tp = huntTarget(s, sh); // the keeper — or the bait, if the smell has it
  const dT = dist(sh.x, sh.y, tp.x, tp.y);
  const inLight = lightPressure(s, sh, lights, dt);
  let vx = (tp.x - sh.x) / (dT || 1) + (sh.pushX || 0);
  let vy = (tp.y - sh.y) / (dT || 1) + (sh.pushY || 0);
  let speed = sh.speed * slowMul(sh);
  if (inLight) speed *= 0.5; // the frost walks through light like deep water
  if (s.frostbell && dP < lanternR(s)) speed *= 0.75; // the bell's snow is deeper still
  const vl = Math.hypot(vx, vy) || 1;
  const [nx, ny, blocker] = structCollide(s, sh, sh.x + (vx / vl) * speed * dt, sh.y + (vy / vl) * speed * dt, hostRadius(sh));
  sh.x = clamp(nx, 24, WORLD_W - 24);
  sh.y = clamp(ny, 24, WORLD_H - 24);
  if (blocker) hostileAttackStruct(s, sh, blocker, dt);
  sh.dir = p.x >= sh.x ? 1 : -1;
  sh.fade = clamp(sh.hp / sh.maxHp, 0, 1);
  touchPlayer(s, sh, sh.dmg, () => { // a touch of the frost itself
    s.chillBuild = Math.min(1, s.chillBuild + 0.35);
  }, 0, true); // the frost's touch is an elemental blow, and the Mantle answers those
}

function updateStinger(s, sh, dt) {
  const p = s.player;
  const dP = dist(sh.x, sh.y, p.x, p.y);
  if (sh.state === 'buried') {
    if (dP < 135) { // the ambush springs: sand first, then the tail
      sh.state = 'hunting';
      burst(s, sh.x, sh.y, '#c8a468', 12, 60);
      burst(s, sh.x, sh.y, '#8a5a28', 6, 40);
      SFX.noise(0.16, { gain: 0.1, freq: 900 });
    }
    return;
  }
  if (dP > 1050) { sh.gone = true; return; } // forgotten, it burrows home to its own land
  sh.lungeCd -= dt;
  let mx = 0, my = 0, speed = sh.speed * slowMul(sh);
  if (sh.lungeT > 0) {
    sh.lungeT -= dt;
    mx = sh.lungeDx; my = sh.lungeDy; speed *= 3.1;
  } else {
    const tp = huntTarget(s, sh); // it lunges at what it hunts: the keeper, or the bait's smell
    const dT = dist(sh.x, sh.y, tp.x, tp.y);
    mx = (tp.x - sh.x) / (dT || 1); my = (tp.y - sh.y) / (dT || 1);
    if (dT < 95 && dT > 26 && sh.lungeCd <= 0) {
      sh.lungeT = 0.3;
      sh.lungeCd = s.rng.range(2.2, 3.4);
      sh.lungeDx = mx; sh.lungeDy = my;
    }
  }
  const [nx, ny, blocker] = structCollide(s, sh, sh.x + mx * speed * dt, sh.y + my * speed * dt, hostRadius(sh));
  sh.x = clamp(nx, 24, WORLD_W - 24);
  sh.y = clamp(ny, 24, WORLD_H - 24);
  if (blocker) hostileAttackStruct(s, sh, blocker, dt);
  sh.dir = p.x >= sh.x ? 1 : -1;
  sh.fade = clamp(sh.hp / sh.maxHp, 0, 1);
  touchPlayer(s, sh, sh.dmg, () => { // the tail finds its mark: venom in the stride — and venom slips half the armour's answer
    if (s.serpent) { // the Serpent's Blessing: the fen's own blood turns the venom aside, entirely
      addFloater(s, p.x, p.y - 54, 'Stung — but the Serpent’s Blessing turns the venom aside', '#7dd87d');
      return;
    }
    s.statuses.stung = 4 * (hasTrait(s, 'irongut') ? 0.5 : 1); // an Iron Gut sweats it out in half the time
    addFloater(s, p.x, p.y - 54, 'Stung — venom in your stride', '#e8d98a');
  }, 0.5);
}

function updateSpitter(s, sh, dt, lights) {
  const p = s.player;
  const tp = huntTarget(s, sh); // it keeps its distance from what it hunts — keeper or bait alike
  const dP = dist(sh.x, sh.y, tp.x, tp.y);
  lightPressure(s, sh, lights, dt); // the fen's thing minds the light, after its fashion
  let vx = 0, vy = 0;
  if (dP > 245) { vx = (tp.x - sh.x) / (dP || 1); vy = (tp.y - sh.y) / (dP || 1); }
  else if (dP < 175) { vx = (sh.x - tp.x) / (dP || 1); vy = (sh.y - tp.y) / (dP || 1); }
  else { // at its favoured range it sidles, slow and sideways, and gathers spit
    const sgn = Math.sin(sh.phase * 0.7) > 0 ? 1 : -1;
    vx = (-(tp.y - sh.y) / (dP || 1)) * sgn * 0.55;
    vy = ((tp.x - sh.x) / (dP || 1)) * sgn * 0.55;
  }
  vx += sh.pushX || 0; vy += sh.pushY || 0;
  const vl = Math.hypot(vx, vy) || 1;
  const [nx, ny, blocker] = structCollide(s, sh, sh.x + (vx / vl) * sh.speed * slowMul(sh) * dt, sh.y + (vy / vl) * sh.speed * slowMul(sh) * dt, hostRadius(sh));
  sh.x = clamp(nx, 24, WORLD_W - 24);
  sh.y = clamp(ny, 24, WORLD_H - 24);
  if (blocker) hostileAttackStruct(s, sh, blocker, dt);
  sh.dir = p.x >= sh.x ? 1 : -1;
  sh.fade = clamp(sh.hp / sh.maxHp, 0, 1);
  sh.spitCd -= dt;
  if (sh.spitCd <= 0 && dP < 310 && dP > 40) {
    const d = dP || 1;
    s.projectiles.push({
      kind: 'spit', x: sh.x + sh.dir * 14, y: sh.y - 8,
      vx: ((tp.x - sh.x) / d) * 242, vy: ((tp.y - 4 - sh.y) / d) * 242, life: 1.7,
    });
    burst(s, sh.x + sh.dir * 14, sh.y - 8, '#8fae5c', 4, 34);
    SFX.noise(0.09, { gain: 0.06, freq: 640 });
    sh.spitCd = s.rng.range(2.7, 3.6);
  }
  touchPlayer(s, sh, sh.dmg); // a wet, unimpressive slap, if the keeper insists on standing in it
}

function updateHulk(s, sh, dt) {
  const p = s.player;
  const dP = dist(sh.x, sh.y, p.x, p.y);
  sh.slamCd -= dt;
  if (sh.telegraph > 0) { // rooted, gathering itself — the ring on the ground is the warning
    sh.telegraph -= dt;
    if (sh.telegraph <= 0) {
      burst(s, sh.x, sh.y, '#e86a17', 22, 95);
      burst(s, sh.x, sh.y, '#8a6f4d', 14, 70);
      SFX.boom();
      if (dP < 380) s.shake = Math.max(s.shake || 0, 6); // the ground answers the mountain, near enough to feel it
      // the dragonborn's regard turns the mountain's own fire aside — and
      // a Pyrophile keeper, loving fire, stands a little too close to it
      if (dist(p.x, p.y, sh.x, sh.y) < 125) hurtPlayer(s, 22 * (s.dscale ? 0.7 : 1) * (hasTrait(s, 'pyrophile') ? 1.15 : 1), sh.x, sh.y, 0.25, true); // a mountain lands through a quarter of any armour — and its fire is an elemental blow
      for (const st of [...s.structures]) { // the slam does not distinguish keeper from carpentry
        if (dist(st.x, st.y, sh.x, sh.y) < 118) damageStructure(s, st, 30);
      }
      sh.slamCd = 4.5;
    }
    sh.fade = clamp(sh.hp / sh.maxHp, 0, 1);
    return;
  }
  if (dP < 100 && sh.slamCd <= 0) {
    sh.telegraph = 0.7;
    burst(s, sh.x, sh.y - 30, '#ff9a3d', 10, 50);
    SFX.growl();
    return;
  }
  const [nx, ny, blocker] = structCollide(s, sh,
    sh.x + ((p.x - sh.x) / (dP || 1)) * sh.speed * slowMul(sh) * dt,
    sh.y + ((p.y - sh.y) / (dP || 1)) * sh.speed * slowMul(sh) * dt, hostRadius(sh));
  sh.x = clamp(nx, 24, WORLD_W - 24);
  sh.y = clamp(ny, 24, WORLD_H - 24);
  if (blocker) hostileAttackStruct(s, sh, blocker, dt);
  sh.dir = p.x >= sh.x ? 1 : -1;
  sh.fade = clamp(sh.hp / sh.maxHp, 0, 1);
  touchPlayer(s, sh, sh.dmg);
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
    { x: s.world.kaelithStall.lantern.x, y: s.world.kaelithStall.lantern.y, r: 60, burn: 5, push: 260 }, // and the night merchant's violet lamp keeps his stall a sanctuary of commerce
    ...s.structures.flatMap((st) => st.kind === 'campfire'
      ? [{ x: st.x, y: st.y, r: LIGHT.campfire * fm, burn: 11, push: 380 }]
      : st.kind === 'torch'
        ? [{ x: st.x, y: st.y, r: LIGHT.torch * fm, burn: 6, push: 320 }]
        : st.kind === 'brazier' // the sentry: a campfire's burn, and a wall to a plain shade
          ? [{ x: st.x, y: st.y, r: LIGHT.brazier * fm, burn: 11, push: 380, hardFor: 'shade' }]
          : st.kind === 'shelter'
            ? [{ x: st.x, y: st.y, r: LIGHT.shelter, burn: 16, push: Infinity }]
            : st.kind === 'tower' // the watchtower's lamp: a torch's temper, carried high
              ? [{ x: st.x, y: st.y, r: LIGHT.tower * fm, burn: 6, push: 300 }]
              : []), // walls and spike traps give no light, and ask for none
  ];
  if (s.pip) lights.push({ x: s.pip.x, y: s.pip.y, r: 42 * RACES.spirit.light * (s.bellBuffT > 0 ? 1.35 : 1), burn: 2, push: 130 }); // Pip's small brave glow — a spirit's glow reaches a fifth farther, and the bell's ringing swells it
  for (const a of s.allies) lights.push({ x: a.x, y: a.y, r: 40, burn: 2, push: 120 }); // and the won-over burn beside her
  for (const b of s.bolts) lights.push({ x: b.x, y: b.y, r: 46, burn: 5, push: 220 });
  for (const c of s.candles) lights.push({ x: c.x, y: c.y, r: 72, burn: 5, push: 300, hardFor: 'shade' }); // a ward candle: a small light, and to a plain shade, a wall
  for (let i = s.shades.length - 1; i >= 0; i--) {
    const sh = s.shades[i];
    if (sh.flash > 0) sh.flash -= dt;
    if (sh.slowT > 0) sh.slowT -= dt; // the Snare's frost, melting
    if (sh.rootT > 0) sh.rootT -= dt; // the Grasp's fingers, loosening
    if (sh.wardT > 0) sh.wardT -= dt; // the totem's ward, refreshed while it stands in reach
    if (sh.ditchT > 0) sh.ditchT -= dt; // the ditch's grip, a breath past the crossing
    if (s.daylight > 0.3) { // dawn burns them away
      if (sh.kind === 'lurker') { // the lurker does not burn: it sinks, and waits for night
        burst(s, sh.x, sh.y - 4, '#3d4a2e', 12, 45);
        s.shades.splice(i, 1);
        continue;
      }
      if (sh.kind === 'hulk') { // the Hulk does not burn either: it withdraws, and takes its hoard with it
        burst(s, sh.x, sh.y - 10, '#e86a17', 18, 70);
        burst(s, sh.x, sh.y - 10, '#3a3f4a', 10, 50);
        addFloater(s, sh.x, sh.y - 62, 'The Hulk withdraws with the dawn', '#e8a37a');
        s.shades.splice(i, 1);
        continue;
      }
      if (sh.kind === 'stinger') { // the stinger keeps the sun's hours: no dawn takes it
        updateStinger(s, sh, dt);
        if (sh.gone) s.shades.splice(i, 1);
        else if (sh.hp <= 0) { killHostile(s, sh); s.shades.splice(i, 1); }
        continue;
      }
      sh.hp -= 34 * (sh.kind === 'revenant' ? 1.6 : 1) * dt; // the revenant unravels fastest of all
      sh.fade = clamp(sh.hp / sh.maxHp, 0, 1);
      if (sh.hp <= 0) {
        if (sh.kind === 'revenant' || sh.kind === 'spitter') killHostile(s, sh);
        else burst(s, sh.x, sh.y - 6, '#3a3f4a', 10, 50);
        s.shades.splice(i, 1);
      }
      continue;
    }
    if (sh.kind === 'revenant' || sh.kind === 'stinger' || sh.kind === 'spitter' || sh.kind === 'hulk') {
      // the newer hunters keep their own counsel, below
      if (sh.kind === 'revenant') updateRevenant(s, sh, dt, lights);
      else if (sh.kind === 'stinger') updateStinger(s, sh, dt);
      else if (sh.kind === 'spitter') updateSpitter(s, sh, dt, lights);
      else updateHulk(s, sh, dt);
      if (sh.gone) { s.shades.splice(i, 1); continue; }
      if (sh.hp <= 0) { killHostile(s, sh); s.shades.splice(i, 1); }
      continue;
    }
    sh.lungeCd -= dt;
    const dP = dist(sh.x, sh.y, p.x, p.y);
    if (sh.lunging <= 0 && sh.lungeCd <= 0 && dP < 250 && dP > 30) {
      sh.lunging = 0.55;
      sh.lungeCd = s.rng.range(2.6, 4.6);
      if (dP < 520) SFX.growl();
    }
    // The night presses on the keeper's ground: a hunter still outside the
    // claim, while the keeper stands within it, makes first for the heart
    // of the territory — its nearest anchor — and only turns on the keeper
    // themselves once it has fought its way close. Beast Bait outranks both:
    // a hunter close enough to smell it forgets the keeper entirely.
    let tx = p.x, ty = p.y;
    if (s.bait && s.bait.t > 0 && dist(sh.x, sh.y, s.bait.x, s.bait.y) < 280) {
      tx = s.bait.x; ty = s.bait.y;
    } else if (dP > 260 && !inTerritory(s, sh.x, sh.y) && inTerritory(s, p.x, p.y)) {
      let ba = null, bd = Infinity;
      for (const st of s.structures) {
        if (!TERRITORY_ANCHORS.has(st.kind)) continue;
        const d = dist(sh.x, sh.y, st.x, st.y);
        if (d < bd) { bd = d; ba = st; }
      }
      if (ba) { tx = ba.x; ty = ba.y; }
    }
    const dT = dist(sh.x, sh.y, tx, ty);
    let vx = (tx - sh.x) / (dT || 1), vy = (ty - sh.y) / (dT || 1);
    let speed = sh.speed * slowMul(sh);
    if (sh.lunging > 0) { sh.lunging -= dt; speed *= 2.15; }
    else {
      for (const L of lights) {
        const d = dist(sh.x, sh.y, L.x, L.y);
        if (d < L.r + 26) {
          if (L.push === Infinity || L.hardFor === sh.kind) { // shelter — and a sentry's ring, to a plain shade: a wall, not a suggestion
            const pushBack = (L.r + 12 - d);
            sh.x += ((sh.x - L.x) / (d || 1)) * pushBack;
            sh.y += ((sh.y - L.y) / (d || 1)) * pushBack;
          } else {
            const w = (1 - d / (L.r + 26)) * L.push;
            vx += ((sh.x - L.x) / (d || 1)) * w / 100;
            vy += ((sh.y - L.y) / (d || 1)) * w / 100;
          }
        }
        if (d < L.r) sh.hp -= L.burn * (sh.burnMul ?? 1) * dt;
      }
    }
    // The Frostbell, once Yuki has rung it: a shade inside the keeper's own
    // light walks as if through new snow — a quarter slower, lunge and all.
    if (s.frostbell && dP < lanternR(s)) speed *= 0.75;
    const vl = Math.hypot(vx, vy) || 1;
    sh.x += (vx / vl) * speed * dt;
    sh.y += (vy / vl) * speed * dt;
    { // the keeper's works are not walked through: what blocks, is bitten
      const [nx2, ny2, blocker] = structCollide(s, sh, sh.x, sh.y, hostRadius(sh));
      sh.x = nx2; sh.y = ny2;
      if (blocker) hostileAttackStruct(s, sh, blocker, dt);
    }
    sh.x = clamp(sh.x, 24, WORLD_W - 24);
    sh.y = clamp(sh.y, 24, WORLD_H - 24);
    sh.dir = p.x >= sh.x ? 1 : -1;
    sh.fade = clamp(sh.hp / sh.maxHp, 0, 1);
    if (sh.hp <= 0) {
      killHostile(s, sh);
      s.shades.splice(i, 1);
      continue;
    }
    if (dP < 25 && p.invuln <= 0) {
      p.hp -= (sh.dmg ?? SHADE_TOUCH_DAMAGE) * damageTakenMul(s); // the class and the armour take their share here too
      p.invuln = 0.6;
      s.hurtFlash = 1;
      if (sh.kind === 'wraith' || sh.kind === 'lurker') {
        // their touch leaves more than a wound: the Gloom, eating at the
        // keeper's hunger for half a minute
        s.statuses.gloom = 30;
        addFloater(s, p.x, p.y - 54, 'Gloom-Touched — hunger fades faster', '#b9aef0');
      }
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
  for (const st of s.structures) { // campfire embers, slower and longer-lived; torches shed fewer; a sentry's bowl breathes like a hearth
    if ((st.kind === 'campfire' || st.kind === 'torch' || st.kind === 'brazier') && s.rng.chance(st.kind === 'torch' ? 0.16 : 0.3)) {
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
          const r = st.kind === 'campfire' ? LIGHT.campfire : st.kind === 'torch' ? LIGHT.torch
            : st.kind === 'brazier' ? LIGHT.brazier : st.kind === 'shelter' ? LIGHT.shelter : 0;
          if (r && dist(x, y, st.x, st.y) < r + 34) { clear = false; break; }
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
    awardPoint(s, 'a dawn survived');
    gainXP(s, XP_GAIN.dawn); // a dawn survived is a lesson too
    unlockFeat(s, 'firstdawn');
    if ((s.day - 1) % 3 === 0) unlockFeat(s, 'bloodmoon'); // the night just ended was the red moon's
    s.pendingChoice = null; // Bram's door does not stay open past the dawn
    // borrowed arms go home with the light: the call was for one night
    if (s.allies.some((a) => a.aid)) {
      for (const a of s.allies) if (a.aid) burst(s, a.x, a.y - 10, a.color, 8, 50);
      s.allies = s.allies.filter((a) => !a.aid);
      addFloater(s, s.player.x, s.player.y - 58, 'The night’s borrowed arms return home', '#b9c4de');
    }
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
  s.statuses.gloom = Math.max(0, s.statuses.gloom - dt); // a wraith's gift, fading
  s.statuses.songbound = Math.max(0, s.statuses.songbound - dt); // the siren's note, releasing
  s.statuses.nightsight = Math.max(0, s.statuses.nightsight - dt); // Kaelith's sight, spent by the minute
  s.statuses.stung = Math.max(0, s.statuses.stung - dt); // a stinger's venom, sweating out
  s.statuses.dry = Math.max(0, s.statuses.dry - dt); // the antidote's wax, wearing thin
  // the kit's and the kitchen's clocks: the oil burns toward dawn, the
  // dishes' blessings fade, the bell's courage cools, and the bait's smell
  // thins until the night forgets it
  s.oilT = Math.max(0, s.oilT - dt);
  s.firedT = Math.max(0, s.firedT - dt);
  s.moonteaT = Math.max(0, s.moonteaT - dt);
  s.stewWarmT = Math.max(0, s.stewWarmT - dt);
  s.bellBuffT = Math.max(0, s.bellBuffT - dt);
  s.tideT = Math.max(0, s.tideT - dt); // the grilled fish's blessing, fading
  s.feastT = Math.max(0, s.feastT - dt); // the feast's strength, spent by the heartbeat
  s.elemwardT = Math.max(0, s.elemwardT - dt); // the tonic's ward, thinning
  s.smokedT = Math.max(0, s.smokedT - dt); // the smoked moonkoi's patience, spent at last
  // the Serpent's Eye at the throat: what grips the keeper — a stinger's
  // venom, a wraith's gloom, a siren's song — lets go two-fifths sooner
  if (s.gear && s.gear.charm === 'serpent-eye') {
    s.statuses.stung = Math.max(0, s.statuses.stung - dt * 0.66);
    s.statuses.gloom = Math.max(0, s.statuses.gloom - dt * 0.66);
    s.statuses.songbound = Math.max(0, s.statuses.songbound - dt * 0.66);
  }
  if (s.bait) { s.bait.t -= dt; if (s.bait.t <= 0) s.bait = null; }
  if (s.daylight > 0.3 && s.candles.length) s.candles = []; // ward candles die with the dawn that made them needless
  s.dawnFlash = Math.max(0, s.dawnFlash - dt * 1.3);
  // the craft's own clocks: the weapon's recovery, the swing's brief life,
  // the wind and the stone the skills lent, and every skill's gathering
  p.atkT = Math.max(0, p.atkT - dt);
  p.swingT = Math.max(0, p.swingT - dt);
  s.attuneCd = Math.max(0, (s.attuneCd || 0) - dt); // the attunement's turning breath
  s.galeT = Math.max(0, s.galeT - dt);
  s.stoneT = Math.max(0, s.stoneT - dt);
  for (const id of Object.keys(s.skillCd)) s.skillCd[id] = Math.max(0, s.skillCd[id] - dt);
  if (s.skillFx) { s.skillFx.t -= dt; if (s.skillFx.t <= 0) s.skillFx = null; }

  // movement
  let mx = 0, my = 0;
  if (input.down('KeyA') || input.down('ArrowLeft')) mx -= 1;
  if (input.down('KeyD') || input.down('ArrowRight')) mx += 1;
  if (input.down('KeyW') || input.down('ArrowUp')) my -= 1;
  if (input.down('KeyS') || input.down('ArrowDown')) my += 1;
  // a cast line holds the keeper still: a step spoils the cast, and the
  // pond's answer comes to those who wait for it
  if (s.fishing) {
    if (mx !== 0 || my !== 0) {
      s.fishing = null;
      addFloater(s, p.x, p.y - 48, 'The line goes slack — you moved', '#b9c4de');
    } else {
      s.fishing.t -= dt;
      if (s.fishing.t <= 0) resolveFishing(s);
    }
    mx = 0; my = 0;
  }
  const sprinting = (input.down('ShiftLeft') || input.down('ShiftRight')) && (mx !== 0 || my !== 0);
  p.moving = mx !== 0 || my !== 0;
  if (p.moving) {
    const len = Math.hypot(mx, my);
    // the keeper's condition, worn on their feet: tea and a full belly
    // quicken them; the frost and a siren's song slow them; and Aurelia's
    // charm teaches the feet the wind, multiplicatively with all of it
    let spMul = s.teaT > 0 ? 1.2 : 1;
    if (p.hunger >= 80) spMul *= 1.1; // Well-Fed
    if (s.feather) spMul *= s.devoted.aurelia ? 1.18 : 1.1; // Featherfall — and the wind's regard quickens it further
    if (s.chilledT > 0) spMul *= 0.85; // Chilled
    if (s.statuses.songbound > 0) spMul *= 0.45; // Song-Bound
    if (s.statuses.stung > 0) spMul *= 0.7; // Stung: the venom argues with the legs
    // the calling's own pace, the wind's two kindnesses, and the Tree's feet
    spMul *= (clsOf(s) ? clsOf(s).speed : 1) * (s.gear.charm === 'windstep' ? 1.06 : 1)
      * (s.galeT > 0 ? 1.3 : 1);
    // a suit can argue with the feet too: glimmer-silk runs light, and the
    // Coil's Accord, worn whole, lends the keeper the lamia's glide
    { const ag = s.gear && GEAR[s.gear.armour]; if (ag && ag.swift) spMul *= 1 + ag.swift; }
    if (serpentSetCount(s) >= 3) spMul *= 1.05;
    spMul *= 1 + Math.max(0, ((s.attrs && s.attrs.swift) || 5) - 5) * 0.008; // Swift: eight tenths of a percent a point, on the same feet
    // and the keeper's nature, worn on the same feet
    if (hasTrait(s, 'fragilegrace')) spMul *= 1.08; // Fragile Grace: light-boned, light-footed
    if (hasTrait(s, 'swiftfoot')) spMul *= 1.06; // Swiftfoot
    if (hasTrait(s, 'thickskin')) spMul *= 0.96; // Thick Skin: a hide is a coat, and coats are heavy
    if (hasTrait(s, 'secondwind') && p.hp < maxHpOf(s) / 3) spMul *= 1.15; // Second Wind: the last third runs fastest
    const sp = (sprinting ? SPRINT_SPEED : PLAYER_SPEED) * spMul;
    let nx = p.x + (mx / len) * sp * dt;
    let ny = p.y + (my / len) * sp * dt;
    if (!inPond(s.world, nx, p.y, -4)) p.x = nx;
    if (!inPond(s.world, p.x, ny, -4)) p.y = ny;
    p.x = clamp(p.x, 16, WORLD_W - 16);
    p.y = clamp(p.y, 16, WORLD_H - 16);
    for (const o of [...s.world.trees, ...s.world.rocks, ...s.structures.filter((st) => st.kind !== 'spikes' && st.kind !== 'ditch'), s.world.beacon]) {
      // (spike traps and ditches are the works the keeper walks over freely — they are set for other feet)
      const d = dist(p.x, p.y, o.x, o.y), min = (o.r || 15) * 0.72 + 10;
      if (d > 0 && d < min) { p.x = o.x + ((p.x - o.x) / d) * min; p.y = o.y + ((p.y - o.y) / d) * min; }
    }
    p.dir = mx !== 0 ? Math.sign(mx) : p.dir;
    p.walk += dt * sp * 0.055;
  }

  // hunger & health
  let drain = sprinting ? HUNGER_DRAIN.sprint : HUNGER_DRAIN.base;
  if (isNight(s)) drain *= HUNGER_DRAIN.nightMul;
  if (s.statuses.gloom > 0) drain *= 2; // Gloom-Touched: the appetite eats itself
  if (s.smokedT > 0) drain *= 0.5; // Smoked Satiety: a smoked moonkoi's patience — the belly keeps its counsel twice as long
  if (s.devoted.moss) drain *= 0.9; // Moss's Blessing: a garden-fed keeper fades slower
  if (hasTrait(s, 'irongut')) drain *= 0.85; // Iron Gut: an appetite that keeps its counsel
  if (hasTrait(s, 'swiftfoot')) drain *= 1.15; // Swiftfoot: fast feet eat
  p.hunger = Math.max(0, p.hunger - drain * dt);
  if (p.hunger <= 0) { p.hp -= STARVE_DPS * dt; s.hurtFlash = Math.max(s.hurtFlash, 0.25); }
  p.invuln = Math.max(0, p.invuln - dt);
  p.actCd = Math.max(0, p.actCd - dt);
  s.hurtFlash = Math.max(0, s.hurtFlash - dt * 2.2);
  s.shake = Math.max(0, (s.shake || 0) - dt * 16); // the tremor spends itself quickly, like breath

  // context
  s.target = nearestResource(s.world, p.x, p.y, INTERACT_RANGE);
  s.nearNpc = computeNearNpc(s);
  updateMoss(s, dt);
  s.nearFire = s.structures.some((st) => st.kind === 'campfire' && dist(p.x, p.y, st.x, st.y) < COOK_RANGE + st.r);
  s.inShelter = s.structures.some((st) => st.kind === 'shelter' && dist(p.x, p.y, st.x, st.y) < LIGHT.shelter);
  // the nearest of the keeper's own works that wants mending: bitten by the
  // night, or a trap that has spent its teeth
  s.nearStruct = null;
  {
    let bd = 62;
    for (const st of s.structures) {
      ensureStruct(st);
      if (st.kind === 'feast') continue; // a feast is eaten, not mended
      const hurt = st.kind === 'spikes' ? st.charges < SPIKE_CHARGES
        : st.kind === 'ditch' ? st.charges < DITCH_CHARGES : st.hp < st.maxHp;
      if (!hurt) continue;
      const d = dist(p.x, p.y, st.x, st.y) - (st.r || 14);
      if (d < bd) { bd = d; s.nearStruct = st; }
    }
  }
  // the fen's mushrooms: a grown cluster within arm's reach is a gathering
  // like any other; a gathered one wants forty heartbeats to glow again
  s.nearShroom = null;
  for (const mu of s.world.mushrooms) {
    if (mu.harvested > 0) { mu.harvested -= dt; continue; }
    if (!s.nearShroom && dist(p.x, p.y, mu.x, mu.y) < 40) s.nearShroom = mu;
  }
  // the garden plots: a crop standing ready within arm's reach is a
  // harvest waiting for the same hand as everything else
  s.nearGarden = null;
  for (const st of s.structures) {
    if (st.kind === 'garden' && st.crop && dist(p.x, p.y, st.x, st.y) < 46) { s.nearGarden = st; break; }
  }
  // the pond's edge: close enough to cast, dry enough to stand — a ring
  // around the water, priced by the pond's own ellipse
  s.fishSpot = null;
  if (!s.fishing) {
    const pond = s.world.pond;
    const ex = (p.x - pond.x) / (pond.rx + 30), ey = (p.y - pond.y) / (pond.ry + 30);
    const e2 = ex * ex + ey * ey;
    if (e2 > 0.5 && e2 < 1.35 && !inPond(s.world, p.x, p.y, 2)) {
      s.fishSpot = { x: p.x + (pond.x - p.x) * 0.4, y: p.y + (pond.y - p.y) * 0.4 };
    }
  }
  if (isNight(s) && s.inShelter) p.hp = Math.min(maxHpOf(s), p.hp + SHELTER_HEAL * dt);

  // warmth: firelight and the shelter's glow mend the keeper, bite by bite,
  // so long as there is food in their belly to burn. Lantern and torch
  // light alone are too thin to heal by.
  const byFireLight = s.structures.some((st) => st.kind === 'campfire' && dist(p.x, p.y, st.x, st.y) < LIGHT.campfire)
    || s.structures.some((st) => st.kind === 'brazier' && dist(p.x, p.y, st.x, st.y) < LIGHT.brazier); // a sentry's fire warms like any hearth
  s.warmthOn = (byFireLight || s.inShelter) && p.hunger > 0; // the Warmth status wears this face
  if (s.warmthOn) p.hp = Math.min(maxHpOf(s), p.hp + WARMTH_HEAL * (hasTrait(s, 'hearthblooded') ? 1.5 : 1) * dt); // Hearth-Blooded: firelight mends them half again as fast
  // Herbal Warmth: a fen stew keeps a little of its fire in the keeper —
  // half the hearth's rate, anywhere, until it fades
  if (s.stewWarmT > 0) p.hp = Math.min(maxHpOf(s), p.hp + WARMTH_HEAL * (profRank(s, 'herbalist') >= 3 ? 0.9 : 0.6) * dt); // a master Herbalist's stew mends half again as deep
  // the Feast's mending: slow and steady, and only while the taste of
  // the table is still on the keeper (feastT is refreshed at the table)
  if (s.feastT > 0) p.hp = Math.min(maxHpOf(s), p.hp + 0.8 * dt);
  // the bandage mends at its own pace — but only in the quiet: a hunter
  // within 130 holds the mending where it is until the coast is clear
  if (s.bandageT > 0) {
    const pressured = s.shades.some((sh) => dist(sh.x, sh.y, p.x, p.y) < 130);
    if (!pressured) {
      s.bandageT -= dt;
      p.hp = Math.min(maxHpOf(s), p.hp + 5 * dt);
    }
  }
  // the infirmary: inside the claim and near its door, with no hunter
  // within 160 to argue, the keeper mends at 2 health a second
  s.infirmaryOn = false;
  if (inTerritory(s, p.x, p.y)
    && s.structures.some((st) => st.kind === 'infirmary' && dist(p.x, p.y, st.x, st.y) < 70)
    && !s.shades.some((sh) => dist(sh.x, sh.y, p.x, p.y) < 160)) {
    s.infirmaryOn = true;
    p.hp = Math.min(maxHpOf(s), p.hp + 2 * dt);
  }
  // Tide-Blooded: the rain itself is a slow medicine, out in the wet of it
  if (hasTrait(s, 'tideblooded') && s.weather === 'rain' && !s.inShelter) {
    p.hp = Math.min(maxHpOf(s), p.hp + 0.8 * dt);
  }

  // Frostmere's cold is patient: it gathers on a keeper standing in the
  // snow-land at night or in rain, away from every fire, until it takes
  // hold for twenty seconds. Any friendly fire thaws the gathering fast.
  {
    const nearFire = byFireLight || s.inShelter
      || dist(p.x, p.y, s.world.pavilion.brazier.x, s.world.pavilion.brazier.y) < 122
      || dist(p.x, p.y, s.world.shrine.lantern.x, s.world.shrine.lantern.y) < 72
      || dist(p.x, p.y, s.world.sallyCamp.lantern.x, s.world.sallyCamp.lantern.y) < 56
      || s.structures.some((st) => st.kind === 'torch' && dist(p.x, p.y, st.x, st.y) < LIGHT.torch)
      || s.structures.some((st) => st.kind === 'brazier' && dist(p.x, p.y, st.x, st.y) < LIGHT.brazier)
      || (s.shards >= 3 && dist(p.x, p.y, s.world.beacon.x, s.world.beacon.y) < 132);
    if (s.chilledT > 0) s.chilledT -= dt;
    const cold = biomeAt(s.world, p.x, p.y) === 'frostmere' && (isNight(s) || s.weather === 'rain');
    if (cold && !nearFire && s.chilledT <= 0) {
      s.chillBuild = Math.min(1, s.chillBuild + (dt / 12) * (s.gear.armour === 'frostweave' ? 0.5 : 1)); // Frostweave: the cold argues at half pace
      if (s.chillBuild >= 1) {
        s.chilledT = s.devoted.yuki ? 10 : 20; // the Shrine's Blessing: the frost's grip, halved
        s.chillBuild = 0;
        addFloater(s, p.x, p.y - 54, 'Chilled — the frost has you', '#cfe4ff');
      }
    } else if (nearFire) s.chillBuild = Math.max(0, s.chillBuild - dt / 2.5);
    else s.chillBuild = Math.max(0, s.chillBuild - dt / 6);
  }

  // Emberlight: the lantern drinks from friendly fire — a campfire, the
  // court's brazier or the lit beacon fill it quickly; a torch only sips.
  {
    let regen = 0;
    const bz = s.world.pavilion.brazier;
    if (s.structures.some((st) => st.kind === 'campfire' && dist(p.x, p.y, st.x, st.y) < LIGHT.campfire * s.fireMul)) regen = FIRE_REGEN.strong;
    else if (s.structures.some((st) => st.kind === 'brazier' && dist(p.x, p.y, st.x, st.y) < LIGHT.brazier * s.fireMul)) regen = FIRE_REGEN.strong; // a sentry's bowl is a strong fire too
    else if (dist(p.x, p.y, bz.x, bz.y) < 122 * s.fireMul) regen = FIRE_REGEN.strong;
    else if (s.shards >= 3 && dist(p.x, p.y, s.world.beacon.x, s.world.beacon.y) < 132) regen = FIRE_REGEN.strong;
    else if (s.structures.some((st) => st.kind === 'torch' && dist(p.x, p.y, st.x, st.y) < LIGHT.torch * s.fireMul)) regen = FIRE_REGEN.torch;
    if (regen > 0) {
      // Drenched: rain on an unsheltered, unwaxed keeper halves what the fires give
      if (s.weather === 'rain' && !s.inShelter && s.statuses.dry <= 0) regen *= 0.5;
      if (s.moonteaT > 0) regen *= 1.5; // Moonpetal Tea: while it lasts, every fire gives half again as much
      if (s.tideT > 0) regen *= 1.5; // Tide-Blessed: the emberfish's gift, drunk at the fires
      if (s.feastT > 0) regen *= 1.25; // a fed keeper's lantern drinks deeper
      if (s.devoted.sera) regen *= 1.25; // the Court's Favour: its fires answer her keeper faster
      if (s.devoted.kaida) regen *= 1.15; // the Kin's Ember: her regard stokes every fire the keeper stands by
      regen *= RACES.human.ember; // the keeper's own blood: no gift, but every road open — a twentieth deeper at every fire
      if (hasTrait(s, 'nightowl')) regen *= isNight(s) ? 1.25 : 0.85; // a Night Owl drinks deep after dark, shallowly by day
      // the calling drinks at its own rate — a Pyromancer deepest of all —
      // and an Emberheart at the belt and the Tree's Deep Wells deepen it
      regen *= (clsOf(s) ? clsOf(s).ember : 1) * (s.gear.charm === 'emberheart' ? 1.25 : 1) * (s.tree.deepwell ? 1.3 : 1);
      regen *= 1 + Math.max(0, ((s.attrs && s.attrs.spirit) || 5) - 5) * 0.03; // Spirit: three percent a point, deeper at every fire
      if (s.gear.charm === 'heart-of-hollow') regen *= 1 + RELIC_TIERS[s.relicTier || 0].heartEmber; // the Heart drinks with the lantern, by its tier
      s.ember = Math.min(EMBER_MAX, s.ember + regen * dt);
    }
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
      // the shards teach the lantern as they gather: the first wakes the
      // wind in it, the third the light — and the regalia kindles with them
      if (s.shards === 1) unlockAttune(s, 'wind');
      if (s.shards >= 3) unlockAttune(s, 'light');
      checkAwaken(s);
      if (s.shards >= 3) announce(s, 'All three shards hum — return to the beacon!');
    }
  }

  // moonpetals open only after dark: brush one and it comes away in your hand
  if (isNight(s)) {
    for (const mp of s.world.moonpetals) {
      if (!mp.taken && dist(p.x, p.y, mp.x, mp.y) < 24) {
        mp.taken = true;
        s.inv.moonpetal++;
        herbalBonus(s, 'moonpetal', mp.x, mp.y);
        gainProfXp(s, 'herbalist', 1);
        burst(s, mp.x, mp.y - 4, '#cfe0ff', 9, 44);
        addFloater(s, mp.x, mp.y - 30, '+1 Moonpetal', '#dfe9ff');
        SFX.pickup();
      }
    }
  }

  // gear the Hollow left lying: walk over it, and it is yours — wearing it
  // is the status panel's business (C, then 1 / 2 / 3 to cycle what you wear)
  for (let i = s.drops.length - 1; i >= 0; i--) {
    const d = s.drops[i];
    if (dist(p.x, p.y, d.x, d.y) < 27) {
      s.drops.splice(i, 1);
      s.gear.owned[d.id] = true;
      addFloater(s, d.x, d.y - 40, `${GEAR[d.id].name} — yours now`, '#ffd98a');
      burst(s, d.x, d.y - 6, ELEMENT_COLORS[GEAR[d.id].elem] || '#ffd98a', 10, 55);
      SFX.pickup();
      pipCelebrate(s);
    }
  }

  // the win: all three shards, standing at the beacon, relight the Hollow
  if (s.shards >= 3 && dist(p.x, p.y, s.world.beacon.x, s.world.beacon.y) < 58) {
    s.mode = 'won';
    unlockFeat(s, 'relit');
    s.wonStats = {
      days: s.day, time: s.stats.time,
      wood: s.stats.wood, stone: s.stats.stone, berries: s.stats.berries,
      roast: s.stats.roast, built: s.stats.built,
    };
    burst(s, s.world.beacon.x, s.world.beacon.y - 30, '#ffd23d', 30, 120);
    SFX.win();
  }

  // actions — a person nearby outranks a pine tree: E talks first, then
  // gathers, and only then mends what the night has bitten. The talk checks
  // actCd like the others: closing a dialogue sets it to swallow the very
  // press that closed the box, or the conversation would reopen forever.
  if (input.wasPressed('KeyE') && !s.buildMode && s.nearNpc && p.actCd <= 0) startTalk(s, s.nearNpc);
  else if (input.down('KeyE') && p.actCd <= 0 && s.target && !s.buildMode) doGather(s, s.target);
  else if (input.down('KeyE') && p.actCd <= 0 && !s.buildMode && s.nearShroom) gatherMushroom(s);
  else if (input.down('KeyE') && p.actCd <= 0 && !s.buildMode && s.nearGarden) harvestGarden(s);
  else if (input.down('KeyE') && p.actCd <= 0 && !s.buildMode && s.nearStruct) doRepair(s);
  else if (input.wasPressed('KeyE') && p.actCd <= 0 && !s.buildMode && s.fishSpot && !s.fishing) startFishing(s);
  // F at a campfire opens the pot — the recipes are chosen by number while
  // it stands open, and F again (or walking away) puts the lid back on.
  // Anywhere else, F eats, as it always has.
  if (input.wasPressed('KeyF') && !s.buildMode) {
    if (s.cook) s.cook = false;
    else if (s.nearFire) { s.cook = true; s.forge = null; s.trade = null; SFX.blip(); }
    else tryEatOrCook(s);
  }
  if (s.cook && !s.nearFire) s.cook = false; // stray from the fire and the pot cools
  // the keeper's kit, spent standing in the world: bandage, antidote, oil,
  // the repair kit, bait and candle — and now a flask and an elixir too —
  // one key apiece, as their blurbs say
  if (!s.buildMode && s.forge === null && !s.cook && !s.trade && !s.aidOpen) {
    if (input.wasPressed('KeyH')) useBandage(s);
    if (input.wasPressed('KeyN')) useAntidote(s);
    if (input.wasPressed('KeyL')) useOil(s);
    if (input.wasPressed('KeyU')) useKit(s);
    if (input.wasPressed('KeyV')) useBait(s);
    if (input.wasPressed('KeyO')) useCandle(s);
    if (input.wasPressed('KeyY')) useFlask(s);
    if (input.wasPressed('KeyZ')) useElixir(s);
  }
  if (input.wasPressed('KeyX')) useSunshard(s);
  // the horn (I): the call for aid, raised or lowered — the menu lists who
  // will answer tonight and what their silence means (see buildAidRows)
  if (input.wasPressed('KeyI') && !s.buildMode) {
    s.aidOpen = !s.aidOpen;
    if (s.aidOpen) { s.forge = null; s.cook = false; s.trade = null; s.aidRows = buildAidRows(s); }
    SFX.blip();
  }
  // the stall (T): beside any of the Hollow's people, their trade panel —
  // the systematic layer over their barters (see openTrade)
  if (input.wasPressed('KeyT') && !s.buildMode && s.nearNpc && NPC_SOCIAL[s.nearNpc.kind]) {
    if (s.trade && s.trade.npc === s.nearNpc.kind) s.trade = null;
    else openTrade(s, s.nearNpc.kind);
  }
  // the Ember Arts: a bolt of caught light, and the Surge the tablets teach
  if (input.wasPressed('KeyQ')) castBolt(s);
  if (input.wasPressed('Space')) castSurge(s);
  // the keeper's unique gift: R turns the lantern's attunement forward
  // through the elements it has learned (R is otherwise only the end
  // screens' road back — in the field, it belongs to the temper)
  if (input.wasPressed('KeyR')) cycleAttune(s);
  // the weapon in hand: hold J and it keeps its own rhythm (p.atkT)
  if (input.down('KeyJ') && !s.buildMode && s.forge === null) doAttack(s);

  // the campfire forge: G at a fire's side opens it, G again turns the page
  // (three of arms & armour now, then the keeper's kit) and then closes it;
  // stray too far from the fire and the work cools
  if (s.forge !== null && !s.nearFire) s.forge = null;
  if (input.wasPressed('KeyG') && !s.buildMode) {
    if (!s.nearFire) {
      if (s.spellCd <= 0) { s.spellCd = 0.9; addFloater(s, p.x, p.y - 46, 'A forge needs a campfire’s fire', '#b9c4de'); }
    } else {
      s.forge = s.forge === null ? 0 : s.forge >= FORGE_PAGES.length ? null : s.forge + 1;
      s.cook = false;
      s.trade = null; s.aidOpen = false;
      SFX.blip();
    }
  }

  // building: two pages of works now — Tab turns between them, and the
  // first page's six stand exactly where they always stood
  if (input.wasPressed('KeyB')) {
    s.buildMode = s.buildMode ? null : 'campfire';
    s.buildPage = 0;
    if (s.buildMode) { s.forge = null; s.cook = false; s.trade = null; s.aidOpen = false; }
  }
  if (s.buildMode) {
    if (input.wasPressed('Tab')) { s.buildPage = s.buildPage === 0 ? 1 : 0; SFX.blip(); }
    if (s.buildPage === 0) {
      if (input.wasPressed('Digit1')) s.buildMode = 'campfire';
      if (input.wasPressed('Digit2')) s.buildMode = 'shelter';
      if (input.wasPressed('Digit3')) s.buildMode = 'torch';
      if (input.wasPressed('Digit4')) s.buildMode = 'wall';
      if (input.wasPressed('Digit5')) s.buildMode = 'spikes';
      if (input.wasPressed('Digit6')) s.buildMode = 'brazier';
      if (input.wasPressed('Digit7')) s.buildMode = 'tower';
      if (input.wasPressed('Digit8')) s.buildMode = 'granary';
      if (input.wasPressed('Digit9')) s.buildMode = 'workshop';
      if (input.wasPressed('Digit0')) s.buildMode = 'infirmary';
    } else {
      if (input.wasPressed('Digit1')) s.buildMode = 'totem';
      if (input.wasPressed('Digit2')) s.buildMode = 'ballista';
      if (input.wasPressed('Digit3')) s.buildMode = 'bell';
      if (input.wasPressed('Digit4')) s.buildMode = 'ditch';
      if (input.wasPressed('Digit5')) s.buildMode = 'garden';
    }
    if (input.wasPressed('Escape')) s.buildMode = null;
    if (s.buildMode) { // Esc may have just put the tools away — no ghost for a closed menu
      const wx = input.mouse.x + s.cam.x, wy = input.mouse.y + s.cam.y;
      s.ghost = ghostAt(s, wx, wy);
      if (input.mouse.clicked) placeStructure(s);
    }
  } else if (s.cook) {
    // the pot's rows are chosen by number, like the forge's and the menu's
    if (input.wasPressed('Escape')) s.cook = false;
    else {
      const DIGITS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];
      for (let i = 0; i < DIGITS.length; i++) if (input.wasPressed(DIGITS[i])) cookRecipe(s, i);
      if (input.wasPressed('KeyY')) cookFeast(s); // the last row is not a recipe: it is a table (Cook III)
    }
  } else if (s.forge !== null) {
    // the forge's rows are worked with the number keys, like the build menu's
    if (input.wasPressed('Escape')) s.forge = null;
    else {
      const DIGITS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'];
      for (let i = 0; i < DIGITS.length; i++) {
        if (input.wasPressed(DIGITS[i])) {
          if (s.forge === FORGE_PAGES.length) craftItem(s, i); // the last page makes goods, not gear
          else forgeItem(s, s.forge, i);
        }
      }
    }
  } else if (s.aidOpen) {
    // the horn's menu: the factions in their order, called by number —
    // the rows are rebuilt each frame, so a standing lost at dusk or a
    // company already marching is never offered twice
    s.aidRows = buildAidRows(s);
    if (input.wasPressed('Escape')) s.aidOpen = false;
    else {
      const DIGITS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];
      for (let i = 0; i < DIGITS.length; i++) {
        if (input.wasPressed(DIGITS[i]) && s.aidRows[i] && s.aidRows[i].can) {
          callAid(s, s.aidRows[i].fid);
          s.aidOpen = false;
          break;
        }
      }
    }
  } else if (s.trade) {
    // the stall: numbers buy and sell, Tab turns the general stall's
    // pages, and walking away from the trader folds the awning
    if (!s.nearNpc || s.nearNpc.kind !== s.trade.npc) s.trade = null;
    else if (input.wasPressed('Escape')) s.trade = null;
    else {
      refreshTrade(s);
      if (input.wasPressed('Tab') && s.trade.pages.length > 1) {
        s.trade.page = (s.trade.page + 1) % s.trade.pages.length;
        refreshTrade(s);
        SFX.blip();
      } else {
        const DIGITS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'];
        for (let i = 0; i < DIGITS.length; i++) {
          if (input.wasPressed(DIGITS[i])) tradeAct(s, s.trade.rows[i]);
        }
      }
    }
  } else if (s.pendingChoice) {
    // Bram's door stands open: 1 for the new path, 2 for the second signature
    if (input.wasPressed('Digit1')) applyClassChange(s, s.pendingChoice.type);
    else if (input.wasPressed('Digit2')) applySecondSignature(s, s.pendingChoice.type);
  } else {
    // the number keys cast what the Tree has taught, in the order learned
    const DIGITS = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
    for (let i = 0; i < DIGITS.length; i++) {
      if (input.wasPressed(DIGITS[i]) && s.skills[i]) castSkill(s, s.skills[i]);
    }
    if (input.mouse.clicked) {
    const wx = input.mouse.x + s.cam.x, wy = input.mouse.y + s.cam.y;
    // clicking a person (or a tablet) talks, just as E does
    let talked = false;
    if (s.nearNpc) {
      const nearPos = s.nearNpc.kind === 'lost' ? s.lostActive
        : s.nearNpc.kind === 'moss' ? s.npc.moss
        : s.nearNpc.kind === 'sera' ? s.world.pavilion.seat
        : s.nearNpc.kind === 'bram' ? bramPos(s)
        : s.nearNpc.kind === 'yuki' ? yukiPos(s)
        : s.nearNpc.kind === 'sally' ? sallyPos(s)
        : s.nearNpc.kind === 'lunara' ? lunaraPos(s)
        : s.nearNpc.kind === 'sylvaris' ? sylvarisPos(s)
        : s.nearNpc.kind === 'kaelith' ? kaelithPos(s)
        : s.nearNpc.kind === 'aurelia' ? aureliaPos(s)
        : s.nearNpc.kind === 'faylith' ? faylithPos(s)
        : s.nearNpc.kind === 'kaida' ? kaidaPos(s)
        : s.nearNpc.kind === 'sessha' ? sesshaPos(s)
        : s.nearNpc.tablet;
      if (nearPos && dist(wx, wy, nearPos.x, nearPos.y) < 48) { startTalk(s, s.nearNpc); talked = true; }
    }
    // click-to-gather: the click must land near the target resource
    if (!talked && s.target
      && dist(wx, wy, s.target.x, s.target.y) < 44 && p.actCd <= 0) doGather(s, s.target);
    }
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
    // the new hunters share the night's budget rather than swelling it:
    // wraith packs drift in on their own clock, and the fen keeps its brute
    s.wraithT -= dt;
    if (s.wraithT <= 0) {
      const wraiths = s.shades.reduce((n, sh) => n + (sh.kind === 'wraith' ? 1 : 0), 0);
      if (wraiths < (blood ? 5 : 3) && s.shades.length < cap + 4) spawnWraithPack(s);
      s.wraithT = s.rng.range(13, 20);
    }
    s.lurkerT -= dt;
    if (s.lurkerT <= 0) {
      const lurkers = s.shades.reduce((n, sh) => n + (sh.kind === 'lurker' ? 1 : 0), 0);
      if (lurkers < (blood ? 2 : 1) && s.shades.length < cap + 4) spawnLurker(s);
      s.lurkerT = s.rng.range(16, 24);
    }
    // the revenant walks Frostmere's night, and the spitter keeps the fen's
    s.revenantT -= dt;
    if (s.revenantT <= 0) {
      const revenants = s.shades.reduce((n, sh) => n + (sh.kind === 'revenant' ? 1 : 0), 0);
      if (revenants < (blood ? 3 : 2) && s.shades.length < cap + 4) spawnRevenant(s);
      s.revenantT = s.rng.range(17, 26);
    }
    s.spitterT -= dt;
    if (s.spitterT <= 0) {
      const spitters = s.shades.reduce((n, sh) => n + (sh.kind === 'spitter' ? 1 : 0), 0);
      if (spitters < (blood ? 3 : 2) && s.shades.length < cap + 4) spawnSpitter(s);
      s.spitterT = s.rng.range(15, 23);
    }
    // and once a blood night, in the deep of it, the mountain comes
    if (blood && s.hulkNight !== s.day && s.tod > 0.58 && s.tod < 0.85) {
      s.hulkNight = s.day;
      spawnHulk(s);
    }
    // and from the second night, one of the Lost comes hunting — the first
    // still unwon, once a night, in the deep of it
    if (s.day >= 2 && !s.lostActive && s.lostNight !== s.day && s.tod > 0.60 && s.tod < 0.90) {
      const next = LOST_ONES.find((d) => s.lostState[d.id] === 'waiting');
      if (next) spawnLost(s, next);
    }
  }
  // the stinger keeps all hours: its clock runs by day as by night, and its
  // ambushes wait wherever the keeper walks the dunes
  s.stingerT -= dt;
  if (s.stingerT <= 0) {
    const stingers = s.shades.reduce((n, sh) => n + (sh.kind === 'stinger' ? 1 : 0), 0);
    if (stingers < 2) spawnStinger(s);
    s.stingerT = s.rng.range(12, 19);
  }
  updateStructures(s, dt); // the traps bite before the night moves
  // The Serpentfang's venom: what the fang has pricked keeps its counsel
  // in the blood, priced in earth — and the kill, if the venom takes it,
  // is the keeper's, whose hand hafted the fang
  for (const sh of s.shades) {
    if (sh.poisonT > 0) {
      sh.poisonT -= dt;
      sh.hp -= 6 * dt * elementMul('earth', hostileElem(sh));
      sh.lastHitBy = sh.poisonBy || null;
      sh.flash = Math.max(sh.flash || 0, 0.05);
      if (s.rng.chance(0.25)) {
        s.particles.push({
          x: sh.x + s.rng.range(-7, 7), y: sh.y - 10 + s.rng.range(-4, 4),
          vx: s.rng.range(-4, 4), vy: s.rng.range(-14, -6),
          life: 0.35, maxLife: 0.35, color: '#63c98a', size: s.rng.range(1.3, 2.2),
        });
      }
    }
  }
  // Lilith's lingering fire (her level-5 milestone): what she has marked
  // keeps burning, priced in fire like everything she throws — and the
  // kill, if the burn takes it, is hers
  for (const sh of s.shades) {
    if (sh.burnT > 0) {
      sh.burnT -= dt;
      sh.hp -= 6 * dt * elementMul('fire', hostileElem(sh));
      sh.lastHitBy = sh.burnBy || null;
      sh.flash = Math.max(sh.flash || 0, 0.05);
      if (s.rng.chance(0.25)) {
        s.particles.push({
          x: sh.x + s.rng.range(-7, 7), y: sh.y - 10 + s.rng.range(-4, 4),
          vx: s.rng.range(-4, 4), vy: s.rng.range(-22, -10),
          life: 0.35, maxLife: 0.35, color: '#f08a3d', size: s.rng.range(1.3, 2.2),
        });
      }
    }
  }
  updateShades(s, dt);
  updateWorld(s.world, dt);
  updateBolts(s, dt);
  updateSurge(s, dt);
  updateLost(s, dt);
  updateProjectiles(s, dt);
  updateAllies(s, dt);
  updateCritters(s, dt);
  updatePip(s, dt);
  s.statusList = buildStatusList(s); // the keeper's condition, gathered for the HUD and the panel

  // fireflies of the fire: campfire, torch and sentry embers
  for (const st of s.structures) {
    if ((st.kind === 'campfire' || st.kind === 'torch' || st.kind === 'brazier') && s.rng.chance(0.3)) {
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

  checkFeats(s); // the Hollow's memory: what the run has quietly accomplished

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
// Cycling what the keeper wears, from the status panel's gear page: the
// owned pieces of one slot, in the table's order, charms passing through
// "nothing worn" on their way round.
function cycleGear(s, slot) {
  const owned = GEAR_ORDER.filter((id) => GEAR[id].slot === slot && s.gear.owned[id]);
  if (slot === 'charm') {
    const seq = [null, ...owned];
    s.gear.charm = seq[(seq.indexOf(s.gear.charm) + 1) % seq.length];
  } else {
    if (!owned.length) return;
    s.gear[slot] = owned[(owned.indexOf(s.gear[slot]) + 1) % owned.length];
  }
  SFX.blip();
}

// The Tree teaches for a point a node, and says what it taught.
function buyNode(s, node) {
  if (s.tree[node.id]) return;
  if (s.skillPts < 1) {
    addFloater(s, s.player.x, s.player.y - 52, 'No skill points — dawns, errands, souls and Hulks earn them', '#e8a3a3');
    return;
  }
  s.skillPts--;
  s.tree[node.id] = true;
  if (node.id === 'sturdy') s.player.hp = Math.min(maxHpOf(s), s.player.hp + 15); // the frame, and the mending to fill it
  if (node.skill) {
    s.skills.push(node.skill);
    addFloater(s, s.player.x, s.player.y - 52, `${SKILLS[node.skill].name} learned — key ${s.skills.length}`, ELEMENT_COLORS[SKILLS[node.skill].elem]);
  } else {
    addFloater(s, s.player.x, s.player.y - 52, `${node.name} — learned`, '#ffe98a');
  }
  burst(s, s.player.x, s.player.y - 12, '#ffe98a', 12, 60);
  SFX.shard();
}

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
      S.mode = S.cls ? 'play' : 'gender'; // first, who takes up the lantern — then their calling
      if (S.mode === 'play') announce(S, 'Day 1 — gather before dark');
    }
  } else if (S.mode === 'gender') {
    // who carries the light: 1 / F for the keeper as a woman, 2 / M for
    // the keeper as a man — or click the figure themselves
    const pick = (g) => { S.gender = g; S.mode = 'class'; SFX.shard(); };
    if (input.wasPressed('Digit1') || input.wasPressed('KeyF')) pick('f');
    else if (input.wasPressed('Digit2') || input.wasPressed('KeyM')) pick('m');
    else if (input.mouse.clicked) pick(input.mouse.x < 480 ? 'f' : 'm');
  } else if (S.mode === 'class') {
    const DIGITS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'];
    for (let i = 0; i < DIGITS.length; i++) {
      if (input.wasPressed(DIGITS[i])) {
        const c = [ 'warden', 'ranger', 'pyromancer', 'shadowblade', 'templar' ][i];
        chooseClass(S, c);
        S.mode = 'traits'; // a calling first — then the nature the keeper brings to it
        // no centre announcement here: the nature screen's own header
        // names the calling just taken, and the pill would sit on its words
        SFX.shard();
      }
    }
  } else if (S.mode === 'traits') {
    // two traits, by letter: press to take, press again to put back; with
    // two already held, a third letter puts the first-chosen down. Enter
    // (or a click) takes up the lantern once two are held.
    for (let i = 0; i < PICKABLE_TRAITS.length; i++) {
      if (input.wasPressed('Key' + TRAIT_KEYS[i])) {
        const id = PICKABLE_TRAITS[i].id;
        const at = S.traits.indexOf(id);
        if (at >= 0) S.traits.splice(at, 1);
        else {
          if (S.traits.length >= 2) S.traits.shift();
          S.traits.push(id);
        }
        SFX.blip();
      }
    }
    if ((input.wasPressed('Enter') || input.mouse.clicked) && S.traits.length === 2) {
      S.player.hp = Math.min(S.player.hp, maxHpOf(S)); // Fragile Grace settles its account before the first step
      S.mode = 'play';
      snapCamera(S);
      announce(S, 'Day 1 — gather before dark');
      SFX.shard();
    }
  } else if (S.mode === 'over' || S.mode === 'won') {
    if (input.wasPressed('KeyR')) {
      const seed = seedParam !== null ? seedParam : Math.floor(Math.random() * 1e9);
      S = newRun(seed);
      spawnCritters(S);
      S.mode = 'gender'; // a new keeper: who they are, then their calling
      snapCamera(S);
    }
  } else if (S.mode === 'play') {
    if (S.treeOpen) { // the Tree is being read: its letters teach, K or Esc closes the book
      if (input.wasPressed('KeyK') || input.wasPressed('Escape')) S.treeOpen = false;
      else {
        for (const node of TREE_NODES) if (input.wasPressed(node.key)) buyNode(S, node);
      }
    } else if (S.panel) { // the keeper's ledger is open: T turns its pages, 1/2/3 change the gear, C, Esc or P puts it away
      if (input.wasPressed('KeyC') || input.wasPressed('Escape') || input.wasPressed('KeyP')) S.panel = false;
      else if (input.wasPressed('KeyT')) { S.panelPage = (S.panelPage + 1) % 3; SFX.blip(); } // the ledger has three pages now: the keeper, the craft, and the trades & feats
      else if (S.panelPage === 1) {
        if (input.wasPressed('Digit1')) cycleGear(S, 'weapon');
        else if (input.wasPressed('Digit2')) cycleGear(S, 'armour');
        else if (input.wasPressed('Digit3')) cycleGear(S, 'charm');
        // the attributes live on the gear page: 5–8 feed a point each
        // into Might, Swift, Vigor and Spirit, while points remain
        else if (input.wasPressed('Digit5')) spendAttr(S, 'might');
        else if (input.wasPressed('Digit6')) spendAttr(S, 'swift');
        else if (input.wasPressed('Digit7')) spendAttr(S, 'vigor');
        else if (input.wasPressed('Digit8')) spendAttr(S, 'spirit');
      }
    } else if (input.wasPressed('KeyC')) { S.panel = true; S.panelPage = 0; S.buildMode = null; S.forge = null; S.cook = false; S.trade = null; S.aidOpen = false; }
    else if (input.wasPressed('KeyK')) { S.treeOpen = true; S.buildMode = null; S.forge = null; S.cook = false; S.trade = null; S.aidOpen = false; }
    else if (input.wasPressed('KeyP') || (input.wasPressed('Escape') && !S.buildMode && !S.aidOpen && !S.trade)) S.mode = 'pause';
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
    if (S.mode === 'play' && !S.dialogue && !S.panel && !S.treeOpen) update(S, dt);
    else if (S.mode === 'play') { /* dialogue, the status panel or the Tree: the world holds its breath */ }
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
