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
  // the second rank of the keeper's works (build menu, page two of the mind)
  tower: { wood: 10, stone: 6 },
  granary: { wood: 8, stone: 4 },
  workshop: { wood: 10, stone: 5 },
  infirmary: { wood: 8, stone: 3 },
  totem: { wood: 5, stone: 4 },
  ballista: { wood: 12, stone: 6 },
  bell: { wood: 4, stone: 2 },
  ditch: { wood: 3, stone: 1 },
  garden: { wood: 4, stone: 2 },
};

// Light radii: shades fear all of these; the shelter's is a hard wall to them.
export const LIGHT = { lantern: 80, campfire: 158, shelter: 198, torch: 95, brazier: 175, tower: 130 };
export const COOK_RANGE = 68;

// ---- territory & the keeper's works -----------------------------------------
// Ground within this reach of a campfire, a lean-to or a sentry brazier is
// claimed: the night must enter from outside it, and chew through whatever
// the keeper has built in its way. Walls are the teeth of the claim.
export const TERRITORY_R = 230;
export const TOWER_TERRITORY_R = 150; // a watchtower claims a smaller circle than a hearth does
export const STRUCT_HP = {
  campfire: 60, shelter: 120, torch: 40, wall: 170, brazier: 90,
  tower: 80, granary: 70, workshop: 70, infirmary: 70, totem: 50, ballista: 80, bell: 40,
  garden: 40, feast: 30,
};
export const SPIKE_CHARGES = 6; // a spike trap bites this many times before it wants re-arming
export const SPIKE_DAMAGE = 30;
export const DITCH_CHARGES = 14; // a spike ditch spends itself more slowly, and more often
export const DITCH_DAMAGE = 6; // …but each crossing costs the night far less blood

export const FOOD = {
  berry: { hunger: 20, health: 0 },
  roast: { hunger: 42, health: 7 },
  moonpetal: { hunger: 30, health: 20 },
  cake: { hunger: 45, health: 5 }, // Sally's Spice Cake: a dune at noon, in a slice
  tea: { hunger: 100, health: 0 }, // Spirit Tea: a full belly and light feet (see teaT)
  draught: { hunger: 0, health: 0 }, // the Umbral Draught feeds nothing but the eyes (see nightsight)
  // the cook-fire's newer pages — each carries one legible blessing (see main.js)
  skewer: { hunger: 26, health: 0 }, // Mushroom Skewer: the fen lights your eyes (Night Sight, briefly)
  pie: { hunger: 55, health: 6 }, // Berry Pie: the biggest hunger in the pot
  herbalstew: { hunger: 30, health: 18 }, // Herbal Stew: mends now, and keeps mending (Herbal Warmth)
  spiced: { hunger: 48, health: 7 }, // Spiced Roast: a roast with an argument in it (Fired Up)
  moontea: { hunger: 10, health: 0 }, // Moonpetal Tea: feeds the lantern more than the keeper
  fish: { hunger: 34, health: 6 }, // Emberfish, raw off the line: honest food, no blessing
  grilled: { hunger: 40, health: 8 }, // Grilled Fish: the pond, over fire (Tide-Blessed, see main.js)
  chowder: { hunger: 58, health: 20 }, // Fisherman's Chowder: the pond and the fen in one bowl (Tide-Blessed, longer)
  smoked: { hunger: 65, health: 12 }, // Smoked Moonkoi: the silver fish, kept — a full belly that fades half as fast (Smoked Satiety)
  tonic: { hunger: 0, health: 0 }, // Frostward Tonic: brewed, not food — the elements blunt themselves on the drinker (see elemwardT)
};

// ---- the cook-fire's recipes ------------------------------------------------
// F at a campfire opens the pot: a number chooses, the ingredients leave the
// pack, and the dish arrives. `needs`/`gives` are inventory keys in main.js;
// `note` is what the panel tells the keeper the dish is worth.
export const RECIPES = [
  { id: 'roast', name: 'Roast Berries', needs: { berries: 1 }, gives: 'roast', note: 'Hunger 42 · mends 7' },
  { id: 'skewer', name: 'Mushroom Skewer', needs: { mushroom: 1, wood: 1 }, gives: 'skewer', note: 'Hunger 26 · Night Sight 20s' },
  { id: 'pie', name: 'Berry Pie', needs: { berries: 2 }, gives: 'pie', note: 'Hunger 55 · mends 6' },
  { id: 'herbalstew', name: 'Herbal Stew', needs: { mushroom: 1, berries: 1 }, gives: 'herbalstew', note: 'Hunger 30 · mends 18 · Warmth 30s' },
  { id: 'spiced', name: 'Spiced Roast', needs: { roast: 1, mushroom: 1 }, gives: 'spiced', note: 'Hunger 48 · Fired Up 45s' },
  { id: 'grilledfish', name: 'Grilled Fish', needs: { fish: 1, wood: 1 }, gives: 'grilled', note: 'Hunger 40 · Tide-Blessed 40s' },
  { id: 'moontea', name: 'Moonpetal Tea', needs: { moonpetal: 1 }, gives: 'moontea', note: 'Hunger 10 · +30 Emberlight · regen 40s' },
  { id: 'chowder', name: 'Fisherman’s Chowder', needs: { fish: 2, mushroom: 1 }, gives: 'chowder', note: 'Hunger 58 · mends 20 · Tide-Blessed 50s' },
  { id: 'smoked', name: 'Smoked Moonkoi', needs: { moonkoi: 1, wood: 1 }, gives: 'smoked', note: 'Hunger 65 · mends 12 · Satiety 150s' },
  { id: 'tonic', name: 'Frostward Tonic', needs: { mushroom: 2, moonpetal: 1 }, gives: 'tonic', note: 'Brewed · elemental harm −40% for 60s' },
];

// How long a Garden Plot (Herbalist II) takes to raise its next crop.
export const GARDEN_GROW = 26;

// ---- the keeper's kit: utility craft -----------------------------------------
// The forge's third page: small, useful things, priced in whatever the
// Hollow provides — wood and stone, but also berries and fen mushrooms.
// `cost` keys are inventory keys, spent by craftItem in main.js; the use key
// in each blurb is the key that spends the thing again, out in the world.
export const CRAFTS = [
  { id: 'bandage', name: 'Bandage', cost: { wood: 2 }, blurb: 'H — bind a wound: +25 health over 5s, while no hunter is near' },
  { id: 'antidote', name: 'Antidote Draught', cost: { mushroom: 1, berries: 1 }, blurb: 'N — clears Stung and Gloom, and waxes the rain off you for 60s' },
  { id: 'oil', name: 'Lantern Oil', cost: { berries: 3 }, blurb: 'L — the lantern reaches a quarter farther until dawn' },
  { id: 'kit', name: 'Repair Kit', cost: { wood: 3, stone: 2 }, blurb: 'U — mend one of your works whole, at once, for no wood' },
  { id: 'bait', name: 'Beast Bait', cost: { berries: 3 }, blurb: 'V — a smell the night prefers to you, for 10s' },
  { id: 'candle', name: 'Ward Candle', cost: { wood: 2, stone: 1 }, blurb: 'O — a small light no plain Shade will cross; it dies at dawn' },
  { id: 'flask', name: 'Ember Flask', cost: { stone: 3, mushroom: 1 }, blurb: 'Y — hurl bottled emberfall at the nearest hunter: 45 fire harm in a burst' },
  { id: 'elixir', name: 'Dawnlight Elixir', cost: { moonpetal: 1, berries: 2 }, blurb: 'Z — drink the dawn down: +40 health and +50 Emberlight, at once' },
];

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
  sessha: { name: 'Sessha', color: '#63c98a', faction: 'wilds' },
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
// armour an `armor` value — a plain number the keeper can read, turned into
// harm turned aside by armorReduction below; a charm a small passive the
// rules read by id. `cost` is the forge price at a campfire — null means the
// Hollow gives it some other way (a class's birthright, a hunter's drop, a
// won-over soul's gratitude). These equipment charms are their own things,
// separate from the six blessings the peoples give (Ember Charm and kin),
// which ride on their own flags exactly as before.
// The late forge's arms carry one more gift apiece, read in main.js where
// the blow lands: `crit` (extra crit chance), `venom` (seconds of poison),
// `steal` (the share of a blow's harm returned as health), `emberkill`
// (Emberlight for a kill), `slow` (seconds at half pace), `pierce` (extra
// hunters a shot flies through). An armour may carry `elemResist` (a share
// of elemental harm turned aside, as the Mantle wards) and `swift` (pace).
// Three pieces share `set: 'serpent'` — Sessha's Coil's Accord: two worn
// together sharpen every strike, all three quicken the feet as well.
export const GEAR = {
  'keeper-blade': { slot: 'weapon', name: 'Keeper’s Blade', type: 'blade', elem: 'light', dmg: 16, cost: { wood: 6, stone: 2 }, blurb: 'The lantern’s own edge, dawn-bright' },
  'ironwood-blade': { slot: 'weapon', name: 'Ironwood Blade', type: 'blade', elem: 'earth', dmg: 22, cost: { wood: 10, stone: 6 }, blurb: 'Heartwood and stone in one temper' },
  'stormbrand': { slot: 'weapon', name: 'Stormbrand', type: 'blade', elem: 'lightning', dmg: 27, cost: null, blurb: 'The Hulk’s hoard — a blade that remembers thunder' },
  'sunfall-blade': { slot: 'weapon', name: 'Sunfall Blade', type: 'blade', elem: 'light', dmg: 30, crit: 0.08, cost: { wood: 16, stone: 12 }, blurb: 'Dawn, quenched in a long edge — it crits 8% more often' },
  'dawn-spear': { slot: 'weapon', name: 'Dawn Spear', type: 'spear', elem: 'light', dmg: 15, cost: { wood: 5, stone: 3 }, blurb: 'A shrine spear, tipped with morning' },
  'frostspear': { slot: 'weapon', name: 'Frostspear', type: 'spear', elem: 'water', dmg: 23, cost: null, blurb: 'What the Revenant was carrying, frozen mid-grief' },
  'siren-spear': { slot: 'weapon', name: 'Siren’s Spear', type: 'spear', elem: 'water', dmg: 25, cost: null, blurb: 'Nerissa’s gratitude, barbed like a song' },
  'serpentfang-spear': { slot: 'weapon', name: 'Serpentfang Spear', type: 'spear', elem: 'earth', dmg: 27, venom: 3, cost: null, set: 'serpent', blurb: 'Sessha’s own fang, hafted — what it pricks, it poisons for 3s' },
  'trail-bow': { slot: 'weapon', name: 'Trail Bow', type: 'bow', elem: 'wind', dmg: 14, cost: { wood: 6, stone: 0 }, blurb: 'A scout’s bow, strung with road-wind' },
  'ranger-longbow': { slot: 'weapon', name: 'Ranger’s Longbow', type: 'bow', elem: 'wind', dmg: 21, cost: { wood: 9, stone: 3 }, blurb: 'The long draw of the wood’s own' },
  'crimson-bow': { slot: 'weapon', name: 'Crimson Bow', type: 'bow', elem: 'dark', dmg: 24, cost: null, blurb: 'Mireille’s gratitude — it hunts beside you now' },
  'nightingale': { slot: 'weapon', name: 'Nightingale', type: 'bow', elem: 'dark', dmg: 26, pierce: 1, cost: null, blurb: 'A wraith’s bow — its arrows fly through one hunter to the next' },
  'ember-staff': { slot: 'weapon', name: 'Ember Staff', type: 'staff', elem: 'fire', dmg: 15, cost: { wood: 5, stone: 2 }, blurb: 'A hearth-rod, crowned with caught fire' },
  'tide-staff': { slot: 'weapon', name: 'Tide Staff', type: 'staff', elem: 'water', dmg: 22, cost: null, blurb: 'What the Spitter spat around, washed clean' },
  'cinder-rod': { slot: 'weapon', name: 'Cinder Rod', type: 'staff', elem: 'fire', dmg: 24, cost: null, blurb: 'Lilith’s gratitude — mostly not on fire' },
  'stormcaller-rod': { slot: 'weapon', name: 'Stormcaller Rod', type: 'staff', elem: 'lightning', dmg: 26, emberkill: 6, cost: { wood: 11, stone: 7 }, blurb: 'It drinks the storm out of what it kills: +6 Emberlight a kill' },
  'shade-dagger': { slot: 'weapon', name: 'Shade Dagger', type: 'dagger', elem: 'dark', dmg: 13, cost: { wood: 4, stone: 2 }, blurb: 'A quiet knife for a loud night' },
  'venomfang': { slot: 'weapon', name: 'Venomfang', type: 'dagger', elem: 'earth', dmg: 20, cost: null, blurb: 'The Stinger’s own tail, kept' },
  'gale-dagger': { slot: 'weapon', name: 'Gale Dagger', type: 'dagger', elem: 'wind', dmg: 24, cost: { wood: 7, stone: 4 }, blurb: 'It cuts the way the tower wind argues' },
  'bloodletter': { slot: 'weapon', name: 'Bloodletter', type: 'dagger', elem: 'dark', dmg: 22, steal: 0.125, cost: { wood: 8, stone: 9 }, blurb: 'It gives back an eighth of what it takes — in blood, to you' },
  'quarry-hammer': { slot: 'weapon', name: 'Quarry Hammer', type: 'hammer', elem: 'earth', dmg: 18, cost: { wood: 8, stone: 5 }, blurb: 'It built the beacon. It can unbuild the night' },
  'thunder-maul': { slot: 'weapon', name: 'Thunder Maul', type: 'hammer', elem: 'lightning', dmg: 26, cost: { wood: 12, stone: 8 }, blurb: 'A sledge with a storm in the head' },
  'rime-maul': { slot: 'weapon', name: 'Rime Maul', type: 'hammer', elem: 'water', dmg: 30, slow: 1.5, cost: { wood: 13, stone: 10 }, blurb: 'Frostmere in a hammer’s head — what it lands on moves half-speed for 1.5s' },
  'keeper-cloak': { slot: 'armour', name: 'Keeper’s Cloak', armor: 5, cost: null, blurb: 'Waxed wool and a hundred years of weather' },
  'barkplate': { slot: 'armour', name: 'Barkplate Armour', armor: 11, cost: { wood: 10, stone: 4 }, blurb: 'Pine bark, boiled and strapped' },
  'frostweave': { slot: 'armour', name: 'Frostweave Mail', armor: 17, chill: true, cost: { wood: 9, stone: 7 }, blurb: 'The frost takes hold at half its pace' },
  'lurker-hide': { slot: 'armour', name: 'Lurker-Hide Armour', armor: 19, cost: null, blurb: 'The fen’s brute, worn the other way round' },
  'dawnplate': { slot: 'armour', name: 'Dawnplate Armour', armor: 26, cost: { wood: 14, stone: 10 }, blurb: 'Stone and heartwood, sworn to the morning' },
  'gossamer-wrap': { slot: 'armour', name: 'Gossamer Wrap', armor: 8, elemResist: 0.3, swift: 0.05, cost: { wood: 7, stone: 5 }, blurb: 'Glimmer-silk: light on the back, and the elements slide off it (−30%)' },
  'scaleweave': { slot: 'armour', name: 'Scaleweave Armour', armor: 15, elemResist: 0.2, cost: null, set: 'serpent', blurb: 'Sessha’s shed scales, woven green — elemental harm finds a fifth less of you' },
  'basalt-bulwark': { slot: 'armour', name: 'Basalt Bulwark', armor: 32, cost: { wood: 16, stone: 14 }, blurb: 'The Hulk’s own stone, persuaded into a coat — the heaviest the forge can lift' },
  'emberheart': { slot: 'charm', name: 'Emberheart Charm', cost: { wood: 4, stone: 3 }, blurb: 'Emberlight refills 25% faster' },
  'wardstone': { slot: 'charm', name: 'Wardstone', cost: { wood: 3, stone: 6 }, blurb: 'Works you build stand 30% stronger' },
  'windstep': { slot: 'charm', name: 'Windstep Charm', cost: { wood: 5, stone: 2 }, blurb: 'Movement +6% — the wind, subcontracted' },
  'hunter-charm': { slot: 'charm', name: 'Hunter’s Charm', cost: { wood: 6, stone: 3 }, blurb: 'Weapon strikes land 10% harder' },
  'mooncharm': { slot: 'charm', name: 'Mooncharm', cost: { wood: 4, stone: 5 }, blurb: 'Proficiency grows 50% faster' },
  'coinfinder': { slot: 'charm', name: 'Coinfinder Charm', cost: { wood: 5, stone: 5 }, blurb: 'What the night drops, you find: hunters leave Ember Coins behind, one time in three' },
  'pilgrim-charm': { slot: 'charm', name: 'Pilgrim’s Charm', cost: { wood: 6, stone: 4 }, blurb: 'The road teaches faster: experience +20%' },
  'serpent-eye': { slot: 'charm', name: 'Serpent’s Eye Charm', cost: { wood: 5, stone: 4 }, set: 'serpent', blurb: 'A lamia’s shed eye, worn at the throat: venoms, glooms and songs let go of you two-fifths sooner' },
  // ---- the regalia: three pieces no forge makes and no stall buys --------
  // They wake with the keeper (see RELIC_TIERS): the Arm's type, element and
  // damage, and the Mantle's Armor, are rewritten by main.js's syncRelics as
  // the keeper's calling, attunement and awakening change — the values here
  // are the Dormant tier's, and the names gain their tier as they wake.
  'dawnkeeper-arm': { slot: 'weapon', name: 'Dawnkeeper’s Arm · Dormant', type: 'blade', elem: 'fire', dmg: 13, cost: null, relic: true, blurb: 'The first keeper’s arm: it takes the shape of your calling, and the element of your heart' },
  'keeper-mantle': { slot: 'armour', name: 'Keeper’s Mantle · Dormant', armor: 8, cost: null, relic: true, blurb: 'Woven from beacon-cloth: it turns aside the elements themselves' },
  'heart-of-hollow': { slot: 'charm', name: 'Heart of the Hollow · Dormant', cost: null, relic: true, blurb: 'The Hollow’s regard, worn at the throat: learning comes faster, and the ember deeper' },
};
export const GEAR_ORDER = Object.keys(GEAR);
// Armour, as the keeper reads it: a plain Armor value, and the share of harm
// it turns aside — Armor / (Armor + 60), so every further point is worth a
// little less than the last, and no suit of anything turns aside more than
// 60%. The five suits map to their old fractional shares (8/16/22/24/30%)
// closely: 5 → 7.7%, 11 → 15.5%, 17 → 22.1%, 19 → 24.1%, 26 → 30.2%.
export const armorReduction = (armor) => Math.min(0.6, (armor || 0) / ((armor || 0) + 60));
// How each arm is swung: a melee arc before the keeper, or a shot that flies.
export const WEAPON_STYLE = {
  blade: { mode: 'melee', range: 50, arc: 1.9, cd: 0.42 },
  spear: { mode: 'melee', range: 66, arc: 1.25, cd: 0.5 },
  hammer: { mode: 'melee', range: 48, arc: 2.2, cd: 0.72 },
  dagger: { mode: 'melee', range: 42, arc: 1.7, cd: 0.3 },
  bow: { mode: 'shot', speed: 580, cd: 0.55, life: 0.75 },
  staff: { mode: 'shot', speed: 480, cd: 0.6, life: 0.8 },
};
// The campfire forge: three pages of nine, priced in wood and stone — the
// third is the late forge, where the Hollow's heavier work waits.
export const FORGE_PAGES = [
  ['keeper-blade', 'dawn-spear', 'trail-bow', 'ember-staff', 'shade-dagger', 'quarry-hammer', 'ironwood-blade', 'ranger-longbow', 'thunder-maul'],
  ['gale-dagger', 'barkplate', 'frostweave', 'dawnplate', 'emberheart', 'wardstone', 'windstep', 'hunter-charm', 'mooncharm'],
  ['sunfall-blade', 'stormcaller-rod', 'bloodletter', 'rime-maul', 'gossamer-wrap', 'basalt-bulwark', 'coinfinder', 'pilgrim-charm', 'serpent-eye'],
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
  lamia: { name: 'Lamia', blurb: 'The fen’s coil — venom is a dialect she declines to speak' },
  spirit: { name: 'Spirit', blurb: 'A spirit’s glow reaches a fifth farther than a lantern’s', light: 1.2 },
};
export const NPC_RACE = {
  moss: 'human', sera: 'human', yuki: 'human', sally: 'demihuman',
  lunara: 'moonelf', sylvaris: 'woodelf', kaelith: 'darkelf', aurelia: 'winged',
  faylith: 'fairy', kaida: 'dragonborn', bram: 'spirit', sessha: 'lamia',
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
  { id: 'coilwise', name: 'Coil-Wise', desc: 'She reads the fen’s water like a ledger, and its poisons like old friends' },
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
  sessha: ['coilwise'],
  bram: ['unfinished'],
  mireille: ['bloodhunter'],
  nerissa: ['sirenvoice'],
  lilith: ['pyrophile'],
};
// The keeper's true ceiling: class frame, the tree's Sturdy Frame, and the
// Fragile Grace trade — one helper, so main.js and render.js never disagree.
// Part 4 folds the keeper's growth into the same sum: +3 health for every
// level past the first (the road itself toughens), and +6 for every point
// of Vigor past its base of 5.
export const keeperMaxHp = (cls, sturdy, traits, level = 1, vigor = 5) =>
  classMaxHp(cls, sturdy) - ((traits || []).includes('fragilegrace') ? 10 : 0)
  + Math.max(0, (level || 1) - 1) * 3 + Math.max(0, (vigor || 5) - 5) * 6;

// ---- the web of the Hollow: how the factions stand with each other -----------
// Beyond their regard for the keeper, the ten factions keep regard for one
// another — allies, warm friends, rivals, and two pairs who would see each
// other unmade. Levels: 2 sworn allies · 1 warm · 0 no account · −1 rivals ·
// −2 hostile. The matrix is symmetric and seeded from the rivalries the
// Hollow's errands already speak of (the Court and the Market, frost and
// fire); it drifts, slowly, with what the keeper does (see main.js), and the
// keeper's panel reads it as friend/foe marks. Unlisted pairs stand at 0.
export const FACTION_RELATIONS = [
  { a: 'court', b: 'umbral', level: -2 }, // the Court and the Market: an old, total enmity
  { a: 'court', b: 'altar', level: -1 }, // two courts, one night: courtesy with edges
  { a: 'altar', b: 'umbral', level: -1 }, // the moon keeps accounts the Market would rather burn
  { a: 'shrine', b: 'emberkin', level: -1 }, // frost and fire, each certain the other is weather
  { a: 'umbral', b: 'glimmer', level: -1 }, // the Market bottles fireflies; the glade has noticed
  { a: 'wilds', b: 'umbral', level: -1 }, // the Market would pave the garden, given a quiet year
  { a: 'shrine', b: 'altar', level: 1 }, // candle and moon: the shrine rings for both
  { a: 'altar', b: 'glimmer', level: 1 }, // moon-and-glimmer kinship, older than either court
  { a: 'court', b: 'emberkin', level: 1 }, // fire recognises fire, across every other quarrel
  { a: 'umbral', b: 'emberkin', level: 1 }, // the Market sells the Kin their salt; the Kin pay in full
  { a: 'rangers', b: 'court', level: 1 }, // the wood keeps the Court's roads, and is remembered for it
  { a: 'sky', b: 'court', level: 1 }, // the tower carries the Court's letters, and keeps its secrets
  { a: 'scavengers', b: 'umbral', level: 1 }, // two merchants, one night: the dunes and the dark split the trade
  { a: 'sky', b: 'glimmer', level: 1 }, // wind and fireflies have always been in correspondence
];
// Two-letter marks, for the panel's diplomacy column: each faction's
// strongest friend and bitterest foe, worn beside its name.
export const FACTION_SHORT = {
  wilds: 'Wi', court: 'Co', shrine: 'Sh', altar: 'Al', rangers: 'Ra',
  scavengers: 'Sc', umbral: 'Um', sky: 'Sk', glimmer: 'Gl', emberkin: 'Ki',
};

// ---- bonds: how the Hollow's people stand with each other ---------------------
// Affinity is the keeper's weather with a person; a bond is the weather
// between two of the Hollow's own, older than the keeper and moved by what
// the keeper does among them. Values −50…50; a bond of ±20 or more is a
// friendship (or enmity) with consequences (see main.js): word of an errand
// done travels along it, a Devoted friend's friends start warmer, and a gift
// of the kind a friend gives is known for what it is. Unlisted pairs: 0.
export const BONDS = [
  { a: 'moss', b: 'sally', v: 35, label: 'Old friends — garden and dunes, forty years of cakes and berries' },
  { a: 'sera', b: 'lunara', v: -30, label: 'Courtly rivals — two courts, one night, no shared chair' },
  { a: 'kaelith', b: 'sera', v: -40, label: 'Mutual contempt, professionally maintained on both sides' },
  { a: 'kaida', b: 'yuki', v: -25, label: 'Frost and fire: each certain the other is weather, and bad weather' },
  { a: 'faylith', b: 'lunara', v: 30, label: 'Moon-and-glimmer kinship — the fireflies spell her name kindly' },
  { a: 'mireille', b: 'sylvaris', v: 25, label: 'Huntress and ranger: a respect earned in the wood, bow to bow' },
  { a: 'bram', b: 'sera', v: 15, label: 'He kept her mother’s lanterns; the Court remembers its keeper' },
  { a: 'moss', b: 'yuki', v: 20, label: 'Garden and shrine: tea and petals, exchanged for years' },
  { a: 'lunara', b: 'nerissa', v: 20, label: 'The siren sings to the moon first, and the moon listens' },
  { a: 'kaida', b: 'lilith', v: 25, label: 'Fire-sisters, whether the Kin admits it in public or not' },
  { a: 'aurelia', b: 'sally', v: 15, label: 'Letters and cakes, carried both ways by the wind' },
  { a: 'kaelith', b: 'sally', v: 10, label: 'Merchants’ respect: the dunes and the dark split the night’s trade' },
  { a: 'faylith', b: 'kaelith', v: -20, label: 'She frees what he bottles; he prices what she frees' },
  { a: 'aurelia', b: 'faylith', v: 15, label: 'Wind and glimmer: messages above, fireflies below' },
  { a: 'sessha', b: 'nerissa', v: 25, label: 'Fen-and-pond kinship — the coil and the tide keep each other’s secrets' },
  { a: 'sessha', b: 'moss', v: 20, label: 'The Wilds’ two faces: the garden above the water, the coil within it' },
];
// What each of them says about it, on a day when the talk runs personal —
// heard among the warmer lines, once a day, like the rest of society's news.
export const BOND_LINES = {
  moss: 'Sally sent a cake again, with opinions baked in. Forty years, keeper, and the dunes still can’t keep her.',
  sera: 'The moon-court sent another “courtesy”. Lunara’s courtesies have such sharp edges, keeper.',
  yuki: 'Kaida passed the shrine road yesterday. The frost on my gate melted in one perfect line. She does it to annoy me. It works.',
  sally: 'Moss’s garden sent berries up again. Don’t tell her I trade half of them. A fox has overheads, keeper.',
  lunara: 'Faylith’s fireflies spelled something rude about the Umbral Market last night. I pretended not to read it.',
  sylvaris: 'If Mireille ever walks free of the dark, keeper — the wood would want to know her. So would I.',
  kaelith: 'The Duchess returned my prices with corrections. In her hand. On my own paper. The contempt is almost art.',
  aurelia: 'Sally’s cakes travel up; my letters travel down. The wind takes a toll of each: crumbs, and secrets.',
  faylith: 'Lunara reads my fireflies their rights every full moon. Kinship is mostly teasing, keeper.',
  kaida: 'The little imp — Lilith. If the night ever gives her back, the Kin will have words. Warm ones. Do not repeat that.',
  sessha: 'Nerissa sang to the pool last night, keeper. The water still hums it. Do not tell the moon — she thinks the song is hers.',
};

// ---- the call for aid: what each faction sends, when it answers ---------------
// A faction that holds the keeper Friendly or better will answer a call in
// the dark — once, at a price of 8 of its regard, and not again for two
// nights. Most send arms: temporary fighters who join the keeper's company
// until dawn, in their faction's colours and element. The Wilds send a
// healer instead; the Scavengers, who fight with ledgers, send goods.
// `count` march at Friendly; `allied` march at Allied. A leader who calls
// the keeper Devoted lends the company strength (see main.js).
export const AID = {
  wilds: { kind: 'healer', name: 'Hedgewitch of the Wilds', color: '#7dd87d', elem: 'earth', count: 1, allied: 1, note: 'she mends the keeper, not the dark', arrive: 'The garden sends its witch — green hands, warm work.' },
  court: { kind: 'fighter', name: 'Ember Knight', color: '#e56bb1', elem: 'light', power: 0.65, cadence: 2.6, count: 1, allied: 2, note: 'a sworn blade of the Court', arrive: 'The Court answers: a knight, brazier-bright.' },
  shrine: { kind: 'fighter', name: 'Shrine Acolyte', color: '#bcd8f5', elem: 'water', power: 0.55, cadence: 2.7, count: 1, allied: 2, note: 'a bell-sworn acolyte of the frost', arrive: 'The shrine bell rings once, far off — and she comes.' },
  altar: { kind: 'fighter', name: 'Altar Archer', color: '#c9bff0', elem: 'light', power: 0.6, cadence: 2.4, count: 1, allied: 2, note: 'a moon-ledger archer', arrive: 'The moon sends its archer, silver on the string.' },
  rangers: { kind: 'fighter', name: 'Woodland Ranger', color: '#8fce62', elem: 'wind', power: 0.6, cadence: 2.2, count: 1, allied: 2, note: 'a ranger of the wood’s own roads', arrive: 'The wood opens, and a ranger steps out of it.' },
  scavengers: { kind: 'material', name: 'Sally’s Night Caravan', color: '#f0a35e', note: '+6 wood · +4 stone · +1 Spice Cake, left by your fire', arrive: 'Hooves in the dark, a creak of crates — Sally’s caravan finds you.' },
  umbral: { kind: 'fighter', name: 'Umbral Mercenary', color: '#9a86e0', elem: 'dark', power: 0.7, cadence: 2.6, count: 1, allied: 2, note: 'a mercenary of the Market, clause-free for one night', arrive: 'The Market answers — no contract, no clause. Tonight only.' },
  sky: { kind: 'fighter', name: 'Sky Lancer', color: '#a8d8f0', elem: 'wind', power: 0.55, cadence: 2.3, count: 1, allied: 2, note: 'a lancer down from the tower', arrive: 'Wings above, then a lancer at your side.' },
  glimmer: { kind: 'fighter', name: 'Glimmer Sprite', color: '#f2a7d8', elem: 'light', power: 0.35, cadence: 2.0, count: 2, allied: 3, note: 'a swarm of the glade’s small soldiers', arrive: 'The glade answers in a rush of small lights.' },
  emberkin: { kind: 'fighter', name: 'Drake-Guard', color: '#e2603c', elem: 'fire', power: 0.7, cadence: 2.8, count: 1, allied: 2, note: 'a guard of the Kin, ember-blooded', arrive: 'The Kin answer: scales, claws, and a debt honoured.' },
};
export const AID_COST = 8; // standing, paid to the answering faction
export const AID_COOLDOWN = 2; // nights before the same faction marches again

// ---- trade: Ember Coins, stalls and prices --------------------------------------
// Barter built the Hollow's friendships; coins build its economy. Ember
// Coins are earned selling goods to traders (and found, now and then, in a
// hunter's hoard) and spent at their stalls. Prices are posted; diplomacy
// adjusts them at the till: Friendly −10%, Allied −20%, Wary +25% — and a
// Wary trader shows only half the stall. A trader who calls the keeper
// Close trims a little more; Devoted, a little more again.
export const INV_NAMES = {
  wood: 'Wood', stone: 'Stone', berries: 'Berries', mushroom: 'Mirefen Mushroom',
  moonpetal: 'Moonpetal', roast: 'Roast Berry', cake: 'Spice Cake', tea: 'Spirit Tea',
  pie: 'Berry Pie', herbalstew: 'Herbal Stew', spiced: 'Spiced Roast', skewer: 'Mushroom Skewer',
  moontea: 'Moonpetal Tea', draught: 'Umbral Draught', glass: 'Sunshard Glass',
  fish: 'Emberfish', moonkoi: 'Moonkoi', grilled: 'Grilled Fish',
  chowder: 'Fisherman’s Chowder', smoked: 'Smoked Moonkoi', tonic: 'Frostward Tonic',
  bandage: 'Bandage', antidote: 'Antidote Draught', oil: 'Lantern Oil', kit: 'Repair Kit',
  bait: 'Beast Bait', candle: 'Ward Candle', flask: 'Ember Flask', elixir: 'Dawnlight Elixir',
};
// A trade row is one of: { gear: '<gear id>', price } — an arm, a suit or a
// charm, yours for good; or { inv: '<inventory key>', price } — a good,
// spent and gone like all goods. Kaelith keeps the general stall, in two
// pages; every other trader keeps a small specialty stock of their own.
export const KAELITH_PAGES = [
  [
    { gear: 'ironwood-blade', price: 40 }, { gear: 'ranger-longbow', price: 38 },
    { gear: 'gale-dagger', price: 45 }, { gear: 'thunder-maul', price: 55 },
    { gear: 'frostweave', price: 42 }, { gear: 'dawnplate', price: 65 },
    { gear: 'emberheart', price: 30 }, { gear: 'hunter-charm', price: 30 },
    { gear: 'mooncharm', price: 30 },
  ],
  [
    { inv: 'bandage', price: 4 }, { inv: 'antidote', price: 6 },
    { inv: 'oil', price: 5 }, { inv: 'kit', price: 8 },
    { inv: 'bait', price: 4 }, { inv: 'candle', price: 5 },
    { inv: 'roast', price: 4 }, { inv: 'cake', price: 7 }, { inv: 'tea', price: 8 },
  ],
];
export const NPC_STOCKS = {
  moss: [{ inv: 'antidote', price: 5 }, { inv: 'herbalstew', price: 6 }, { inv: 'bandage', price: 3 }, { inv: 'mushroom', price: 2 }],
  sera: [{ inv: 'cake', price: 6 }, { inv: 'roast', price: 4 }, { gear: 'emberheart', price: 32 }, { inv: 'tea', price: 8 }],
  yuki: [{ inv: 'antidote', price: 5 }, { gear: 'frostweave', price: 40 }, { inv: 'tea', price: 7 }, { inv: 'skewer', price: 4 }],
  sally: [{ inv: 'bait', price: 3 }, { inv: 'cake', price: 6 }, { inv: 'oil', price: 4 }, { gear: 'trail-bow', price: 26 }],
  lunara: [{ inv: 'moonpetal', price: 6 }, { inv: 'moontea', price: 7 }, { gear: 'mooncharm', price: 30 }, { inv: 'candle', price: 4 }],
  sylvaris: [{ gear: 'trail-bow', price: 24 }, { gear: 'ranger-longbow', price: 36 }, { inv: 'bait', price: 3 }, { inv: 'berries', price: 2 }],
  aurelia: [{ inv: 'tea', price: 7 }, { gear: 'windstep', price: 28 }, { gear: 'gale-dagger', price: 44 }, { inv: 'cake', price: 6 }],
  faylith: [{ inv: 'moonpetal', price: 5 }, { inv: 'candle', price: 4 }, { inv: 'moontea', price: 6 }, { inv: 'berries', price: 1 }],
  kaida: [{ inv: 'kit', price: 7 }, { inv: 'spiced', price: 6 }, { gear: 'quarry-hammer', price: 30 }, { gear: 'thunder-maul', price: 52 }],
  sessha: [{ inv: 'mushroom', price: 2 }, { inv: 'antidote', price: 5 }, { inv: 'skewer', price: 4 }, { gear: 'tide-staff', price: 34 }, { gear: 'serpentfang-spear', price: 40 }, { gear: 'scaleweave', price: 38 }],
};
// What the general stall buys back, and at what rate: a bundle of `n` of the
// good, for `rate` coins apiece. The keeper's spare arms are bought too, at
// a price read off the piece itself (see main.js) — never the one in hand.
export const SELL_GOODS = [
  { key: 'wood', n: 5, rate: 1 }, { key: 'stone', n: 5, rate: 2 },
  { key: 'berries', n: 5, rate: 1 }, { key: 'mushroom', n: 2, rate: 2 },
  { key: 'moonpetal', n: 1, rate: 5 }, { key: 'roast', n: 1, rate: 3 },
  { key: 'pie', n: 1, rate: 4 }, { key: 'cake', n: 1, rate: 5 },
  { key: 'tea', n: 1, rate: 5 },
  { key: 'fish', n: 1, rate: 3 }, { key: 'moonkoi', n: 1, rate: 25 },
];

// ---- the keeper's second education: five trades --------------------------------
// Beside the calling, a life-skill track. Each trade is taught by one of the
// Hollow's own — a mentor — and only once the keeper stands Friend with
// them (affinity 25+): the teaching scene lives in their talk flow (see
// main.js). Experience (`xp`, cumulative) is earned by doing the trade's
// work; the three thresholds are the three ranks, and each rank's perk is
// wired into the system it names — the garden, the pot, the works, the
// till, the pond. Several perks shine brightest inside the keeper's claim.
export const PROFESSIONS = [
  {
    id: 'herbalist', name: 'Herbalist', mentor: 'moss', color: '#7dd87d',
    activity: 'gathering berries, mushrooms and moonpetals',
    xp: [5, 12, 22],
    perks: [
      'Gathering yields +1, one time in three',
      'Build Garden Plots inside your claim',
      'Antidotes and herbal stews work stronger',
    ],
    teach: [
      'You’ve a gatherer’s hands, keeper — I’ve watched them. Let me teach you the green trade properly: which cap, which berry, and when the Hollow is feeling generous.',
      'Herbalist, then. Gather, and the Hollow will teach you the rest — it always does, to those who ask with their hands.',
    ],
  },
  {
    id: 'cook', name: 'Cook', mentor: 'sally', color: '#f0a35e',
    activity: 'cooking at the fire',
    xp: [3, 8, 14],
    perks: [
      'Cooked dishes’ blessings last a quarter longer',
      'One pot in three comes out Fine (×1.5)',
      'Set a Keeper’s Feast your company eats from',
    ],
    teach: [
      'You burn half of what you cook, keeper. I’ve smelled it from the dunes. Sit — Sally teaches the cook’s trade to friends, and friends only.',
      'Fire, salt, patience. Mostly patience. Cook, and cook again — the pot promotes those who feed it.',
    ],
  },
  {
    id: 'engineer', name: 'Engineer', mentor: 'kaida', color: '#e2603c',
    activity: 'building and mending your works',
    xp: [3, 8, 14],
    perks: [
      'Works you build stand a quarter stronger',
      'Mending restores twice as much',
      'Ballistas quicker and harder · totems reach farther',
    ],
    teach: [
      'Your walls stand, keeper — barely. The Kin teach building to those who bleed beside us. Timber, tension, and no wasted stone: that is the engineer’s trade.',
      'Build, and mend what the night bites. A keeper whose works stand is a keeper the road respects.',
    ],
  },
  {
    id: 'merchant', name: 'Merchant', mentor: 'kaelith', color: '#9a86e0',
    activity: 'trading, by coin volume',
    xp: [6, 16, 30],
    perks: [
      'Traders pay you a fifth more for your goods',
      'Stall prices fall a tenth for you',
      'Aid costs 3 less standing · a third daily special',
    ],
    teach: [
      'You haggle like a keeper, which is to say badly — but you have the eyes for it. The Market teaches its trade to family, keeper. Consider this tuition, waived.',
      'Buy low, sell dear, and never let them see the ledger sweat. Trade, and the coins themselves will instruct you.',
    ],
  },
  {
    id: 'fisher', name: 'Fisher', mentor: 'aurelia', color: '#a8d8f0',
    activity: 'fishing the pond',
    xp: [3, 8, 14],
    perks: [
      'The pond refuses you less — better odds',
      'One cast in four lands two',
      'The Moonkoi is a gift Lunara loves',
    ],
    teach: [
      'You watch the pond the way the wind watches everything — hungrily, and from above. Come down, keeper. I will teach you the fisher’s patience.',
      'A line, a still hand, and no lies about the size of anything. Cast, and the pond will do the rest of the teaching.',
    ],
  },
];

// ---- feats: what the Hollow remembers -------------------------------------------
// Deeds the Hollow keeps count of, announced as they are earned and read
// back on the keeper's panel (C, third page). Event-shaped feats unlock
// where the deed happens; state-shaped ones are swept every frame (see
// main.js: unlockFeat / checkFeats).
export const FEATS = [
  { id: 'firstdawn', name: 'First Dawn', desc: 'Survive your first night in the Hollow' },
  { id: 'shardbearer', name: 'Shardbearer', desc: 'Hold an Ember Shard' },
  { id: 'dragonslayer', name: 'Dragonslayer', desc: 'Fell the Ember Hulk on a blood-moon night' },
  { id: 'peacemaker', name: 'Peacemaker', desc: 'Win over all three Lost Ones' },
  { id: 'banisher', name: 'Banisher', desc: 'Banish a Lost One who knelt before you' },
  { id: 'masterbuilder', name: 'Master Builder', desc: 'Have ten of your works standing at once' },
  { id: 'gourmet', name: 'Gourmet', desc: 'Cook every recipe at the fire' },
  { id: 'devoted', name: 'Devoted', desc: 'Be taken for Devoted by one of the Hollow’s people' },
  { id: 'allied', name: 'Allied', desc: 'Stand Allied with a faction of the Hollow' },
  { id: 'coinpurse', name: 'Coin Purse', desc: 'Hold 100 Ember Coins at once' },
  { id: 'horn', name: 'Horn of the Hollow', desc: 'Call a faction to your aid in the dark' },
  { id: 'bloodmoon', name: 'Blood Moon Survivor', desc: 'See a blood-moon night through to its dawn' },
  { id: 'mastertrade', name: 'Master of a Trade', desc: 'Reach rank III in any of the five trades' },
  { id: 'polyglot', name: 'Polyglot of Peoples', desc: 'Meet all eleven of the Hollow’s people' },
  { id: 'relit', name: 'The Hollow Relit', desc: 'Relight the beacon and end the long dark' },
];

// ---- part 4: the keeper's growth — levels, attributes, attunement, regalia ----
// LEVELS. Experience comes from the Hollow's work itself: hunters felled
// (priced by kind), errands done, souls won over, dawns survived, the Hulk
// (a mountain's worth), and the small change of making — forging, building,
// cooking, casting a line. The curve: to leave level N costs 40 + (N−1)×30
// experience, so the road steepens gently and level 20 is a long game's
// crown, never a requirement. Every level grants one attribute point and
// +3 health of plain toughness (see keeperMaxHp).
export const LEVEL_CAP = 20;
export const xpNext = (level) => 40 + (Math.max(1, level) - 1) * 30;
export const XP_GAIN = {
  shade: 6, stalker: 8, wraith: 12, lurker: 10, revenant: 16, stinger: 14, spitter: 14, hulk: 120,
  quest: 25, conversion: 30, dawn: 12, make: 2,
};
// ATTRIBUTES. Four roads of the self, all beginning at 5, fed one point
// per level from the keeper's panel (C, gear page, keys 5–8). Each point
// past the base of 5 is worth exactly what its line says — the formulas
// live in main.js, beside the numbers they move.
export const ATTR_BASE = 5;
export const ATTRIBUTES = [
  { id: 'might', name: 'Might', line: 'weapon damage +2% a point' },
  { id: 'swift', name: 'Swift', line: 'speed +0.8% · crit +0.4% / pt' },
  { id: 'vigor', name: 'Vigor', line: 'health +6 a point' },
  { id: 'spirit', name: 'Spirit', line: 'ember +3% · arts +2% a point' },
];
// ATTUNEMENT. The keeper's unique gift: the lantern's fire can be taught
// to burn in any element the Hollow has shown them. Fire is the birthright;
// the rest are earned at milestones the game already keeps — and each is
// announced as it wakes (see main.js: unlockAttune). R turns the attunement
// forward through what has been unlocked. The Bolt flies in the attuned
// element; skills burn 15% hotter when the attunement agrees with them; a
// weapon's blow carries a rider — an eighth of the hit, priced again in
// the attuned element's opinion of its target.
export const ATTUNE_ORDER = ['fire', 'water', 'wind', 'earth', 'lightning', 'light', 'dark'];
export const ATTUNE_UNLOCKS = {
  fire: 'the lantern’s birthright',
  water: 'read your first Keeper’s Tablet',
  wind: 'take up your first Ember Shard',
  earth: 'a Lost One’s fate decided — won over, or banished',
  lightning: 'fell the Ember Hulk',
  light: 'gather all three Ember Shards',
  dark: 'all three Lost Ones resolved, one way or another',
};
// ALLY CULTIVATION. A won-over soul (and Pip) grows beside the keeper: a
// killing blow of their own, or a quarter-share of whatever the keeper
// learns while they stand recruited. Borrowed arms (the aid horn's) go
// home at dawn and do not grow. Each level: their bolts bite 8% deeper
// and come a breath quicker; Pip's glow widens by 2. At levels 3 and 5 a
// milestone wakes (see main.js: ALLY_MILESTONES) — announced where they
// stand. The road costs 30 + (level−1)×20 a step, and ends at 10.
export const ALLY_LEVEL_CAP = 10;
export const allyXpNext = (level) => 30 + (Math.max(1, level) - 1) * 20;
// THE REGALIA'S AWAKENING. One tier state for all three pieces, climbing
// I → II → III → IV as its conditions are met, in order: the first shard
// kindles them, the third makes them radiant, and Dawnforged waits on a
// keeper of level 10 or the Hulk's fall, whichever road opens first.
// Each waking steps the pieces' numbers up; the Heart, at the higher
// tiers (III and IV), also grants a skill point as it wakes.
export const RELIC_TIERS = [
  { id: 'dormant', name: 'Dormant', armDmg: 13, mantleArmor: 8, mantleResist: 0.15, heartXp: 0.15, heartEmber: 0.10 },
  { id: 'kindled', name: 'Kindled', armDmg: 17, mantleArmor: 12, mantleResist: 0.22, heartXp: 0.15, heartEmber: 0.15 },
  { id: 'radiant', name: 'Radiant', armDmg: 21, mantleArmor: 17, mantleResist: 0.30, heartXp: 0.20, heartEmber: 0.20 },
  { id: 'dawnforged', name: 'Dawnforged', armDmg: 26, mantleArmor: 22, mantleResist: 0.38, heartXp: 0.25, heartEmber: 0.25 },
];
export const RELIC_IDS = ['dawnkeeper-arm', 'keeper-mantle', 'heart-of-hollow'];
