// Procedural generation of the Hollow: one seeded field of pines, rocks, berry
// bushes, a pond, grass and flowers. Pure data — rendering lives in render.js.
import { WORLD_W, WORLD_H } from './config.js';
import { RNG, hashSeed } from './random.js';

export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// ---- the four lands --------------------------------------------------------
// Two value-noise fields (temperature, moisture) drift over the world, and
// three seeded "anchors" pull the fields toward Frostmere, the Ashen Dunes
// and Mirefen so every Hollow grows all four lands. The spawn clearing is
// biased hard toward Emberwood: the keeper always wakes in the old forest.
function latHash(ix, iy, seed) {
  let h = (seed | 0) ^ Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = latHash(ix, iy, seed), b = latHash(ix + 1, iy, seed);
  const c = latHash(ix, iy + 1, seed), d = latHash(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y, seed) {
  return 0.62 * vnoise(x, y, seed) + 0.38 * vnoise(x * 2.13 + 5.2, y * 2.13 + 1.3, seed ^ 0x85ebca6b);
}
const sstep = (e0, e1, v) => {
  const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// Soft membership of a point in each land; the weights sum to 1 and their
// argmax is the land's name. Borders wobble because the fields do.
export function biomeWeights(world, x, y) {
  const cx = WORLD_W / 2, cy = WORLD_H / 2;
  let t = fbm(x * 0.0014, y * 0.0014, world.seedT);
  let m = fbm(x * 0.0017 + 11.7, y * 0.0017 + 5.1, world.seedM);
  if (world.anchors) {
    for (const a of world.anchors) {
      const d = dist(x, y, a.x, a.y);
      const w = Math.exp(-(d * d) / (2 * 330 * 330));
      t += (a.t - t) * w;
      m += (a.m - m) * w;
    }
  }
  const dSpawn = dist(x, y, cx, cy);
  const bias = Math.max(0, Math.min(1, (430 - dSpawn) / 300));
  t += (0.5 - t) * bias;
  m += (0.45 - m) * bias;
  const frost = 1 - sstep(0.30, 0.46, t);
  const dune = sstep(0.55, 0.68, t) * (1 - sstep(0.34, 0.48, m));
  const mire = (1 - frost) * sstep(0.57, 0.71, m);
  const ember = Math.max(0, 1 - frost - dune - mire);
  const sum = frost + dune + mire + ember || 1;
  return { emberwood: ember / sum, frostmere: frost / sum, dunes: dune / sum, mirefen: mire / sum };
}

export function biomeAt(world, x, y) {
  const w = biomeWeights(world, x, y);
  let best = 'emberwood', bv = w.emberwood;
  if (w.frostmere > bv) { best = 'frostmere'; bv = w.frostmere; }
  if (w.dunes > bv) { best = 'dunes'; bv = w.dunes; }
  if (w.mirefen > bv) { best = 'mirefen'; }
  return best;
}

export function inPond(world, x, y, pad = 0) {
  const p = world.pond;
  const dx = (x - p.x) / (p.rx + pad);
  const dy = (y - p.y) / (p.ry + pad);
  return dx * dx + dy * dy < 1;
}

export function generateWorld(seed) {
  const rng = new RNG(seed);
  const world = {
    w: WORLD_W, h: WORLD_H,
    pond: { x: 0, y: 0, rx: 200, ry: 128 },
    trees: [], rocks: [], bushes: [], grass: [], flowers: [],
    beacon: null, shards: [],
    mossHome: null, pavilion: null, moonpetals: [], tablets: [],
    shrine: null, sallyCamp: null,
    moonAltar: null, rangerCamp: null, kaelithStall: null, ruinedTower: null,
    fairyGlade: null, emberRoost: null, lamiaPool: null,
    seedT: hashSeed(String(seed) + ':temp'), seedM: hashSeed(String(seed) + ':moist'),
    anchors: null, icePond: null, mirePools: [], mushrooms: [],
    deadTrees: [], succulents: [], bones: [],
  };
  const cx = WORLD_W / 2, cy = WORLD_H / 2;

  // Pond sits off-centre so the spawn clearing stays dry.
  world.pond.x = cx + rng.sign() * rng.range(420, 560);
  world.pond.y = cy + rng.sign() * rng.range(240, 380);
  world.pond.rx = rng.range(180, 225);
  world.pond.ry = rng.range(112, 140);

  const clearOfSpawn = (x, y, r) => dist(x, y, cx, cy) > r;
  const place = (count, minR, tries, make) => {
    const out = [];
    for (let n = 0; n < count; n++) {
      for (let t = 0; t < tries; t++) {
        const x = rng.range(46, WORLD_W - 46);
        const y = rng.range(46, WORLD_H - 46);
        if (inPond(world, x, y, 26)) continue;
        if (!clearOfSpawn(x, y, minR)) continue;
        out.push(make(x, y));
        break;
      }
    }
    return out;
  };

  world.trees = place(96, 120, 24, (x, y) => ({
    kind: 'tree', x, y, r: 15, hp: 3, maxHp: 3,
    h: rng.range(46, 64), sway: rng.range(0, Math.PI * 2), shade: rng.range(0.85, 1.15),
  }));
  world.rocks = place(46, 96, 24, (x, y) => ({
    kind: 'rock', x, y, r: 16, hp: 4, maxHp: 4,
    s: rng.range(0.8, 1.3), rot: rng.range(0, Math.PI * 2),
  }));
  world.bushes = place(40, 90, 24, (x, y) => ({
    kind: 'bush', x, y, r: 16, berries: 3, maxBerries: 3, regrow: 0,
    s: rng.range(0.85, 1.2),
  }));
  world.grass = place(430, 0, 1, (x, y) => ({
    x, y, h: rng.range(7, 15), lean: rng.range(-0.35, 0.35), tone: rng.range(0.8, 1.2),
  }));
  world.flowers = place(130, 30, 4, (x, y) => ({
    x, y, c: rng.pick(['#e8e3f2', '#f2d06b', '#e58bb1', '#f5f0dc']), s: rng.range(0.8, 1.25),
  }));

  // The beacon stands a short walk north-east of the spawn clearing: the
  // landmark every run begins beside — and, with all three shards, ends at.
  world.beacon = {
    x: cx + 66 + rng.range(-14, 14), y: cy - 74 + rng.range(-14, 14), r: 22,
  };
  // Nothing grows through the beacon's stones.
  const nearBeacon = (e) => dist(e.x, e.y, world.beacon.x, world.beacon.y) < 52;
  world.trees = world.trees.filter((t) => !nearBeacon(t));
  world.rocks = world.rocks.filter((r) => !nearBeacon(r));
  world.bushes = world.bushes.filter((b) => !nearBeacon(b));

  // Exactly three Ember Shards hide far from spawn, one in each of three
  // different quadrants, so no single walk finds two. Never in the pond,
  // never so close to the rim that the keeper cannot stand beside them.
  const quads = [
    [0.10, 0.34, 0.08, 0.30], [0.66, 0.90, 0.08, 0.30],
    [0.10, 0.34, 0.68, 0.90], [0.66, 0.90, 0.68, 0.90],
  ];
  for (let i = quads.length - 1; i > 0; i--) { // seeded shuffle
    const j = Math.floor(rng.next() * (i + 1));
    [quads[i], quads[j]] = [quads[j], quads[i]];
  }
  world.shards = [];
  for (const [qx0, qx1, qy0, qy1] of quads.slice(0, 3)) {
    let spot = null;
    for (let t = 0; t < 48 && !spot; t++) {
      const x = rng.range(qx0 * WORLD_W, qx1 * WORLD_W);
      const y = rng.range(qy0 * WORLD_H, qy1 * WORLD_H);
      if (inPond(world, x, y, 30) || dist(x, y, cx, cy) < 520) continue;
      spot = { x, y };
    }
    if (!spot) { // grid-scan fallback: the shard must exist, dry and far away
      outer: for (let gx = qx0; gx <= qx1; gx += 0.02) {
        for (let gy = qy0; gy <= qy1; gy += 0.02) {
          const x = gx * WORLD_W, y = gy * WORLD_H;
          if (!inPond(world, x, y, 30) && dist(x, y, cx, cy) >= 520) { spot = { x, y }; break outer; }
        }
      }
    }
    if (spot) world.shards.push({ ...spot, taken: false, phase: rng.range(0, Math.PI * 2) });
  }

  // ---- the Hollow's people and places -------------------------------------
  // A dry spot at a ring's distance from spawn, clear of the pond and of any
  // [x, y, r] in `avoid`. Falls back to a grid scan, like the shards.
  const drySpot = (minD, maxD, avoid = [], pad = 40) => {
    for (let t = 0; t < 70; t++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(minD, maxD);
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      if (x < 76 || x > WORLD_W - 76 || y < 76 || y > WORLD_H - 76) continue;
      if (inPond(world, x, y, pad)) continue;
      if (avoid.some(([ax, ay, ar]) => dist(x, y, ax, ay) < ar)) continue;
      return { x, y };
    }
    for (let gx = 90; gx < WORLD_W - 80; gx += 34) {
      for (let gy = 90; gy < WORLD_H - 80; gy += 34) {
        const d = dist(gx, gy, cx, cy);
        if (d < minD || d > maxD + 260) continue;
        if (inPond(world, gx, gy, pad)) continue;
        if (avoid.some(([ax, ay, ar]) => dist(gx, gy, ax, ay) < ar)) continue;
        return { x: gx, y: gy };
      }
    }
    return { x: cx + minD, y: cy };
  };

  // Moss the herbalist keeps a hut and a little herb garden a fair walk from
  // the spawn clearing — near enough to find on day one, far enough to feel
  // like a discovery.
  const mh = drySpot(255, 430, [[world.beacon.x, world.beacon.y, 170]]);
  world.mossHome = {
    x: mh.x, y: mh.y, r: 14,
    hut: { x: mh.x - 54, y: mh.y - 34 },
    garden: [],
  };
  for (let i = 0; i < 5; i++) {
    const a = rng.range(0, Math.PI * 2), d = rng.range(24, 46);
    world.mossHome.garden.push({
      x: mh.x + Math.cos(a) * d, y: mh.y + Math.sin(a) * d * 0.75 + 12,
      tone: rng.range(0.8, 1.2), phase: rng.range(0, Math.PI * 2),
    });
  }

  // The ruined pavilion of the Ember Court: broken columns on a stone floor,
  // a brazier that never goes out, and a seat kept for its Duchess. Well away
  // from both spawn and Moss's clearing.
  const pv = drySpot(490, 730, [
    [world.beacon.x, world.beacon.y, 170],
    [mh.x, mh.y, 330],
  ]);
  const columns = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng.range(-0.22, 0.22);
    const d = rng.range(56, 76);
    columns.push({
      x: pv.x + Math.cos(a) * d, y: pv.y + Math.sin(a) * d * 0.72,
      h: rng.range(17, 46), broken: rng.chance(0.55),
    });
  }
  world.pavilion = {
    x: pv.x, y: pv.y,
    brazier: { x: pv.x - 6, y: pv.y - 12, r: 12 },
    seat: { x: pv.x + 16, y: pv.y + 20 },
    columns,
  };

  // Nothing grows through the herbalist's garden or the court's stones.
  const clearAround = (x, y, r) => {
    world.trees = world.trees.filter((t) => dist(t.x, t.y, x, y) > r);
    world.rocks = world.rocks.filter((e) => dist(e.x, e.y, x, y) > r);
    world.bushes = world.bushes.filter((b) => dist(b.x, b.y, x, y) > r);
  };
  clearAround(mh.x, mh.y, 62);
  clearAround(world.mossHome.hut.x, world.mossHome.hut.y, 40);
  clearAround(pv.x, pv.y, 88);

  // Moonpetals: pale flowers that only open after dark, scattered dry.
  for (let i = 0; i < 4; i++) {
    const s = drySpot(110, 980, [], 22);
    world.moonpetals.push({ x: s.x, y: s.y, taken: false, phase: rng.range(0, Math.PI * 2) });
  }

  // Three Keeper's Tablets, spread wide so the lore must be walked for.
  const tabletSpots = [];
  for (let i = 0; i < 3; i++) {
    const s = drySpot(210, 900, [
      [mh.x, mh.y, 120], [pv.x, pv.y, 120],
      ...tabletSpots.map((t) => [t.x, t.y, 250]),
    ], 30);
    tabletSpots.push(s);
    world.tablets.push({ x: s.x, y: s.y, r: 14, id: i });
  }

  // ---- the four lands take their places -----------------------------------
  // Anchors are chosen only now, after every older feature has had its pick
  // of the seeded stream, so the Hollow's layout is unchanged by them.
  const anchorDefs = [
    { t: 0.16, m: 0.45 }, // Frostmere: cold, middling wet
    { t: 0.84, m: 0.16 }, // Ashen Dunes: hot and dry
    { t: 0.48, m: 0.88 }, // Mirefen: warm and drowned
  ];
  world.anchors = [];
  {
    const baseA = rng.range(0, Math.PI * 2);
    for (let i = 0; i < 3; i++) {
      const a = baseA + (i * Math.PI * 2) / 3 + rng.range(-0.4, 0.4);
      const d = rng.range(640, 900);
      world.anchors.push({
        x: Math.max(170, Math.min(WORLD_W - 170, cx + Math.cos(a) * d)),
        y: Math.max(170, Math.min(WORLD_H - 170, cy + Math.sin(a) * d)),
        ...anchorDefs[i],
      });
    }
  }
  // Every growing and standing thing learns which land it belongs to.
  for (const list of [world.trees, world.rocks, world.bushes, world.grass, world.flowers]) {
    for (const e of list) e.biome = biomeAt(world, e.x, e.y);
  }

  // Dressing sampled inside one land, at a ring's distance from its anchor.
  const inBiome = (biome, ax, ay, ring, avoid = [], pad = 24) => {
    for (let t = 0; t < 42; t++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(ring[0], ring[1]);
      const x = ax + Math.cos(a) * d, y = ay + Math.sin(a) * d;
      if (x < 60 || x > WORLD_W - 60 || y < 60 || y > WORLD_H - 60) continue;
      if (inPond(world, x, y, pad)) continue;
      if (biomeAt(world, x, y) !== biome) continue;
      if (avoid.some(([vx, vy, vr]) => dist(x, y, vx, vy) < vr)) continue;
      return { x, y };
    }
    return null;
  };
  const [frostA, duneA, mireA] = world.anchors;
  const landmarks = [
    [world.beacon.x, world.beacon.y, 90], [mh.x, mh.y, 110], [pv.x, pv.y, 130],
    ...world.tablets.map((t) => [t.x, t.y, 70]),
    ...world.shards.map((s) => [s.x, s.y, 70]),
  ];

  // Frostmere's frozen pond: a sheet of old ice the keeper can walk across.
  {
    const spot = inBiome('frostmere', frostA.x, frostA.y, [0, 210], landmarks, 60);
    if (spot) {
      world.icePond = { x: spot.x, y: spot.y, rx: rng.range(118, 158), ry: rng.range(78, 102) };
      const inIce = (e) => {
        const dx = (e.x - spot.x) / (world.icePond.rx + 26);
        const dy = (e.y - spot.y) / (world.icePond.ry + 26);
        return dx * dx + dy * dy < 1;
      };
      world.trees = world.trees.filter((e) => !inIce(e));
      world.rocks = world.rocks.filter((e) => !inIce(e));
      world.bushes = world.bushes.filter((e) => !inIce(e));
    }
  }
  // Mirefen's shallow pools: dark water that never quite dries.
  for (let i = 0; i < 4; i++) {
    const spot = inBiome('mirefen', mireA.x, mireA.y, [0, 330], [], 10);
    if (spot) world.mirePools.push({ x: spot.x, y: spot.y, rx: rng.range(48, 88), ry: rng.range(24, 42) });
  }
  // Glowing mushrooms crowd the fen's wet edges.
  for (let i = 0; i < 22; i++) {
    const spot = inBiome('mirefen', mireA.x, mireA.y, [0, 460]);
    if (spot) world.mushrooms.push({ x: spot.x, y: spot.y, n: rng.int(3, 5), phase: rng.range(0, Math.PI * 2), s: rng.range(0.8, 1.25) });
  }
  // The dunes keep their dead and their strange green fires.
  for (let i = 0; i < 11; i++) {
    const spot = inBiome('dunes', duneA.x, duneA.y, [0, 430]);
    if (spot) world.deadTrees.push({ x: spot.x, y: spot.y, h: rng.range(30, 48), lean: rng.range(-0.24, 0.24), phase: rng.range(0, Math.PI * 2) });
  }
  for (let i = 0; i < 13; i++) {
    const spot = inBiome('dunes', duneA.x, duneA.y, [0, 430]);
    if (spot) world.succulents.push({ x: spot.x, y: spot.y, s: rng.range(0.8, 1.3), phase: rng.range(0, Math.PI * 2) });
  }
  for (let i = 0; i < 8; i++) {
    const spot = inBiome('dunes', duneA.x, duneA.y, [0, 430]);
    if (spot) world.bones.push({ x: spot.x, y: spot.y, rot: rng.range(0, Math.PI * 2), s: rng.range(0.8, 1.3) });
  }

  // ---- two more households, raised only now that the lands have settled --
  // Everything above has had its pick of the seeded stream, so the Hollow's
  // older layout stands exactly as it always did; these last places are
  // chosen inside their own lands, clear of the landmarks and the ice.
  const iceAvoid = world.icePond ? [[world.icePond.x, world.icePond.y, world.icePond.rx + 30]] : [];

  // Yuki's frost shrine: a small gate, a stone lantern, an offering box —
  // and one candle kept burning for every keeper.
  {
    const spot = inBiome('frostmere', frostA.x, frostA.y, [40, 300],
      [...landmarks, ...iceAvoid], 50)
      || { x: frostA.x, y: frostA.y };
    world.shrine = {
      x: spot.x, y: spot.y,
      gate: { x: spot.x - 6, y: spot.y - 32 },
      lantern: { x: spot.x - 34, y: spot.y + 4, r: 8 },
      box: { x: spot.x + 2, y: spot.y - 10 },
      stand: { x: spot.x + 26, y: spot.y + 16 },
    };
    clearAround(spot.x, spot.y, 58);
  }

  // Sally's scavenger camp: a patched tent, her crates, a lantern on a pole
  // and the wheel of a wagon the dunes are still digesting.
  {
    const spot = inBiome('dunes', duneA.x, duneA.y, [40, 330],
      [...landmarks, [world.shrine.x, world.shrine.y, 160]], 40)
      || { x: duneA.x, y: duneA.y };
    world.sallyCamp = {
      x: spot.x, y: spot.y,
      tent: { x: spot.x - 12, y: spot.y - 18 },
      crates: [
        { x: spot.x + 32, y: spot.y + 12, s: 1 },
        { x: spot.x + 45, y: spot.y + 19, s: 0.78 },
      ],
      lantern: { x: spot.x + 18, y: spot.y - 16, r: 6 },
      wheel: { x: spot.x - 42, y: spot.y + 20, rot: 0.5 },
      stand: { x: spot.x + 4, y: spot.y + 18 },
    };
    clearAround(spot.x, spot.y, 62);
  }

  // Two more Keeper's Tablets, one in the frost and one in the sand, so the
  // whole of the lore must be walked for, corner to corner.
  {
    const t4 = inBiome('frostmere', frostA.x, frostA.y, [80, 430],
      [...landmarks, ...iceAvoid, [world.shrine.x, world.shrine.y, 110],
       ...world.tablets.map((t) => [t.x, t.y, 200])], 30);
    if (t4) world.tablets.push({ x: t4.x, y: t4.y, r: 14, id: 3 });
    const t5 = inBiome('dunes', duneA.x, duneA.y, [80, 430],
      [...landmarks, [world.sallyCamp.x, world.sallyCamp.y, 110],
       ...world.tablets.map((t) => [t.x, t.y, 200])], 30);
    if (t5) world.tablets.push({ x: t5.x, y: t5.y, r: 14, id: 4 });
  }

  // ---- the other peoples of the Hollow ------------------------------------
  // Raised last of all, like the shrine and the camp before them, so every
  // older stone in the Hollow stands exactly where it always did.
  const folkAvoid = [
    ...landmarks, ...iceAvoid,
    [world.shrine.x, world.shrine.y, 150], [world.sallyCamp.x, world.sallyCamp.y, 150],
    ...world.tablets.map((t) => [t.x, t.y, 90]),
    ...world.moonpetals.map((mp) => [mp.x, mp.y, 60]),
  ];

  // Lunara's moon altar: a ring of pale stones and a crescent-crowned
  // pillar, on any dry ground the night can find it by.
  {
    const spot = drySpot(300, 920, folkAvoid, 40);
    const stones = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rng.range(-0.14, 0.14);
      stones.push({
        x: spot.x + Math.cos(a) * 44, y: spot.y + Math.sin(a) * 44 * 0.72,
        s: rng.range(0.75, 1.2), rot: rng.range(0, Math.PI * 2),
      });
    }
    world.moonAltar = {
      x: spot.x, y: spot.y,
      pillar: { x: spot.x - 4, y: spot.y - 16, r: 10 },
      stones,
      stand: { x: spot.x + 22, y: spot.y + 8 },
    };
    clearAround(spot.x, spot.y, 62);
    folkAvoid.push([spot.x, spot.y, 170]);
  }

  // Sylvaris keeps a ranger's camp in Emberwood: a lean-to, a target stump
  // full of other people's arrows, and a fire ring she rarely bothers with.
  {
    const spot = inBiome('emberwood', cx, cy, [170, 640], folkAvoid, 40)
      || drySpot(240, 700, folkAvoid, 40);
    world.rangerCamp = {
      x: spot.x, y: spot.y,
      leanTo: { x: spot.x - 26, y: spot.y - 14 },
      stump: { x: spot.x + 30, y: spot.y - 22, r: 9 },
      fireRing: { x: spot.x + 2, y: spot.y + 16 },
      stand: { x: spot.x + 8, y: spot.y - 2 },
    };
    clearAround(spot.x, spot.y, 58);
    folkAvoid.push([spot.x, spot.y, 170]);
  }

  // Kaelith's lantern stall at the fen's edge: a counter, a violet lamp,
  // and prices quoted only after dark.
  {
    const spot = inBiome('mirefen', mireA.x, mireA.y, [250, 540], folkAvoid, 36)
      || inBiome('mirefen', mireA.x, mireA.y, [60, 300], folkAvoid, 36)
      || drySpot(300, 900, folkAvoid, 36);
    world.kaelithStall = {
      x: spot.x, y: spot.y,
      counter: { x: spot.x, y: spot.y + 4 },
      lantern: { x: spot.x + 24, y: spot.y - 18, r: 7 },
      stand: { x: spot.x - 4, y: spot.y - 12 },
    };
    clearAround(spot.x, spot.y, 56);
    folkAvoid.push([spot.x, spot.y, 170]);
  }

  // The ruined tower: the Ember Court's old watch-post, broken at the top
  // and nested in ever since. Anywhere but the frost — the winged folk
  // roost where the wind is merely rude, not cruel.
  {
    let spot = null;
    for (let t = 0; t < 8 && !spot; t++) {
      const cand = drySpot(330, 950, folkAvoid, 44);
      if (biomeAt(world, cand.x, cand.y) !== 'frostmere') spot = cand;
    }
    if (!spot) spot = drySpot(330, 950, folkAvoid, 44);
    world.ruinedTower = {
      x: spot.x, y: spot.y, r: 24,
      perch: { x: spot.x + 4, y: spot.y - 74 },
      stand: { x: spot.x + 4, y: spot.y - 74 }, // Aurelia is spoken to where she perches
    };
    clearAround(spot.x, spot.y, 66);
    folkAvoid.push([spot.x, spot.y, 170]);
  }

  // A sixth Keeper's Tablet — the Peoples of the Hollow — set wide from
  // its five elders, so the whole of the lore is still walked for.
  {
    const s = drySpot(230, 920, [
      ...folkAvoid, ...world.tablets.map((t) => [t.x, t.y, 210]),
    ], 30);
    world.tablets.push({ x: s.x, y: s.y, r: 14, id: 5 });
  }

  // ---- the last two households ---------------------------------------------
  // Raised after even the Peoples' tablet has had its pick of the stream,
  // so no older stone in the Hollow moves. Faylith's glade keeps to
  // Emberwood's green; Kaida's roost stands in the Ashen Dunes, where a
  // dragonborn can be properly warm.
  {
    const spot = inBiome('emberwood', cx, cy, [200, 700], folkAvoid, 40)
      || drySpot(260, 760, folkAvoid, 40);
    const ring = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rng.range(-0.1, 0.1);
      ring.push({
        x: spot.x + Math.cos(a) * 30, y: spot.y + Math.sin(a) * 30 * 0.74,
        s: rng.range(0.7, 1.2), phase: rng.range(0, Math.PI * 2),
      });
    }
    world.fairyGlade = { x: spot.x, y: spot.y, ring, stand: { x: spot.x + 2, y: spot.y + 8 } };
    clearAround(spot.x, spot.y, 56);
    folkAvoid.push([spot.x, spot.y, 170]);
  }
  {
    const spot = inBiome('dunes', duneA.x, duneA.y, [50, 380], folkAvoid, 44)
      || drySpot(300, 900, folkAvoid, 44);
    world.emberRoost = {
      x: spot.x, y: spot.y,
      spire: { x: spot.x - 12, y: spot.y - 12, r: 15 },
      hoard: { x: spot.x + 27, y: spot.y + 15 },
      stand: { x: spot.x + 8, y: spot.y + 13 },
    };
    clearAround(spot.x, spot.y, 58);
    folkAvoid.push([spot.x, spot.y, 170]);
  }
  // ---- the last two tablets -------------------------------------------------
  // Set down after even the households have had their pick of the stream,
  // so no older stone in the Hollow moves: the guilds' tablet (id 6) and
  // the war's tablet (id 7), each a fair walk into open country.
  {
    const t7 = drySpot(260, 940, [...folkAvoid, ...world.tablets.map((t) => [t.x, t.y, 210])], 30);
    world.tablets.push({ x: t7.x, y: t7.y, r: 14, id: 6 });
    const t8 = drySpot(260, 940, [...folkAvoid, ...world.tablets.map((t) => [t.x, t.y, 210])], 30);
    world.tablets.push({ x: t8.x, y: t8.y, r: 14, id: 7 });
  }
  // ---- the lamia's pool ------------------------------------------------------
  // Set down last of all, in the fen among the mushrooms, so no older stone
  // in the Hollow moves: a steaming pool ringed with old stones, where the
  // fen's oldest resident keeps her coil and her counsel. She is the Wilds'
  // second face; the pool is her whole architecture.
  {
    const spot = inBiome('mirefen', mireA.x, mireA.y, [30, 380],
      [...folkAvoid, [world.kaelithStall.x, world.kaelithStall.y, 130],
       ...world.mirePools.map((mp) => [mp.x, mp.y, mp.rx + 36])], 26)
      || inBiome('mirefen', mireA.x, mireA.y, [0, 540], folkAvoid, 26)
      || { x: mireA.x, y: mireA.y };
    const stones = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng.range(-0.12, 0.12);
      stones.push({
        x: spot.x + Math.cos(a) * 48, y: spot.y + Math.sin(a) * 48 * 0.7,
        s: rng.range(0.7, 1.15), rot: rng.range(0, Math.PI * 2),
      });
    }
    world.lamiaPool = {
      x: spot.x, y: spot.y, rx: 36, ry: 21, stones,
      stand: { x: spot.x + 4, y: spot.y + 8 },
    };
    clearAround(spot.x, spot.y, 56);
  }
  return world;
}

// Bushes regrow one berry at a time.
export function updateWorld(world, dt) {
  for (const b of world.bushes) {
    if (b.berries < b.maxBerries) {
      b.regrow += dt;
      if (b.regrow >= 22) { b.regrow = 0; b.berries++; }
    } else {
      b.regrow = 0;
    }
  }
}

// Nearest gatherable resource to (x, y) within range, or null.
export function nearestResource(world, x, y, range) {
  let best = null, bestD = range;
  const scan = (list) => {
    for (const e of list) {
      if (e.kind === 'bush' && e.berries <= 0) continue;
      const d = dist(x, y, e.x, e.y) - e.r;
      if (d < bestD) { bestD = d; best = e; }
    }
  };
  scan(world.trees); scan(world.rocks); scan(world.bushes);
  return best;
}
