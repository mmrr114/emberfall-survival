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
