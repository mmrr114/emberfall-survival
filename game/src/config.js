// EMBERFALL: Last Light of the Hollow — shared tuning constants.
export const VIEW_W = 960;
export const VIEW_H = 540;
export const WORLD_W = 2400;
export const WORLD_H = 1600;

export const DAY_LENGTH = 150; // seconds per full day/night cycle
export const PLAYER_SPEED = 138;
export const SPRINT_SPEED = 218;
export const PLAYER_RADIUS = 12;
export const INTERACT_RANGE = 54;
export const BUILD_RANGE = 235;

export const COSTS = {
  campfire: { wood: 5, stone: 3 },
  shelter: { wood: 12, stone: 6 },
  torch: { wood: 4, stone: 0 },
  wall: { wood: 3, stone: 0 },
  spikes: { wood: 2, stone: 1 },
  brazier: { wood: 6, stone: 4 },
};

// Light radii: shades fear all of these; the shelter's is a hard wall to them.
export const LIGHT = { lantern: 80, campfire: 158, shelter: 198, torch: 95, brazier: 175 };
export const COOK_RANGE = 68;

// ---- territory & the keeper's works -----------------------------------------
// Ground within this reach of a campfire, a lean-to or a sentry brazier is
// claimed: the night must enter from outside it, and chew through whatever
// the keeper has built in its way. Walls are the teeth of the claim.
export const TERRITORY_R = 230;
export const STRUCT_HP = { campfire: 60, shelter: 120, torch: 40, wall: 170, brazier: 90 };
export const SPIKE_CHARGES = 6; // a spike trap bites this many times before it wants re-arming
export const SPIKE_DAMAGE = 30;

export const FOOD = {
  berry: { hunger: 20, health: 0 },
  roast: { hunger: 42, health: 7 },
  moonpetal: { hunger: 30, health: 20 },
  cake: { hunger: 45, health: 5 }, // Sally's Spice Cake: a dune at noon, in a slice
  tea: { hunger: 100, health: 0 }, // Spirit Tea: a full belly and light feet (see teaT)
  draught: { hunger: 0, health: 0 }, // the Umbral Draught feeds nothing but the eyes (see nightsight)
};

export const HUNGER_DRAIN = { base: 0.42, sprint: 0.95, nightMul: 1.5 };
export const STARVE_DPS = 2.5;
export const SHADE_TOUCH_DAMAGE = 9;
export const SHELTER_HEAL = 3.5; // health per second, at night, inside a shelter's light
export const WARMTH_HEAL = 2; // health per second in campfire/shelter light, while not starving

// ---- Ember Arts: the lantern's older magic --------------------------------
// Emberlight is drunk from friendly fire: strong fires (campfire, brazier,
// the lit beacon) refill it quickly; a planted torch only sips.
export const EMBER_MAX = 100;
export const BOLT_COST = 25;
export const QUIVER_BOLT_COST = 15; // Sylvaris's quiver: the same light, flown cheaper
export const SURGE_COST = 60;
export const SURGE_CD = 20; // seconds, shown on the HUD diamond
export const FIRE_REGEN = { strong: 14, torch: 5 };

export const BIOME_NAMES = {
  emberwood: 'Emberwood', frostmere: 'Frostmere', dunes: 'Ashen Dunes', mirefen: 'Mirefen',
};
export const WEATHER_NAMES = { clear: 'Clear', rain: 'Rain', fog: 'Fog', emberfall: 'Emberfall' };

export const TITLE = 'EMBERFALL';
export const SUBTITLE = 'Last Light of the Hollow';
export const STORY =
  'The Hollow went dark a hundred years ago. You are its last lantern-keeper: ' +
  'gather by day, build by dusk, and keep your light alive — the Shades are hungry.';
export const OBJECTIVE = 'Relight the Hollow: gather, build, and recover the 3 Ember Shards.';

// ---- the Lost Ones ----------------------------------------------------------
// Three named, shade-touched characters who come hunting the keeper on
// successive nights from the second onward — one a night, in this order.
// Each can be fought down to wavering (a quarter of her strength) and then
// won over for good with her signature gift, or banished by a keeper who
// keeps attacking a kneeling girl. Data-driven: extend the table and the
// Hollow gains another lost soul. `gift` is an inventory key in main.js.
export const LOST_ONES = [
  {
    id: 'mireille', name: 'Mireille', title: 'the Blood-Elf Huntress',
    color: '#e0564b', hp: 120, speed: 116,
    gift: 'roast', giftLabel: 'a Roast Berry',
    waverLine: '…Stay your light, keeper. Even a huntress knows when the hunt is done.',
    craveLine: 'My mouth waters for something roasted, keeper. Old habits. Older hungers. Bring me a roast, and… we shall see.',
    convertLines: [
      'A roast, still warm… You would feed the thing that hunted you?',
      'Then Mireille of the Crimson Bough hunts beside you now. Do not waste it.',
    ],
  },
  {
    id: 'nerissa', name: 'Nerissa', title: 'the Deep-Sea Siren',
    color: '#5fc6c0', hp: 100, speed: 76,
    gift: 'moonpetal', giftLabel: 'a Moonpetal',
    waverLine: 'The song… breaks. I hear only water now, and your light.',
    craveLine: 'Bring me a moonpetal, keeper, and hear how sweetly a siren can beg.',
    convertLines: [
      'A moonpetal. You remembered what the deep ones dream of.',
      'Then let the tide carry me at your side, keeper. I will sing only for you.',
    ],
  },
  {
    id: 'lilith', name: 'Lilith', title: 'the Ember Imp',
    color: '#f08a3d', hp: 90, speed: 98,
    gift: 'cake', giftLabel: 'a Spice Cake',
    waverLine: 'Ow— ow ow. Okay! Okay. The little terror surrenders. Mostly.',
    craveLine: 'Cake. The spicy one, from the dune lady. Then we talk, keeper.',
    convertLines: [
      'A Spice Cake?! For ME? You absolute sap. I love it.',
      'Fine! Lilith the Ember Imp is yours. Point me at something flammable.',
    ],
  },
];

// ---- the Hollow's society: affinity & diplomacy -----------------------------
// Every named, living person of the Hollow belongs to a faction and keeps a
// private opinion of the keeper. Bram stands outside both ledgers — a ghost
// owes no allegiance and takes no gifts; his regard is measured in Pip.
export const FACTIONS = [
  { id: 'wilds', name: 'Hollow Wilds' },
  { id: 'court', name: 'Ember Court' },
  { id: 'shrine', name: 'Frost Shrine' },
  { id: 'altar', name: 'Moon Altar' },
  { id: 'rangers', name: 'Woodland Rangers' },
  { id: 'scavengers', name: 'Dune Scavengers' },
  { id: 'umbral', name: 'Umbral Market' },
  { id: 'sky', name: 'Sky Folk' },
  { id: 'glimmer', name: 'Glimmer Court' },
  { id: 'emberkin', name: 'Ember Kin' },
];
export const NPC_SOCIAL = {
  moss: { name: 'Moss', color: '#7dd87d', faction: 'wilds' },
  sera: { name: 'Seraphine', color: '#e56bb1', faction: 'court' },
  yuki: { name: 'Yuki', color: '#bcd8f5', faction: 'shrine' },
  sally: { name: 'Sally', color: '#f0a35e', faction: 'scavengers' },
  lunara: { name: 'Lunara', color: '#c9bff0', faction: 'altar' },
  sylvaris: { name: 'Sylvaris', color: '#8fce62', faction: 'rangers' },
  kaelith: { name: 'Kaelith', color: '#9a86e0', faction: 'umbral' },
  aurelia: { name: 'Aurelia', color: '#a8d8f0', faction: 'sky' },
  faylith: { name: 'Faylith', color: '#f2a7d8', faction: 'glimmer' },
  kaida: { name: 'Kaida', color: '#e2603c', faction: 'emberkin' },
};
export const AFFINITY_IDS = Object.keys(NPC_SOCIAL);
// Affinity tiers: 0–24 Stranger, 25–49 Friend, 50–74 Close, 75–100 Devoted.
export const affTierName = (v) => (v >= 75 ? 'Devoted' : v >= 50 ? 'Close' : v >= 25 ? 'Friend' : 'Stranger');
// Faction standings: ≤−50 Hostile, −49…−10 Wary, −9…29 Neutral, 30…69 Friendly, ≥70 Allied.
export const standingName = (rep) => (rep <= -50 ? 'Hostile' : rep <= -10 ? 'Wary' : rep <= 29 ? 'Neutral' : rep <= 69 ? 'Friendly' : 'Allied');

// ---- the seven elements -------------------------------------------------------
// Fire, Water, Wind, Earth, Light, Dark, Lightning — and a chart a keeper can
// hold in their head: a five-fold ring (Fire → Wind → Earth → Lightning →
// Water → Fire, each strong against the next) with a second chord across it
// (Fire → Earth → Water → Wind → Lightning → Fire), and Light and Dark, who
// wound each other and nothing else. A strong blow lands ×1.35; a weak one ×0.7.
export const ELEMENTS = ['fire', 'water', 'wind', 'earth', 'light', 'dark', 'lightning'];
export const ELEMENT_NAMES = { fire: 'Fire', water: 'Water', wind: 'Wind', earth: 'Earth', light: 'Light', dark: 'Dark', lightning: 'Lightning' };
export const ELEMENT_COLORS = { fire: '#f0782e', water: '#5fa8d8', wind: '#9ad8a8', earth: '#c8a468', light: '#ffe98a', dark: '#9a86e0', lightning: '#f2e35c' };
const ELEMENT_STRONG = {
  fire: ['wind', 'earth'],
  wind: ['earth', 'lightning'],
  earth: ['lightning', 'water'],
  lightning: ['water', 'fire'],
  water: ['fire', 'wind'],
  light: ['dark'],
  dark: ['light'],
};
export function elementMul(att, def) {
  if (!att || !def || att === def) return 1;
  if (ELEMENT_STRONG[att] && ELEMENT_STRONG[att].includes(def)) return 1.35;
  if (ELEMENT_STRONG[def] && ELEMENT_STRONG[def].includes(att)) return 0.7;
  return 1;
}
// What element each of the night's hunters wears — and each Lost One, who are
// people of the dark but not all of the same dark.
export const HOSTILE_ELEMENTS = {
  shade: 'dark', stalker: 'dark', wraith: 'dark', lurker: 'earth',
  revenant: 'water', stinger: 'earth', spitter: 'water', hulk: 'fire',
};
export const LOST_ELEMENTS = { mireille: 'dark', nerissa: 'water', lilith: 'fire' };

// ---- callings: the keeper's class ----------------------------------------------
// Five paths a keeper may walk. Each has a signature arm: with it, the weapon
// deals its full listed damage; with any other, the keeper starts at 55% and
// claws the rest back with proficiency (see main.js). The hammer is the
// Warden's other hand — the wall, and the sledge that built it.
export const WEAPON_TYPES = ['blade', 'spear', 'bow', 'staff', 'dagger', 'hammer'];
export const WEAPON_TYPE_NAMES = { blade: 'Blade', spear: 'Spear', bow: 'Bow', staff: 'Staff', dagger: 'Dagger', hammer: 'Hammer' };
export const CLASSES = [
  {
    id: 'warden', name: 'Warden', sig: 'blade', starter: 'keeper-blade', color: '#d8b25c', cloak: '#54603a',
    hp: 120, speed: 0.97, def: 0.85, ember: 1.0, crit: 0.05, bolt: 1.0,
    stats: 'Health 120 · Damage taken −15% · Speed −3%',
    desc: 'The wall that walks. A Warden holds ground the way other people hold opinions, and the Blade is simply the argument made steel.',
  },
  {
    id: 'ranger', name: 'Ranger', sig: 'bow', starter: 'trail-bow', color: '#8fce62', cloak: '#2f5f5a',
    hp: 95, speed: 1.08, def: 1.0, ember: 1.0, crit: 0.12, bolt: 1.0,
    stats: 'Health 95 · Speed +8% · Crit 12%',
    desc: 'The wood’s own scout. A Ranger’s Bow ends arguments at a distance the dark cannot argue back across.',
  },
  {
    id: 'pyromancer', name: 'Pyromancer', sig: 'staff', starter: 'ember-staff', color: '#f0782e', cloak: '#6e3a26',
    hp: 95, speed: 1.0, def: 1.0, ember: 1.35, crit: 0.05, bolt: 1.3,
    stats: 'Health 95 · Emberlight refills +35% · Ember Bolt +30%',
    desc: 'The Court’s old fire-reader. A Pyromancer’s Staff is a lantern that learned to bite, and their Ember Bolt bites hardest of all.',
  },
  {
    id: 'shadowblade', name: 'Shadowblade', sig: 'dagger', starter: 'shade-dagger', color: '#9a86e0', cloak: '#3a3358',
    hp: 90, speed: 1.12, def: 1.0, ember: 1.0, crit: 0.25, bolt: 1.0,
    stats: 'Health 90 · Speed +12% · Crit 25% (×1.8)',
    desc: 'The Market’s quiet answer. A Shadowblade’s Dagger is short, patient, and — one cut in four — suddenly very deep.',
  },
  {
    id: 'templar', name: 'Templar', sig: 'spear', starter: 'dawn-spear', color: '#ffe98a', cloak: '#6e6238',
    hp: 110, speed: 1.0, def: 0.9, ember: 1.1, crit: 0.05, bolt: 1.1,
    stats: 'Health 110 · Damage taken −10% · Light damage +15%',
    desc: 'The shrine’s sworn spear. A Templar carries the dawn at arm’s length, and every Light they deal falls a little heavier.',
  },
];
export const CLASS_BY_ID = {};
for (const c of CLASSES) CLASS_BY_ID[c.id] = c;
export const WEAPON_CLASS = { blade: 'warden', hammer: 'warden', bow: 'ranger', staff: 'pyromancer', dagger: 'shadowblade', spear: 'templar' };
export const classMaxHp = (cls, sturdy) => (CLASS_BY_ID[cls] ? CLASS_BY_ID[cls].hp : 100) + (sturdy ? 15 : 0);

// ---- arms & armour: the equipment tables ----------------------------------------
// slot: 'weapon' | 'armour' | 'charm'. A weapon has a type and an element; an
// armour a `def` (fraction of harm turned aside); a charm a small passive the
// rules read by id. `cost` is the forge price at a campfire — null means the
// Hollow gives it some other way (a class's birthright, a hunter's drop, a
// won-over soul's gratitude). These equipment charms are their own things,
// separate from the six blessings the peoples give (Ember Charm and kin),
// which ride on their own flags exactly as before.
export const GEAR = {
  'keeper-blade': { slot: 'weapon', name: 'Keeper’s Blade', type: 'blade', elem: 'light', dmg: 16, cost: { wood: 6, stone: 2 }, blurb: 'The lantern’s own edge, dawn-bright' },
  'ironwood-blade': { slot: 'weapon', name: 'Ironwood Blade', type: 'blade', elem: 'earth', dmg: 22, cost: { wood: 10, stone: 6 }, blurb: 'Heartwood and stone in one temper' },
  'stormbrand': { slot: 'weapon', name: 'Stormbrand', type: 'blade', elem: 'lightning', dmg: 27, cost: null, blurb: 'The Hulk’s hoard — a blade that remembers thunder' },
  'dawn-spear': { slot: 'weapon', name: 'Dawn Spear', type: 'spear', elem: 'light', dmg: 15, cost: { wood: 5, stone: 3 }, blurb: 'A shrine spear, tipped with morning' },
  'frostspear': { slot: 'weapon', name: 'Frostspear', type: 'spear', elem: 'water', dmg: 23, cost: null, blurb: 'What the Revenant was carrying, frozen mid-grief' },
  'siren-spear': { slot: 'weapon', name: 'Siren’s Spear', type: 'spear', elem: 'water', dmg: 25, cost: null, blurb: 'Nerissa’s gratitude, barbed like a song' },
  'trail-bow': { slot: 'weapon', name: 'Trail Bow', type: 'bow', elem: 'wind', dmg: 14, cost: { wood: 6, stone: 0 }, blurb: 'A scout’s bow, strung with road-wind' },
  'ranger-longbow': { slot: 'weapon', name: 'Ranger’s Longbow', type: 'bow', elem: 'wind', dmg: 21, cost: { wood: 9, stone: 3 }, blurb: 'The long draw of the wood’s own' },
  'crimson-bow': { slot: 'weapon', name: 'Crimson Bow', type: 'bow', elem: 'dark', dmg: 24, cost: null, blurb: 'Mireille’s gratitude — it hunts beside you now' },
  'ember-staff': { slot: 'weapon', name: 'Ember Staff', type: 'staff', elem: 'fire', dmg: 15, cost: { wood: 5, stone: 2 }, blurb: 'A hearth-rod, crowned with caught fire' },
  'tide-staff': { slot: 'weapon', name: 'Tide Staff', type: 'staff', elem: 'water', dmg: 22, cost: null, blurb: 'What the Spitter spat around, washed clean' },
  'cinder-rod': { slot: 'weapon', name: 'Cinder Rod', type: 'staff', elem: 'fire', dmg: 24, cost: null, blurb: 'Lilith’s gratitude — mostly not on fire' },
  'shade-dagger': { slot: 'weapon', name: 'Shade Dagger', type: 'dagger', elem: 'dark', dmg: 13, cost: { wood: 4, stone: 2 }, blurb: 'A quiet knife for a loud night' },
  'venomfang': { slot: 'weapon', name: 'Venomfang', type: 'dagger', elem: 'earth', dmg: 20, cost: null, blurb: 'The Stinger’s own tail, kept' },
  'gale-dagger': { slot: 'weapon', name: 'Gale Dagger', type: 'dagger', elem: 'wind', dmg: 24, cost: { wood: 7, stone: 4 }, blurb: 'It cuts the way the tower wind argues' },
  'quarry-hammer': { slot: 'weapon', name: 'Quarry Hammer', type: 'hammer', elem: 'earth', dmg: 18, cost: { wood: 8, stone: 5 }, blurb: 'It built the beacon. It can unbuild the night' },
  'thunder-maul': { slot: 'weapon', name: 'Thunder Maul', type: 'hammer', elem: 'lightning', dmg: 26, cost: { wood: 12, stone: 8 }, blurb: 'A sledge with a storm in the head' },
  'keeper-cloak': { slot: 'armour', name: 'Keeper’s Cloak', def: 0.08, cost: null, blurb: 'Waxed wool and a hundred years of weather' },
  'barkplate': { slot: 'armour', name: 'Barkplate Armour', def: 0.16, cost: { wood: 10, stone: 4 }, blurb: 'Pine bark, boiled and strapped' },
  'frostweave': { slot: 'armour', name: 'Frostweave Mail', def: 0.22, chill: true, cost: { wood: 9, stone: 7 }, blurb: 'The frost takes hold at half its pace' },
  'lurker-hide': { slot: 'armour', name: 'Lurker-Hide Armour', def: 0.24, cost: null, blurb: 'The fen’s brute, worn the other way round' },
  'dawnplate': { slot: 'armour', name: 'Dawnplate Armour', def: 0.30, cost: { wood: 14, stone: 10 }, blurb: 'Stone and heartwood, sworn to the morning' },
  'emberheart': { slot: 'charm', name: 'Emberheart Charm', cost: { wood: 4, stone: 3 }, blurb: 'Emberlight refills 25% faster' },
  'wardstone': { slot: 'charm', name: 'Wardstone', cost: { wood: 3, stone: 6 }, blurb: 'Works you build stand 30% stronger' },
  'windstep': { slot: 'charm', name: 'Windstep Charm', cost: { wood: 5, stone: 2 }, blurb: 'Movement +6% — the wind, subcontracted' },
  'hunter-charm': { slot: 'charm', name: 'Hunter’s Charm', cost: { wood: 6, stone: 3 }, blurb: 'Weapon strikes land 10% harder' },
  'mooncharm': { slot: 'charm', name: 'Mooncharm', cost: { wood: 4, stone: 5 }, blurb: 'Proficiency grows 50% faster' },
};
export const GEAR_ORDER = Object.keys(GEAR);
// How each arm is swung: a melee arc before the keeper, or a shot that flies.
export const WEAPON_STYLE = {
  blade: { mode: 'melee', range: 50, arc: 1.9, cd: 0.42 },
  spear: { mode: 'melee', range: 66, arc: 1.25, cd: 0.5 },
  hammer: { mode: 'melee', range: 48, arc: 2.2, cd: 0.72 },
  dagger: { mode: 'melee', range: 42, arc: 1.7, cd: 0.3 },
  bow: { mode: 'shot', speed: 580, cd: 0.55, life: 0.75 },
  staff: { mode: 'shot', speed: 480, cd: 0.6, life: 0.8 },
};
// The campfire forge: two pages of nine, priced in wood and stone.
export const FORGE_PAGES = [
  ['keeper-blade', 'dawn-spear', 'trail-bow', 'ember-staff', 'shade-dagger', 'quarry-hammer', 'ironwood-blade', 'ranger-longbow', 'thunder-maul'],
  ['gale-dagger', 'barkplate', 'frostweave', 'dawnplate', 'emberheart', 'wardstone', 'windstep', 'hunter-charm', 'mooncharm'],
];

// ---- the elemental skills & the skill tree ---------------------------------------
// Seven arts, one to an element, taught only by the Tree. Points come at a
// legible rate: one for every dawn survived, one for every errand of the
// peoples finished, one for every Lost One won over, one for the Hulk felled.
export const SKILLS = {
  flamewave: { name: 'Flame Wave', elem: 'fire', cost: 30, cd: 7, desc: 'A fan of fire before you — 26 harm to all it touches' },
  frostsnare: { name: 'Frost Snare', elem: 'water', cost: 25, cd: 10, desc: 'Hunters near you slow by half for 4 heartbeats of frost' },
  galestep: { name: 'Gale Step', elem: 'wind', cost: 20, cd: 8, desc: 'The wind takes you — a dash, and swift feet for 3s' },
  stoneskin: { name: 'Stone Skin', elem: 'earth', cost: 30, cd: 14, desc: 'Skin of the mountain for 8s — harm taken falls by half' },
  dawnray: { name: 'Dawn Ray', elem: 'light', cost: 35, cd: 12, desc: 'Dawn, aimed: 30 harm to all near — the Dark-born suffer it worst' },
  umbralgrasp: { name: 'Umbral Grasp', elem: 'dark', cost: 30, cd: 12, desc: 'The dark holds your enemies still for 2.5s, and squeezes' },
  stormcall: { name: 'Storm Call', elem: 'lightning', cost: 40, cd: 14, desc: 'Lightning finds the three nearest hunters — 30 harm each' },
};
export const TREE_BRANCHES = [
  { id: 'craft', name: 'Keeper’s Craft' },
  { id: 'arts', name: 'Ember Arts' },
  { id: 'body', name: 'Warden’s Body' },
];
// `key` is the letter pressed in the tree panel to learn the node.
export const TREE_NODES = [
  { id: 'sturdy', branch: 'craft', key: 'KeyG', name: 'Sturdy Frame', desc: 'Max health +15' },
  { id: 'forager', branch: 'craft', key: 'KeyH', name: 'Forager’s Hands', desc: 'Gathering is 30% quicker' },
  { id: 'builder', branch: 'craft', key: 'KeyI', name: 'Master Builder', desc: 'Works you build stand 30% stronger' },
  { id: 'lightkeeper', branch: 'craft', key: 'KeyJ', name: 'Lightkeeper', desc: 'Lantern light reaches 12% farther' },
  { id: 'flamewave', branch: 'arts', key: 'KeyL', name: 'Flame Wave', skill: 'flamewave', desc: 'Skill · Fire · 30 Emberlight' },
  { id: 'frostsnare', branch: 'arts', key: 'KeyN', name: 'Frost Snare', skill: 'frostsnare', desc: 'Skill · Water · 25 Emberlight' },
  { id: 'galestep', branch: 'arts', key: 'KeyO', name: 'Gale Step', skill: 'galestep', desc: 'Skill · Wind · 20 Emberlight' },
  { id: 'stoneskin', branch: 'arts', key: 'KeyR', name: 'Stone Skin', skill: 'stoneskin', desc: 'Skill · Earth · 30 Emberlight' },
  { id: 'dawnray', branch: 'arts', key: 'KeyT', name: 'Dawn Ray', skill: 'dawnray', desc: 'Skill · Light · 35 Emberlight' },
  { id: 'umbralgrasp', branch: 'arts', key: 'KeyU', name: 'Umbral Grasp', skill: 'umbralgrasp', desc: 'Skill · Dark · 30 Emberlight' },
  { id: 'stormcall', branch: 'arts', key: 'KeyV', name: 'Storm Call', skill: 'stormcall', desc: 'Skill · Lightning · 40 Emberlight' },
  { id: 'ironskin', branch: 'body', key: 'KeyW', name: 'Iron Skin', desc: 'Harm taken −10%' },
  { id: 'deepwell', branch: 'body', key: 'KeyX', name: 'Deep Wells', desc: 'Emberlight refills 30% faster' },
  { id: 'keeneye', branch: 'body', key: 'KeyY', name: 'Keen Eye', desc: 'Weapon strikes crit 10% more often' },
  { id: 'adept', branch: 'body', key: 'KeyZ', name: 'Adept Hands', desc: 'Proficiency grows 50% faster' },
];

// ---- the peoples: racial gifts ---------------------------------------------------
// Every people of the Hollow carries its blood in its numbers. The keeper is
// Human, and Human's line is applied in the same pipeline as the class
// multipliers (Emberlight regen and proficiency growth — see main.js). The
// converted Lost Ones fight as allies, and their blood moves their bolts and
// their feet (allyPower / allySpeed, read in updateAllies). A spirit's glow
// simply reaches farther (light, read wherever Pip's light is gathered).
// The remaining lines are who these people are — shown in dialogue headers
// and the keeper's panel, and cited in their talk.
export const RACES = {
  human: { name: 'Human', blurb: 'No gift, but every road open — Emberlight +5%, proficiency +10%', ember: 1.05, prof: 1.1 },
  moonelf: { name: 'Moon-Elf', blurb: 'Night Sight by birth; the moon keeps her accounts' },
  woodelf: { name: 'Wood-Elf', blurb: 'The wood opens its paths for her without being asked' },
  bloodelf: { name: 'Blood-Elf', blurb: 'A huntress’s blood — her bolts fly +20%, her steps +5%', allyPower: 1.2, allySpeed: 1.05 },
  darkelf: { name: 'Dark-Elf', blurb: 'The dark is his mother tongue, and reasonably priced' },
  winged: { name: 'Winged Folk', blurb: 'Featherfall is a birthright she lends out' },
  deepsea: { name: 'Deep-Sea Folk', blurb: 'The tide walks with her — slower steps, a heavier song', allyPower: 1.05, allySpeed: 0.92 },
  demon: { name: 'Demon', blurb: 'Fire is a first language — her bolts fly +10%, her steps +10%', allyPower: 1.1, allySpeed: 1.1 },
  demihuman: { name: 'Demi-Human', blurb: 'Fox ears, a fox’s nose, and a tail with opinions' },
  fairy: { name: 'Fairy', blurb: 'The glade keeps its own light, and lends it to friends' },
  dragonborn: { name: 'Dragonborn', blurb: 'Ember-blooded — her regard stokes a keeper’s fires' },
  spirit: { name: 'Spirit', blurb: 'A spirit’s glow reaches a fifth farther than a lantern’s', light: 1.2 },
};
export const NPC_RACE = {
  moss: 'human', sera: 'human', yuki: 'human', sally: 'demihuman',
  lunara: 'moonelf', sylvaris: 'woodelf', kaelith: 'darkelf', aurelia: 'winged',
  faylith: 'fairy', kaida: 'dragonborn', bram: 'spirit',
};
export const LOST_RACE = { mireille: 'bloodelf', nerissa: 'deepsea', lilith: 'demon' };

// ---- traits: the nature a character brings ---------------------------------------
// One table for everyone. Traits flagged `pick` are the keeper's to choose —
// two of them, taken on the road in, beside the calling. The rest are the
// fixed signatures of the Hollow's people: some bite mechanically (Seraphine's
// pride warps her affinity gains; Kaelith's shrewdness sets his prices; the
// won-over Lost Ones fight by theirs), and the rest are flavour, worn openly
// in dialogue headers and the keeper's panel.
export const TRAITS = [
  { id: 'nightowl', name: 'Night Owl', pick: true, desc: 'Emberlight refills 25% faster at night, 15% slower by day' },
  { id: 'irongut', name: 'Iron Gut', pick: true, desc: 'Hunger fades 15% slower · a stinger’s venom lasts half as long' },
  { id: 'pyrophile', name: 'Pyrophile', pick: true, desc: 'Fire you deal +15% · fire that finds you — slams and bombs — +15%' },
  { id: 'kindheart', name: 'Kind Heart', pick: true, desc: 'Affinity warms 25% faster · weapon damage −5%' },
  { id: 'lonewolf', name: 'Lone Wolf', pick: true, desc: 'Weapon damage +12% with no ally near · −5% while company keeps you' },
  { id: 'greenthumb', name: 'Green Thumb', pick: true, desc: 'Gathering yields double, one time in four' },
  { id: 'fragilegrace', name: 'Fragile Grace', pick: true, desc: 'Max health −10 · movement +8%' },
  { id: 'hoarder', name: 'Hoarder', pick: true, desc: 'Works you build stand 15% stronger — hoarded timber, well chosen' },
  { id: 'stormtouched', name: 'Storm-Touched', pick: true, desc: 'Storm Call costs 10 less · lightning weapon damage +10%' },
  { id: 'tideblooded', name: 'Tide-Blooded', pick: true, desc: 'Rain on your skin mends you, slowly' },
  { id: 'hearthblooded', name: 'Hearth-Blooded', pick: true, desc: 'Firelight’s mending works half again as fast on you' },
  { id: 'deadeye', name: 'Deadeye', pick: true, desc: 'Weapon strikes crit 8% more often · Ember Bolt costs 5 more' },
  { id: 'swiftfoot', name: 'Swiftfoot', pick: true, desc: 'Movement +6% · hunger fades 15% faster — fast feet eat' },
  { id: 'thickskin', name: 'Thick Skin', pick: true, desc: 'Harm taken −8% · movement −4%' },
  { id: 'moonkissed', name: 'Moon-Kissed', pick: true, desc: 'Your lantern reaches 10% farther at night' },
  { id: 'beastfriend', name: 'Beast-Friend', pick: true, desc: 'Wildlife does not flee you · your allies strike 10% harder' },
  { id: 'lorekeeper', name: 'Lorekeeper', pick: true, desc: 'Proficiency grows 25% faster — every tablet a lesson' },
  { id: 'secondwind', name: 'Second Wind', pick: true, desc: 'Below a third health: movement +15%, harm taken −10%' },
  { id: 'warmhearth', name: 'Warm Hearth', desc: 'Her stew mends 5 more than the recipe says' },
  { id: 'proud', name: 'Proud', desc: 'Affinity warms at half pace until she calls you Friend — then half again as fast' },
  { id: 'shrinekept', name: 'Shrine-Kept', desc: 'The frost has never once taken her; the bell answers her hand' },
  { id: 'sharpnose', name: 'Sharp Nose', desc: 'She can smell a bargain through a sandstorm' },
  { id: 'moonblessed', name: 'Moon-Blessed', desc: 'The moon reads her ledger first, and answers kindly' },
  { id: 'woodwise', name: 'Woodwise', desc: 'Roads remember her feet; the treeline is a friend' },
  { id: 'shrewd', name: 'Shrewd', desc: 'His draught costs 3 moonpetals — 2, for family' },
  { id: 'farsighted', name: 'Far-Sighted', desc: 'She reads the whole Hollow from her tower, weather included' },
  { id: 'bloodhunter', name: 'Blood Hunter', desc: 'Her bolts fly a third again as often as her sisters’' },
  { id: 'sirenvoice', name: 'Siren Voice', desc: 'Even won over, her hum slows the dark around her' },
  { id: 'glimmertouched', name: 'Glimmer-Touched', desc: 'Fireflies follow her like a court' },
  { id: 'emberblooded', name: 'Ember-Blooded', desc: 'Fire is a first language; frost, an insult' },
  { id: 'unfinished', name: 'Unfinished', desc: 'Forty years a keeper, and the one errand undone' },
];
export const TRAIT_BY_ID = {};
for (const t of TRAITS) TRAIT_BY_ID[t.id] = t;
export const PICKABLE_TRAITS = TRAITS.filter((t) => t.pick);
export const TRAIT_KEYS = 'ABCDEFGHIJKLMNOPQR'; // the pick screen: one letter per pickable trait
export const NPC_TRAITS = {
  moss: ['warmhearth'],
  sera: ['proud'],
  yuki: ['shrinekept'],
  sally: ['sharpnose', 'hoarder'],
  lunara: ['moonblessed'],
  sylvaris: ['woodwise', 'lonewolf'],
  kaelith: ['shrewd'],
  aurelia: ['farsighted'],
  faylith: ['glimmertouched'],
  kaida: ['emberblooded'],
  bram: ['unfinished'],
  mireille: ['bloodhunter'],
  nerissa: ['sirenvoice'],
  lilith: ['pyrophile'],
};
// The keeper's true ceiling: class frame, the tree's Sturdy Frame, and the
// Fragile Grace trade — one helper, so main.js and render.js never disagree.
export const keeperMaxHp = (cls, sturdy, traits) =>
  classMaxHp(cls, sturdy) - ((traits || []).includes('fragilegrace') ? 10 : 0);
