// Procedural generation of the Hollow: one seeded field of pines, rocks, berry
// bushes, a pond, grass and flowers. Pure data — rendering lives in render.js.
import { WORLD_W, WORLD_H } from './config.js';
import { RNG } from './random.js';

export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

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
