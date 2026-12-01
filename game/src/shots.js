// Deterministic screenshot staging for ?shot=start|play|end&seed=N.
// Each function arranges a complete scene by hand; main.js then freezes the
// state (no update loop), so the render is identical on every load.
import { inPond, dist } from './world.js';

function placeNear(S, kind, dx, dy) {
  const p = S.player;
  const spots = [[dx, dy], [-dx, dy], [dx, -dy], [-dx, -dy], [dx * 1.5, 0], [-dx * 1.5, 0], [0, dy * 1.6], [0, -dy * 1.6]];
  for (const [ox, oy] of spots) {
    const x = p.x + ox, y = p.y + oy;
    if (!inPond(S.world, x, y, 30)) {
      S.structures.push({ kind, x, y, r: kind === 'campfire' ? 16 : kind === 'torch' ? 10 : 30 });
      return;
    }
  }
}

export function stageStart(S) {
  S.mode = 'title';
  S.tod = 0.30; // late morning light behind the title
  S.time = 4.2;
}

export function stagePlay(S) {
  S.mode = 'play';
  S.day = 2;
  S.tod = 0.415; // day 2, late afternoon, sun going amber
  S.time = 26.5;
  S.player.hp = 86;
  S.player.hunger = 64;
  S.inv.wood = 7; S.inv.stone = 4; S.inv.berries = 3; S.inv.roast = 1;
  S.stats.wood = 9; S.stats.stone = 4; S.stats.berries = 5; S.stats.roast = 1; S.stats.built = 3;
  S.stats.time = 150 + 96;
  // The camp stays home by the spawn clearing…
  placeNear(S, 'campfire', 96, 46);
  placeNear(S, 'shelter', -128, -36);
  placeNear(S, 'torch', 58, 92);
  // One shard already won on day 1; the other two still burn on the minimap.
  S.shards = 1;
  if (S.world.shards.length > 0) S.world.shards[0].taken = true;
  // …while the keeper has walked north into Frostmere, to the little shrine
  // where Yuki keeps her candles. Pip — recruited from Bram on the first
  // night — hovers at the keeper's shoulder, and a Frost Hare watches from
  // the snow. Yuki's first conversation stands open on the quest line.
  const shrine = S.world.shrine;
  S.player.x = shrine.stand.x - 36;
  S.player.y = shrine.stand.y + 6;
  S.player.dir = 1; // facing her
  S.biome = 'frostmere';
  S.biomeSeen.frostmere = true;
  S.target = null;
  S.nearNpc = { kind: 'yuki' };
  S.pip = {
    x: S.player.x - 23, y: S.player.y - 31, vx: 0, vy: 0, mode: 'follow',
    tx: S.player.x - 23, ty: S.player.y - 31, wait: 5, hover: 0, sparkle: 0,
    phase: 1.2,
  };
  S.stagedCritters = [{
    kind: 'hare',
    x: shrine.x - 118, y: shrine.y + 58, tx: shrine.x - 118, ty: shrine.y + 58,
    wait: 2, dir: 1, walk: 0, moving: false, phase: 0.7,
  }];
  S.dialogue = {
    name: 'YUKI', color: '#bcd8f5', idx: 1, onDone: null,
    lines: [
      'The shrine keeps one candle for every keeper. Yours still burns.',
      'Moonpetals remember the night kindly. Bring me 2, and I will ring the frost for you.',
    ],
  };
}

export function stageEnd(S) {
  S.mode = 'over';
  S.day = 4;
  S.tod = 0.68; // deep night of the fourth day
  S.time = 41.0;
  S.player.hp = 0;
  S.player.hunger = 12;
  placeNear(S, 'campfire', 70, 30);
  placeNear(S, 'shelter', -110, -20);
  // Two shades linger at the edge of the firelight.
  S.shades.push(
    { x: S.player.x + 215, y: S.player.y - 60, hp: 40, maxHp: 40, speed: 100, dir: -1, fade: 1, phase: 1.3, lunging: 0, lungeCd: 3 },
    { x: S.player.x - 235, y: S.player.y + 80, hp: 40, maxHp: 40, speed: 100, dir: 1, fade: 1, phase: 4.1, lunging: 0, lungeCd: 3 },
  );
  S.overStats = { days: 3, time: 3 * 150 + 84, wood: 47, stone: 22, berries: 19, roast: 8, built: 3 };
}
