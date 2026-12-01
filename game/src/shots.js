// Deterministic screenshot staging for ?shot=start|play|end&seed=N.
// Each function arranges a complete scene by hand, out of real game state
// and the game's own entity shapes; main.js then freezes the state (no
// update loop), so the render is identical on every load.
//
// v9 staging notes: the three shots are the entry's face, so each one is
// posed to sell the game at a glance — the title over a living camp at
// dusk, a Blood Moon siege for the play shot, and the whole won-over
// company gathered at the relit beacon for the end.
import { inPond, dist, biomeAt } from './world.js';
import { LOST_ONES, STRUCT_HP, SPIKE_CHARGES, DITCH_CHARGES, SHADE_TOUCH_DAMAGE } from './config.js';

// Structure radii, mirroring placeStructure in main.js.
const R_BY_KIND = {
  campfire: 16, torch: 10, shelter: 30, wall: 13, spikes: 12, brazier: 14,
  tower: 16, granary: 18, workshop: 18, infirmary: 18, totem: 10, ballista: 14, bell: 10, ditch: 20, garden: 14,
};

// Raise a finished structure beside the keeper, with the full state a
// built one carries (hit points, trap teeth, the ballista's patience) —
// trying the asked-for spot first, then the same fan of fallbacks the
// older staging used, always clear of the pond.
function placeStruct(S, kind, dx, dy) {
  const p = S.player;
  const spots = [[dx, dy], [-dx, dy], [dx, -dy], [-dx, -dy], [dx * 1.5, 0], [-dx * 1.5, 0], [0, dy * 1.6], [0, -dy * 1.6]];
  for (const [ox, oy] of spots) {
    const x = p.x + ox, y = p.y + oy;
    if (inPond(S.world, x, y, 30)) continue;
    const st = {
      kind, x, y, r: R_BY_KIND[kind] ?? 16,
      hp: STRUCT_HP[kind] || 60, maxHp: STRUCT_HP[kind] || 60,
    };
    if (kind === 'spikes') { st.charges = SPIKE_CHARGES; st.hitCd = 0; }
    if (kind === 'ditch') { st.charges = DITCH_CHARGES; st.hitCd = 0; }
    if (kind === 'ballista') st.fireCd = 0;
    S.structures.push(st);
    return st;
  }
  return null;
}

// Pip, posed at the keeper's shoulder, in the shape updatePip keeps.
function posePip(S, dx, dy) {
  S.pip = {
    x: S.player.x + dx, y: S.player.y + dy, vx: 0, vy: 0, mode: 'follow',
    tx: S.player.x + dx, ty: S.player.y + dy, wait: 5, hover: 0, sparkle: 0,
    phase: 1.2,
  };
}

// A won-over Lost One standing in formation, in the shape convertLost makes.
function poseAlly(S, def, dx, dy, level, phase, dir) {
  return {
    id: def.id, def, color: def.color, state: 'ally',
    x: S.player.x + dx, y: S.player.y + dy, vx: 0, vy: 0, atkCd: 1.4,
    phase, dir: dir !== undefined ? dir : (dx >= 0 ? 1 : -1), flash: 0,
    level, xp: 10,
  };
}

// A hunter of the night, in the shape its spawner in main.js makes.
function poseShade(S, kind, dx, dy, hp, phase) {
  const p = S.player;
  const x = p.x + dx, y = p.y + dy;
  const sh = {
    x, y, kind, hp, maxHp: hp,
    dir: x >= p.x ? -1 : 1, fade: 1, phase, lunging: 0, lungeCd: 3, atkT: 0,
  };
  if (kind === 'stalker') Object.assign(sh, { speed: 130, scale: 0.78, burnMul: 1, dmg: 6 });
  else if (kind === 'wraith') Object.assign(sh, { speed: 142, scale: 0.95, burnMul: 2.4, dmg: 5 });
  else if (kind === 'hulk') Object.assign(sh, { speed: 46, scale: 2.05, burnMul: 0, dmg: 16, touchR: 48, telegraph: 0, slamCd: 3.5 });
  else Object.assign(sh, { speed: 107, scale: 1, burnMul: 1, dmg: SHADE_TOUCH_DAMAGE });
  S.shades.push(sh);
  return sh;
}

// Ambient embers, seeded around a point with a golden-angle scatter — the
// same shape updateAmbient keeps, held still for the frozen frame.
function seedEmbers(S, cx, cy, n, rx, ry) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996;
    const f = ((i * 37) % 10) / 10 + 0.25;
    S.ambient.push({
      kind: 'ember',
      x: cx + Math.cos(a) * rx * f, y: cy + Math.sin(a) * ry * f - (i % 4) * 9,
      vx: 0, vy: -24, life: 1.15, maxLife: 1.3, size: 1.4 + (i % 3) * 0.5, phase: a,
    });
  }
}

// The keeper as the screenshots keep her: a woman of the Warden calling.
function poseKeeper(S) {
  S.gender = 'f';
  S.cls = 'warden';
}

export function stageStart(S) {
  S.mode = 'title';
  // Golden dusk: the valley still shows its colours, but the lantern the
  // title hangs already matters, and the camp behind the name is lit.
  S.tod = 0.485;
  S.time = 4.2;
  poseKeeper(S);
  S.gear = { owned: { 'keeper-blade': true, 'keeper-cloak': true }, weapon: 'keeper-blade', armour: 'keeper-cloak', charm: null };
  // A lived-in camp behind the title: hearth, lean-to, a planted torch.
  const fire = placeStruct(S, 'campfire', 88, 46);
  placeStruct(S, 'shelter', -122, -34);
  placeStruct(S, 'torch', 54, 90);
  // The cast, present even here: Pip at the keeper's shoulder, and
  // Mireille — won over, in the story the screenshots tell — at her back.
  posePip(S, -23, -31);
  S.pipLevel = 2;
  S.lostState.mireille = 'converted';
  S.allies = [poseAlly(S, LOST_ONES[0], -40, 20, 2, 0.8, 1)];
  // One of the valley's deer, grazing at the clearing's edge.
  let dx = 168, dy = -88;
  if (inPond(S.world, S.player.x + dx, S.player.y + dy, 10)) dx = -dx;
  const cx = S.player.x + dx, cy = S.player.y + dy;
  S.stagedCritters = [{
    kind: 'deer', x: cx, y: cy, tx: cx, ty: cy,
    wait: 2, dir: -1, walk: 0, moving: false, phase: 1.7,
  }];
  if (fire) seedEmbers(S, fire.x, fire.y - 8, 7, 26, 10);
}

export function stagePlay(S) {
  S.mode = 'play';
  // The third night: a Blood Moon siege. The camp the keeper has raised
  // stands lit against the press of the dark — walls east, a ballista and
  // a watchtower watching, her won-over company at her shoulders, and the
  // mountain itself coming on out of the red murk.
  S.day = 3;
  S.tod = 0.70;
  S.time = 41.0;
  poseKeeper(S);
  S.player.hp = 78;
  S.player.hunger = 71;
  S.player.dir = 1; // facing the press, east
  S.player.swingT = 0.14; // caught mid-blow, the blade riding its arc
  S.player.swingAng = -0.45;
  S.player.swingElem = 'earth';
  S.inv.wood = 6; S.inv.stone = 3; S.inv.berries = 2; S.inv.roast = 1; S.inv.coins = 23;
  S.stats.wood = 14; S.stats.stone = 9; S.stats.berries = 6; S.stats.roast = 2; S.stats.built = 9;
  S.stats.time = 2 * 150 + 96;
  // The camp, built up over two days and a night:
  placeStruct(S, 'campfire', 54, 34);
  placeStruct(S, 'shelter', -124, -58);
  placeStruct(S, 'brazier', -98, 66);
  placeStruct(S, 'ballista', 104, -92);
  placeStruct(S, 'tower', -158, -118);
  placeStruct(S, 'wall', 152, -52);
  placeStruct(S, 'wall', 158, 18);
  placeStruct(S, 'wall', 146, 88);
  placeStruct(S, 'spikes', 118, 58);
  placeStruct(S, 'torch', 150, -120); // a torch on the wall line — its light is what the mountain walks into
  // Two shards home; the third still glimmers on the minimap.
  S.shards = 2;
  if (S.world.shards.length > 0) S.world.shards[0].taken = true;
  if (S.world.shards.length > 1) S.world.shards[1].taken = true;
  S.biome = biomeAt(S.world, S.player.x, S.player.y);
  S.biomeSeen[S.biome] = true;
  S.target = null;
  S.nearNpc = null;
  // Her company: Pip grown bright, Mireille and Nerissa in formation.
  posePip(S, -24, -32);
  S.pipLevel = 3;
  S.lostState.mireille = 'converted';
  S.lostState.nerissa = 'converted';
  S.allies = [
    poseAlly(S, LOST_ONES[0], -42, 22, 3, 0.8, 1),
    poseAlly(S, LOST_ONES[1], 34, 42, 2, 2.6, 1),
  ];
  S.affinity.mireille = 58;
  S.affinity.nerissa = 44;
  // A Warden of the third day: a forged blade, barkplate on her back, the
  // lantern taught fire, water and wind — and turned, tonight, to wind.
  S.level = 5; S.xp = 24;
  S.gear = {
    owned: { 'keeper-blade': true, 'keeper-cloak': true, 'ironwood-blade': true, 'barkplate': true },
    weapon: 'ironwood-blade', armour: 'barkplate', charm: null,
  };
  S.prof = { blade: 48, spear: 0, bow: 12, staff: 0, dagger: 0, hammer: 0 };
  S.skillPts = 1;
  S.traits = ['moonkissed', 'nightowl'];
  S.attuned = ['fire', 'water', 'wind'];
  S.attune = 'wind';
  S.ember = 64;
  // The press of the night, at the light's edge and beyond it:
  poseShade(S, 'shade', 238, 30, 50, 1.1);
  poseShade(S, 'shade', 196, -118, 50, 3.4);
  poseShade(S, 'stalker', 176, 128, 30, 5.2);
  poseShade(S, 'wraith', -216, 96, 22, 2.2);
  poseShade(S, 'hulk', -252, -88, 470, 0.7); // the mountain, in the watchtower's light, coming on from the west
  S.stagedCritters = [];
}

export function stageEnd(S) {
  // The victory screen — and behind its golden wash, the ending itself:
  // the keeper before the relit beacon, her whole won-over company
  // gathered round it, and Bram's ghost keeping his old watch at the
  // stones, as he does every night.
  S.mode = 'won';
  S.day = 4;
  S.tod = 0.68; // deep night of the fourth day — the first night the Hollow is lit
  S.time = 41.0;
  poseKeeper(S);
  const b = S.world.beacon;
  S.player.x = b.x - 4;
  S.player.y = b.y + 30;
  S.player.dir = 1;
  S.player.hp = 92;
  S.player.hunger = 80;
  S.gear = { owned: { 'keeper-blade': true, 'keeper-cloak': true }, weapon: 'keeper-blade', armour: 'keeper-cloak', charm: null };
  S.shards = 3;
  for (const sh of S.world.shards) sh.taken = true;
  S.biome = biomeAt(S.world, S.player.x, S.player.y);
  S.biomeSeen[S.biome] = true;
  // A hearth and a torch carried up to the stones for the celebration.
  placeStruct(S, 'campfire', -112, 66);
  placeStruct(S, 'torch', 98, 60);
  // The company, gathered: all three of the Lost Ones, won over.
  S.lostState.mireille = 'converted';
  S.lostState.nerissa = 'converted';
  S.lostState.lilith = 'converted';
  S.allies = [
    poseAlly(S, LOST_ONES[0], -54, 34, 5, 0.8),
    poseAlly(S, LOST_ONES[1], 56, 38, 4, 2.6),
    poseAlly(S, LOST_ONES[2], 2, 56, 4, 4.4),
  ];
  posePip(S, -26, -34);
  S.pipLevel = 5;
  S.level = 7;
  seedEmbers(S, b.x, b.y - 44, 8, 30, 12);
  S.wonStats = { days: 4, time: 4 * 150 + 37, wood: 63, stone: 31, berries: 24, roast: 9, built: 11 };
  S.stagedCritters = [];
}
