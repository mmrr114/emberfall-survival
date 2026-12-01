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
};

// Light radii: shades fear all of these; the shelter's is a hard wall to them.
export const LIGHT = { lantern: 80, campfire: 158, shelter: 198, torch: 95 };
export const COOK_RANGE = 68;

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
