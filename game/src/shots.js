// Deterministic screenshot staging for ?shot=start|play|end&seed=N.
// Each function arranges a complete scene by hand; main.js then freezes the
// state (no update loop), so the render is identical on every load.
import { inPond, dist, biomeAt } from './world.js';
import { LOST_ONES } from './config.js';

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
  // The first breath of night, which the clock still calls Dusk (0.535):
  // the lightest moment at which Lunara — who keeps the night only — can
  // stand at her altar. The lantern, the altar's silver and Pip light the
  // scene; the dialogue box is opaque, so her words stay crisp.
  S.tod = 0.535;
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
  // …while the keeper has walked out to the moon altar, where Lunara keeps
  // the night's accounts. Pip — recruited from Bram on the first night —
  // hovers at the keeper's shoulder, and Mireille, won over with a roast
  // on the second night, stands in formation at the keeper's back. The
  // priestess's first conversation stands open on the quest line.
  const altar = S.world.moonAltar;
  S.player.x = altar.stand.x - 34;
  S.player.y = altar.stand.y + 4;
  S.player.dir = 1; // facing her
  S.biome = biomeAt(S.world, S.player.x, S.player.y);
  S.biomeSeen[S.biome] = true;
  S.target = null;
  S.nearNpc = { kind: 'lunara' };
  S.pip = {
    x: S.player.x - 23, y: S.player.y - 31, vx: 0, vy: 0, mode: 'follow',
    tx: S.player.x - 23, ty: S.player.y - 31, wait: 5, hover: 0, sparkle: 0,
    phase: 1.2,
  };
  const mir = LOST_ONES[0];
  S.lostState.mireille = 'converted';
  S.allies = [{
    id: mir.id, def: mir, color: mir.color, state: 'ally',
    x: S.player.x - 40, y: S.player.y + 20, vx: 0, vy: 0, atkCd: 1.4,
    phase: 0.8, dir: 1, flash: 0,
    level: 2, xp: 10, // a season at the keeper's side, and it shows
  }];
  S.stagedCritters = [];
  S.dialogue = {
    name: 'LUNARA', color: '#c9bff0', idx: 1, onDone: null, npcId: 'lunara',
    raceLine: 'Moon-Elf · Moon-Blessed',
    lines: [
      'The moon keeps what the sun forgets, keeper.',
      'Two moonpetals on my altar, and I will veil your lantern in moonlight.',
    ],
  };
  // …and the keeper is no stranger to her anymore: the dialogue header
  // wears the affinity the new systems track (Friend, two hearts showing).
  S.affinity.lunara = 32;
  // The keeper walks as a Warden in this scene, birthright blade in hand —
  // the craft made visible: cloak dyed to the calling, the blade at the
  // hip, and a swordsman's education already under way (Blade 35, a
  // traveller's Bow 12), with a point banked against the Tree.
  S.cls = 'warden';
  // The staged keeper is a woman: long hair under the hood, the telling
  // the screenshots keep. (The live game asks at the gender screen; the
  // staging answers for her, as it answers class and traits below.)
  S.gender = 'f';
  S.level = 3; S.xp = 18; S.pipLevel = 2; // a keeper already growing into the Hollow
  // …and a nature to walk it with: Moon-Kissed for the altar's hour, and a
  // Night Owl's thirst — the traits ride the same state the live game sets.
  S.traits = ['moonkissed', 'nightowl'];
  S.gear = { owned: { 'keeper-blade': true, 'keeper-cloak': true }, weapon: 'keeper-blade', armour: 'keeper-cloak', charm: null };
  S.prof = { blade: 35, spear: 0, bow: 12, staff: 0, dagger: 0, hammer: 0 };
  S.skillPts = 1;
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
