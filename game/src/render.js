// All drawing for EMBERFALL. Everything is drawn in code — no images, no fonts
// beyond the system stack. The world is painted in daylight colours, then a
// warm dawn/dusk wash and a darkness pass (with light holes punched for the
// lantern, campfires and shelters) give the day/night cycle its mood.
import {
  VIEW_W, VIEW_H, WORLD_W, WORLD_H, LIGHT, COSTS, TITLE, SUBTITLE, STORY, OBJECTIVE,
  EMBER_MAX, SURGE_CD, BIOME_NAMES, WEATHER_NAMES, LOST_ONES, TERRITORY_R, TOWER_TERRITORY_R,
  RECIPES, CRAFTS, armorReduction,
  FACTIONS, NPC_SOCIAL, AFFINITY_IDS, affTierName, standingName,
  CLASSES, CLASS_BY_ID, GEAR, GEAR_ORDER, WEAPON_TYPE_NAMES, WEAPON_TYPES,
  ELEMENT_NAMES, ELEMENT_COLORS, SKILLS, TREE_BRANCHES, TREE_NODES, FORGE_PAGES,
  RACES, NPC_RACE, NPC_TRAITS, TRAIT_BY_ID, PICKABLE_TRAITS, TRAIT_KEYS, LOST_RACE, keeperMaxHp,
  FACTION_SHORT, BONDS, PROFESSIONS, FEATS,
  LEVEL_CAP, xpNext, ATTRIBUTES, ATTUNE_ORDER, ATTUNE_UNLOCKS, RELIC_TIERS,
} from './config.js';
import { biomeWeights } from './world.js';

let lightCanvas = null;
function getLightCanvas() {
  if (!lightCanvas) {
    lightCanvas = document.createElement('canvas');
    lightCanvas.width = VIEW_W; lightCanvas.height = VIEW_H;
  }
  return lightCanvas;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
// Tiny deterministic hash for sparkles/embers so frozen shot scenes are stable.
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// Who is about, by the clock — mirrors the rules in main.js.
const isNightTod = (tod) => tod > 0.53 && tod < 0.985;
const mossAbout = (S) => !isNightTod(S.tod);
const bramAbout = (S) => isNightTod(S.tod);
const seraAbout = (S) => S.tod >= 0.46 && S.tod < 0.985;
const bramXY = (S) => ({ x: S.world.beacon.x + 48, y: S.world.beacon.y + 18 });
const sallyAbout = (S) => !isNightTod(S.tod); // day and dusk; the tent shuts at night
const yukiXY = (S) => S.world.shrine.stand;
const sallyXY = (S) => S.world.sallyCamp.stand;
// The other peoples, by the same clock as the rules in main.js: the
// moon-elf and the dark-elf merchant keep the night, the wood-elf ranger
// the day, and the winged folk the morning sky alone.
const lunaraAbout = (S) => isNightTod(S.tod);
const lunaraXY = (S) => S.world.moonAltar.stand;
const sylvarisAbout = (S) => !isNightTod(S.tod);
const sylvarisXY = (S) => S.world.rangerCamp.stand;
const kaelithAbout = (S) => isNightTod(S.tod);
const kaelithXY = (S) => S.world.kaelithStall.stand;
const aureliaAbout = (S) => S.tod < 0.46 || S.tod >= 0.985;
const aureliaXY = (S) => S.world.ruinedTower.perch;
// The last two households, by the same clock as main.js: the fairy keeps
// every hour but the deep of the night; the dragonborn, ember hours.
const faylithAbout = (S) => S.tod < 0.72 || S.tod >= 0.985;
const faylithXY = (S) => S.world.fairyGlade.stand;
const kaidaAbout = (S) => S.tod >= 0.44;
const kaidaXY = (S) => S.world.emberRoost.stand;
const bloodMoon = (S) => S.day % 3 === 0;
// The keeper's craft, read for display: the body's true size, and how much
// of an arm's listed weight the hands may spend (the signature rule — the
// same arithmetic main.js prices every blow with).
const maxHpOfS = (S) => keeperMaxHp(S.cls, !!(S.tree && S.tree.sturdy), S.traits, S.level || 1, S.attrs ? S.attrs.vigor : 5);
const hasTraitS = (S, id) => (S.traits || []).includes(id);
// The keeper's trades, read for display: the same thresholds main.js
// promotes by, recomputed from the run's own ledgers.
const profRankS = (S, id) => {
  const P = PROFESSIONS.find((p) => p.id === id);
  if (!P || !(S.profTaught || {})[id]) return 0;
  const xp = (S.profs || {})[id] || 0;
  return P.xp.filter((t) => xp >= t).length;
};
const isSigOf = (S, type) => !!((S.cls && CLASS_BY_ID[S.cls] && CLASS_BY_ID[S.cls].sig === type) || (S.secondSig || []).includes(type));
const penaltyOf = (S, type) => (isSigOf(S, type) ? 0 : Math.round(45 * (1 - Math.min(100, (S.prof && S.prof[type]) || 0) / 100)));

// ---- the baked lands --------------------------------------------------------
// The four lands are painted once per world onto an offscreen canvas at low
// resolution; drawn back with smoothing, their borders stay soft and organic.
// A matching miniature is baked for the minimap's biome tinting.
const BIOME_COLORS = {
  emberwood: [96, 140, 74], frostmere: [198, 210, 220],
  dunes: [208, 180, 122], mirefen: [72, 90, 56],
};
const GROUND_SCALE = 0.16;
let groundCache = null;
function buildGround(S) {
  const w = Math.round(WORLD_W * GROUND_SCALE), h = Math.round(WORLD_H * GROUND_SCALE);
  const gc = document.createElement('canvas');
  gc.width = w; gc.height = h;
  const g = gc.getContext('2d');
  const img = g.createImageData(w, h);
  const keys = ['emberwood', 'frostmere', 'dunes', 'mirefen'];
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const wx = ((px + 0.5) / GROUND_SCALE), wy = ((py + 0.5) / GROUND_SCALE);
      const bw = biomeWeights(S.world, wx, wy);
      let r = 0, gg = 0, b = 0;
      for (const k of keys) {
        const c = BIOME_COLORS[k];
        r += c[0] * bw[k]; gg += c[1] * bw[k]; b += c[2] * bw[k];
      }
      // grain, and the fen's baked-in dark pools
      const grain = 0.93 + hash(px * 3.7 + py * 91.3) * 0.14;
      if (bw.mirefen > 0.5) {
        const pn = hash(Math.floor(wx / 90) * 17.3 + Math.floor(wy / 90) * 41.7);
        if (pn > 0.62) { const dk = 0.62; r *= dk; gg *= dk; b *= dk; }
      }
      const i = (py * w + px) * 4;
      img.data[i] = r * grain; img.data[i + 1] = gg * grain; img.data[i + 2] = b * grain;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // minimap tint: the same lands, thumbnailed
  const MW = 150, MH = 100;
  const mm = document.createElement('canvas');
  mm.width = MW; mm.height = MH;
  const mg = mm.getContext('2d');
  const mimg = mg.createImageData(MW, MH);
  for (let py = 0; py < MH; py++) {
    for (let px = 0; px < MW; px++) {
      const bw = biomeWeights(S.world, ((px + 0.5) / MW) * WORLD_W, ((py + 0.5) / MH) * WORLD_H);
      let r = 0, gg = 0, b = 0;
      for (const k of keys) {
        const c = BIOME_COLORS[k];
        r += c[0] * bw[k]; gg += c[1] * bw[k]; b += c[2] * bw[k];
      }
      const i = (py * MW + px) * 4;
      mimg.data[i] = r * 0.6; mimg.data[i + 1] = gg * 0.6; mimg.data[i + 2] = b * 0.6;
      mimg.data[i + 3] = 255;
    }
  }
  mg.putImageData(mimg, 0, 0);
  groundCache = { world: S.world, canvas: gc, minimap: mm };
}
function getGround(S) {
  if (!groundCache || groundCache.world !== S.world) buildGround(S);
  return groundCache;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function phaseName(tod) {
  if (tod < 0.04) return 'Dawn';
  if (tod < 0.20) return 'Morning';
  if (tod < 0.32) return 'Midday';
  if (tod < 0.46) return 'Afternoon';
  if (tod < 0.54) return 'Dusk';
  if (tod < 0.72) return 'Night';
  if (tod < 0.90) return 'Deep Night';
  return 'Late Night';
}

export function clockText(tod) {
  const total = Math.floor(((tod * 24 + 6) % 24) * 60);
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function draw(ctx, S) {
  // The camera, with the earth's answer in it: when S.shake runs (a blow
  // taken, the Hulk's slam come down), the world itself is offset by a
  // breath of deterministic tremor — the minimap and panels, which read
  // S.cam directly, keep their footing.
  let cam = S.cam;
  if (S.shake > 0.05) {
    const m = Math.min(7, S.shake);
    cam = { x: S.cam.x + Math.sin(S.time * 63) * m, y: S.cam.y + Math.cos(S.time * 57) * m * 0.72 };
  }
  const dl = S.daylight;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);

  // ---- ground: the four lands, baked once and drawn soft ----
  const ground = getGround(S);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(ground.canvas,
    cam.x * GROUND_SCALE, cam.y * GROUND_SCALE, VIEW_W * GROUND_SCALE, VIEW_H * GROUND_SCALE,
    0, 0, VIEW_W, VIEW_H);
  drawMirePools(ctx, S, cam);
  drawIcePond(ctx, S, cam);
  drawPond(ctx, S, cam, dl);
  drawScatter(ctx, S, cam);
  drawGroundProps(ctx, S, cam);
  drawTerritory(ctx, S, cam);

  // ---- world entities, depth-sorted by base y ----
  const drawables = [];
  const inView = (x, y, m = 110) => x > cam.x - m && x < cam.x + VIEW_W + m && y > cam.y - m && y < cam.y + VIEW_H + m;
  for (const t of S.world.trees) if (inView(t.x, t.y)) drawables.push({ y: t.y, f: () => drawTree(ctx, S, t, cam) });
  for (const r of S.world.rocks) if (inView(r.x, r.y)) drawables.push({ y: r.y, f: () => drawRock(ctx, S, r, cam) });
  for (const b of S.world.bushes) if (inView(b.x, b.y)) drawables.push({ y: b.y, f: () => drawBush(ctx, S, b, cam) });
  for (const st of S.structures) if (inView(st.x, st.y)) drawables.push({ y: st.y + 4, f: () => drawStructure(ctx, S, st, cam) });
  if (S.bait && inView(S.bait.x, S.bait.y)) drawables.push({ y: S.bait.y + 2, f: () => drawBait(ctx, S, cam) });
  for (const c of S.candles || []) if (inView(c.x, c.y)) drawables.push({ y: c.y + 2, f: () => drawCandle(ctx, S, c, cam) });
  if (S.world.beacon && inView(S.world.beacon.x, S.world.beacon.y)) {
    drawables.push({ y: S.world.beacon.y + 6, f: () => drawBeacon(ctx, S, cam) });
  }
  for (const sh of S.world.shards) if (!sh.taken && inView(sh.x, sh.y)) drawables.push({ y: sh.y, f: () => drawShard(ctx, S, sh, cam) });
  for (const d of S.drops || []) if (inView(d.x, d.y)) drawables.push({ y: d.y, f: () => drawDrop(ctx, S, d, cam) });
  const hut = S.world.mossHome.hut;
  if (inView(hut.x, hut.y, 130)) drawables.push({ y: hut.y + 26, f: () => drawHut(ctx, S, cam) });
  for (const col of S.world.pavilion.columns) if (inView(col.x, col.y)) drawables.push({ y: col.y, f: () => drawColumn(ctx, S, col, cam) });
  const bz = S.world.pavilion.brazier;
  if (inView(bz.x, bz.y)) drawables.push({ y: bz.y + 4, f: () => drawBrazier(ctx, S, cam) });
  for (const t of S.world.tablets) if (inView(t.x, t.y)) drawables.push({ y: t.y + 4, f: () => drawTablet(ctx, S, t, cam) });
  {
    const sh = S.world.shrine;
    if (inView(sh.gate.x, sh.gate.y, 130)) drawables.push({ y: sh.gate.y + 12, f: () => drawShrineGate(ctx, S, cam) });
    if (inView(sh.lantern.x, sh.lantern.y)) drawables.push({ y: sh.lantern.y + 5, f: () => drawStoneLantern(ctx, S, cam) });
    if (inView(sh.box.x, sh.box.y)) drawables.push({ y: sh.box.y + 6, f: () => drawOfferingBox(ctx, S, cam) });
    const cp = S.world.sallyCamp;
    if (inView(cp.tent.x, cp.tent.y, 130)) drawables.push({ y: cp.tent.y + 22, f: () => drawTent(ctx, S, cam) });
    for (const cr of cp.crates) if (inView(cr.x, cr.y)) drawables.push({ y: cr.y + 6, f: () => drawCrate(ctx, S, cr, cam) });
    if (inView(cp.lantern.x, cp.lantern.y)) drawables.push({ y: cp.lantern.y + 8, f: () => drawCampLantern(ctx, S, cam) });
    if (inView(cp.wheel.x, cp.wheel.y)) drawables.push({ y: cp.wheel.y + 4, f: () => drawWheel(ctx, S, cam) });
  }
  {
    const al = S.world.moonAltar; // the moon altar: ring first, then its crowned pillar
    if (inView(al.x, al.y, 130)) drawables.push({ y: al.y + 8, f: () => drawMoonAltar(ctx, S, cam) });
    const rc = S.world.rangerCamp;
    if (inView(rc.leanTo.x, rc.leanTo.y, 120)) drawables.push({ y: rc.leanTo.y + 14, f: () => drawLeanTo(ctx, S, cam) });
    if (inView(rc.stump.x, rc.stump.y)) drawables.push({ y: rc.stump.y + 5, f: () => drawTargetStump(ctx, S, cam) });
    if (inView(rc.fireRing.x, rc.fireRing.y)) drawables.push({ y: rc.fireRing.y + 3, f: () => drawFireRing(ctx, S, cam) });
    const ks = S.world.kaelithStall;
    if (inView(ks.x, ks.y, 130)) drawables.push({ y: ks.y + 12, f: () => drawKaelithStall(ctx, S, cam) });
    const tw = S.world.ruinedTower;
    if (inView(tw.x, tw.y, 170)) drawables.push({
      y: tw.y + 10,
      f: () => { // the tower, and its tenant drawn with it so the stones never paint over her wings
        drawRuinedTower(ctx, S, cam);
        if (aureliaAbout(S)) drawAurelia(ctx, S, cam);
      },
    });
    const fg = S.world.fairyGlade; // the glade: its ring of toadstools, drawn as one dreaming circle
    if (inView(fg.x, fg.y, 130)) drawables.push({ y: fg.y + 10, f: () => drawFairyGlade(ctx, S, cam) });
    const er = S.world.emberRoost; // the roost: spire and hoard, and the road between them
    if (inView(er.x, er.y, 140)) drawables.push({ y: er.y + 12, f: () => drawEmberRoost(ctx, S, cam) });
  }
  for (const d of S.world.deadTrees) if (inView(d.x, d.y)) drawables.push({ y: d.y, f: () => drawDeadTree(ctx, S, d, cam) });
  for (const su of S.world.succulents) if (inView(su.x, su.y)) drawables.push({ y: su.y, f: () => drawSucculent(ctx, S, su, cam) });
  for (const bo of S.world.bones) if (inView(bo.x, bo.y)) drawables.push({ y: bo.y, f: () => drawBones(ctx, S, bo, cam) });
  for (const c of S.critters || []) if (inView(c.x, c.y)) drawables.push({ y: c.y, f: () => drawCritter(ctx, S, c, cam) });
  if (mossAbout(S) && inView(S.npc.moss.x, S.npc.moss.y)) drawables.push({ y: S.npc.moss.y, f: () => drawMoss(ctx, S, cam) });
  if (seraAbout(S)) {
    const seat = S.world.pavilion.seat;
    if (inView(seat.x, seat.y)) drawables.push({ y: seat.y, f: () => drawSera(ctx, S, cam) });
  }
  if (bramAbout(S)) {
    const bp = bramXY(S);
    if (inView(bp.x, bp.y)) drawables.push({ y: bp.y, f: () => drawBram(ctx, S, cam) });
  }
  {
    const yp = yukiXY(S); // Yuki keeps her shrine at every hour
    if (inView(yp.x, yp.y)) drawables.push({ y: yp.y, f: () => drawYuki(ctx, S, cam) });
  }
  if (sallyAbout(S)) {
    const sp = sallyXY(S);
    if (inView(sp.x, sp.y)) drawables.push({ y: sp.y, f: () => drawSally(ctx, S, cam) });
  }
  if (lunaraAbout(S)) {
    const lp = lunaraXY(S);
    if (inView(lp.x, lp.y)) drawables.push({ y: lp.y, f: () => drawLunara(ctx, S, cam) });
  }
  if (sylvarisAbout(S)) {
    const rp = sylvarisXY(S);
    if (inView(rp.x, rp.y)) drawables.push({ y: rp.y, f: () => drawSylvaris(ctx, S, cam) });
  }
  if (kaelithAbout(S)) {
    const kp = kaelithXY(S);
    if (inView(kp.x, kp.y)) drawables.push({ y: kp.y, f: () => drawKaelith(ctx, S, cam) });
  }
  if (faylithAbout(S)) {
    const fp = faylithXY(S);
    if (inView(fp.x, fp.y)) drawables.push({ y: fp.y, f: () => drawFaylith(ctx, S, cam) });
  }
  if (kaidaAbout(S)) {
    const kp2 = kaidaXY(S);
    if (inView(kp2.x, kp2.y)) drawables.push({ y: kp2.y, f: () => drawKaida(ctx, S, cam) });
  }
  { // the lamia's pool: her ring of stones and her steam, drawn with the fen
    const lp3 = S.world.lamiaPool;
    if (lp3 && inView(lp3.x, lp3.y, 130)) drawables.push({ y: lp3.y + 2, f: () => drawLamiaPool(ctx, S, cam) });
  }
  if (sesshaAbout(S)) {
    const xp2 = sesshaXY(S);
    if (inView(xp2.x, xp2.y)) drawables.push({ y: xp2.y, f: () => drawSessha(ctx, S, cam) });
  }
  for (const sh of S.shades) if (inView(sh.x, sh.y)) drawables.push({
    y: sh.y,
    f: () => sh.kind === 'wraith' ? drawWraith(ctx, S, sh, cam)
      : sh.kind === 'lurker' ? drawLurker(ctx, S, sh, cam)
      : sh.kind === 'revenant' ? drawRevenant(ctx, S, sh, cam)
      : sh.kind === 'stinger' ? drawStinger(ctx, S, sh, cam)
      : sh.kind === 'spitter' ? drawSpitter(ctx, S, sh, cam)
      : sh.kind === 'hulk' ? drawHulk(ctx, S, sh, cam)
      : drawShade(ctx, S, sh, cam),
  });
  if (S.lostActive && inView(S.lostActive.x, S.lostActive.y)) {
    drawables.push({ y: S.lostActive.y, f: () => drawLostFigure(ctx, S, S.lostActive, cam) });
  }
  for (const a of S.allies || []) if (inView(a.x, a.y)) drawables.push({ y: a.y, f: () => (a.aid ? drawAidFigure(ctx, S, a, cam) : drawLostFigure(ctx, S, a, cam)) });
  if (S.mode !== 'over') drawables.push({ y: S.player.y, f: () => drawPlayer(ctx, S, cam) });
  if (S.pip) drawables.push({ y: S.pip.y + 46, f: () => drawPip(ctx, S, cam) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.f();

  drawParticles(ctx, S, cam);
  if (S.fishing) drawFishing(ctx, S, cam); // a line out on the pond, while the keeper waits
  if (S.buildMode) drawGhost(ctx, S, cam);
  drawFloaters(ctx, S, cam);

  // ---- sky mood: warm wash, then darkness with light holes, then glows ----
  if (S.warm > 0.02) {
    ctx.fillStyle = `rgba(255,126,44,${(S.warm * 0.15).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  drawDarkness(ctx, S, cam);
  drawFireflies(ctx, S, cam);
  drawMoonpetals(ctx, S, cam);
  drawMushroomGlow(ctx, S, cam);
  drawBolts(ctx, S, cam);
  drawProjectiles(ctx, S, cam);
  drawSurgeRing(ctx, S, cam);
  drawSkillFx(ctx, S, cam);
  drawBroochSparkle(ctx, S);
  drawWeather(ctx, S);
  if (S.dawnFlash > 0.01) { // the Sunshard Glass, spending itself into morning
    ctx.fillStyle = `rgba(255,240,200,${(S.dawnFlash * 0.55).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  if (bloodMoon(S) && S.darkness > 0.05) { // the red moon stains what light remains
    ctx.fillStyle = `rgba(150,32,24,${(0.07 * S.darkness).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  drawVignette(ctx);
  if (S.hurtFlash > 0.01) {
    // damage closes in from the edges of sight, never the middle
    const hg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.34, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.78);
    hg.addColorStop(0, 'rgba(190,30,20,0)');
    hg.addColorStop(0.72, `rgba(190,30,20,${(S.hurtFlash * 0.18).toFixed(3)})`);
    hg.addColorStop(1, `rgba(170,18,12,${(S.hurtFlash * 0.55).toFixed(3)})`);
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  // ---- screens & HUD ----
  if (S.mode === 'title') { drawHUD(ctx, S); drawTitle(ctx, S); }
  else if (S.mode === 'gender') { drawHUD(ctx, S); drawGenderSelect(ctx, S); }
  else if (S.mode === 'class') { drawHUD(ctx, S); drawClassSelect(ctx, S); }
  else if (S.mode === 'traits') { drawHUD(ctx, S); drawTraitSelect(ctx, S); }
  else if (S.mode === 'over') { drawGameOver(ctx, S); }
  else if (S.mode === 'won') { drawVictory(ctx, S); }
  else {
    drawHUD(ctx, S);
    if (S.mode === 'pause') drawPause(ctx, S);
  }
  drawToast(ctx, S);
  if (S.dialogue) drawDialogue(ctx, S);
  if (S.panel && (S.mode === 'play' || S.mode === 'pause')) drawStatusPanel(ctx, S);
  if (S.treeOpen && (S.mode === 'play' || S.mode === 'pause')) drawSkillTree(ctx, S);
}

function drawPond(ctx, S, cam, dl) {
  const p = S.world.pond;
  const x = p.x - cam.x, y = p.y - cam.y;
  if (x + p.rx < -40 || x - p.rx > VIEW_W + 40 || y + p.ry < -40 || y - p.ry > VIEW_H + 40) return;
  ctx.fillStyle = css(mix([120, 104, 70], [168, 150, 102], dl));
  ctx.beginPath(); ctx.ellipse(x, y, p.rx + 10, p.ry + 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = css(mix([22, 42, 66], [70, 126, 170], dl));
  ctx.beginPath(); ctx.ellipse(x, y, p.rx, p.ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = css(mix([30, 56, 84], [96, 156, 196], dl), 0.7);
  ctx.beginPath(); ctx.ellipse(x - p.rx * 0.18, y - p.ry * 0.16, p.rx * 0.62, p.ry * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const sx = x + (hash(i * 3 + 1) - 0.5) * p.rx * 1.2;
    const sy = y + (hash(i * 7 + 2) - 0.5) * p.ry * 1.1;
    const wob = Math.sin(S.time * 1.4 + i * 1.7) * 3;
    ctx.beginPath(); ctx.moveTo(sx - 9, sy); ctx.lineTo(sx + 9 + wob, sy); ctx.stroke();
  }
  if (S.weather === 'rain') { // the rain writes its circles on the water
    ctx.strokeStyle = 'rgba(220,235,250,0.4)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) {
      const sx = x + (hash(i * 13 + 5) - 0.5) * p.rx * 1.5;
      const sy = y + (hash(i * 19 + 8) - 0.5) * p.ry * 1.3;
      const rr2 = ((S.time * 1.6 + hash(i * 29)) % 1) * 9;
      ctx.globalAlpha = 0.5 * (1 - rr2 / 9);
      ctx.beginPath(); ctx.ellipse(sx, sy, rr2, rr2 * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

// Frostmere's frozen pond: old ice under a skin of snow, with the light
// caught in it. The keeper walks across — carefully, and without incident.
function drawIcePond(ctx, S, cam) {
  const p = S.world.icePond;
  if (!p) return;
  const x = p.x - cam.x, y = p.y - cam.y;
  if (x + p.rx < -50 || x - p.rx > VIEW_W + 50 || y + p.ry < -50 || y - p.ry > VIEW_H + 50) return;
  ctx.fillStyle = 'rgba(232,240,246,0.9)'; // snowy rim
  ctx.beginPath(); ctx.ellipse(x, y, p.rx + 9, p.ry + 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b9cfdf';
  ctx.beginPath(); ctx.ellipse(x, y, p.rx, p.ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#cfe0ec';
  ctx.beginPath(); ctx.ellipse(x - p.rx * 0.16, y - p.ry * 0.14, p.rx * 0.66, p.ry * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  // the sheen: pale bands that breathe with the light
  ctx.save();
  ctx.beginPath(); ctx.ellipse(x, y, p.rx, p.ry, 0, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = `rgba(255,255,255,${0.10 + Math.sin(S.time * 0.9) * 0.035})`;
  ctx.beginPath(); ctx.ellipse(x - p.rx * 0.2, y - p.ry * 0.3, p.rx * 0.7, p.ry * 0.16, -0.35, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath(); ctx.ellipse(x + p.rx * 0.3, y + p.ry * 0.25, p.rx * 0.55, p.ry * 0.13, -0.35, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(110,140,170,0.45)'; ctx.lineWidth = 1.3; // cracks in the old ice
  for (let i = 0; i < 4; i++) {
    const cx0 = x + (hash(i * 23 + 4) - 0.5) * p.rx * 1.1;
    const cy0 = y + (hash(i * 31 + 9) - 0.5) * p.ry * 1.1;
    ctx.beginPath();
    ctx.moveTo(cx0, cy0);
    ctx.lineTo(cx0 + (hash(i * 7) - 0.5) * 44, cy0 + (hash(i * 11) - 0.5) * 26);
    ctx.lineTo(cx0 + (hash(i * 13) - 0.5) * 70, cy0 + (hash(i * 17) - 0.5) * 40);
    ctx.stroke();
  }
  ctx.restore();
}

// Mirefen's shallow pools: dark, still, and faintly breathing.
function drawMirePools(ctx, S, cam) {
  for (const p of S.world.mirePools) {
    const x = p.x - cam.x, y = p.y - cam.y;
    if (x + p.rx < -30 || x - p.rx > VIEW_W + 30 || y + p.ry < -30 || y - p.ry > VIEW_H + 30) continue;
    ctx.fillStyle = 'rgba(52,66,44,0.55)';
    ctx.beginPath(); ctx.ellipse(x, y, p.rx + 6, p.ry + 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(26,38,30,0.88)';
    ctx.beginPath(); ctx.ellipse(x, y, p.rx, p.ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(70,96,66,0.5)';
    ctx.beginPath(); ctx.ellipse(x - p.rx * 0.2, y - p.ry * 0.18, p.rx * 0.55, p.ry * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(190,230,170,0.35)'; // marsh lights, barely there
    for (let i = 0; i < 3; i++) {
      const bx = x + (hash(p.x + i * 7) - 0.5) * p.rx * 1.2;
      const by = y + (hash(p.y + i * 13) - 0.5) * p.ry * 1.1;
      ctx.beginPath(); ctx.arc(bx, by, 1.6, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawScatter(ctx, S, cam) {
  ctx.lineWidth = 2;
  const GRASS_TINT = {
    emberwood: '30,66,30', frostmere: '158,170,148', dunes: '172,146,82', mirefen: '22,50,28',
  };
  for (const g of S.world.grass) {
    const x = g.x - cam.x, y = g.y - cam.y;
    if (x < -20 || x > VIEW_W + 20 || y < -20 || y > VIEW_H + 20) continue;
    ctx.strokeStyle = `rgba(${GRASS_TINT[g.biome] || GRASS_TINT.emberwood},${0.5 * g.tone})`;
    ctx.beginPath();
    ctx.moveTo(x - 4, y); ctx.lineTo(x - 5, y - g.h * 0.8);
    ctx.moveTo(x, y); ctx.lineTo(x + g.lean * 8, y - g.h);
    ctx.moveTo(x + 4, y); ctx.lineTo(x + 5, y - g.h * 0.75);
    ctx.stroke();
  }
  for (const f of S.world.flowers) {
    if (f.biome === 'dunes') continue; // nothing so soft survives the Ashen Dunes
    const x = f.x - cam.x, y = f.y - cam.y;
    if (x < -12 || x > VIEW_W + 12 || y < -12 || y > VIEW_H + 12) continue;
    ctx.fillStyle = f.biome === 'frostmere' ? '#dfe9f4' : f.c;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 3 * f.s, y + Math.sin(a) * 3 * f.s, 2.2 * f.s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#f7b731';
    ctx.beginPath(); ctx.arc(x, y, 1.8 * f.s, 0, Math.PI * 2); ctx.fill();
  }
}

function shadow(ctx, x, y, rx, ry) {
  ctx.fillStyle = 'rgba(10,20,10,0.28)';
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}

function drawTree(ctx, S, t, cam) {
  const shake = t.hitT > 0 ? Math.sin(S.time * 46) * 2.4 * t.hitT : 0;
  const x = t.x - cam.x + shake, y = t.y - cam.y;
  const sway = Math.sin(S.time * 0.9 + t.sway) * 2;
  shadow(ctx, x, y + 2, 17, 6);
  ctx.fillStyle = t.biome === 'mirefen' ? '#4c3d2a' : '#6b4a2f';
  ctx.fillRect(x - 3.5, y - 16, 7, 16);
  if (t.biome === 'mirefen') { // a willow of the fen: a green fall of strands
    ctx.fillStyle = `rgb(${44 * t.shade | 0},${84 * t.shade | 0},${40 * t.shade | 0})`;
    ctx.beginPath(); ctx.ellipse(x, y - 34, 21, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgb(${54 * t.shade | 0},${102 * t.shade | 0},${48 * t.shade | 0})`;
    ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      const sx = x + i * 8 + sway * 0.6;
      ctx.beginPath();
      ctx.moveTo(sx, y - 40);
      ctx.quadraticCurveTo(sx + sway + i * 1.6, y - 24, sx + i * 2.4 + sway * 1.4, y - 10 - Math.abs(i) * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(127,232,200,0.5)'; // fen-lights caught in the strands
    ctx.beginPath(); ctx.arc(x - 9, y - 22, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 11, y - 27, 1.3, 0, Math.PI * 2); ctx.fill();
  } else {
    // each land dresses its pines: snow in Frostmere, thirst in the Dunes
    let c1 = [38, 96, 46], c2 = [30, 78, 38], slim = 1;
    if (t.biome === 'frostmere') { c1 = mix(c1, [226, 236, 244], 0.52); c2 = mix(c2, [206, 222, 236], 0.5); }
    else if (t.biome === 'dunes') { c1 = [110, 104, 54]; c2 = [92, 88, 44]; slim = 0.78; }
    const g1 = `rgb(${c1[0] * t.shade | 0},${c1[1] * t.shade | 0},${c1[2] * t.shade | 0})`;
    const g2 = `rgb(${c2[0] * t.shade | 0},${c2[1] * t.shade | 0},${c2[2] * t.shade | 0})`;
    const tiers = [[40, 30], [31, 26], [21, 22]];
    let base = y - 12;
    ctx.fillStyle = g1;
    for (let i = 0; i < 3; i++) {
      const [w, h] = tiers[i];
      const hh = h * (t.h / 56);
      ctx.beginPath();
      ctx.moveTo(x - (w / 2) * slim + sway * (i + 1) * 0.4, base);
      ctx.lineTo(x + (w / 2) * slim + sway * (i + 1) * 0.4, base);
      ctx.lineTo(x + sway * (i + 1) * 0.55, base - hh);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = g2;
      base -= hh * 0.62;
    }
    if (t.biome === 'frostmere') { // a cap of settled snow on the crown
      ctx.fillStyle = 'rgba(240,246,250,0.9)';
      ctx.beginPath();
      ctx.moveTo(x - 6 + sway * 1.6, base + 8);
      ctx.lineTo(x + 6 + sway * 1.6, base + 8);
      ctx.lineTo(x + sway * 1.65, base + 1);
      ctx.closePath(); ctx.fill();
    }
  }
  if (t.hp < t.maxHp) {
    ctx.strokeStyle = 'rgba(20,14,8,0.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x - 2, y - 13); ctx.lineTo(x + 1, y - 8); ctx.lineTo(x - 1, y - 4); ctx.stroke();
  }
}

function drawRock(ctx, S, r, cam) {
  const shake = r.hitT > 0 ? Math.sin(S.time * 46) * 1.8 * r.hitT : 0;
  const x = r.x - cam.x + shake, y = r.y - cam.y;
  shadow(ctx, x, y + 3, 17 * r.s, 6);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(r.rot);
  ctx.scale(r.s, r.s);
  const baseCol = r.biome === 'dunes' ? '#a88e66' : r.biome === 'frostmere' ? '#9aa4ae' : '#8d9299';
  const topCol = r.biome === 'dunes' ? '#bfa87c' : r.biome === 'frostmere' ? '#c3ccd4' : '#a7adb5';
  ctx.fillStyle = baseCol;
  ctx.beginPath();
  const pts = [[-16, 4], [-11, -9], [-2, -15], [9, -12], [16, 1], [10, 6], [-6, 7]];
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = topCol;
  ctx.beginPath();
  ctx.moveTo(-11, -9); ctx.lineTo(-2, -15); ctx.lineTo(9, -12); ctx.lineTo(2, -4); ctx.lineTo(-6, -3);
  ctx.closePath(); ctx.fill();
  if (r.biome === 'frostmere') { // a drift of snow along the top facet
    ctx.fillStyle = 'rgba(242,247,250,0.85)';
    ctx.beginPath();
    ctx.moveTo(-9, -10); ctx.lineTo(-2, -14.4); ctx.lineTo(7, -12); ctx.lineTo(1, -6.4);
    ctx.closePath(); ctx.fill();
  } else if (r.biome === 'mirefen') { // the fen grows over everything, given time
    ctx.fillStyle = 'rgba(84,120,58,0.75)';
    ctx.beginPath(); ctx.ellipse(-4, -8, 6, 3.4, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5, -4, 4, 2.4, -0.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  if (r.hp < r.maxHp) {
    ctx.strokeStyle = 'rgba(30,30,34,0.6)'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(x - 6, y - 8); ctx.lineTo(x, y - 2); ctx.lineTo(x - 3, y + 4); ctx.stroke();
  }
}

function drawBush(ctx, S, b, cam) {
  const x = b.x - cam.x, y = b.y - cam.y;
  shadow(ctx, x, y + 3, 16 * b.s, 5);
  const dark = b.biome === 'frostmere' ? '#5d7d72' : b.biome === 'dunes' ? '#7a7440' : b.biome === 'mirefen' ? '#274d2a' : '#2f6e35';
  const lite = b.biome === 'frostmere' ? '#719584' : b.biome === 'dunes' ? '#8f884c' : b.biome === 'mirefen' ? '#31602f' : '#3c8542';
  ctx.fillStyle = dark;
  for (const [ox, oy, r] of [[-9, -3, 10], [9, -3, 10], [0, -9, 12], [-4, 1, 9], [5, 1, 9]]) {
    ctx.beginPath(); ctx.arc(x + ox * b.s, y + oy * b.s, r * b.s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = lite;
  ctx.beginPath(); ctx.arc(x - 3 * b.s, y - 8 * b.s, 8 * b.s, 0, Math.PI * 2); ctx.fill();
  if (b.biome === 'frostmere') { // snow rests on the bush like a second crop
    ctx.fillStyle = 'rgba(240,246,250,0.8)';
    ctx.beginPath(); ctx.arc(x - 4 * b.s, y - 13 * b.s, 5 * b.s, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 6 * b.s, y - 10 * b.s, 3.6 * b.s, 0, Math.PI * 2); ctx.fill();
  }
  if (b.berries > 0) {
    ctx.fillStyle = '#d63b47';
    const spots = [[-8, -8], [6, -13], [1, -4], [-2, -15], [10, -5]];
    for (let i = 0; i < b.berries; i++) {
      ctx.beginPath(); ctx.arc(x + spots[i][0] * b.s, y + spots[i][1] * b.s, 3, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// The beacon: a squat stone pillar by the spawn clearing, ringed with loose
// stones, its socket dark until the keeper carries all three shards home.
function drawBeacon(ctx, S, cam) {
  const b = S.world.beacon;
  const x = b.x - cam.x, y = b.y - cam.y;
  const lit = S.shards >= 3 || S.mode === 'won';
  shadow(ctx, x, y + 6, 32, 8);
  ctx.fillStyle = '#6f757c'; // the ring of offering stones
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * 31, y + 4 + Math.sin(a) * 11, 3.1, 0, Math.PI * 2); ctx.fill();
  }
  // stacked, tapering stones
  ctx.fillStyle = '#7d838a';
  ctx.beginPath();
  ctx.moveTo(x - 18, y + 5); ctx.lineTo(x + 18, y + 5); ctx.lineTo(x + 12, y - 26); ctx.lineTo(x - 12, y - 26);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8d9299';
  ctx.beginPath();
  ctx.moveTo(x - 12, y - 26); ctx.lineTo(x + 12, y - 26); ctx.lineTo(x + 8, y - 44); ctx.lineTo(x - 8, y - 44);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,42,48,0.5)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(x - 14, y - 12); ctx.lineTo(x + 14, y - 12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 11, y - 34); ctx.lineTo(x + 11, y - 34); ctx.stroke();
  // three shard sockets down the face, filled as the shards come home
  for (let i = 0; i < 3; i++) {
    const sy = y - 8 - i * 11;
    ctx.fillStyle = i < S.shards ? '#ffb347' : 'rgba(24,26,32,0.75)';
    ctx.save();
    ctx.translate(x, sy); ctx.rotate(Math.PI / 4);
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  }
  // the crown socket, and the flame it holds once the Hollow is relit
  if (lit) {
    const glow = ctx.createRadialGradient(x, y - 56, 2, x, y - 56, 44);
    glow.addColorStop(0, `rgba(255,205,100,${0.5 + Math.sin(S.time * 5) * 0.1})`);
    glow.addColorStop(1, 'rgba(255,205,100,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y - 56, 44, 0, Math.PI * 2); ctx.fill();
    const fl = 1 + Math.sin(S.time * 11 + 2) * 0.13;
    ctx.fillStyle = '#e86a17';
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 48); ctx.quadraticCurveTo(x, y - 66 * fl, x + 6, y - 48);
    ctx.quadraticCurveTo(x, y - 44, x - 6, y - 48); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y - 49, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save();
  ctx.translate(x, y - 52); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = lit ? '#ffd23d' : '#3a3f45';
  ctx.fillRect(-5, -5, 10, 10);
  ctx.strokeStyle = '#22242a'; ctx.lineWidth = 1.4; ctx.strokeRect(-5, -5, 10, 10);
  ctx.restore();
}

// An Ember Shard: a fist-sized crystal of caught fire, bobbing over the
// grass where the Hollow dropped it, patient as a coal.
function drawShard(ctx, S, sh, cam) {
  const bob = Math.sin(S.time * 2 + sh.phase) * 3;
  const x = sh.x - cam.x, y = sh.y - cam.y + bob;
  shadow(ctx, x, y + 12 - bob, 10, 3.4);
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 27);
  glow.addColorStop(0, 'rgba(255,178,64,0.42)');
  glow.addColorStop(1, 'rgba(255,178,64,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, 27, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(x, y - 12); ctx.lineTo(x + 7.5, y); ctx.lineTo(x, y + 12); ctx.lineTo(x - 7.5, y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.moveTo(x, y - 12); ctx.lineTo(x + 7.5, y); ctx.lineTo(x, y); ctx.lineTo(x - 7.5, y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.moveTo(x, y - 6); ctx.lineTo(x + 3.4, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 3.4, y);
  ctx.closePath(); ctx.fill();
  for (let i = 0; i < 2; i++) { // slow twinkles, hashed so frozen scenes hold still
    const tw = hash(sh.phase * 91 + i * 37 + Math.floor(S.time * 1.5));
    if (tw > 0.55) {
      const sx = x + (hash(i * 13 + sh.phase) - 0.5) * 26, sy = y - 8 + (hash(i * 29 + sh.phase) - 0.5) * 16;
      ctx.fillStyle = `rgba(255,240,196,${(tw - 0.4).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(sx, sy, 1.6, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Flat ground dressing: Moss's herb beds and the pavilion's stone floor.
function drawGroundProps(ctx, S, cam) {
  for (const g of S.world.mossHome.garden) {
    const x = g.x - cam.x, y = g.y - cam.y;
    if (x < -40 || x > VIEW_W + 40 || y < -40 || y > VIEW_H + 40) continue;
    ctx.fillStyle = `rgba(74,56,36,${0.75 * g.tone})`;
    rr(ctx, x - 15, y - 8, 30, 16, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(46,34,20,0.8)'; ctx.lineWidth = 1.4;
    rr(ctx, x - 15, y - 8, 30, 16, 5); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const sx = x - 10 + i * 6.6, sy = y + (i % 2 ? 2.5 : -2.5);
      ctx.strokeStyle = '#4d8a3d'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(sx, sy + 3); ctx.lineTo(sx, sy - 3); ctx.stroke();
      ctx.fillStyle = i % 2 ? '#c86a9a' : '#7dd87d';
      ctx.beginPath(); ctx.arc(sx, sy - 4, 1.7, 0, Math.PI * 2); ctx.fill();
    }
  }
  const pv = S.world.pavilion;
  const x = pv.x - cam.x, y = pv.y - cam.y;
  if (x > -170 && x < VIEW_W + 170 && y > -140 && y < VIEW_H + 140) {
    ctx.fillStyle = 'rgba(122,127,133,0.5)';
    ctx.beginPath(); ctx.ellipse(x, y + 8, 104, 62, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(141,146,153,0.55)';
    ctx.beginPath(); ctx.ellipse(x, y + 6, 88, 50, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(52,54,60,0.4)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) { // the cracks of a court no one sweeps
      const a = hash(i * 17 + 3) * Math.PI * 2, r0 = 14 + hash(i * 29) * 22;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r0, y + 6 + Math.sin(a) * r0 * 0.55);
      ctx.lineTo(x + Math.cos(a + 0.5) * (r0 + 26), y + 6 + Math.sin(a + 0.5) * (r0 + 26) * 0.55);
      ctx.stroke();
    }
  }
  // the shrine's swept gravel, pale under the frost, and the camp's trodden sand
  {
    const sh = S.world.shrine;
    const x = sh.x - cam.x, y = sh.y - cam.y;
    if (x > -140 && x < VIEW_W + 140 && y > -120 && y < VIEW_H + 120) {
      ctx.fillStyle = 'rgba(226,232,238,0.5)';
      ctx.beginPath(); ctx.ellipse(x, y + 6, 74, 44, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(200,210,220,0.35)';
      ctx.beginPath(); ctx.ellipse(x - 8, y + 2, 52, 30, 0, 0, Math.PI * 2); ctx.fill();
    }
    const cp = S.world.sallyCamp;
    const cx2 = cp.x - cam.x, cy2 = cp.y - cam.y;
    if (cx2 > -140 && cx2 < VIEW_W + 140 && cy2 > -120 && cy2 < VIEW_H + 120) {
      ctx.fillStyle = 'rgba(190,158,102,0.4)';
      ctx.beginPath(); ctx.ellipse(cx2, cy2 + 8, 82, 46, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(170,140,88,0.3)';
      ctx.beginPath(); ctx.ellipse(cx2 + 6, cy2 + 4, 56, 30, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // the new clearings wear their own ground: pale gravel inside the altar's
  // ring, trodden earth at the ranger's camp, fen-dark loam at the night
  // stall, and the tower's fallen stones ground to a grey apron
  {
    const patch = (wx, wy, rx, ry, col, col2) => {
      const x = wx - cam.x, y = wy - cam.y;
      if (x < -160 || x > VIEW_W + 160 || y < -140 || y > VIEW_H + 140) return;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(x, y + 6, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      if (col2) {
        ctx.fillStyle = col2;
        ctx.beginPath(); ctx.ellipse(x - 6, y + 3, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2); ctx.fill();
      }
    };
    const al = S.world.moonAltar;
    patch(al.x, al.y, 62, 38, 'rgba(196,198,216,0.42)', 'rgba(214,216,230,0.3)');
    const rc = S.world.rangerCamp;
    patch(rc.x, rc.y, 66, 38, 'rgba(112,96,58,0.35)', 'rgba(96,82,48,0.25)');
    const ks = S.world.kaelithStall;
    patch(ks.x, ks.y, 64, 38, 'rgba(44,52,38,0.45)', 'rgba(56,62,44,0.3)');
    const tw = S.world.ruinedTower;
    patch(tw.x, tw.y, 76, 42, 'rgba(120,124,130,0.4)', 'rgba(104,108,114,0.3)');
    const fg = S.world.fairyGlade; // the glade's ground glows faintly green-gold, even by day
    patch(fg.x, fg.y, 58, 34, 'rgba(126,166,84,0.35)', 'rgba(168,196,104,0.25)');
    const er = S.world.emberRoost; // ash and old cinder, trodden flat by one careful dragon
    patch(er.x, er.y, 66, 38, 'rgba(96,74,58,0.4)', 'rgba(80,60,46,0.3)');
  }
  // the fen's mushrooms, unlit by day — their glow waits for the dark pass.
  // A gathered cluster wears its caps paler and lower until they regrow.
  for (const mu of S.world.mushrooms) {
    const x = mu.x - cam.x, y = mu.y - cam.y;
    if (x < -30 || x > VIEW_W + 30 || y < -30 || y > VIEW_H + 30) continue;
    const picked = mu.harvested > 0;
    for (let i = 0; i < mu.n; i++) {
      const mx = x + (hash(mu.phase * 31 + i * 7) - 0.5) * 16;
      const my = y + (hash(mu.phase * 47 + i * 11) - 0.5) * 9;
      const ms = mu.s * (0.75 + hash(i * 3 + mu.phase) * 0.5) * (picked ? 0.55 : 1);
      ctx.strokeStyle = '#cfd4c2'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, my - 4 * ms); ctx.stroke();
      ctx.fillStyle = picked ? '#5d6a60' : '#4e7a68';
      ctx.beginPath(); ctx.arc(mx, my - 4 * ms, 3.4 * ms, Math.PI, Math.PI * 2); ctx.fill();
    }
  }
}

// A dune pine that gave up: grey limbs against the sand, still pointing.
function drawDeadTree(ctx, S, d, cam) {
  const x = d.x - cam.x, y = d.y - cam.y;
  shadow(ctx, x, y + 2, 13, 4);
  ctx.strokeStyle = '#8a7a68'; ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x + d.lean * 22, y - d.h); ctx.stroke();
  ctx.lineWidth = 3;
  const tx = x + d.lean * 22, ty = y - d.h;
  ctx.beginPath(); ctx.moveTo(tx, ty + 6); ctx.lineTo(tx - 13, ty - 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(tx, ty + 10); ctx.lineTo(tx + 12, ty - 3); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(tx - 13, ty - 7); ctx.lineTo(tx - 19, ty - 13); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(tx + 12, ty - 3); ctx.lineTo(tx + 19, ty - 8); ctx.stroke();
}

// Ember succulents: fat teal leaves hoarding water, tipped with caught fire.
function drawSucculent(ctx, S, su, cam) {
  const x = su.x - cam.x, y = su.y - cam.y;
  shadow(ctx, x, y + 2, 10 * su.s, 3.4);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + su.phase;
    const lx = x + Math.cos(a) * 6.4 * su.s, ly = y + Math.sin(a) * 3.6 * su.s;
    ctx.fillStyle = i % 2 ? '#3f7d6b' : '#4c8a76';
    ctx.beginPath(); ctx.ellipse(lx, ly - 2, 5.4 * su.s, 3 * su.s, a, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e88a3d';
    ctx.beginPath(); ctx.arc(lx + Math.cos(a) * 4 * su.s, ly - 3.4 * su.s, 1.3 * su.s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#5d9c86';
  ctx.beginPath(); ctx.arc(x, y - 3, 3.6 * su.s, 0, Math.PI * 2); ctx.fill();
}

// What the dunes keep of the last large thing that crossed them.
function drawBones(ctx, S, bo, cam) {
  const x = bo.x - cam.x, y = bo.y - cam.y;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(bo.rot); ctx.scale(bo.s, bo.s);
  ctx.strokeStyle = '#ddd5c2'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) { // ribs, curving out of the sand
    ctx.beginPath(); ctx.arc(-8 + i * 5.4, 2, 6.4 - Math.abs(i - 1.5), Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(-13, 3); ctx.lineTo(12, 3); ctx.stroke(); // the spine
  ctx.fillStyle = '#e6dfcd'; // the skull, half-buried and patient
  ctx.beginPath(); ctx.ellipse(17, 1, 5.6, 4.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(90,80,60,0.8)';
  ctx.beginPath(); ctx.arc(18.6, 0.4, 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Moss's hut: stout walls, a thatch roof, and a window that glows at night
// when its keeper has come home to roost.
function drawHut(ctx, S, cam) {
  const h = S.world.mossHome.hut;
  const x = h.x - cam.x, y = h.y - cam.y;
  shadow(ctx, x, y + 24, 40, 8);
  ctx.fillStyle = '#7a5c3e';
  ctx.fillRect(x - 32, y - 12, 64, 36);
  ctx.fillStyle = '#8a6a48';
  ctx.fillRect(x - 32, y - 12, 64, 6);
  ctx.fillStyle = '#a8894f'; // thatch
  ctx.beginPath();
  ctx.moveTo(x - 40, y - 10); ctx.lineTo(x, y - 38); ctx.lineTo(x + 40, y - 10);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,34,0.65)'; ctx.lineWidth = 1.6;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(x + i * 9 - 4, y - 12); ctx.lineTo(x + i * 4.5, y - 33); ctx.stroke();
  }
  ctx.fillStyle = '#3a2a18'; // the door
  ctx.fillRect(x - 7, y + 2, 14, 22);
  ctx.fillStyle = '#d8b25c';
  ctx.beginPath(); ctx.arc(x + 4, y + 13, 1.4, 0, Math.PI * 2); ctx.fill();
  const night = isNightTod(S.tod);
  ctx.fillStyle = night ? '#ffca7a' : '#4c5a66'; // the window
  ctx.fillRect(x + 16, y - 4, 10, 10);
  ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 1.4;
  ctx.strokeRect(x + 16, y - 4, 10, 10);
  if (night) {
    const glow = ctx.createRadialGradient(x + 21, y + 1, 1, x + 21, y + 1, 20);
    glow.addColorStop(0, 'rgba(255,190,100,0.30)');
    glow.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x + 21, y + 1, 20, 0, Math.PI * 2); ctx.fill();
  }
}

// ---- the chibi grammar (part 4) ---------------------------------------------
// The Hollow's people, redrawn in the manner of the little knight-tales:
// figures near two heads tall, the head a great round lamp of a thing,
// eyes wide with the highlight left in, silhouettes bold and outlined,
// shade laid in one flat cel pass. Every character painter below speaks
// this grammar; these are its shared letters. Cost is a handful of arcs
// per figure — the same order as the painters always spent.
const OUTLINE = 'rgba(26,20,30,0.85)';
function headBall(ctx, x, y, r, skin) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = skin; ctx.fill();
  ctx.save(); // the cel shade: one flat crescent, low on the far side
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = 'rgba(120,70,40,0.13)';
  ctx.beginPath(); ctx.arc(x + r * 0.45, y + r * 0.55, r * 0.92, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.4; ctx.stroke();
}
// The face that sits in the ball: big eyes (white, iris, pupil, two
// highlights), brows, blush, and a small mouth of the requested temper.
// opt: { iris, mouth: 'smile'|'flat'|'o'|'frown'|'smug', noBlush, glow }
// — glow trades the whites for a creature's lit eyes.
function chibiFace(ctx, x, y, r, dir = 1, opt = {}) {
  const eo = dir * r * 0.12;
  const ey = y + r * 0.08, ex = r * 0.38;
  for (const sgn of [-1, 1]) {
    const exx = x + eo + sgn * ex;
    if (opt.glow) {
      ctx.fillStyle = opt.glow;
      ctx.beginPath(); ctx.ellipse(exx, ey, r * 0.13, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(exx - r * 0.03, ey - r * 0.08, r * 0.045, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    ctx.fillStyle = '#fffdf6';
    ctx.beginPath(); ctx.ellipse(exx, ey, r * 0.2, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = opt.iris || '#3a2c22';
    ctx.beginPath(); ctx.ellipse(exx, ey + r * 0.04, r * 0.125, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#17121c';
    ctx.beginPath(); ctx.ellipse(exx, ey + r * 0.06, r * 0.06, r * 0.105, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(exx - r * 0.045, ey - r * 0.07, r * 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(exx + r * 0.05, ey + r * 0.13, r * 0.028, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(40,28,24,0.7)'; ctx.lineWidth = 1.15; ctx.lineCap = 'round';
  for (const sgn of [-1, 1]) { // brows, gently arched
    ctx.beginPath();
    ctx.moveTo(x + eo + sgn * ex - r * 0.15, ey - r * 0.46);
    ctx.quadraticCurveTo(x + eo + sgn * ex, ey - r * 0.55, x + eo + sgn * ex + r * 0.15, ey - r * 0.45);
    ctx.stroke();
  }
  if (!opt.noBlush) {
    ctx.fillStyle = 'rgba(240,120,110,0.32)';
    for (const sgn of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(x + eo + sgn * r * 0.62, y + r * 0.38, r * 0.16, r * 0.09, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(122,52,44,0.85)'; ctx.lineWidth = 1.1;
  const my = y + r * 0.54;
  if (opt.mouth === 'o') { ctx.beginPath(); ctx.arc(x + eo, my, r * 0.07, 0, Math.PI * 2); ctx.stroke(); }
  else if (opt.mouth === 'flat') { ctx.beginPath(); ctx.moveTo(x + eo - r * 0.1, my); ctx.lineTo(x + eo + r * 0.1, my); ctx.stroke(); }
  else if (opt.mouth === 'frown') { ctx.beginPath(); ctx.arc(x + eo, my + r * 0.18, r * 0.12, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
  else if (opt.mouth === 'smug') { ctx.beginPath(); ctx.arc(x + eo + r * 0.08, my - r * 0.04, r * 0.12, Math.PI * 0.15, Math.PI * 0.75); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(x + eo, my - r * 0.05, r * 0.13, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke(); }
}
// A small rounded body in the same grammar: shoulders, a bellied hem, one
// outline. Returns nothing; costumes are layered over it by each painter.
function chibiBody(ctx, x, yTop, w, h, col) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.3, yTop);
  ctx.quadraticCurveTo(x - w * 0.55, yTop + h * 0.35, x - w / 2, yTop + h);
  ctx.quadraticCurveTo(x, yTop + h + 2, x + w / 2, yTop + h);
  ctx.quadraticCurveTo(x + w * 0.55, yTop + h * 0.35, x + w * 0.3, yTop);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.3; ctx.stroke();
}

// Moss the herbalist: green cloak, a hat wide enough to garden in, and a
// basket that is never quite empty.
function drawMossVector(ctx, S, cam) {
  const m = S.npc.moss;
  const x = m.x - cam.x, y = m.y - cam.y;
  const bob = m.moving ? Math.abs(Math.sin(m.walk * 2.4)) * 1.6 : Math.sin(S.time * 1.8) * 0.7;
  shadow(ctx, x, y + 10, 12, 4.6);
  const step = m.moving ? Math.sin(m.walk * 2.4) * 3.4 : 0;
  ctx.fillStyle = '#2c2420';
  ctx.fillRect(x - 5.5, y + 2 + Math.max(0, step), 4.6, 8);
  ctx.fillRect(x + 1.5, y + 2 + Math.max(0, -step), 4.6, 8);
  ctx.fillStyle = '#3f7a35'; // cloak
  ctx.beginPath();
  ctx.moveTo(x - 10.5, y + 7 - bob * 0.3); ctx.quadraticCurveTo(x - 10, y - 12 - bob, x - 4.5, y - 14.5 - bob);
  ctx.lineTo(x + 4.5, y - 14.5 - bob); ctx.quadraticCurveTo(x + 10, y - 12 - bob, x + 10.5, y + 7 - bob * 0.3);
  ctx.quadraticCurveTo(x, y + 10 - bob * 0.3, x - 10.5, y + 7 - bob * 0.3); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.3; ctx.stroke();
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 1.6; // rope belt
  ctx.beginPath(); ctx.moveTo(x - 7.6, y - 3 - bob); ctx.lineTo(x + 7.6, y - 3 - bob); ctx.stroke();
  headBall(ctx, x, y - 19 - bob, 8.4, '#e8c39a'); // the chibi head, near half of her
  chibiFace(ctx, x, y - 19 - bob, 8.4, m.dir, { iris: '#4a6a2a' });
  ctx.fillStyle = '#5d7a2e'; // the wide hat, widened for the head it shades
  ctx.beginPath(); ctx.ellipse(x, y - 25.5 - bob, 14.5, 3.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#6d8a35';
  ctx.beginPath(); ctx.arc(x, y - 25.8 - bob, 7.4, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e58bb1'; // a flower tucked in the brim
  ctx.beginPath(); ctx.arc(x + 9.5, y - 26.5 - bob, 1.9, 0, Math.PI * 2); ctx.fill();
  // the basket, on the arm away from her walking direction
  const bx = x - m.dir * 12.5, by = y - 5 - bob;
  ctx.fillStyle = '#8a613c';
  ctx.beginPath();
  ctx.moveTo(bx - 5.5, by - 3); ctx.lineTo(bx + 5.5, by - 3); ctx.lineTo(bx + 4, by + 5); ctx.lineTo(bx - 4, by + 5);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#6e4c2c'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(bx, by - 3, 5.5, Math.PI, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#d63b47';
  ctx.beginPath(); ctx.arc(bx - 2.4, by - 3.6, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7dd87d';
  ctx.beginPath(); ctx.arc(bx + 2.2, by - 3.8, 1.7, 0, Math.PI * 2); ctx.fill();
}

// A column of the Ember Court — some still stand at their full height, most
// remember it.
function drawColumn(ctx, S, col, cam) {
  const x = col.x - cam.x, y = col.y - cam.y;
  shadow(ctx, x, y + 3, 12, 4);
  ctx.fillStyle = '#7d838a';
  ctx.fillRect(x - 9, y - 2, 18, 5); // plinth
  ctx.fillStyle = '#8d9299';
  ctx.fillRect(x - 6.5, y - 2 - col.h, 13, col.h);
  ctx.fillStyle = 'rgba(60,63,70,0.35)';
  ctx.fillRect(x + 2.5, y - 2 - col.h, 4, col.h);
  if (col.broken) {
    ctx.fillStyle = '#8d9299';
    ctx.beginPath();
    ctx.moveTo(x - 6.5, y - 2 - col.h); ctx.lineTo(x - 1, y - 6 - col.h); ctx.lineTo(x + 3, y - 3 - col.h); ctx.lineTo(x + 6.5, y - 2 - col.h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7c8288'; // rubble at its feet
    ctx.beginPath(); ctx.arc(x + 11, y + 1, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x - 12, y + 2, 2.3, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = '#7d838a';
    ctx.fillRect(x - 8.5, y - 7 - col.h, 17, 5); // capital
  }
}

// The court's brazier: a stone bowl on iron legs, burning since before
// anyone can remember — a permanent light the Shades give a wide berth.
function drawBrazier(ctx, S, cam) {
  const bz = S.world.pavilion.brazier;
  const x = bz.x - cam.x, y = bz.y - cam.y;
  shadow(ctx, x, y + 8, 15, 4.6);
  ctx.strokeStyle = '#33363c'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 6, y - 2); ctx.lineTo(x - 9, y + 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 6, y - 2); ctx.lineTo(x + 9, y + 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - 2); ctx.lineTo(x, y + 8); ctx.stroke();
  ctx.fillStyle = '#4a4e55';
  ctx.beginPath();
  ctx.moveTo(x - 12, y - 10); ctx.lineTo(x + 12, y - 10); ctx.lineTo(x + 7, y - 1); ctx.lineTo(x - 7, y - 1);
  ctx.closePath(); ctx.fill();
  const fl = 1 + Math.sin(S.time * 11 + bz.x) * 0.13 + Math.sin(S.time * 23) * 0.06;
  ctx.fillStyle = '#e86a17';
  ctx.beginPath();
  ctx.moveTo(x - 7, y - 9); ctx.quadraticCurveTo(x, y - 26 * fl, x + 7, y - 9);
  ctx.quadraticCurveTo(x, y - 5, x - 7, y - 9); ctx.fill();
  ctx.fillStyle = '#f7b731';
  ctx.beginPath();
  ctx.moveTo(x - 3.8, y - 9); ctx.quadraticCurveTo(x, y - 18 * fl, x + 3.8, y - 9);
  ctx.quadraticCurveTo(x, y - 6, x - 3.8, y - 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(x, y - 9, 1.8, 0, Math.PI * 2); ctx.fill();
}

// A Keeper's Tablet: a standing stone with its lesson carved in shorthand —
// three grooves and the keeper's diamond.
function drawTablet(ctx, S, t, cam) {
  const x = t.x - cam.x, y = t.y - cam.y;
  shadow(ctx, x, y + 4, 13, 4.4);
  ctx.fillStyle = '#787e85';
  ctx.beginPath();
  ctx.moveTo(x - 10, y + 4); ctx.lineTo(x - 10, y - 16);
  ctx.quadraticCurveTo(x - 10, y - 27, x, y - 27);
  ctx.quadraticCurveTo(x + 10, y - 27, x + 10, y - 16);
  ctx.lineTo(x + 10, y + 4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.beginPath();
  ctx.moveTo(x - 10, y + 4); ctx.lineTo(x - 10, y - 16);
  ctx.quadraticCurveTo(x - 10, y - 27, x, y - 27);
  ctx.quadraticCurveTo(x + 3, y - 27, x + 3, y + 4);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(34,36,42,0.65)'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(x - 5.5, y - 8 + i * 5); ctx.lineTo(x + 5.5 - (i % 2) * 2, y - 8 + i * 5); ctx.stroke();
  }
  ctx.save();
  ctx.translate(x, y - 20); ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = 'rgba(34,36,42,0.7)'; ctx.lineWidth = 1.3;
  ctx.strokeRect(-2.8, -2.8, 5.6, 5.6);
  ctx.restore();
}

// Seraphine, Duchess of the Ember Court: a tall gown, a fan that never
// rests, and a brooch that has outlived its court.
function drawSeraVector(ctx, S, cam) {
  const seat = S.world.pavilion.seat;
  const x = seat.x - cam.x, y = seat.y - cam.y + Math.sin(S.time * 1.3) * 0.6;
  shadow(ctx, x, y + 12, 17, 5);
  // the gown: narrow at the waist, grand at the hem
  ctx.fillStyle = '#7c2145';
  ctx.beginPath();
  ctx.moveTo(x - 7, y - 26); ctx.quadraticCurveTo(x - 15, y - 4, x - 18, y + 12);
  ctx.quadraticCurveTo(x, y + 15.5, x + 18, y + 12);
  ctx.quadraticCurveTo(x + 15, y - 4, x + 7, y - 26);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#93355c';
  ctx.beginPath();
  ctx.moveTo(x - 4.5, y - 25); ctx.quadraticCurveTo(x - 8, y - 2, x - 10, y + 11);
  ctx.quadraticCurveTo(x, y + 13, x + 10, y + 11);
  ctx.quadraticCurveTo(x + 8, y - 2, x + 4.5, y - 25);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#d8b25c'; ctx.lineWidth = 1.6; // gold at hem and waist
  ctx.beginPath(); ctx.moveTo(x - 16.5, y + 10.5); ctx.quadraticCurveTo(x, y + 14, x + 16.5, y + 10.5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 7, y - 25.5); ctx.lineTo(x + 7, y - 25.5); ctx.stroke();
  headBall(ctx, x, y - 33, 8.8, '#f0d7c8'); // the duchess, in the new grammar: grand head, grander opinion
  ctx.fillStyle = '#2a2030'; // styled hair, swept up with a bun
  ctx.beginPath(); ctx.arc(x, y - 35.5, 9.2, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.beginPath(); ctx.arc(x - 5, y - 41.5, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8b25c';
  ctx.beginPath(); ctx.arc(x - 5, y - 41.5, 1.4, 0, Math.PI * 2); ctx.fill();
  chibiFace(ctx, x, y - 33, 8.8, 1, { iris: '#7c2145', mouth: 'smug', noBlush: true });
  // the brooch that will one day change hands
  ctx.save();
  ctx.translate(x, y - 21); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#bfeaff'; ctx.fillRect(-2.7, -2.7, 5.4, 5.4);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-1.1, -1.1, 2.2, 2.2);
  ctx.restore();
  // the fan, fluttering at court speed
  const fx = x + 14, fy = y - 17, fa = -0.5 + Math.sin(S.time * 2.4) * 0.16;
  ctx.save();
  ctx.translate(fx, fy); ctx.rotate(fa);
  ctx.fillStyle = '#e8d9b0';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 10.5, -Math.PI * 0.86, -Math.PI * 0.14); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#b39b5e'; ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI * (0.78 - i * 0.18);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#e8c39a'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; // her arm
  ctx.beginPath(); ctx.moveTo(x + 6.5, y - 23); ctx.lineTo(fx - 1, fy + 1); ctx.stroke();
}

// Bram, the keeper who failed: a pale shape by the beacon, more memory than
// man, with a lantern that burns as dimly as his hopes.
function drawBramVector(ctx, S, cam) {
  const bp = bramXY(S);
  const x = bp.x - cam.x, y = bp.y - cam.y + Math.sin(S.time * 1.5) * 2.4;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = 'rgba(160,180,205,0.20)';
  ctx.beginPath(); ctx.ellipse(x, y + 13, 12, 3.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#aebfd4'; // the long pale cloak
  ctx.beginPath();
  ctx.moveTo(x - 10, y + 12); ctx.quadraticCurveTo(x - 10.5, y - 12, x - 5, y - 15.5);
  ctx.lineTo(x + 5, y - 15.5); ctx.quadraticCurveTo(x + 10.5, y - 12, x + 10, y + 12);
  ctx.quadraticCurveTo(x, y + 15, x - 10, y + 12); ctx.fill();
  // the cloak's hem never quite settles: three wisps of the man, trailing
  ctx.strokeStyle = '#aebfd4'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  for (const ox of [-6, 0, 6]) {
    const wob = Math.sin(S.time * 2.2 + ox * 1.3) * 1.6;
    ctx.beginPath();
    ctx.moveTo(x + ox, y + 12.6);
    ctx.quadraticCurveTo(x + ox + wob, y + 17, x + ox + wob * 1.7, y + 20 + Math.sin(S.time * 3 + ox * 2) * 1.4);
    ctx.stroke();
  }
  ctx.fillStyle = '#cdd9e8'; // hood, roomier now around a ghost's great pale head
  ctx.beginPath(); ctx.arc(x, y - 19, 10.4, 0, Math.PI * 2); ctx.fill();
  headBall(ctx, x, y - 18, 7.8, '#eef3fa');
  chibiFace(ctx, x, y - 18, 7.8, 1, { glow: 'rgba(120,150,190,0.95)', mouth: 'flat', noBlush: true }); // a ghost's eyes: lit, and tired
  ctx.restore();
  // his lantern, held low — its glow is drawn by the darkness pass
  const lx = x + 12, ly = y - 2 + Math.sin(S.time * 1.7) * 1.1;
  ctx.strokeStyle = 'rgba(120,134,156,0.85)'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(x + 6, y - 9); ctx.lineTo(lx, ly - 4); ctx.stroke();
  ctx.fillStyle = 'rgba(90,102,122,0.9)';
  ctx.fillRect(lx - 3.4, ly - 4, 6.8, 9.4);
  ctx.fillStyle = 'rgba(207,227,255,0.9)';
  ctx.fillRect(lx - 1.9, ly - 1.8, 3.8, 5);
}

// ---------------- Yuki's frost shrine ----------------
// A miniature gate of two posts and a lintel, vermillion under the snow:
// the Hollow's smallest temple, and its most stubborn.
function drawShrineGate(ctx, S, cam) {
  const g = S.world.shrine.gate;
  const x = g.x - cam.x, y = g.y - cam.y;
  shadow(ctx, x - 17, y + 26, 7, 2.6);
  shadow(ctx, x + 17, y + 26, 7, 2.6);
  ctx.fillStyle = '#a33327'; // the posts
  ctx.fillRect(x - 20, y - 8, 6, 34);
  ctx.fillRect(x + 14, y - 8, 6, 34);
  ctx.fillStyle = '#8c2a20';
  ctx.fillRect(x - 20, y + 18, 6, 4);
  ctx.fillRect(x + 14, y + 18, 6, 4);
  // the lower lintel, then the great top one, bowed like a held breath
  ctx.fillStyle = '#b03a2c';
  ctx.fillRect(x - 24, y - 10, 48, 4.6);
  ctx.beginPath();
  ctx.moveTo(x - 30, y - 17); ctx.quadraticCurveTo(x, y - 23.5, x + 30, y - 17);
  ctx.lineTo(x + 30, y - 12.6); ctx.quadraticCurveTo(x, y - 18.6, x - 30, y - 12.6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7c241b'; // the centre plaque
  ctx.fillRect(x - 2.6, y - 16.4, 5.2, 7.4);
  // Frostmere signs its name on every roof: snow along both lintels
  ctx.fillStyle = 'rgba(242,247,250,0.92)';
  ctx.beginPath();
  ctx.moveTo(x - 29, y - 17.2); ctx.quadraticCurveTo(x, y - 23.6, x + 29, y - 17.2);
  ctx.lineTo(x + 29, y - 15.2); ctx.quadraticCurveTo(x, y - 21.2, x - 29, y - 15.2);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(x - 23, y - 11.4, 46, 1.8);
}

// The shrine's stone lantern: grey stone, one warm window, lit at all hours
// — it is why Yuki can keep the shrine through the night.
function drawStoneLantern(ctx, S, cam) {
  const l = S.world.shrine.lantern;
  const x = l.x - cam.x, y = l.y - cam.y;
  shadow(ctx, x, y + 5, 9, 3);
  ctx.fillStyle = '#7d838a';
  ctx.fillRect(x - 6, y + 2, 12, 3.4); // base
  ctx.fillRect(x - 2.2, y - 8, 4.4, 10); // pillar
  ctx.fillRect(x - 5.4, y - 11, 10.8, 3); // shelf
  ctx.fillStyle = '#8d9299'; // the firebox
  ctx.fillRect(x - 5, y - 19, 10, 8);
  const fl = 0.8 + Math.sin(S.time * 7 + l.x) * 0.2;
  ctx.fillStyle = `rgba(255,214,130,${(0.75 + fl * 0.25).toFixed(3)})`;
  ctx.fillRect(x - 2.8, y - 16.8, 5.6, 4.6);
  ctx.fillStyle = '#787e85'; // the cap and its jewel
  ctx.beginPath();
  ctx.moveTo(x - 7.4, y - 19); ctx.lineTo(x, y - 25); ctx.lineTo(x + 7.4, y - 19);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(242,247,250,0.9)';
  ctx.beginPath(); ctx.arc(x, y - 25.6, 1.9, 0, Math.PI * 2); ctx.fill();
}

// The offering box: slatted wood on short legs, older than the shrine's roof.
function drawOfferingBox(ctx, S, cam) {
  const b = S.world.shrine.box;
  const x = b.x - cam.x, y = b.y - cam.y;
  shadow(ctx, x, y + 6, 13, 3.6);
  ctx.fillStyle = '#5d4630';
  ctx.fillRect(x - 8, y + 1, 3.4, 5);
  ctx.fillRect(x + 4.6, y + 1, 3.4, 5);
  ctx.fillStyle = '#8a6a48';
  ctx.fillRect(x - 11, y - 9, 22, 11);
  ctx.fillStyle = '#75572f';
  ctx.fillRect(x - 11, y - 11.4, 22, 2.8); // the rim
  ctx.strokeStyle = 'rgba(52,38,22,0.7)'; ctx.lineWidth = 1.3;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath(); ctx.moveTo(x + i * 6.4, y - 8); ctx.lineTo(x + i * 6.4, y + 1); ctx.stroke();
  }
  ctx.fillStyle = '#e8f0ff'; // a moonpetal rests in offering, whatever the hour
  ctx.beginPath(); ctx.ellipse(x + 4, y - 12.6, 3.2, 2, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(x + 4, y - 12.8, 1.1, 0, Math.PI * 2); ctx.fill();
}

// Yuki, the Frost Shrine Maiden: white and crimson, long dark hair under a
// crimson ribbon, and a small bell that the frost itself seems to answer.
function drawYukiVector(ctx, S, cam) {
  const yp = yukiXY(S);
  const x = yp.x - cam.x, y = yp.y - cam.y;
  const bob = Math.sin(S.time * 1.6 + 1) * 0.6;
  shadow(ctx, x, y + 11, 12, 4.2);
  // long hair, behind everything: a dark fall to her waist and below
  ctx.fillStyle = '#23202b';
  ctx.beginPath();
  ctx.moveTo(x - 6.4, y - 22 - bob); ctx.quadraticCurveTo(x - 8.4, y - 4, x - 6.8, y + 8);
  ctx.lineTo(x + 6.8, y + 8); ctx.quadraticCurveTo(x + 8.4, y - 4, x + 6.4, y - 22 - bob);
  ctx.closePath(); ctx.fill();
  // the crimson hakama: a wide skirt of folded pleats
  ctx.fillStyle = '#a52a30';
  ctx.beginPath();
  ctx.moveTo(x - 5.4, y - 6 - bob); ctx.lineTo(x + 5.4, y - 6 - bob);
  ctx.lineTo(x + 10.4, y + 11); ctx.lineTo(x - 10.4, y + 11);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,16,20,0.55)'; ctx.lineWidth = 1.3;
  for (const ox of [-5, 0, 5]) {
    ctx.beginPath(); ctx.moveTo(x + ox * 0.6, y - 5 - bob); ctx.lineTo(x + ox, y + 10); ctx.stroke();
  }
  // the white top, sleeves falling past her hands
  ctx.fillStyle = '#f2f0ea';
  ctx.beginPath();
  ctx.moveTo(x - 5.4, y - 16 - bob); ctx.lineTo(x + 5.4, y - 16 - bob);
  ctx.lineTo(x + 5, y - 5 - bob); ctx.lineTo(x - 5, y - 5 - bob);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#efece4';
  ctx.beginPath(); ctx.moveTo(x - 5, y - 15 - bob); ctx.lineTo(x - 9.6, y - 4 - bob); ctx.lineTo(x - 5.4, y - 3 - bob); ctx.lineTo(x - 3.4, y - 13 - bob); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 5, y - 15 - bob); ctx.lineTo(x + 9.6, y - 4 - bob); ctx.lineTo(x + 5.4, y - 3 - bob); ctx.lineTo(x + 3.4, y - 13 - bob); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#c8402f'; ctx.lineWidth = 1.6; // the crossed collar cords
  ctx.beginPath(); ctx.moveTo(x - 3.4, y - 15.6 - bob); ctx.lineTo(x, y - 11 - bob); ctx.lineTo(x + 3.4, y - 15.6 - bob); ctx.stroke();
  // face, and the hair's front fall — the chibi head, serene as ever
  headBall(ctx, x, y - 21 - bob, 8.6, '#f4ddc4');
  ctx.fillStyle = '#23202b';
  ctx.beginPath(); ctx.arc(x, y - 22.8 - bob, 9, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  ctx.fillRect(x - 8.8, y - 22.8 - bob, 3, 10);
  ctx.fillRect(x + 5.8, y - 22.8 - bob, 3, 10);
  chibiFace(ctx, x, y - 21 - bob, 8.6, 1, { iris: '#3a4a6a' }); // calm eyes, and a mouth at peace
  // the crimson ribbon, tied at the side and very sure of itself
  ctx.fillStyle = '#c22f38';
  ctx.beginPath();
  ctx.moveTo(x + 7.6, y - 27.6 - bob); ctx.lineTo(x + 13.4, y - 30.6 - bob); ctx.lineTo(x + 12, y - 24.6 - bob);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + 7.6, y - 27.6 - bob); ctx.lineTo(x + 12.8, y - 25.2 - bob); ctx.lineTo(x + 8.4, y - 22.4 - bob);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 7.4, y - 27.4 - bob, 1.9, 0, Math.PI * 2); ctx.fill();
  // the little bell, held low in her right hand: a wand of gold rings
  const bx = x + 11.4, by = y - 2 - bob + Math.sin(S.time * 2.2) * 0.5;
  ctx.strokeStyle = '#8a6a48'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + 7.4, y - 6 - bob); ctx.lineTo(bx, by - 3); ctx.stroke();
  ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(bx, by - 6); ctx.lineTo(bx, by + 2); ctx.stroke();
  ctx.fillStyle = '#e3b93c';
  for (const [ox, oy, r] of [[0, -6.4, 1.9], [-2.6, -3.4, 1.6], [2.6, -3.4, 1.6], [0, -0.8, 1.7]]) {
    ctx.beginPath(); ctx.arc(bx + ox, by + oy, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(bx - 0.6, by - 7, 0.7, 0, Math.PI * 2); ctx.fill();
  // now and then the bell catches the frost-light, and answers it
  const btw = hash(Math.floor(S.time * 1.4) + 77);
  if (btw > 0.62) {
    ctx.fillStyle = `rgba(230,242,255,${(btw - 0.3).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(bx + 3.6, by - 8.6, 1.4, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------------- Sally's scavenger camp ----------------
// A patched tent: two slopes of salvaged canvas, mended in public.
function drawTent(ctx, S, cam) {
  const t = S.world.sallyCamp.tent;
  const x = t.x - cam.x, y = t.y - cam.y;
  shadow(ctx, x, y + 20, 34, 7);
  ctx.fillStyle = '#b3925e'; // the back slope
  ctx.beginPath();
  ctx.moveTo(x + 6, y - 22); ctx.lineTo(x + 34, y + 18); ctx.lineTo(x + 2, y + 18);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c9a86a'; // the front slope
  ctx.beginPath();
  ctx.moveTo(x - 2, y - 24); ctx.lineTo(x - 32, y + 18); ctx.lineTo(x + 8, y + 18);
  ctx.closePath(); ctx.fill();
  // the patches: whatever Sally had, stitched on with whatever Sally had
  const patches = [[-16, 2, '#a87f4e'], [-4, -12, '#8f9a68'], [14, 6, '#b45f26']];
  for (const [ox, oy, col] of patches) {
    ctx.fillStyle = col;
    ctx.fillRect(x + ox - 5, y + oy - 4, 10, 8);
    ctx.strokeStyle = 'rgba(70,54,30,0.6)'; ctx.lineWidth = 1;
    ctx.setLineDash([2.4, 2]);
    ctx.strokeRect(x + ox - 5, y + oy - 4, 10, 8);
    ctx.setLineDash([]);
  }
  const shut = isNightTod(S.tod); // at night the tent is shut, and so is Sally
  ctx.fillStyle = shut ? '#6e5836' : '#2e2416'; // the door
  ctx.beginPath();
  ctx.moveTo(x - 2, y - 20); ctx.lineTo(x - 11, y + 18); ctx.lineTo(x + 7, y + 18);
  ctx.closePath(); ctx.fill();
  if (shut) {
    ctx.strokeStyle = '#4c3a20'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 8, y + 2); ctx.lineTo(x + 3, y + 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 3, y + 2); ctx.lineTo(x - 8, y + 12); ctx.stroke();
  }
  ctx.strokeStyle = '#7a6238'; ctx.lineWidth = 2; ctx.lineCap = 'round'; // guy ropes and pegs
  ctx.beginPath(); ctx.moveTo(x - 28, y + 12); ctx.lineTo(x - 38, y + 20); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 30, y + 12); ctx.lineTo(x + 40, y + 20); ctx.stroke();
  ctx.fillStyle = '#5d4a2c';
  ctx.fillRect(x - 39.4, y + 18, 2.8, 5);
  ctx.fillRect(x + 38.6, y + 18, 2.8, 5);
}

function drawCrate(ctx, S, cr, cam) {
  const x = cr.x - cam.x, y = cr.y - cam.y;
  const w = 17 * cr.s, h = 14 * cr.s;
  shadow(ctx, x, y + h / 2 + 2, w / 2 + 2, 3);
  ctx.fillStyle = '#9a7748';
  ctx.fillRect(x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = '#ab8754';
  ctx.fillRect(x - w / 2, y - h / 2, w, 3.4 * cr.s);
  ctx.strokeStyle = 'rgba(74,56,30,0.8)'; ctx.lineWidth = 1.6;
  ctx.strokeRect(x - w / 2, y - h / 2, w, h);
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h / 2); ctx.lineTo(x + w / 2, y + h / 2);
  ctx.moveTo(x + w / 2, y - h / 2); ctx.lineTo(x - w / 2, y + h / 2);
  ctx.stroke();
}

// Sally's lantern on its pole: iron, glass, and an opinion about the dark.
function drawCampLantern(ctx, S, cam) {
  const l = S.world.sallyCamp.lantern;
  const x = l.x - cam.x, y = l.y - cam.y; // l is the flame's own point
  shadow(ctx, x - 4, y + 24, 8, 2.8);
  ctx.strokeStyle = '#4c4438'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 5, y + 24); ctx.lineTo(x - 5, y - 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 5, y - 8); ctx.quadraticCurveTo(x - 4, y - 13, x, y - 12.4); ctx.stroke();
  ctx.strokeStyle = '#33302a'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(x, y - 12.4); ctx.lineTo(x, y - 8.6); ctx.stroke();
  ctx.fillStyle = '#3a3f45';
  ctx.fillRect(x - 4.2, y - 8.6, 8.4, 11);
  const fl = 0.8 + Math.sin(S.time * 9 + l.x * 2) * 0.2;
  ctx.fillStyle = `rgba(255,206,110,${(0.8 + fl * 0.2).toFixed(3)})`;
  ctx.fillRect(x - 2.5, y - 6, 5, 6.4);
  ctx.fillStyle = '#fff3c4';
  ctx.fillRect(x - 1.1, y - 4.4, 2.2, 3.4);
}

// The wagon wheel: half-buried, still round, in no hurry whatsoever.
function drawWheel(ctx, S, cam) {
  const w = S.world.sallyCamp.wheel;
  const x = w.x - cam.x, y = w.y - cam.y;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(w.rot);
  ctx.strokeStyle = '#6e5133'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#83643f'; ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12); ctx.stroke();
  }
  ctx.fillStyle = '#5d4028';
  ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(196,164,104,0.85)'; // the sand that is winning
  ctx.beginPath(); ctx.ellipse(x, y + 8, 17, 6.4, 0, 0, Math.PI * 2); ctx.fill();
}

// Sally, the Dune Scavenger: sun scarf, goggles, satchel, and a grin that
// has closed a thousand sales. Demi-human, fox-eared, and proud of the tail.
function drawSallyVector(ctx, S, cam) {
  const sp = sallyXY(S);
  const x = sp.x - cam.x, y = sp.y - cam.y;
  const bob = Math.sin(S.time * 2.1 + 2) * 0.7;
  shadow(ctx, x, y + 11, 12, 4.2);
  // the tail: a fox's banner, out the back of the trousers, arguing with
  // the same wind as everything else Sally owns — orange, white at the end
  const sway = Math.sin(S.time * 2.6 + 1) * 2.2;
  ctx.strokeStyle = '#d97c2e'; ctx.lineWidth = 5.2; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 4, y + 4);
  ctx.quadraticCurveTo(x - 14, y + 6, x - 16.5 + sway, y - 3 - bob * 0.4);
  ctx.stroke();
  ctx.strokeStyle = '#f2ede2'; ctx.lineWidth = 4.4;
  ctx.beginPath();
  ctx.moveTo(x - 15.4 + sway * 0.8, y - 0.6 - bob * 0.35);
  ctx.quadraticCurveTo(x - 16.2 + sway, y - 2.4 - bob * 0.4, x - 16.5 + sway, y - 3.4 - bob * 0.4);
  ctx.stroke();
  ctx.fillStyle = '#5d4a30'; // trousers and boots
  ctx.fillRect(x - 5.6, y + 2, 4.8, 9);
  ctx.fillRect(x + 1, y + 2, 4.8, 9);
  ctx.fillStyle = '#3a2c1c';
  ctx.fillRect(x - 6.4, y + 9.4, 6, 2.6);
  ctx.fillRect(x + 0.6, y + 9.4, 6, 2.6);
  // shirt and vest
  ctx.fillStyle = '#e3d3ae';
  ctx.beginPath();
  ctx.moveTo(x - 8, y - 12 - bob); ctx.lineTo(x + 8, y - 12 - bob);
  ctx.lineTo(x + 6.6, y + 4); ctx.lineTo(x - 6.6, y + 4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4c6e5a';
  ctx.beginPath();
  ctx.moveTo(x - 8, y - 12 - bob); ctx.lineTo(x - 2.4, y - 12 - bob); ctx.lineTo(x - 3, y + 4); ctx.lineTo(x - 6.6, y + 4);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + 8, y - 12 - bob); ctx.lineTo(x + 2.4, y - 12 - bob); ctx.lineTo(x + 3, y + 4); ctx.lineTo(x + 6.6, y + 4);
  ctx.closePath(); ctx.fill();
  // arms: one akimbo, one mid-pitch
  ctx.strokeStyle = '#d9c096'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 7.4, y - 10 - bob); ctx.lineTo(x - 12.4, y - 3 - bob); ctx.lineTo(x - 8.4, y + 3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 7.4, y - 10 - bob); ctx.lineTo(x + 13, y - 6 - bob); ctx.stroke();
  // the satchel, slung across, heavy with other people's history
  ctx.strokeStyle = '#6e5133'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(x - 6, y - 11 - bob); ctx.lineTo(x + 7, y + 1); ctx.stroke();
  ctx.fillStyle = '#8a613c';
  ctx.fillRect(x + 4.6, y - 0.6, 10.4, 8.6);
  ctx.fillStyle = '#75522f';
  ctx.fillRect(x + 4.6, y - 0.6, 10.4, 3);
  ctx.fillStyle = '#d8b25c';
  ctx.beginPath(); ctx.arc(x + 9.8, y + 0.8, 1.2, 0, Math.PI * 2); ctx.fill();
  // face, grin first — a great round chibi head under the scarf
  headBall(ctx, x, y - 19 - bob, 8.6, '#d9a066');
  chibiFace(ctx, x, y - 19 - bob, 8.6, 1, { iris: '#5a3a1a' });
  ctx.fillStyle = '#ffffff'; // one tooth, proudly
  ctx.fillRect(x - 0.6, y - 14.6 - bob, 1.5, 1.6);
  // the ears: fox triangles poking clean through the scarf, dark at the tips
  ctx.fillStyle = '#d97c2e';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 3, y - 25.6 - bob);
    ctx.lineTo(x + sgn * 6.8, y - 33.6 - bob);
    ctx.lineTo(x + sgn * 9.6, y - 24.6 - bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.fillStyle = '#5d3a1e';
    ctx.beginPath();
    ctx.moveTo(x + sgn * 5.6, y - 29.8 - bob);
    ctx.lineTo(x + sgn * 6.8, y - 33.6 - bob);
    ctx.lineTo(x + sgn * 7.8, y - 28.4 - bob);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; // the pale inner ear
    ctx.beginPath();
    ctx.moveTo(x + sgn * 5.2, y - 26.4 - bob);
    ctx.lineTo(x + sgn * 6.7, y - 30.8 - bob);
    ctx.lineTo(x + sgn * 8.2, y - 25.8 - bob);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d97c2e';
  }
  // the sun scarf: orange, wrapped, with a tail that argues with the wind
  ctx.fillStyle = '#e07b2a';
  ctx.beginPath(); ctx.arc(x, y - 22.4 - bob, 9.2, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.fillRect(x - 9.2, y - 23.6 - bob, 18.4, 2.8);
  const tail = Math.sin(S.time * 3.1) * 1.6;
  ctx.beginPath();
  ctx.moveTo(x - 7.6, y - 22 - bob); ctx.quadraticCurveTo(x - 13, y - 18 - bob, x - 11.6 + tail, y - 12 - bob);
  ctx.lineTo(x - 7.8, y - 13.4 - bob); ctx.quadraticCurveTo(x - 8.8, y - 17 - bob, x - 6.2, y - 21 - bob);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 7.2, y - 23.8 - bob, 2.1, 0, Math.PI * 2); ctx.fill(); // the knot
  // goggles, pushed up on her forehead and ready for business
  ctx.strokeStyle = '#4c3a20'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - 8.6, y - 26.8 - bob); ctx.lineTo(x + 8.6, y - 26.8 - bob); ctx.stroke();
  for (const gx of [-4.2, 4.2]) {
    ctx.fillStyle = '#5d4a2c';
    ctx.beginPath(); ctx.arc(x + gx, y - 26.8 - bob, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9fc6d8';
    ctx.beginPath(); ctx.arc(x + gx, y - 26.8 - bob, 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(x + gx - 0.7, y - 27.5 - bob, 0.8, 0, Math.PI * 2); ctx.fill();
  }
}


// ---------------- the other peoples' places --------------------------------
// Lunara's moon altar: a ring of pale stones around a crescent-crowned
// pillar. By day it is only old stone; the light pass gives it back its
// moon after dark.
function drawMoonAltar(ctx, S, cam) {
  const al = S.world.moonAltar;
  for (const st of al.stones) {
    const x = st.x - cam.x, y = st.y - cam.y;
    shadow(ctx, x, y + 3, 8 * st.s, 3);
    ctx.save();
    ctx.translate(x, y); ctx.rotate(st.rot);
    ctx.fillStyle = '#c6c9d4';
    ctx.beginPath(); ctx.ellipse(0, -3, 7.4 * st.s, 5.6 * st.s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-1.6, -5, 3.6 * st.s, 2.2 * st.s, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const p = al.pillar;
  const x = p.x - cam.x, y = p.y - cam.y;
  shadow(ctx, x, y + 5, 13, 4.4);
  ctx.fillStyle = '#a9adb9'; // the plinth and the tapered pillar
  ctx.fillRect(x - 11, y + 1, 22, 5);
  ctx.beginPath();
  ctx.moveTo(x - 7.6, y + 2); ctx.lineTo(x - 5.2, y - 30); ctx.lineTo(x + 5.2, y - 30); ctx.lineTo(x + 7.6, y + 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(x - 7.6, y + 2); ctx.lineTo(x - 5.2, y - 30); ctx.lineTo(x - 0.6, y - 30); ctx.lineTo(x - 1.4, y + 2);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(52,54,66,0.5)'; ctx.lineWidth = 1.2; // the carver's grooves
  ctx.beginPath(); ctx.moveTo(x - 6, y - 10); ctx.lineTo(x + 6, y - 10); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 5.6, y - 19); ctx.lineTo(x + 5.6, y - 19); ctx.stroke();
  // the crescent it is crowned with: silver-gold, horns up, patient
  const cy = y - 40 + Math.sin(S.time * 1.2) * 0.7;
  ctx.fillStyle = '#e6d9a0';
  ctx.beginPath();
  ctx.arc(x, cy, 8.4, 0, Math.PI * 2);
  ctx.arc(x + 3.4, cy - 2.2, 6.8, 0, Math.PI * 2);
  ctx.fill('evenodd');
  ctx.fillStyle = '#fdf6d8';
  ctx.beginPath(); ctx.arc(x - 4.4, cy + 3.4, 1.4, 0, Math.PI * 2); ctx.fill();
}

// Sylvaris's lean-to: two poles, a roof of living leaves, a bedroll that
// has slept in worse places than this and says so.
function drawLeanTo(ctx, S, cam) {
  const lt = S.world.rangerCamp.leanTo;
  const x = lt.x - cam.x, y = lt.y - cam.y;
  shadow(ctx, x + 2, y + 15, 26, 5.4);
  ctx.strokeStyle = '#5d4630'; ctx.lineWidth = 3; ctx.lineCap = 'round'; // the poles
  ctx.beginPath(); ctx.moveTo(x - 16, y + 14); ctx.lineTo(x - 8, y - 16); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 18, y + 14); ctx.lineTo(x + 10, y - 16); ctx.stroke();
  ctx.fillStyle = '#4d7038'; // the leaf roof, layered like scales
  ctx.beginPath();
  ctx.moveTo(x - 22, y - 6); ctx.quadraticCurveTo(x, y - 26, x + 24, y - 8);
  ctx.lineTo(x + 18, y + 2); ctx.quadraticCurveTo(x, y - 12, x - 16, y + 3);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d8544';
  for (let i = 0; i < 5; i++) {
    const lx = x - 16 + i * 8.4, ly = y - 13 + Math.abs(i - 2) * 1.8;
    ctx.beginPath(); ctx.ellipse(lx, ly, 5.4, 3, 0.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#7a6248'; // the bedroll
  rr(ctx, x - 10, y + 8, 24, 7, 3.4); ctx.fill();
  ctx.fillStyle = '#8f9a68';
  rr(ctx, x - 10, y + 8, 8, 7, 3.4); ctx.fill();
}

// The target stump: painted rings, and the evidence of practice.
function drawTargetStump(ctx, S, cam) {
  const st = S.world.rangerCamp.stump;
  const x = st.x - cam.x, y = st.y - cam.y;
  shadow(ctx, x, y + 5, 11, 3.6);
  ctx.fillStyle = '#7a5c3e';
  ctx.fillRect(x - 8, y - 8, 16, 13);
  ctx.fillStyle = '#c9a86a'; // the cut face, ringed for aiming
  ctx.beginPath(); ctx.ellipse(x, y - 8.6, 9.4, 4.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#a34d1f'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.ellipse(x, y - 8.6, 6.2, 2.8, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#c22f38';
  ctx.beginPath(); ctx.ellipse(x, y - 8.6, 2.4, 1.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4c3a20'; ctx.lineWidth = 1.7; ctx.lineCap = 'round'; // one arrow, home
  ctx.beginPath(); ctx.moveTo(x + 1.4, y - 9.4); ctx.lineTo(x + 10, y - 15); ctx.stroke();
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath();
  ctx.moveTo(x + 10, y - 15); ctx.lineTo(x + 13.4, y - 16.8); ctx.lineTo(x + 12, y - 12.8);
  ctx.closePath(); ctx.fill();
}

// Her fire ring: cold stones and grey ash. Sylvaris cooks by moonlight
// and philosophy, mostly.
function drawFireRing(ctx, S, cam) {
  const fr = S.world.rangerCamp.fireRing;
  const x = fr.x - cam.x, y = fr.y - cam.y;
  ctx.fillStyle = 'rgba(70,66,60,0.55)';
  ctx.beginPath(); ctx.ellipse(x, y, 11, 6.4, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const sx = x + Math.cos(a) * 12.6, sy = y + Math.sin(a) * 7;
    ctx.fillStyle = i % 2 ? '#8d9299' : '#787e85';
    ctx.beginPath(); ctx.arc(sx, sy, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; // charred logs, crossed
  ctx.beginPath(); ctx.moveTo(x - 6, y + 2); ctx.lineTo(x + 5, y - 3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 5, y - 3.4); ctx.lineTo(x + 6, y + 1.6); ctx.stroke();
}

// Kaelith's lantern stall: dark cloth, a counter of small bright bottles,
// and the violet lamp the fen has learned to steer by.
function drawKaelithStall(ctx, S, cam) {
  const ks = S.world.kaelithStall;
  const x = ks.x - cam.x, y = ks.y - cam.y;
  shadow(ctx, x, y + 12, 30, 6);
  ctx.strokeStyle = '#3c3644'; ctx.lineWidth = 3; ctx.lineCap = 'round'; // the posts
  ctx.beginPath(); ctx.moveTo(x - 22, y + 10); ctx.lineTo(x - 22, y - 20); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 22, y + 10); ctx.lineTo(x + 22, y - 20); ctx.stroke();
  ctx.fillStyle = '#463a5e'; // the canopy, dark violet and faintly embroidered
  ctx.beginPath();
  ctx.moveTo(x - 28, y - 18); ctx.quadraticCurveTo(x, y - 27, x + 28, y - 18);
  ctx.lineTo(x + 24, y - 11); ctx.quadraticCurveTo(x, y - 18, x - 24, y - 11);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(216,178,92,0.75)';
  for (const ox of [-16, 0, 16]) { ctx.beginPath(); ctx.arc(x + ox, y - 15.4, 1.1, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#5d4a30'; // the counter
  ctx.fillRect(x - 21, y + 2, 42, 9);
  ctx.fillStyle = '#6e5738';
  ctx.fillRect(x - 21, y + 2, 42, 3);
  // his stock: small bright bottles, each a bottled hour of the night
  const bottles = [[-14, '#9a86e0'], [-8.4, '#5fc6c0'], [-2.8, '#e56bb1'], [2.8, '#b9aef0'], [8.4, '#7dd87d'], [14, '#f0a35e']];
  for (const [ox, col] of bottles) {
    ctx.fillStyle = col;
    ctx.fillRect(x + ox - 1.9, y - 3.6, 3.8, 5.8);
    ctx.fillRect(x + ox - 0.9, y - 5.4, 1.8, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(x + ox - 1.2, y - 2.8, 1, 3.4);
  }
  // the violet lantern, hanging at the stall's corner
  const l = ks.lantern;
  const lx = l.x - cam.x, ly = l.y - cam.y;
  ctx.strokeStyle = '#33302a'; ctx.lineWidth = 1.7;
  ctx.beginPath(); ctx.moveTo(x + 22, y - 19); ctx.lineTo(lx, ly - 7); ctx.stroke();
  ctx.fillStyle = '#2c2833';
  ctx.fillRect(lx - 4.4, ly - 7, 8.8, 11.6);
  const fl = 0.8 + Math.sin(S.time * 8 + l.x * 3) * 0.2;
  ctx.fillStyle = `rgba(154,134,224,${(0.75 + fl * 0.25).toFixed(3)})`;
  ctx.fillRect(lx - 2.6, ly - 4.4, 5.2, 6.6);
  ctx.fillStyle = '#e2dcff';
  ctx.fillRect(lx - 1.1, ly - 2.8, 2.2, 3.6);
}

// The ruined tower: the Ember Court's old watch-post, its top broken like
// a snapped candle, and a nest where a watch-post used to be.
function drawRuinedTower(ctx, S, cam) {
  const tw = S.world.ruinedTower;
  const x = tw.x - cam.x, y = tw.y - cam.y;
  shadow(ctx, x, y + 9, 30, 6.4);
  // rubble at its feet: what the top became
  ctx.fillStyle = '#787e85';
  for (const [ox, oy, r] of [[-26, 6, 5], [-17, 9, 3.6], [24, 8, 4.4], [31, 5, 3], [16, 10, 2.8]]) {
    ctx.beginPath(); ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2); ctx.fill();
  }
  // the body: a tapered drum of grey blocks, ninety years of weather in it
  const grad = ctx.createLinearGradient(x - 20, 0, x + 20, 0);
  grad.addColorStop(0, '#84898f'); grad.addColorStop(0.55, '#767b82'); grad.addColorStop(1, '#62676e');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x - 21, y + 8); ctx.lineTo(x - 15, y - 62);
  ctx.lineTo(x - 9, y - 70); ctx.lineTo(x - 3, y - 63); ctx.lineTo(x + 4, y - 71);
  ctx.lineTo(x + 10, y - 64); ctx.lineTo(x + 15, y - 68); ctx.lineTo(x + 16, y + 8);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,42,48,0.4)'; ctx.lineWidth = 1.2; // block seams
  for (const oy of [-14, -30, -46]) {
    ctx.beginPath(); ctx.moveTo(x - 19 + (oy + 14) * 0.1, y + oy); ctx.lineTo(x + 17 - (oy + 14) * 0.1, y + oy); ctx.stroke();
  }
  for (const [ox, oy] of [[-6, -22], [5, -38], [-3, -52]]) {
    ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox, y + oy + 13); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(24,26,32,0.85)'; // the door, long since stairless
  ctx.beginPath();
  ctx.moveTo(x - 5, y + 8); ctx.lineTo(x - 5, y - 6); ctx.quadraticCurveTo(x, y - 11, x + 5, y - 6); ctx.lineTo(x + 5, y + 8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(24,26,32,0.7)'; // a window slit, watching nothing
  ctx.fillRect(x + 6.4, y - 44, 3, 9);
  // the nest platform: planks and twigs where the lookout stood
  const pk = S.world.ruinedTower.perch;
  const px = pk.x - cam.x, py = pk.y - cam.y;
  ctx.strokeStyle = '#5d4630'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(px - 13, py + 15); ctx.lineTo(px - 4, py + 5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(px + 13, py + 15); ctx.lineTo(px + 4, py + 5); ctx.stroke();
  ctx.fillStyle = '#7a5c3e';
  ctx.fillRect(px - 15, py + 12, 30, 3.6);
  ctx.strokeStyle = '#6e5133'; ctx.lineWidth = 1.7; // the nest itself, twig by twig
  for (const [ox, a] of [[-9, -0.4], [-4, 0.2], [1, -0.2], [6, 0.4], [10, -0.3]]) {
    ctx.beginPath();
    ctx.moveTo(px + ox - 3, py + 12); ctx.lineTo(px + ox + 3, py + 12 + a * 4);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a6a48';
  ctx.beginPath(); ctx.ellipse(px, py + 12.4, 11, 3, 0, 0, Math.PI * 2); ctx.fill();
}

// ---------------- the other peoples, in person -------------------------------
// Lunara, priestess of the moon elves: silver hair, pale violet robes, and
// a crescent worn like a small, polite crown.
function drawLunaraVector(ctx, S, cam) {
  const lp = lunaraXY(S);
  const x = lp.x - cam.x, y = lp.y - cam.y;
  const bob = Math.sin(S.time * 1.4 + 3) * 0.6;
  shadow(ctx, x, y + 11, 12, 4.2);
  // silver hair, behind everything: moonlight that learned to fall
  ctx.fillStyle = '#d5d8e6';
  ctx.beginPath();
  ctx.moveTo(x - 6.2, y - 22 - bob); ctx.quadraticCurveTo(x - 8.6, y - 4, x - 7, y + 9);
  ctx.lineTo(x + 7, y + 9); ctx.quadraticCurveTo(x + 8.6, y - 4, x + 6.2, y - 22 - bob);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(167,158,222,0.35)';
  ctx.fillRect(x + 2.4, y - 20 - bob, 2.4, 26);
  // the pale violet robe: a long bell of cloth, silver at the hem
  ctx.fillStyle = '#8f86c9';
  ctx.beginPath();
  ctx.moveTo(x - 5.2, y - 14 - bob); ctx.lineTo(x + 5.2, y - 14 - bob);
  ctx.lineTo(x + 10.6, y + 11); ctx.lineTo(x - 10.6, y + 11);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a79ede';
  ctx.beginPath();
  ctx.moveTo(x - 5.2, y - 14 - bob); ctx.lineTo(x - 1, y - 14 - bob); ctx.lineTo(x - 3.4, y + 11); ctx.lineTo(x - 10.6, y + 11);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#e8e6f5'; ctx.lineWidth = 1.6; // the silver hem and sash
  ctx.beginPath(); ctx.moveTo(x - 10.2, y + 9.4); ctx.lineTo(x + 10.2, y + 9.4); ctx.stroke();
  ctx.strokeStyle = '#6f66ad'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(x - 4.6, y - 6 - bob); ctx.lineTo(x + 4.6, y - 6 - bob); ctx.stroke();
  // sleeves, long and still
  ctx.fillStyle = '#847bbf';
  ctx.beginPath(); ctx.moveTo(x - 5, y - 13 - bob); ctx.lineTo(x - 9.4, y - 1 - bob); ctx.lineTo(x - 5.2, y - 0.4 - bob); ctx.lineTo(x - 3.2, y - 11 - bob); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 5, y - 13 - bob); ctx.lineTo(x + 9.4, y - 1 - bob); ctx.lineTo(x + 5.2, y - 0.4 - bob); ctx.lineTo(x + 3.2, y - 11 - bob); ctx.closePath(); ctx.fill();
  // face, and the hair's front fall — a great silvered chibi head
  headBall(ctx, x, y - 20.5 - bob, 8.6, '#f4e9dc');
  ctx.fillStyle = '#d5d8e6';
  ctx.beginPath(); ctx.arc(x, y - 22.4 - bob, 9, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  ctx.fillRect(x - 8.8, y - 22.6 - bob, 2.6, 11);
  ctx.fillRect(x + 6.2, y - 22.6 - bob, 2.6, 11);
  // elven ears, long and unhurried, through the silver
  ctx.fillStyle = '#f4e9dc';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 7.4, y - 23 - bob);
    ctx.lineTo(x + sgn * 14.6, y - 26 - bob);
    ctx.lineTo(x + sgn * 8.2, y - 19.6 - bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1; ctx.stroke();
  }
  chibiFace(ctx, x, y - 20.5 - bob, 8.6, 1, { iris: '#6f66ad' }); // violet eyes, wide now with the same hundred years of ledgers
  // the crescent hairpiece: gold horns above her brow
  ctx.fillStyle = '#e6d9a0';
  ctx.beginPath();
  ctx.arc(x, y - 30.6 - bob, 5, 0, Math.PI * 2);
  ctx.arc(x + 2, y - 31.9 - bob, 4, 0, Math.PI * 2);
  ctx.fill('evenodd');
  ctx.fillStyle = '#b9aef0'; // a small moonstone at her throat
  ctx.beginPath(); ctx.arc(x, y - 12.6 - bob, 1.7, 0, Math.PI * 2); ctx.fill();
}

// Sylvaris, ranger of the wood elves: a leaf-cloak, a bow that has never
// once been decorative, and her quiver riding high.
function drawSylvarisVector(ctx, S, cam) {
  const rp = sylvarisXY(S);
  const x = rp.x - cam.x, y = rp.y - cam.y;
  const bob = Math.sin(S.time * 1.9 + 0.6) * 0.6;
  shadow(ctx, x, y + 11, 12, 4.2);
  ctx.fillStyle = '#3a2e20'; // boots
  ctx.fillRect(x - 5.4, y + 3, 4.6, 8);
  ctx.fillRect(x + 1, y + 3, 4.6, 8);
  // the quiver, riding her back: brown leather, two fletchings showing
  ctx.save();
  ctx.translate(x - 8.6, y - 12 - bob); ctx.rotate(0.35);
  ctx.fillStyle = '#6e5133';
  ctx.fillRect(-2.6, -6, 5.2, 13);
  ctx.fillStyle = '#8f9a68';
  ctx.beginPath(); ctx.moveTo(-1.8, -6); ctx.lineTo(-3.4, -10.6); ctx.lineTo(0.2, -8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath(); ctx.moveTo(1.8, -6); ctx.lineTo(3.6, -10.2); ctx.lineTo(0.4, -8.2); ctx.closePath(); ctx.fill();
  ctx.restore();
  // the leaf cloak: green layers, scalloped like its namesake
  ctx.fillStyle = '#3f6030';
  ctx.beginPath();
  ctx.moveTo(x - 10.6, y + 8 - bob * 0.3); ctx.quadraticCurveTo(x - 10, y - 13 - bob, x - 4.4, y - 15 - bob);
  ctx.lineTo(x + 4.4, y - 15 - bob); ctx.quadraticCurveTo(x + 10, y - 13 - bob, x + 10.6, y + 8 - bob * 0.3);
  ctx.quadraticCurveTo(x + 6, y + 5.4 - bob * 0.3, x + 3, y + 8.6 - bob * 0.3);
  ctx.quadraticCurveTo(x, y + 5.8 - bob * 0.3, x - 3, y + 8.6 - bob * 0.3);
  ctx.quadraticCurveTo(x - 6, y + 5.4 - bob * 0.3, x - 10.6, y + 8 - bob * 0.3);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#557d3e'; // leaf scales along the shoulders
  for (const ox of [-6.4, -2.2, 2.2, 6.4]) {
    ctx.beginPath(); ctx.ellipse(x + ox, y - 11.6 - bob, 2.8, 1.9, ox * 0.06, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 1.5; // a cord at the throat
  ctx.beginPath(); ctx.moveTo(x - 3.6, y - 12.6 - bob); ctx.lineTo(x + 3.6, y - 12.6 - bob); ctx.stroke();
  // face under the hood's shadow, chestnut hair escaping it — chibi-round now
  headBall(ctx, x, y - 19.5 - bob, 8.4, '#eecfae');
  ctx.fillStyle = '#7a4a28';
  ctx.beginPath(); ctx.arc(x, y - 21.4 - bob, 8.8, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  ctx.fillRect(x - 8.7, y - 21.6 - bob, 2.6, 9);
  ctx.fillRect(x + 6.1, y - 21.6 - bob, 2.6, 9);
  // elven ears, shorter than her cousin's, sharper than her tongue
  ctx.fillStyle = '#eecfae';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 7.2, y - 21.8 - bob);
    ctx.lineTo(x + sgn * 12.8, y - 24.2 - bob);
    ctx.lineTo(x + sgn * 7.8, y - 18.8 - bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1; ctx.stroke();
  }
  chibiFace(ctx, x, y - 19.5 - bob, 8.4, 1, { iris: '#2e4630' }); // green eyes, watching the treeline even now
  // the bow, held easy in her left hand: yew, strung, patient
  const bx = x - 13.4, by = y - 6 - bob;
  ctx.strokeStyle = '#6e5133'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(bx, by, 11.5, Math.PI * 0.62, Math.PI * 1.38); ctx.stroke();
  ctx.strokeStyle = 'rgba(240,238,228,0.85)'; ctx.lineWidth = 0.9;
  const top = { x: bx + Math.cos(Math.PI * 0.62) * 11.5, y: by + Math.sin(Math.PI * 0.62) * 11.5 };
  const bot = { x: bx + Math.cos(Math.PI * 1.38) * 11.5, y: by + Math.sin(Math.PI * 1.38) * 11.5 };
  ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bot.x, bot.y); ctx.stroke();
  ctx.strokeStyle = '#8a613c'; ctx.lineWidth = 3; // her arm to the bow
  ctx.beginPath(); ctx.moveTo(x - 6.4, y - 9 - bob); ctx.lineTo(bx + 2, by + 1); ctx.stroke();
}

// Kaelith, merchant of the dark elves: ash-grey skin, white hair, and a
// coat cut like a closing argument.
function drawKaelithVector(ctx, S, cam) {
  const kp = kaelithXY(S);
  const x = kp.x - cam.x, y = kp.y - cam.y;
  const bob = Math.sin(S.time * 1.5 + 5) * 0.5;
  shadow(ctx, x, y + 11, 12, 4.2);
  // the coat: near-black violet, long, with its lining showing at the hem
  ctx.fillStyle = '#2c2733';
  ctx.beginPath();
  ctx.moveTo(x - 5.6, y - 14.6 - bob); ctx.lineTo(x + 5.6, y - 14.6 - bob);
  ctx.lineTo(x + 8.6, y + 11); ctx.lineTo(x - 8.6, y + 11);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#463a5e'; // the lining, and the open front
  ctx.beginPath();
  ctx.moveTo(x - 1.8, y - 14.6 - bob); ctx.lineTo(x + 1.8, y - 14.6 - bob); ctx.lineTo(x + 3.4, y + 11); ctx.lineTo(x - 3.4, y + 11);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#57497a';
  ctx.beginPath(); ctx.moveTo(x - 8.6, y + 11); ctx.lineTo(x + 8.6, y + 11); ctx.lineTo(x + 7.6, y + 8.2); ctx.lineTo(x - 7.6, y + 8.2); ctx.closePath(); ctx.fill();
  // the high collar, up behind his ears like a held secret
  ctx.fillStyle = '#241f2b';
  ctx.beginPath();
  ctx.moveTo(x - 6.4, y - 13 - bob); ctx.lineTo(x - 7.4, y - 21 - bob); ctx.lineTo(x - 2, y - 17.4 - bob);
  ctx.lineTo(x + 2, y - 17.4 - bob); ctx.lineTo(x + 7.4, y - 21 - bob); ctx.lineTo(x + 6.4, y - 13 - bob);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d8b25c'; // three small certainties of brass down the front
  for (const oy of [-9.4, -5.4, -1.4]) { ctx.beginPath(); ctx.arc(x, y + oy - bob, 1, 0, Math.PI * 2); ctx.fill(); }
  // ash-grey face, white hair swept back from it — the chibi head, priced like everything else he owns
  headBall(ctx, x, y - 19.5 - bob, 8.6, '#a3a8b0');
  ctx.fillStyle = '#eef0f2';
  ctx.beginPath(); ctx.arc(x, y - 21.8 - bob, 9, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 8.8, y - 21.6 - bob); ctx.quadraticCurveTo(x - 11, y - 27.6 - bob, x - 3.4, y - 26.4 - bob);
  ctx.lineTo(x - 4.8, y - 21.8 - bob); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + 8.8, y - 21.6 - bob); ctx.quadraticCurveTo(x + 11, y - 27.6 - bob, x + 3.4, y - 26.4 - bob);
  ctx.lineTo(x + 4.8, y - 21.8 - bob); ctx.closePath(); ctx.fill();
  // dark-elven ears: long blades through the white
  ctx.fillStyle = '#a3a8b0';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 7.4, y - 22 - bob);
    ctx.lineTo(x + sgn * 15.4, y - 25.4 - bob);
    ctx.lineTo(x + sgn * 8.2, y - 18.6 - bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1; ctx.stroke();
  }
  chibiFace(ctx, x, y - 19.5 - bob, 8.6, 1, { iris: '#7a4a8c', mouth: 'smug', noBlush: true }); // violet eyes, pricing everything they rest on
  // one hand raised, a vial of his stock between two fingers
  ctx.strokeStyle = '#2c2733'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + 5.6, y - 10 - bob); ctx.lineTo(x + 11, y - 6.4 - bob); ctx.stroke();
  ctx.fillStyle = '#9a86e0';
  ctx.fillRect(x + 10.2, y - 10.6 - bob, 3.2, 4.6);
  ctx.fillStyle = '#e2dcff';
  ctx.fillRect(x + 11.2, y - 12 - bob, 1.2, 1.6);
}

// Aurelia of the winged folk: white-and-gold wings, a sky-blue dress, and
// the posture of someone the ground has never once disappointed.
function drawAureliaVector(ctx, S, cam) {
  const ap = aureliaXY(S);
  const x = ap.x - cam.x, y = ap.y - cam.y;
  const bob = Math.sin(S.time * 1.8 + 2) * 1.1; // she perches the way others hover: barely touching
  const flap = Math.sin(S.time * 1.8 + 2) * 2.4;
  shadow(ctx, x, y + 13, 13, 3.6);
  // the wings: two fans of long feathers, white warmed to gold at the tips
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const spread = 13 + i * 5.4, lift = -6 - i * 3.4 + flap * (0.4 + i * 0.22);
      ctx.fillStyle = i % 2 ? '#f4efe2' : '#efe6d0';
      ctx.beginPath();
      ctx.ellipse(x + sgn * spread * 0.62, y - 12 - bob + lift * 0.4, spread * 0.62, 3.4 - i * 0.3, sgn * (0.5 - i * 0.1), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e3b93c';
      ctx.beginPath();
      ctx.ellipse(x + sgn * spread * 1.18, y - 11 - bob + lift * 0.55, 2.6, 1.7, sgn * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#faf6ea'; // the covert fan at the shoulder
    ctx.beginPath(); ctx.ellipse(x + sgn * 7.4, y - 16 - bob + flap * 0.3, 7.6, 4.4, sgn * 0.6, 0, Math.PI * 2); ctx.fill();
  }
  // the sky-blue dress, gold at the sash, short enough for flying weather
  ctx.fillStyle = '#7db8dd';
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 13 - bob); ctx.lineTo(x + 5, y - 13 - bob);
  ctx.lineTo(x + 8.6, y + 4 - bob); ctx.lineTo(x - 8.6, y + 4 - bob);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a5d2ee';
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 13 - bob); ctx.lineTo(x - 0.8, y - 13 - bob); ctx.lineTo(x - 2.6, y + 4 - bob); ctx.lineTo(x - 8.6, y + 4 - bob);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#d8b25c'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(x - 4.8, y - 5.4 - bob); ctx.lineTo(x + 4.8, y - 5.4 - bob); ctx.stroke();
  ctx.fillStyle = '#f0ead2'; // bare legs, and feet that point like a dancer's
  ctx.fillRect(x - 3.8, y + 4 - bob, 3, 7);
  ctx.fillRect(x + 0.8, y + 4 - bob, 3, 7);
  // golden hair, wind-combed, and a small circlet that stays on out of habit
  headBall(ctx, x, y - 19.5 - bob, 8.6, '#f6e3c8');
  ctx.fillStyle = '#ecd28a';
  ctx.beginPath(); ctx.arc(x, y - 21.4 - bob, 9, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  ctx.fillRect(x - 8.9, y - 21.6 - bob, 2.8, 10);
  ctx.fillRect(x + 6.1, y - 21.6 - bob, 2.8, 10);
  ctx.strokeStyle = '#d8b25c'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x - 7.4, y - 24.4 - bob); ctx.quadraticCurveTo(x, y - 26.2 - bob, x + 7.4, y - 24.4 - bob); ctx.stroke();
  ctx.fillStyle = '#7db8dd';
  ctx.beginPath(); ctx.arc(x, y - 25.2 - bob, 1.5, 0, Math.PI * 2); ctx.fill();
  chibiFace(ctx, x, y - 19.5 - bob, 8.6, 1, { iris: '#33506b' }); // sky-dark eyes, used to distances
}

// ---------------- the fairy's glade ----------------
// A ring of pale toadstools and standing stones around a dreaming centre:
// the Glimmer Court's whole architecture, at mushroom scale.
function drawFairyGlade(ctx, S, cam) {
  const g = S.world.fairyGlade;
  const x = g.x - cam.x, y = g.y - cam.y;
  // a woven arch of two bent saplings over the queen's standing place
  ctx.strokeStyle = '#5d7a3a'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 17, y + 8); ctx.quadraticCurveTo(x - 15, y - 26, x - 1, y - 30); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 19, y + 8); ctx.quadraticCurveTo(x + 17, y - 26, x + 3, y - 30); ctx.stroke();
  ctx.fillStyle = '#7fae4e';
  for (const [ox, oy] of [[-13, -24], [-6, -28], [4, -28], [12, -24], [0, -30]]) {
    ctx.beginPath(); ctx.ellipse(x + ox, y + oy, 3.4, 2.1, 0.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#e58bb1'; // blossom caught in the weave
  for (const [ox, oy] of [[-10, -26], [7, -27], [1, -24]]) {
    ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.5, 0, Math.PI * 2); ctx.fill();
  }
  // the ring itself: toadstools with ember-warm caps, and fireflies at rest
  for (const st of g.ring) {
    const sx = st.x - cam.x, sy = st.y - cam.y;
    ctx.strokeStyle = '#e8e2d0'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(sx, sy + 2); ctx.lineTo(sx, sy - 3 * st.s); ctx.stroke();
    ctx.fillStyle = '#d86a8a';
    ctx.beginPath(); ctx.arc(sx, sy - 3 * st.s, 3.6 * st.s, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f7c8e8';
    ctx.beginPath(); ctx.arc(sx - 1.2 * st.s, sy - 4.4 * st.s, 0.8, 0, Math.PI * 2); ctx.fill();
    const tw = hash(st.phase * 57 + Math.floor(S.time * 1.3));
    if (tw > 0.5) { // a firefly, blinking on its stone like a held breath
      ctx.fillStyle = `rgba(216,247,154,${(tw - 0.2).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(sx + 4.4 * st.s, sy - 5.4 * st.s, 1.3, 0, Math.PI * 2); ctx.fill();
    }
  }
  // the dreaming centre: a flat stone the size of a dinner plate, mossed
  ctx.fillStyle = '#8d9299';
  ctx.beginPath(); ctx.ellipse(x, y + 7, 11, 4.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(84,120,58,0.7)';
  ctx.beginPath(); ctx.ellipse(x - 2, y + 6, 6, 2.6, 0.3, 0, Math.PI * 2); ctx.fill();
}

// Faylith, queen of the Glimmer Court: smaller than anyone's dignity
// expects, winged twice over, and lit from within like a held firefly.
function drawFaylithVector(ctx, S, cam) {
  const fp = faylithXY(S);
  const x = fp.x - cam.x, y = fp.y - cam.y;
  const bob = Math.sin(S.time * 2.1 + 0.7) * 2.2 - 2; // she hovers; the ground is a rumour
  ctx.fillStyle = 'rgba(20,26,16,0.20)';
  ctx.beginPath(); ctx.ellipse(x, y + 11, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
  const glow = ctx.createRadialGradient(x, y - 10 + bob, 1, x, y - 10 + bob, 26);
  glow.addColorStop(0, 'rgba(247,200,232,0.34)');
  glow.addColorStop(1, 'rgba(247,200,232,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - 10 + bob, 26, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(0.85, 0.85);
  // two pairs of wings, glass-pale, beating too fast for dignity
  const flap = Math.sin(S.time * 24) * 0.5;
  ctx.fillStyle = 'rgba(240,250,255,0.55)';
  for (const sgn of [-1, 1]) {
    ctx.save();
    ctx.translate(sgn * 3, -13);
    ctx.rotate(sgn * (-0.55 - flap * 0.45));
    ctx.beginPath(); ctx.ellipse(sgn * 6.4, 0, 7, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(sgn * 2.6, -8);
    ctx.rotate(sgn * (-0.25 - flap * 0.4));
    ctx.beginPath(); ctx.ellipse(sgn * 4.6, 0, 4.8, 1.9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // a dress of layered petals, pink over cream, with a gold sash of office
  ctx.fillStyle = '#e58bb1';
  ctx.beginPath();
  ctx.moveTo(-4.6, -11); ctx.lineTo(4.6, -11);
  ctx.lineTo(8.8, 5); ctx.lineTo(-8.8, 5);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f7c8e8';
  ctx.beginPath();
  ctx.moveTo(-4.6, -11); ctx.lineTo(-1, -11); ctx.lineTo(-3.4, 5); ctx.lineTo(-8.8, 5);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2d06b';
  for (let i = -2; i <= 2; i++) { // the petal hem, overlapping like scales of a flower
    ctx.beginPath(); ctx.ellipse(i * 3.6, 5.4, 2.4, 1.7, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#d8b25c'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(-4.4, -5.4); ctx.lineTo(4.4, -5.4); ctx.stroke();
  ctx.fillStyle = '#f4ddc4'; // bare arms, and feet that have never once touched mud
  ctx.fillRect(-6.8, -10, 2.4, 6.4);
  ctx.fillRect(4.4, -10, 2.4, 6.4);
  ctx.fillRect(-3.4, 5, 2.6, 5.4);
  ctx.fillRect(0.9, 5, 2.6, 5.4);
  // golden hair in two long falls, and a crown of living blossom — the
  // head near half of her, even at fairy scale
  ctx.fillStyle = '#eec95e';
  ctx.fillRect(-7.6, -17.5, 2.6, 11);
  ctx.fillRect(5, -17.5, 2.6, 11);
  headBall(ctx, 0, -17.5, 7.6, '#f4ddc4');
  ctx.fillStyle = '#f7d774';
  ctx.beginPath(); ctx.arc(0, -19.2, 7.9, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  chibiFace(ctx, 0, -17.5, 7.6, 1, { iris: '#7a2d4d' }); // dark-rose eyes, ancient and entirely unfooled
  ctx.fillStyle = '#e58bb1';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.arc(i * 3.1, -24.2 - Math.abs(i) * -0.4, 1.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#f7b731';
  ctx.beginPath(); ctx.arc(0, -24.4, 1.3, 0, Math.PI * 2); ctx.fill();
  // the wand: a hazel switch tipped with a star that spends sparks
  const wx = 9.6, wy = -4 + Math.sin(S.time * 2.6) * 0.7;
  ctx.strokeStyle = '#8a613c'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(5.4, -6); ctx.lineTo(wx, wy); ctx.stroke();
  ctx.fillStyle = '#ffe98a';
  ctx.save();
  ctx.translate(wx + 1.6, wy - 1.6);
  ctx.rotate(S.time * 1.8);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1.1, -3.4); ctx.lineTo(-1.1, -3.4); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.restore();
}

// ---------------- the dragonborn's roost ----------------
// A basalt spire with fire in its seams, and a hoard kept the way dragons
// keep everything: in the open, where wanting it is its own warning.
function drawEmberRoost(ctx, S, cam) {
  const r = S.world.emberRoost;
  const sx = r.spire.x - cam.x, sy = r.spire.y - cam.y;
  shadow(ctx, sx, sy + 12, 20, 6);
  // the spire: stacked, tapering basalt, cracked with slow ember light
  ctx.fillStyle = '#4c4440';
  ctx.beginPath();
  ctx.moveTo(sx - 15, sy + 12); ctx.lineTo(sx + 15, sy + 12); ctx.lineTo(sx + 8, sy - 18); ctx.lineTo(sx - 7, sy - 30); ctx.lineTo(sx - 12, sy - 16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d534c';
  ctx.beginPath();
  ctx.moveTo(sx - 15, sy + 12); ctx.lineTo(sx - 2, sy + 12); ctx.lineTo(sx - 3, sy - 24); ctx.lineTo(sx - 7, sy - 30); ctx.lineTo(sx - 12, sy - 16);
  ctx.closePath(); ctx.fill();
  const fl = 0.7 + Math.sin(S.time * 3.1 + r.x) * 0.3;
  ctx.strokeStyle = `rgba(255,${120 + Math.round(fl * 60)},40,${(0.55 + fl * 0.35).toFixed(3)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(sx - 6, sy + 8); ctx.lineTo(sx - 2, sy - 4); ctx.lineTo(sx - 4, sy - 16); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx + 7, sy + 6); ctx.lineTo(sx + 3, sy - 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx - 2, sy - 4); ctx.lineTo(sx + 4, sy - 10); ctx.stroke();
  // the perch ledge, worn smooth by one sitter
  ctx.fillStyle = '#6a5f57';
  ctx.beginPath(); ctx.ellipse(sx + 3, sy - 27, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
  // the hoard: gold-warm stones, old coins of no country, and gems
  const hx = r.hoard.x - cam.x, hy = r.hoard.y - cam.y;
  shadow(ctx, hx, hy + 6, 17, 5);
  ctx.fillStyle = '#a8842e';
  ctx.beginPath(); ctx.ellipse(hx, hy + 3, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c9a227';
  ctx.beginPath(); ctx.ellipse(hx - 3, hy + 1, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e3b93c';
  for (const [ox, oy] of [[-8, 2], [0, -1], [7, 2], [-3, 4], [4, 5]]) {
    ctx.beginPath(); ctx.arc(hx + ox, hy + oy, 1.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#e0564b';
  ctx.beginPath(); ctx.arc(hx + 2, hy - 2.4, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5fc6c0';
  ctx.beginPath(); ctx.arc(hx - 6, hy - 0.6, 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#cdbcf5';
  ctx.beginPath(); ctx.arc(hx + 8, hy + 0.4, 1.3, 0, Math.PI * 2); ctx.fill();
}

// Kaida of the Ember Kin: tall, horned and scaled, with ember in her seams
// and a century of other people's tribute worn as jewellery.
function drawKaidaVector(ctx, S, cam) {
  const kp = kaidaXY(S);
  const x = kp.x - cam.x, y = kp.y - cam.y;
  const bob = Math.sin(S.time * 1.4 + 3) * 0.7;
  shadow(ctx, x, y + 12, 13, 4.4);
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(1.06, 1.06);
  // the tail first, behind everything: ridged, spade-tipped, and entirely
  // capable of having opinions of its own
  const sway = Math.sin(S.time * 1.9) * 2.2;
  ctx.strokeStyle = '#8a4632'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, 6); ctx.quadraticCurveTo(-13, 9, -16 + sway, 3);
  ctx.quadraticCurveTo(-17 + sway, -1, -14 + sway, -3);
  ctx.stroke();
  ctx.fillStyle = '#6e3524';
  ctx.beginPath();
  ctx.moveTo(-14 + sway, -6.4); ctx.lineTo(-11 + sway, -1.4); ctx.lineTo(-17 + sway, -1.2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c9552e'; // ridge plates along its spine
  for (const [ox, oy] of [[-8, 6.4], [-12, 6.8], [-15, 4.6]]) {
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + 1.8, oy - 2.6); ctx.lineTo(ox + 3.4, oy); ctx.closePath(); ctx.fill();
  }
  // legs in dark hide, clawed feet planted like a claim
  ctx.fillStyle = '#4a3430';
  ctx.fillRect(-5.6, 2, 4.2, 9);
  ctx.fillRect(1.6, 2, 4.2, 9);
  ctx.fillStyle = '#d8cfc0';
  for (const sgn of [-1, 1]) for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(sgn * 3.4 + i * 1.8 - 0.7, 11); ctx.lineTo(sgn * 3.4 + i * 1.8, 13.4); ctx.lineTo(sgn * 3.4 + i * 1.8 + 0.7, 11);
    ctx.closePath(); ctx.fill();
  }
  // the scaled torso: ember-red plates in overlapping arcs, gold at the rim
  ctx.fillStyle = '#a03d26';
  ctx.beginPath();
  ctx.moveTo(-6.4, -13); ctx.lineTo(6.4, -13);
  ctx.lineTo(8.8, 4); ctx.lineTo(-8.8, 4);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(60,18,10,0.55)'; ctx.lineWidth = 1.1;
  for (let r2 = 0; r2 < 3; r2++) {
    for (let c2 = -2; c2 <= 2; c2++) {
      ctx.beginPath(); ctx.arc(c2 * 3.4 + (r2 % 2 ? 1.7 : 0), -8 + r2 * 4.6, 2.3, 0.15, Math.PI - 0.15); ctx.stroke();
    }
  }
  ctx.strokeStyle = '#d8b25c'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(-6.2, -12.6); ctx.lineTo(6.2, -12.6); ctx.stroke();
  // one shoulder guard of black basalt, cracked with the same slow fire
  ctx.fillStyle = '#3f3835';
  ctx.beginPath(); ctx.ellipse(8.2, -12.4, 4.6, 3.4, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(255,150,60,${(0.6 + Math.sin(S.time * 3.4) * 0.25).toFixed(3)})`; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(6, -13.6); ctx.lineTo(8.6, -11.4); ctx.lineTo(10.6, -12.4); ctx.stroke();
  // arms: scaled to the elbow, bare and ringed with tribute below it
  ctx.fillStyle = '#b85c38';
  ctx.fillRect(-9.2, -12, 3, 8);
  ctx.fillRect(6.2, -12, 3, 8);
  ctx.strokeStyle = '#e3b93c'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-9.2, -5.4); ctx.lineTo(-6.2, -5.4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6.2, -7.4); ctx.lineTo(9.2, -7.4); ctx.stroke();
  ctx.fillStyle = '#8a4632'; // the clawed gauntlet hand, resting open — for now
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(7.7 + i * 1.7 - 0.6, -4); ctx.lineTo(7.7 + i * 1.7, -1.4); ctx.lineTo(7.7 + i * 1.7 + 0.6, -4);
    ctx.closePath(); ctx.fill();
  }
  // dark red hair in a high tail, and the horns: basalt, ember-tipped,
  // curving back like a drawn argument — around a head now grand enough
  // for the temper it carries
  ctx.fillStyle = '#6e1f16';
  ctx.beginPath();
  ctx.moveTo(3, -25.4); ctx.quadraticCurveTo(10.4, -19, 8.8, -5);
  ctx.quadraticCurveTo(6.6, -13, 4.4, -19);
  ctx.closePath(); ctx.fill();
  headBall(ctx, 0, -18.4, 7.6, '#c98a5e'); // her face: scaled at the temples, unbothered
  ctx.fillStyle = '#6e1f16';
  ctx.beginPath(); ctx.arc(0, -20.4, 7.9, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  for (const sgn of [-1, 1]) {
    ctx.strokeStyle = '#3a3230'; ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(sgn * 6.2, -24);
    ctx.quadraticCurveTo(sgn * 12.6, -26.2, sgn * 13.6, -20.4);
    ctx.stroke();
    ctx.fillStyle = '#ff7a30';
    ctx.beginPath(); ctx.arc(sgn * 13.6, -20.2, 1.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#a03d26'; // the temple scales, worn like jewellery she grew
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.arc(sgn * 6.4, -20, 1.25, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(sgn * 6.7, -17.6, 1, 0, Math.PI * 2); ctx.fill();
  }
  chibiFace(ctx, 0, -18.4, 7.6, 1, { iris: '#e8862e', mouth: 'smug', noBlush: true }); // ember eyes: gold, wide now, and patient
  ctx.restore();
}

// Four quiet neighbours, one to a land. All flee; none can be touched.
function drawCritterVector(ctx, S, c, cam) {
  const x = c.x - cam.x, y = c.y - cam.y;
  const dir = c.dir >= 0 ? 1 : -1;
  const hop = c.moving ? Math.abs(Math.sin(c.walk * 2.6)) : 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  if (c.kind === 'deer') {
    const bob = hop * 2.2;
    shadow(ctx, 0, 9, 17, 4.4);
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    const lp = c.moving ? Math.sin(c.walk * 2.6) * 4 : 0;
    for (const [ox, ph] of [[-9, 0], [-5, 2.4], [7, 2.4], [11, 0]]) {
      const lift = Math.max(0, Math.sin(c.walk * 2.6 + ph)) * (c.moving ? 3 : 0);
      ctx.beginPath(); ctx.moveTo(ox, 0 - bob * 0.3); ctx.lineTo(ox + (ph === 0 ? lp * 0.3 : -lp * 0.3), 9 - lift); ctx.stroke();
    }
    ctx.fillStyle = '#b08954'; // body — rounder now, and outlined like everything else in the Hollow
    ctx.beginPath(); ctx.ellipse(0, -5 - bob * 0.3, 15, 8.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#c39a63';
    ctx.beginPath(); ctx.ellipse(1, -7.4 - bob * 0.3, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8dcc4'; // tail flash
    ctx.beginPath(); ctx.arc(-14, -7 - bob * 0.3, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a37f4e'; ctx.lineWidth = 3.4; // neck
    ctx.beginPath(); ctx.moveTo(11, -8 - bob * 0.3); ctx.lineTo(16, -16 - bob * 0.3); ctx.stroke();
    ctx.fillStyle = '#b08954'; // head, a little larger in the new grammar
    ctx.beginPath(); ctx.ellipse(18.5, -17.5 - bob * 0.3, 6.4, 4.6, 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.strokeStyle = '#6e5133'; ctx.lineWidth = 1.7; // antlers
    ctx.beginPath(); ctx.moveTo(15, -20 - bob * 0.3); ctx.lineTo(12, -27 - bob * 0.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13.4, -24 - bob * 0.3); ctx.lineTo(9.6, -26 - bob * 0.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(19, -20.4 - bob * 0.3); ctx.lineTo(18, -28 - bob * 0.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(18.6, -24.6 - bob * 0.3); ctx.lineTo(22, -26.4 - bob * 0.3); ctx.stroke();
    ctx.fillStyle = '#22242a';
    ctx.beginPath(); ctx.arc(20.5, -18 - bob * 0.3, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(20, -18.5 - bob * 0.3, 0.55, 0, Math.PI * 2); ctx.fill();
  } else if (c.kind === 'hare') {
    const bob = hop * 4.4; // a hare travels by punctuation
    shadow(ctx, 0, 7 - bob * 0.2, 10, 3.2);
    ctx.fillStyle = '#eef1f4';
    ctx.beginPath(); ctx.ellipse(0, -3 - bob, 9.4, 6.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.beginPath(); ctx.arc(7.6, -7.6 - bob, 5.2, 0, Math.PI * 2); ctx.fill(); // head, rounder in the new grammar
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#f7fafc'; // the long ears, laid back
    ctx.beginPath(); ctx.ellipse(3.4, -13.4 - bob, 5.6, 1.9, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5.4, -12 - bob, 5.2, 1.8, -0.28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8a0b4';
    ctx.beginPath(); ctx.ellipse(3.8, -13.2 - bob, 3.2, 0.9, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; // tail
    ctx.beginPath(); ctx.arc(-8.8, -4.6 - bob, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c3036';
    ctx.beginPath(); ctx.arc(9.2, -8 - bob, 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(8.7, -8.5 - bob, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8a0b4';
    ctx.beginPath(); ctx.arc(12.2, -6.4 - bob, 1.1, 0, Math.PI * 2); ctx.fill();
  } else if (c.kind === 'fox') {
    const bob = hop * 1.8;
    shadow(ctx, 0, 8, 15, 3.8);
    ctx.strokeStyle = '#b45f26'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    const lp = c.moving ? Math.sin(c.walk * 3) * 3.6 : 0;
    for (const [ox, ph] of [[-8, 0], [8, 0], [-4, 2.6], [5, 2.6]]) {
      const lift = Math.max(0, Math.sin(c.walk * 3 + ph)) * (c.moving ? 2.6 : 0);
      ctx.beginPath(); ctx.moveTo(ox, -1 - bob * 0.3); ctx.lineTo(ox + (ph === 0 ? lp * 0.3 : -lp * 0.3), 8 - lift); ctx.stroke();
    }
    ctx.fillStyle = '#cf7227'; // the great tail, white at the end of it
    ctx.beginPath(); ctx.ellipse(-15, -6 - bob * 0.3, 8.4, 4.4, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2ede2';
    ctx.beginPath(); ctx.ellipse(-20.4, -3.4 - bob * 0.3, 3.8, 2.8, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d97c2e'; // body
    ctx.beginPath(); ctx.ellipse(0, -6 - bob * 0.3, 13.4, 6.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8e2d2'; // chest
    ctx.beginPath(); ctx.ellipse(8, -3.6 - bob * 0.3, 5.4, 3.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d97c2e'; // head, all nose and ears
    ctx.beginPath();
    ctx.moveTo(9, -12 - bob * 0.3); ctx.lineTo(20, -8 - bob * 0.3); ctx.lineTo(10, -4.6 - bob * 0.3);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(8.6, -11 - bob * 0.3); ctx.lineTo(7.6, -17 - bob * 0.3); ctx.lineTo(11.6, -13 - bob * 0.3);
    ctx.moveTo(12.6, -12.4 - bob * 0.3); ctx.lineTo(13.4, -18 - bob * 0.3); ctx.lineTo(16, -13.4 - bob * 0.3);
    ctx.fill();
    ctx.fillStyle = '#22242a';
    ctx.beginPath(); ctx.arc(19.4, -8.2 - bob * 0.3, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(13.4, -9.8 - bob * 0.3, 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(12.9, -10.3 - bob * 0.3, 0.5, 0, Math.PI * 2); ctx.fill();
  } else { // tortoise: the fen's slow green hill
    shadow(ctx, 0, 6, 15, 4);
    ctx.fillStyle = '#77875a'; // feet, when they bother
    const lp = c.moving ? Math.sin(c.walk * 2) * 1.6 : 0;
    ctx.fillRect(-10 + lp, 2, 5, 4); ctx.fillRect(6 - lp, 2, 5, 4);
    ctx.fillStyle = '#5a6e46'; // the mossback shell
    ctx.beginPath(); ctx.arc(0, 3, 14, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b8052';
    ctx.beginPath(); ctx.arc(0, 3, 10.4, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7fae5c'; // living moss on the old roof
    ctx.beginPath(); ctx.ellipse(-5, -5.4, 4.4, 2.2, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(4.4, -7.6, 3.4, 1.8, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(40,50,32,0.5)'; ctx.lineWidth = 1.2; // shell seams
    ctx.beginPath(); ctx.moveTo(-9, -2); ctx.lineTo(9, -2); ctx.stroke();
    ctx.fillStyle = '#8a9a6c'; // head, out for a look — a little larger, like all heads now
    ctx.beginPath(); ctx.ellipse(15.8, 0, 5, 3.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#22242a';
    ctx.beginPath(); ctx.arc(17.6, -0.9, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(17.1, -1.4, 0.45, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Pip: a thumb-sized winged light with opinions, drawn over the dark she
// helps to hold back. She was always chibi; the rest of the Hollow has
// merely caught up with her. Her glow widens as she grows (see lightList).
function drawPipVector(ctx, S, cam) {
  const pip = S.pip;
  const x = pip.x - cam.x, y = pip.y - cam.y;
  const glowR = 17 + 2 * ((S.pipLevel || 1) - 1); // a ripened sprite burns a little wider
  const glow = ctx.createRadialGradient(x, y, 1, x, y, glowR);
  glow.addColorStop(0, 'rgba(216,247,154,0.5)');
  glow.addColorStop(1, 'rgba(216,247,154,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, glowR, 0, Math.PI * 2); ctx.fill();
  const flap = Math.sin(S.time * 26) * 0.55;
  ctx.fillStyle = 'rgba(240,250,255,0.75)';
  for (const sgn of [-1, 1]) { // wings, beating too fast to see properly
    ctx.save();
    ctx.translate(x + sgn * 3.8, y - 3.4);
    ctx.rotate(sgn * (-0.5 - flap * 0.5));
    ctx.beginPath(); ctx.ellipse(sgn * 4.8, 0, 5.8, 2.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#f4ffd8'; // her round self, a touch grander than she was
  ctx.beginPath(); ctx.arc(x, y, 5.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#ffe98a';
  ctx.beginPath(); ctx.arc(x, y - 1, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a4426'; // eyes — big, bright, and highlighted like everyone else's now
  ctx.beginPath(); ctx.arc(x - 1.9, y - 0.4, 1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 1.9, y - 0.4, 1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath(); ctx.arc(x - 2.2, y - 0.8, 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 1.6, y - 0.8, 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3a4426'; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.arc(x, y + 0.9, 2, 0.25, Math.PI - 0.25); ctx.stroke();
  if (pip.sparkle > 0) { // celebration: a small crown of stars
    ctx.fillStyle = '#ffe98a';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + S.time * 3.4;
      const sx = x + Math.cos(a) * 11, sy = y + Math.sin(a) * 9;
      ctx.globalAlpha = Math.min(1, pip.sparkle);
      ctx.beginPath(); ctx.arc(sx, sy, 1.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------- the keeper's claim, drawn on the ground --------------------
// Territory is a breath of warmth on the land itself: within reach of a
// campfire, a lean-to or a sentry brazier the ground is a little less the
// night's, and the claim's edge is stitched in faint gold so the keeper can
// see where their world ends. Overlapping claims simply breathe together.
const TERRITORY_ANCHOR_KINDS = new Set(['campfire', 'shelter', 'brazier', 'tower']);
function drawTerritory(ctx, S, cam) {
  for (const st of S.structures) {
    if (!TERRITORY_ANCHOR_KINDS.has(st.kind)) continue;
    const R = st.kind === 'tower' ? TOWER_TERRITORY_R : TERRITORY_R; // a tower's claim is the smaller circle
    const x = st.x - cam.x, y = st.y - cam.y;
    if (x < -R || x > VIEW_W + R || y < -R || y > VIEW_H + R) continue;
    const g = ctx.createRadialGradient(x, y, R * 0.25, x, y, R);
    g.addColorStop(0, 'rgba(255,190,100,0.055)');
    g.addColorStop(0.8, 'rgba(255,180,90,0.038)');
    g.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,205,120,${(0.05 + S.darkness * 0.10).toFixed(3)})`;
    ctx.setLineDash([4, 10]);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
}

// A work the night has bitten wears its remaining strength in a thin bar —
// the keeper should be able to read their walls at a glance, mid-siege.
function drawStructHp(ctx, S, st, x, y) {
  if (st.hp === undefined || st.maxHp === undefined || st.hp >= st.maxHp) return;
  const w = 34, bx = x - w / 2;
  const by = y - (st.kind === 'shelter' ? 50 : st.kind === 'brazier' ? 46 : st.kind === 'tower' ? 66 : st.kind === 'ballista' ? 30 : 38);
  rr(ctx, bx, by, w, 4.5, 2.2);
  ctx.fillStyle = 'rgba(8,10,14,0.6)'; ctx.fill();
  const frac = Math.max(0, st.hp / st.maxHp);
  if (frac > 0) {
    rr(ctx, bx + 0.8, by + 0.8, (w - 1.6) * frac, 2.9, 1.4);
    ctx.fillStyle = frac > 0.45 ? '#a8d86a' : '#e0564b'; ctx.fill();
  }
}

function drawStructure(ctx, S, st, cam) {
  const x = st.x - cam.x, y = st.y - cam.y;
  if (st.kind === 'torch') {
    // a planted torch: a wrapped pole, a modest flame, a permanent small light
    shadow(ctx, x, y + 3, 8, 3);
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x, y - 20); ctx.stroke();
    ctx.strokeStyle = '#3f2c1a'; ctx.lineWidth = 4.6;
    ctx.beginPath(); ctx.moveTo(x, y - 20); ctx.lineTo(x, y - 14); ctx.stroke();
    const fl = 1 + Math.sin(S.time * 12 + st.x * 1.7) * 0.15 + Math.sin(S.time * 27) * 0.06;
    ctx.fillStyle = '#e86a17';
    ctx.beginPath();
    ctx.moveTo(x - 4.6, y - 19); ctx.quadraticCurveTo(x, y - 33 * fl, x + 4.6, y - 19);
    ctx.quadraticCurveTo(x, y - 16, x - 4.6, y - 19); ctx.fill();
    ctx.fillStyle = '#f7b731';
    ctx.beginPath();
    ctx.moveTo(x - 2.4, y - 19); ctx.quadraticCurveTo(x, y - 27 * fl, x + 2.4, y - 19);
    ctx.quadraticCurveTo(x, y - 17, x - 2.4, y - 19); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y - 19, 1.4, 0, Math.PI * 2); ctx.fill();
    drawStructHp(ctx, S, st, x, y);
    return;
  }
  if (st.kind === 'campfire') {
    shadow(ctx, x, y + 4, 20, 6);
    ctx.fillStyle = '#7c8288';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 15, y + Math.sin(a) * 6, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 9, y + 3); ctx.lineTo(x + 9, y - 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 9, y - 3); ctx.lineTo(x + 9, y + 3); ctx.stroke();
    const fl = 1 + Math.sin(S.time * 11 + st.x) * 0.14 + Math.sin(S.time * 23) * 0.07;
    ctx.fillStyle = '#e86a17';
    ctx.beginPath();
    ctx.moveTo(x - 8, y + 1); ctx.quadraticCurveTo(x, y - 20 * fl, x + 8, y + 1);
    ctx.quadraticCurveTo(x, y + 5, x - 8, y + 1); ctx.fill();
    ctx.fillStyle = '#f7b731';
    ctx.beginPath();
    ctx.moveTo(x - 4.5, y + 1); ctx.quadraticCurveTo(x, y - 12 * fl, x + 4.5, y + 1);
    ctx.quadraticCurveTo(x, y + 4, x - 4.5, y + 1); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
  } else if (st.kind === 'wall') {
    // a barricade of lashed logs: two courses, two posts, and no welcome.
    // As the night bites it, the courses darken and the cracks show.
    shadow(ctx, x, y + 5, 20, 5);
    const dmg = st.hp !== undefined && st.maxHp ? Math.max(0, st.hp / st.maxHp) : 1;
    ctx.fillStyle = dmg < 0.35 ? '#5a4028' : '#6e5133';
    rr(ctx, x - 19, y - 12, 38, 8, 4); ctx.fill();
    ctx.fillStyle = dmg < 0.35 ? '#684a2c' : '#7d5c39';
    rr(ctx, x - 19, y - 4, 38, 8, 4); ctx.fill();
    ctx.fillStyle = '#4e351d'; // the posts stand a little prouder than the courses
    ctx.fillRect(x - 16, y - 17, 6, 24);
    ctx.fillRect(x + 10, y - 17, 6, 24);
    ctx.strokeStyle = '#a8895a'; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; // rope lashings
    ctx.beginPath(); ctx.moveTo(x - 16, y - 13); ctx.lineTo(x - 10, y - 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 10, y - 13); ctx.lineTo(x + 16, y - 5); ctx.stroke();
    if (dmg < 0.6) { // splintered: dark cracks crawling across the wood
      ctx.strokeStyle = 'rgba(28,18,8,0.75)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x - 7, y - 4); ctx.lineTo(x - 2, y + 2); ctx.lineTo(x - 6, y + 3.4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 5, y - 12); ctx.lineTo(x + 9, y - 6); ctx.stroke();
    }
    if (dmg < 0.3) {
      ctx.beginPath(); ctx.moveTo(x + 1, y - 3); ctx.lineTo(x + 3, y + 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 13, y - 11); ctx.lineTo(x - 9, y - 5); ctx.stroke();
    }
  } else if (st.kind === 'spikes') {
    // a low frame of sharpened stakes: bright teeth while the trap is
    // hungry, snapped grey stubs for every bite it has already spent
    shadow(ctx, x, y + 3, 16, 4);
    ctx.fillStyle = '#4c3a22';
    rr(ctx, x - 15, y - 3, 30, 7, 3); ctx.fill();
    const teeth = st.charges === undefined ? 6 : st.charges;
    for (let i = 0; i < 6; i++) {
      const tx = x - 12.5 + i * 5;
      if (i < teeth) {
        ctx.fillStyle = '#c8ccd4';
        ctx.beginPath(); ctx.moveTo(tx - 2.2, y - 2); ctx.lineTo(tx, y - 11); ctx.lineTo(tx + 2.2, y - 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#eef1f5';
        ctx.beginPath(); ctx.moveTo(tx - 0.8, y - 6); ctx.lineTo(tx, y - 11); ctx.lineTo(tx + 0.8, y - 6); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = '#5a5148';
        ctx.beginPath(); ctx.moveTo(tx - 2, y - 2); ctx.lineTo(tx, y - 5); ctx.lineTo(tx + 2, y - 2); ctx.closePath(); ctx.fill();
      }
    }
  } else if (st.kind === 'brazier') {
    // the sentry: an iron bowl on three legs over a stone foot, burning
    // taller than any torch — the keeper's flag planted against the night
    shadow(ctx, x, y + 5, 15, 4.5);
    ctx.strokeStyle = '#33373d'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const sgn of [-1, 0, 1]) {
      ctx.beginPath(); ctx.moveTo(x + sgn * 3, y - 12); ctx.lineTo(x + sgn * 9, y + 5); ctx.stroke();
    }
    ctx.fillStyle = '#7c8288';
    ctx.beginPath(); ctx.ellipse(x, y + 5, 12, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a3f45'; // the bowl, wide enough to hold a small sun
    ctx.beginPath();
    ctx.moveTo(x - 13, y - 19); ctx.lineTo(x + 13, y - 19); ctx.lineTo(x + 9, y - 11);
    ctx.quadraticCurveTo(x, y - 7, x - 9, y - 11); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#23262b';
    ctx.beginPath(); ctx.ellipse(x, y - 18.4, 12.4, 3, 0, 0, Math.PI * 2); ctx.fill();
    const fl = 1 + Math.sin(S.time * 10 + st.x * 1.3) * 0.13 + Math.sin(S.time * 21) * 0.06;
    ctx.fillStyle = '#e86a17';
    ctx.beginPath();
    ctx.moveTo(x - 8, y - 17); ctx.quadraticCurveTo(x, y - 40 * fl, x + 8, y - 17);
    ctx.quadraticCurveTo(x, y - 13.5, x - 8, y - 17); ctx.fill();
    ctx.fillStyle = '#f7b731';
    ctx.beginPath();
    ctx.moveTo(x - 4.5, y - 17); ctx.quadraticCurveTo(x, y - 30 * fl, x + 4.5, y - 17);
    ctx.quadraticCurveTo(x, y - 14.5, x - 4.5, y - 17); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y - 17.5, 2, 0, Math.PI * 2); ctx.fill();
  } else if (st.kind === 'tower') {
    // the watchtower: four legs, a cross-braced climb, and a lamp at the top
    // that the whole claim can steer by — tall enough to see the night coming
    shadow(ctx, x, y + 5, 17, 5);
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 11, y + 5); ctx.lineTo(x - 5, y - 34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 11, y + 5); ctx.lineTo(x + 5, y - 34); ctx.stroke();
    ctx.strokeStyle = '#6e5133'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x - 9, y - 8); ctx.lineTo(x + 8, y - 22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 9, y - 8); ctx.lineTo(x - 8, y - 22); ctx.stroke();
    ctx.fillStyle = '#77603c'; // the platform
    ctx.fillRect(x - 13, y - 40, 26, 5);
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 13, y - 40); ctx.lineTo(x - 13, y - 47); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 13, y - 40); ctx.lineTo(x + 13, y - 47); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 13, y - 47); ctx.lineTo(x + 13, y - 47); ctx.stroke();
    // the lamp itself, hooded iron and a steady flame
    ctx.fillStyle = '#2c3036';
    ctx.fillRect(x - 5, y - 56, 10, 12);
    const fl = 1 + Math.sin(S.time * 11 + st.x * 1.9) * 0.12;
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(x - 3, y - 53, 6, 7);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(x, y - 49.5, 1.5 * fl, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a3f45';
    ctx.beginPath(); ctx.moveTo(x - 7, y - 56); ctx.lineTo(x + 7, y - 56); ctx.lineTo(x, y - 61); ctx.closePath(); ctx.fill();
  } else if (st.kind === 'granary') {
    // the granary: a squat storehouse on stilts, sacks at its feet and a
    // roof that has opinions about rain
    shadow(ctx, x, y + 6, 24, 6);
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 16, y + 6); ctx.lineTo(x - 16, y - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 16, y + 6); ctx.lineTo(x + 16, y - 2); ctx.stroke();
    ctx.fillStyle = '#8a6f4d';
    ctx.fillRect(x - 21, y - 24, 42, 22);
    ctx.strokeStyle = 'rgba(60,44,24,0.55)'; ctx.lineWidth = 1.6;
    for (const oy of [-16, -8]) { ctx.beginPath(); ctx.moveTo(x - 21, y + oy); ctx.lineTo(x + 21, y + oy); ctx.stroke(); }
    ctx.fillStyle = '#6e5133'; // the door, barred
    ctx.fillRect(x - 6, y - 20, 12, 18);
    ctx.fillStyle = '#4e351d';
    ctx.fillRect(x - 6, y - 12, 12, 2.4);
    ctx.fillStyle = '#a8895a'; // the roof
    ctx.beginPath();
    ctx.moveTo(x - 26, y - 23); ctx.lineTo(x, y - 36); ctx.lineTo(x + 26, y - 23); ctx.lineTo(x + 20, y - 23);
    ctx.lineTo(x, y - 31); ctx.lineTo(x - 20, y - 23); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c9b18a'; // sacks, waiting their turn at the pot
    ctx.beginPath(); ctx.ellipse(x - 14, y + 3, 6, 4.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 15, y + 4, 5, 3.8, 0, 0, Math.PI * 2); ctx.fill();
  } else if (st.kind === 'workshop') {
    // the workshop: a bench, a vice, tools hung in a row, and a roof-tree
    // beam that everything else in the claim quietly leans on
    shadow(ctx, x, y + 6, 24, 6);
    ctx.fillStyle = '#77603c';
    ctx.fillRect(x - 22, y - 26, 44, 5); // the back board
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 20, y + 5); ctx.lineTo(x - 20, y - 21); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 20, y + 5); ctx.lineTo(x + 20, y - 21); ctx.stroke();
    ctx.strokeStyle = '#c8ccd4'; ctx.lineWidth = 1.8; // the tools, hung by their shapes
    ctx.beginPath(); ctx.moveTo(x - 13, y - 23); ctx.lineTo(x - 13, y - 15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 3, y - 23); ctx.lineTo(x - 3, y - 16); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 8, y - 19, 3.4, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#6e5133'; // the bench
    ctx.fillRect(x - 23, y - 6, 46, 5);
    ctx.fillStyle = '#4e351d';
    ctx.fillRect(x - 19, y - 1, 5, 7); ctx.fillRect(x + 14, y - 1, 5, 7);
    ctx.fillStyle = '#8a6f4d'; // work in progress: a half-mended something
    ctx.fillRect(x - 8, y - 10, 15, 4);
    ctx.fillStyle = '#a8895a';
    ctx.beginPath();
    ctx.moveTo(x - 27, y - 25); ctx.lineTo(x, y - 37); ctx.lineTo(x + 27, y - 25); ctx.lineTo(x + 21, y - 25);
    ctx.lineTo(x, y - 32); ctx.lineTo(x - 21, y - 25); ctx.closePath(); ctx.fill();
  } else if (st.kind === 'infirmary') {
    // the infirmary: white-washed walls under a plain roof, a red cross of
    // dyed cloth over the door, and a bench for whoever is waiting to mend
    shadow(ctx, x, y + 6, 24, 6);
    ctx.fillStyle = '#d8d2c2';
    ctx.fillRect(x - 21, y - 22, 42, 24);
    ctx.strokeStyle = 'rgba(90,84,70,0.5)'; ctx.lineWidth = 1.4;
    ctx.strokeRect(x - 21, y - 22, 42, 24);
    ctx.fillStyle = '#5d7a8a'; // the door, painted the shrine's blue
    ctx.fillRect(x - 5, y - 18, 10, 20);
    ctx.fillStyle = '#b03a30'; // the cross, two strips of dyed cloth
    ctx.fillRect(x - 1.8, y - 30, 3.6, 11);
    ctx.fillRect(x - 5.4, y - 26.4, 10.8, 3.6);
    ctx.fillStyle = '#8a6f4d';
    ctx.beginPath();
    ctx.moveTo(x - 26, y - 21); ctx.lineTo(x, y - 33); ctx.lineTo(x + 26, y - 21); ctx.lineTo(x + 20, y - 21);
    ctx.lineTo(x, y - 28); ctx.lineTo(x - 20, y - 21); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e5133'; // the waiting bench
    ctx.fillRect(x + 10, y - 2, 13, 3);
  } else if (st.kind === 'totem') {
    // the ward totem: a carved post of faces, each one sterner than the
    // last, with the topmost wearing a ring of pale ward-stones
    shadow(ctx, x, y + 4, 11, 4);
    ctx.fillStyle = '#6e5133';
    ctx.fillRect(x - 5, y - 30, 10, 34);
    ctx.fillStyle = '#7d5c39';
    ctx.fillRect(x - 5, y - 30, 10, 3);
    ctx.fillRect(x - 5, y - 19, 10, 3);
    ctx.fillStyle = '#2c2118'; // eyes, carved and filled with ash
    for (const oy of [-26, -15]) {
      ctx.fillRect(x - 3.2, y + oy, 2.2, 2.2);
      ctx.fillRect(x + 1, y + oy, 2.2, 2.2);
    }
    ctx.strokeStyle = '#2c2118'; ctx.lineWidth = 1.6; // a mouth that disapproves of the dark
    ctx.beginPath(); ctx.moveTo(x - 2.6, y - 10); ctx.lineTo(x + 2.6, y - 10); ctx.stroke();
    const pulse = 0.55 + Math.sin(S.time * 2.2 + st.x) * 0.3;
    ctx.fillStyle = `rgba(154,134,224,${(0.5 + pulse * 0.4).toFixed(3)})`; // the ward-stones breathe violet
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.5;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 6.4, y - 33 + Math.sin(a) * 2.6, 1.7, 0, Math.PI * 2); ctx.fill();
    }
  } else if (st.kind === 'ballista') {
    // the sentry ballista: a low frame, two bent arms, and a bolt laid in
    // the groove, patient as a held breath
    shadow(ctx, x, y + 5, 19, 5);
    ctx.fillStyle = '#5d4028';
    ctx.fillRect(x - 15, y - 2, 30, 6);
    ctx.strokeStyle = '#4e351d'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 12, y + 4); ctx.lineTo(x - 8, y - 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 12, y + 4); ctx.lineTo(x + 8, y - 8); ctx.stroke();
    ctx.strokeStyle = '#7d5c39'; ctx.lineWidth = 3; // the arms
    ctx.beginPath(); ctx.moveTo(x - 3, y - 12); ctx.quadraticCurveTo(x - 16, y - 16, x - 18, y - 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 3, y - 12); ctx.quadraticCurveTo(x + 16, y - 16, x + 18, y - 8); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,235,220,0.75)'; ctx.lineWidth = 1.2; // the string
    ctx.beginPath(); ctx.moveTo(x - 18, y - 8); ctx.lineTo(x, y - 11); ctx.lineTo(x + 18, y - 8); ctx.stroke();
    ctx.strokeStyle = '#c8ccd4'; ctx.lineWidth = 2.2; // the bolt in its groove
    ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x, y - 19); ctx.stroke();
    ctx.fillStyle = '#eef1f5';
    ctx.beginPath(); ctx.moveTo(x - 2.4, y - 19); ctx.lineTo(x, y - 24); ctx.lineTo(x + 2.4, y - 19); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a3f45'; // the windlass
    ctx.beginPath(); ctx.arc(x, y - 1, 3.4, 0, Math.PI * 2); ctx.fill();
  } else if (st.kind === 'bell') {
    // the alarm bell: a post, a crossbar, and a brass bell that has exactly
    // one thing to say each night — and says it to the whole Hollow
    shadow(ctx, x, y + 4, 11, 4);
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x, y - 26); ctx.stroke();
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(x - 10, y - 26); ctx.lineTo(x + 10, y - 26); ctx.stroke();
    ctx.strokeStyle = '#8a6f4d'; ctx.lineWidth = 1.6; // the rope, waiting for the night to pull it
    ctx.beginPath(); ctx.moveTo(x + 7, y - 20); ctx.lineTo(x + 7, y - 6); ctx.stroke();
    const swing = S.bellBuffT > 0 ? Math.sin(S.time * 9) * 2.4 : 0; // still swinging, while its word lasts
    ctx.save();
    ctx.translate(x, y - 25);
    ctx.rotate(swing * 0.06);
    ctx.fillStyle = '#c9a83d';
    ctx.beginPath(); ctx.arc(0, 3, 6.4, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(-6.4, 2.4, 12.8, 2.6);
    ctx.fillStyle = '#e8cc6a';
    ctx.fillRect(-7.4, 5, 14.8, 2);
    ctx.fillStyle = '#8a6f1d';
    ctx.beginPath(); ctx.arc(0, 8.4, 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (st.kind === 'ditch') {
    // the spike ditch: a dug trench of earth and teeth, wider than the trap
    // and lower than everything — bright stakes while its settings last,
    // snapped stubs for every crossing it has already argued with
    shadow(ctx, x, y + 4, 24, 5);
    ctx.fillStyle = '#3d2f1e';
    ctx.beginPath(); ctx.ellipse(x, y, 23, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c2114';
    ctx.beginPath(); ctx.ellipse(x, y, 19, 6.4, 0, 0, Math.PI * 2); ctx.fill();
    const teeth = st.charges === undefined ? 14 : st.charges;
    for (let i = 0; i < 7; i++) {
      const tx = x - 15 + i * 5;
      if (i * 2 < teeth) {
        ctx.fillStyle = '#c8ccd4';
        ctx.beginPath(); ctx.moveTo(tx - 2, y + 1); ctx.lineTo(tx, y - 8); ctx.lineTo(tx + 2, y + 1); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = '#5a5148';
        ctx.beginPath(); ctx.moveTo(tx - 1.8, y + 1); ctx.lineTo(tx, y - 3); ctx.lineTo(tx + 1.8, y + 1); ctx.closePath(); ctx.fill();
      }
    }
  } else if (st.kind === 'garden') {
    // the garden plot: turned earth in rows, and whatever the claim has
    // raised on it — a green cap, a red bush, or bare patience while the
    // next crop is still underground. Outside the claim it lies dormant.
    shadow(ctx, x, y + 4, 18, 5);
    const claimed = S.structures.some((a) => TERRITORY_ANCHOR_KINDS.has(a.kind)
      && Math.hypot(st.x - a.x, st.y - a.y) < (a.kind === 'tower' ? TOWER_TERRITORY_R : TERRITORY_R));
    ctx.fillStyle = claimed ? '#4c3a22' : '#3a3230';
    rr(ctx, x - 17, y - 7, 34, 14, 4); ctx.fill();
    ctx.strokeStyle = claimed ? '#6e5133' : '#55483e'; ctx.lineWidth = 1.6;
    for (const oy of [-3.4, 0.6, 4.6]) { ctx.beginPath(); ctx.moveTo(x - 14, y + oy); ctx.lineTo(x + 14, y + oy); ctx.stroke(); }
    if (st.crop === 'mushroom') {
      ctx.fillStyle = '#4e7a68';
      ctx.beginPath(); ctx.arc(x - 4, y - 6, 6.4, Math.PI, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 6, y - 4, 4.6, Math.PI, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7fe8c8';
      ctx.beginPath(); ctx.arc(x - 5.4, y - 9.6, 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 5, y - 7.4, 1, 0, Math.PI * 2); ctx.fill();
    } else if (st.crop === 'berry') {
      ctx.fillStyle = '#3c6e35';
      ctx.beginPath(); ctx.arc(x - 6, y - 4, 6.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 5, y - 5, 7.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y - 1, 6.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d63b47';
      for (const [ox, oy] of [[-7, -6], [3, -9], [7, -2], [-2, -3]]) {
        ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.9, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // still growing: a green whisper above the rows, taller as the crop
      // nears — or nothing at all, while the plot lies outside the claim
      const frac = claimed && st.growT !== undefined ? Math.max(0, 1 - st.growT / 26) : 0;
      if (frac > 0.05) {
        ctx.strokeStyle = '#7dd87d'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        for (const ox of [-8, 0, 8]) {
          ctx.beginPath(); ctx.moveTo(x + ox, y - 2);
          ctx.quadraticCurveTo(x + ox + 1.6, y - 2 - 6 * frac, x + ox + 3, y - 3 - 7 * frac); ctx.stroke();
        }
      }
    }
  } else if (st.kind === 'feast') {
    // the Keeper's Feast: a low table laid for whoever the night brings —
    // roast, cake and pie under one cloth, and candles that mean it
    shadow(ctx, x, y + 5, 22, 6);
    ctx.fillStyle = '#5d4028';
    ctx.fillRect(x - 20, y - 2, 40, 4);
    ctx.fillStyle = '#e8e2d2'; // the cloth
    ctx.fillRect(x - 21, y - 8, 42, 7);
    ctx.fillStyle = '#a34d1f'; // the roast, centre stage
    ctx.beginPath(); ctx.ellipse(x - 8, y - 9, 6.4, 3.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c97e35'; // the cake
    rr(ctx, x + 3, y - 12, 9, 5, 1.6); ctx.fill();
    ctx.fillStyle = '#e8a856'; // the pie
    ctx.beginPath(); ctx.arc(x + 14, y - 8, 4.2, 0, Math.PI * 2); ctx.fill();
    const fl = 1 + Math.sin(S.time * 10 + st.x) * 0.12;
    ctx.fillStyle = '#e86a17'; // two candles, keeping the table honest
    for (const ox of [-16, 18]) {
      ctx.beginPath();
      ctx.moveTo(x + ox - 1.6, y - 10); ctx.quadraticCurveTo(x + ox, y - 16 * fl, x + ox + 1.6, y - 10);
      ctx.quadraticCurveTo(x + ox, y - 8.6, x + ox - 1.6, y - 10); ctx.fill();
    }
    if (st.serveT !== undefined) { // its hours, draining like the bait's
      ctx.strokeStyle = 'rgba(240,178,122,0.6)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(x, y - 4, 15, -Math.PI / 2, -Math.PI / 2 + (Math.max(0, st.serveT) / 150) * Math.PI * 2); ctx.stroke();
    }
  } else { // shelter — a lean-to
    shadow(ctx, x, y + 5, 46, 9);
    ctx.fillStyle = '#8a6f4d';
    ctx.fillRect(x - 42, y - 2, 84, 8); // ground mat
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 40, y + 2); ctx.lineTo(x - 34, y - 34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 40, y + 2); ctx.lineTo(x + 34, y - 34); ctx.stroke();
    ctx.fillStyle = '#77603c';
    ctx.beginPath();
    ctx.moveTo(x - 50, y - 26); ctx.lineTo(x + 44, y - 40); ctx.lineTo(x + 50, y - 28); ctx.lineTo(x - 42, y - 14);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,44,24,0.65)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const t = i / 3 + 0.14;
      ctx.beginPath();
      ctx.moveTo(x - 50 + 94 * t, y - 26 - 14 * t + 3);
      ctx.lineTo(x - 42 + 92 * t, y - 14 - 14 * t + 3);
      ctx.stroke();
    }
    ctx.fillStyle = '#4c3a22';
    ctx.beginPath();
    ctx.moveTo(x - 34, y - 32); ctx.lineTo(x + 34, y - 32); ctx.lineTo(x + 40, y + 2); ctx.lineTo(x - 40, y + 2);
    ctx.closePath(); ctx.fill();
    if (S.darkness > 0.25) { // the shelter's warded ring shows at night
      ctx.strokeStyle = `rgba(255,214,130,${0.16 * S.darkness})`;
      ctx.setLineDash([7, 9]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, LIGHT.shelter, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  drawStructHp(ctx, S, st, x, y);
}

// '#rrggbb' + an alpha, as a paint — for the aura and the lantern's temper.
const hexA = (hex, a) => {
  const n = parseInt((hex || '#ffd98a').slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

function drawPlayerVector(ctx, S, cam) {
  const p = S.player;
  const x = p.x - cam.x, y = p.y - cam.y;
  const blink = p.invuln > 0 && Math.floor(S.time * 14) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.45;
  // the attunement, worn as weather: a soft aura in the temper's colour,
  // breathing with the lantern (part 4)
  const attCol = ELEMENT_COLORS[S.attune || 'fire'] || '#ffd98a';
  const auraR = 25 + Math.sin(S.time * 2.4) * 1.6;
  const ag = ctx.createRadialGradient(x, y - 10, 2, x, y - 10, auraR);
  ag.addColorStop(0, hexA(attCol, 0.20));
  ag.addColorStop(1, hexA(attCol, 0));
  ctx.fillStyle = ag;
  ctx.beginPath(); ctx.arc(x, y - 10, auraR, 0, Math.PI * 2); ctx.fill();
  shadow(ctx, x, y + 10, 13, 5);
  const step = p.moving ? Math.sin(p.walk * 2.4) * 4 : 0;
  ctx.fillStyle = '#26343a';
  ctx.fillRect(x - 6, y + 2 + Math.max(0, step), 5, 9);
  ctx.fillRect(x + 2, y + 2 + Math.max(0, -step), 5, 9);
  // the body rides above the legs: a walk's rise and fall, or an idle breath
  const bob = p.moving ? Math.abs(Math.sin(p.walk * 2.4)) * 1.3 : Math.sin(S.time * 2) * 0.5;
  ctx.save();
  ctx.translate(0, -bob);
  // cloak — its colour is the calling's, now: every path dyes its wool
  const clsDef = S.cls && CLASS_BY_ID[S.cls];
  ctx.fillStyle = (clsDef && clsDef.cloak) || '#2f5f5a';
  ctx.beginPath();
  ctx.moveTo(x - 10, y + 6); ctx.quadraticCurveTo(x - 11, y - 12, x - 5, y - 15);
  ctx.lineTo(x + 5, y - 15); ctx.quadraticCurveTo(x + 11, y - 12, x + 10, y + 6);
  ctx.quadraticCurveTo(x, y + 10, x - 10, y + 6); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.3; ctx.stroke();
  // the calling's trim, worn at the hem and down the front — the path's own colour
  if (clsDef) {
    ctx.strokeStyle = clsDef.color; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(x - 9.4, y + 5.6); ctx.quadraticCurveTo(x, y + 9.6, x + 9.4, y + 5.6);
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y - 12.4); ctx.lineTo(x, y + 7.4); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // armour worn over the cloak tints the chest: bark, frost-mail, fen-hide
  // or dawnplate — the Keeper's Cloak is itself, and shows nothing over it
  const armId = S.gear && S.gear.armour;
  const ARMOUR_TINT = {
    barkplate: ['#7a5a34', '#96754a'], frostweave: ['#a8c4de', '#d3e4f2'],
    'lurker-hide': ['#5d7a44', '#74925a'], dawnplate: ['#cfc088', '#ece0ac'],
  };
  if (armId && ARMOUR_TINT[armId]) {
    const [plate, plateTop] = ARMOUR_TINT[armId];
    ctx.fillStyle = plate;
    ctx.beginPath();
    ctx.moveTo(x - 6.8, y - 12); ctx.lineTo(x + 6.8, y - 12);
    ctx.lineTo(x + 5.8, y + 3); ctx.quadraticCurveTo(x, y + 5.4, x - 5.8, y + 3);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = plateTop;
    ctx.fillRect(x - 6.8, y - 12, 13.6, 2.6);
    ctx.strokeStyle = 'rgba(30,24,18,0.5)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x - 6.4, y - 4); ctx.lineTo(x + 6.4, y - 4); ctx.stroke();
  }
  // the Mantle, when it is the armour worn: beacon-cloth that warms as
  // the regalia wakes — slate at Dormant, gold at Dawnforged
  if (armId === 'keeper-mantle') {
    const MANTLE_TINT = [['#6a5a72', '#857490'], ['#7a5a52', '#9a7a68'], ['#8a6a4a', '#c9a86a'], ['#a8842e', '#ffd98a']];
    const [plate, plateTop] = MANTLE_TINT[S.relicTier || 0];
    ctx.fillStyle = plate;
    ctx.beginPath();
    ctx.moveTo(x - 6.8, y - 12); ctx.lineTo(x + 6.8, y - 12);
    ctx.lineTo(x + 5.8, y + 3); ctx.quadraticCurveTo(x, y + 5.4, x - 5.8, y + 3);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = plateTop;
    ctx.fillRect(x - 6.8, y - 12, 13.6, 2.6);
    if ((S.relicTier || 0) >= 2) { // at Radiant and beyond, the cloth itself glows faintly
      ctx.fillStyle = 'rgba(255,220,130,0.35)';
      ctx.beginPath(); ctx.arc(x, y - 5, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.fillStyle = '#c8402f'; // scarf
  ctx.fillRect(x - 6, y - 12.5, 12, 4);
  // hood + face, in the chibi grammar: the hood a rim behind a great
  // round head, and the keeper's own hair worn as they chose to be —
  // long falls for the keeper as a woman, a short crop for the man
  ctx.fillStyle = '#274e4a';
  ctx.beginPath(); ctx.arc(x, y - 19.5, 10.8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.3; ctx.stroke();
  headBall(ctx, x, y - 19, 9.2, '#e8c39a');
  const female = S.gender !== 'm'; // the staged keeper, and the default, is the woman
  if (female) {
    ctx.fillStyle = '#4a3226'; // long hair: a fringe, and two falls over the shoulders
    ctx.beginPath(); ctx.arc(x, y - 21.2, 9.5, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
    ctx.fillRect(x - 10.2, y - 21, 3.4, 17);
    ctx.fillRect(x + 6.8, y - 21, 3.4, 17);
    ctx.beginPath(); ctx.arc(x - 8.5, y - 4, 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 8.5, y - 4, 1.7, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = '#4a3226'; // a short crop, combed back from the brow
    ctx.beginPath(); ctx.arc(x, y - 21.4, 9.5, Math.PI * 0.98, Math.PI * 2.02); ctx.fill();
    ctx.fillRect(x - 9.4, y - 21.4, 2.4, 5);
    ctx.fillRect(x + 7, y - 21.4, 2.4, 5);
  }
  chibiFace(ctx, x, y - 19, 9.2, p.dir, { iris: '#3a5a54' });
  // lantern, held out to the facing side
  const lx = x + p.dir * 13, ly = y - 6 + (p.moving ? Math.sin(p.walk * 2.4) * 1.6 : Math.sin(S.time * 2) * 0.8);
  ctx.strokeStyle = '#3a3f45'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + p.dir * 7, y - 10); ctx.lineTo(lx, ly - 5); ctx.stroke();
  ctx.fillStyle = '#3a3f45';
  ctx.fillRect(lx - 4, ly - 5, 8, 11);
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(lx - 2.4, ly - 2.6, 4.8, 6);
  ctx.fillStyle = '#fff3c4';
  ctx.fillRect(lx - 1.2, ly - 1.2, 2.4, 3);
  // the weapon, carried in the other hand — and, mid-swing, riding the
  // arc of the blow itself, turned to point the way the blow is travelling
  const wg = S.gear && S.gear.weapon && GEAR[S.gear.weapon];
  if (wg && wg.relic && p.swingT <= 0) { // the Arm, at rest, still smoulders in its temper — warmer as it wakes
    const tierGlow = [0.10, 0.16, 0.24, 0.34][S.relicTier || 0];
    const wg2 = ctx.createRadialGradient(x - p.dir * 11, y - 1, 1, x - p.dir * 11, y - 1, 13);
    wg2.addColorStop(0, hexA(ELEMENT_COLORS[wg.elem] || '#ffd98a', tierGlow));
    wg2.addColorStop(1, hexA(ELEMENT_COLORS[wg.elem] || '#ffd98a', 0));
    ctx.fillStyle = wg2;
    ctx.beginPath(); ctx.arc(x - p.dir * 11, y - 1, 13, 0, Math.PI * 2); ctx.fill();
  }
  if (wg && p.swingT <= 0) drawWeaponShape(ctx, wg.type, wg.elem, x - p.dir * 11, y - 1, 1.05);
  if (p.swingT > 0) {
    const sa = p.swingAng || 0;
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.swingT / 0.18) * 0.75;
    ctx.strokeStyle = ELEMENT_COLORS[p.swingElem] || '#ffe9a8';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y - 4, 30, sa - 0.95, sa + 0.95); ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x, y - 4, 23, sa - 0.8, sa + 0.8); ctx.stroke();
    ctx.restore();
    if (wg) { // the shapes point up-right in their own frame; a quarter-turn and the swing's angle aims them
      ctx.save();
      ctx.translate(x, y - 4);
      ctx.rotate(sa + Math.PI / 4);
      drawWeaponShape(ctx, wg.type, wg.elem, 25, 0, 1.15);
      ctx.restore();
    }
  }
  ctx.restore(); // the body's bob
  ctx.restore();
}

function drawShadeVector(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  const stalker = sh.kind === 'stalker';
  const bodyCol = stalker ? '#1a1030' : '#0b0b13'; // stalkers wear a violet cast
  const limbCol = stalker ? '#160e2a' : '#0a0a12';
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  const sc = sh.scale ?? 1;
  if (sc !== 1) { ctx.translate(x, y); ctx.scale(sc, sc); ctx.translate(-x, -y); }
  const trot = Math.sin(S.time * 9 + sh.phase) * 3;
  ctx.fillStyle = stalker ? 'rgba(18,10,34,0.35)' : 'rgba(8,8,14,0.35)';
  for (let i = 0; i < 3; i++) { // smoky wisps
    ctx.beginPath();
    ctx.arc(x - dir * (14 + i * 8), y - 8 + Math.sin(S.time * 3 + i * 2 + sh.phase) * 3, 7 - i * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  shadow(ctx, x, y + 8, 20, 5);
  ctx.strokeStyle = limbCol; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const [ox, ph] of [[-11, 0], [-4, 2.1], [6, 2.1], [13, 0]]) {
    const lift = Math.max(0, Math.sin(S.time * 9 + sh.phase + ph)) * 4;
    ctx.beginPath(); ctx.moveTo(x + ox, y + 2); ctx.lineTo(x + ox, y + 10 - lift); ctx.stroke();
  }
  ctx.strokeStyle = limbCol; ctx.lineWidth = 3.4; // tail
  ctx.beginPath();
  ctx.moveTo(x - dir * 20, y - 6);
  ctx.quadraticCurveTo(x - dir * 30, y - 12 + trot, x - dir * 34, y - 4 + trot);
  ctx.stroke();
  ctx.fillStyle = bodyCol; // body — rounder in the new grammar, and outlined against the night
  ctx.beginPath(); ctx.ellipse(x, y - 5, 21, 11.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(70,60,110,0.55)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(x + dir * 19, y - 11, 9.6, 0, Math.PI * 2); ctx.fill(); // head, larger — the grammar spares no one
  ctx.strokeStyle = 'rgba(70,60,110,0.55)'; ctx.lineWidth = 1.3; ctx.stroke();
  ctx.beginPath(); // ears
  ctx.moveTo(x + dir * 14, y - 17); ctx.lineTo(x + dir * 16, y - 25); ctx.lineTo(x + dir * 19, y - 18);
  ctx.moveTo(x + dir * 21, y - 18); ctx.lineTo(x + dir * 24, y - 25); ctx.lineTo(x + dir * 25, y - 16);
  ctx.fill();
  ctx.fillStyle = stalker ? '#8fe8ff' : '#ffb347'; // burning eyes — ice-blue on a stalker, and bigger than they were
  ctx.shadowColor = stalker ? '#4fd2ff' : '#ff9a2e'; ctx.shadowBlur = 7;
  ctx.beginPath(); ctx.arc(x + dir * 22, y - 12, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + dir * 16.5, y - 12, 2, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(x + dir * 21.2, y - 12.9, 0.7, 0, Math.PI * 2); ctx.fill();
  if (sh.flash > 0) { // a bolt's kiss: the dark thing lit from inside, briefly
    ctx.globalAlpha = Math.min(1, sh.flash * 4.5);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 5, 21, 10.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + dir * 19, y - 11, 8, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  }
  ctx.restore();
}

// A Night Wraith: a tattered white shroud with long arms and a face that is
// mostly absence. It moves like laundry in a gale and dies like it, too.
function drawWraithVector(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  const sway = Math.sin(S.time * 3.2 + sh.phase) * 2.2;
  const drift = Math.sin(S.time * 5.1 + sh.phase) * 1.6;
  shadow(ctx, x, y + 9, 15, 4);
  // the long arms, hanging forward and swaying with wants of their own
  ctx.strokeStyle = '#c9cedb'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 7, y - 14 + drift * 0.4);
    ctx.quadraticCurveTo(x + sgn * 13 + sway, y - 2, x + sgn * 11 + sway * 1.4, y + 9 + Math.sin(S.time * 4 + sgn) * 1.6);
    ctx.stroke();
  }
  // the shroud: a pale bell of cloth, torn at the hem into slow tongues
  ctx.fillStyle = '#e3e7ef';
  ctx.beginPath();
  ctx.moveTo(x - 4, y - 30 + drift);
  ctx.quadraticCurveTo(x - 13, y - 22, x - 12.5, y - 6);
  for (let i = 0; i <= 4; i++) {
    const hx = -12.5 + i * 6.2;
    ctx.lineTo(x + hx + Math.sin(S.time * 4.4 + sh.phase + i * 1.9) * 1.6, y + 6 + (i % 2 ? 3.4 : 0));
  }
  ctx.quadraticCurveTo(x + 13, y - 22, x + 4, y - 30 + drift);
  ctx.quadraticCurveTo(x, y - 33.5 + drift, x - 4, y - 30 + drift);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(150,158,178,0.5)'; // the shroud's shaded side
  ctx.beginPath();
  ctx.moveTo(x + 1, y - 30 + drift);
  ctx.quadraticCurveTo(x + 12, y - 22, x + 12.5, y - 6);
  ctx.lineTo(x + 12.5, y + 5); ctx.lineTo(x + 2, y + 4);
  ctx.quadraticCurveTo(x + 3, y - 14, x + 1, y - 30 + drift);
  ctx.closePath(); ctx.fill();
  // the face: a dark hollow — wider in the new grammar — and in it two
  // violet sparks of attention, grown to lamps
  ctx.fillStyle = '#14121f';
  ctx.beginPath(); ctx.ellipse(x + dir * 1.5, y - 23 + drift, 6.6, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b9aef0';
  ctx.shadowColor = '#8a7fd6'; ctx.shadowBlur = 6;
  ctx.beginPath(); ctx.arc(x + dir * 1.5 - 2.6, y - 24 + drift, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + dir * 1.5 + 2.6, y - 24 + drift, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  if (sh.flash > 0) {
    ctx.globalAlpha = Math.min(1, sh.flash * 4.5);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 12, 13, 21, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  }
  ctx.restore();
}

// The Fen Lurker: Mirefen standing up. A moss-humped brute with arms like
// roots and eyes like drowned lanterns, in no hurry at all.
function drawLurkerVector(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  const heave = Math.sin(S.time * 2.2 + sh.phase) * 1.8;
  shadow(ctx, x, y + 10, 32, 8);
  // root-arms, knuckles in the mud
  ctx.strokeStyle = '#26331f'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 22, y - 18 + heave * 0.4);
    ctx.quadraticCurveTo(x + sgn * 31, y - 4, x + sgn * 27, y + 9);
    ctx.stroke();
  }
  ctx.fillStyle = '#77875a';
  ctx.beginPath(); ctx.arc(x - 27, y + 9, 4.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 27, y + 9, 4.6, 0, Math.PI * 2); ctx.fill();
  // the great mossy body, and the hill of its back
  ctx.fillStyle = '#31402a';
  ctx.beginPath(); ctx.ellipse(x, y - 12 + heave * 0.3, 33, 21, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3d4f31';
  ctx.beginPath(); ctx.ellipse(x - dir * 4, y - 24 + heave * 0.3, 22, 12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a7a3a'; // living moss on the old roof
  ctx.beginPath(); ctx.ellipse(x - 10, y - 29 + heave * 0.3, 8, 3.6, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + 9, y - 25 + heave * 0.3, 6, 3, -0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7fae5c';
  ctx.beginPath(); ctx.arc(x - 16, y - 26 + heave * 0.3, 2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 15, y - 31 + heave * 0.3, 1.6, 0, Math.PI * 2); ctx.fill();
  // the head is mostly brow, and the brow is mostly warning
  ctx.fillStyle = '#2a3823';
  ctx.beginPath(); ctx.ellipse(x + dir * 22, y - 16 + heave * 0.3, 12, 9.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(16,22,12,0.6)'; ctx.lineWidth = 1.3; ctx.stroke();
  ctx.fillStyle = '#ffb347';
  ctx.shadowColor = '#ff9a2e'; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.arc(x + dir * 25.4, y - 17 + heave * 0.3, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + dir * 18.4, y - 17.4 + heave * 0.3, 2.1, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  if (sh.flash > 0) {
    ctx.globalAlpha = Math.min(1, sh.flash * 4.5);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 13, 33, 21, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  }
  ctx.restore();
}

// The Frost Revenant: Frostmere's grief, walking upright. A tall bell of
// old snow with arms of rime, a crown of icicles, and eyes lit like deep
// ice from beneath. Frost smokes off it wherever it stands.
function drawRevenantVector(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  const sway = Math.sin(S.time * 2.6 + sh.phase) * 2;
  shadow(ctx, x, y + 9, 14, 4);
  ctx.fillStyle = 'rgba(190,220,245,0.20)'; // its own cold, smoking off it
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + Math.sin(S.time * 1.7 + i * 2.1 + sh.phase) * 9, y + 6 - i * 1.5, 7 - i * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#a9c8de'; ctx.lineWidth = 3.2; ctx.lineCap = 'round'; // the long arms of rime
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 6, y - 16);
    ctx.quadraticCurveTo(x + sgn * 12 + sway, y - 4, x + sgn * 10 + sway * 1.3, y + 8);
    ctx.stroke();
  }
  ctx.fillStyle = '#dfeaf4'; // the robe of old snow, torn into slow points
  ctx.beginPath();
  ctx.moveTo(x - 3, y - 34);
  ctx.quadraticCurveTo(x - 12, y - 24, x - 11, y - 4);
  for (let i = 0; i <= 4; i++) {
    const hx = -11 + i * 5.5;
    ctx.lineTo(x + hx + Math.sin(S.time * 3.4 + sh.phase + i * 1.7) * 1.4, y + 7 + (i % 2 ? 3 : 0));
  }
  ctx.quadraticCurveTo(x + 12, y - 24, x + 3, y - 34);
  ctx.quadraticCurveTo(x, y - 37, x - 3, y - 34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(140,175,205,0.55)'; // the robe's shaded side
  ctx.beginPath();
  ctx.moveTo(x + 1, y - 34);
  ctx.quadraticCurveTo(x + 11, y - 24, x + 11, y - 4);
  ctx.lineTo(x + 11, y + 6); ctx.lineTo(x + 2, y + 5);
  ctx.quadraticCurveTo(x + 3, y - 16, x + 1, y - 34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#bcd9ee'; // a crown of icicles, grown not made
  for (const [ox, h] of [[-5, 7], [-1.5, 10], [2, 8], [5, 5.5]]) {
    ctx.beginPath();
    ctx.moveTo(x + ox - 1.6, y - 33); ctx.lineTo(x + ox, y - 33 - h); ctx.lineTo(x + ox + 1.6, y - 33);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#16222e'; // the face is a hollow the cold looks out of — wider now, and its lamps with it
  ctx.beginPath(); ctx.ellipse(x + dir * 1.5, y - 27, 6, 7.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#9fe8ff';
  ctx.shadowColor = '#4fd2ff'; ctx.shadowBlur = 7;
  ctx.beginPath(); ctx.arc(x + dir * 1.5 - 2.4, y - 28, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + dir * 1.5 + 2.4, y - 28, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  if (sh.flash > 0) {
    ctx.globalAlpha = Math.min(1, sh.flash * 4.5);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 13, 12, 21, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  }
  ctx.restore();
}

// The Dune Stinger: a scorpion the size of a dog, sand over amber, with a
// tail that thinks for itself. Buried, it is only a mound and that tail's
// patient tip — the dunes' way of smiling.
function drawStingerVector(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  if (sh.state === 'buried') {
    ctx.fillStyle = '#c8a468';
    ctx.beginPath(); ctx.ellipse(x, y + 3, 17, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8935a';
    ctx.beginPath(); ctx.ellipse(x - 4, y + 1, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
    const wag = Math.sin(S.time * 2.2 + sh.phase) * 2;
    ctx.strokeStyle = '#8a5a28'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 8, y + 1); ctx.quadraticCurveTo(x + 14, y - 8, x + 11 + wag, y - 13); ctx.stroke();
    ctx.fillStyle = '#5c3a16';
    ctx.beginPath(); ctx.arc(x + 11 + wag, y - 14.5, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  shadow(ctx, x, y + 7, 17, 4.5);
  ctx.strokeStyle = '#7a4e20'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; // legs, three a side, in a hurry
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const lx = x + sgn * (4 + i * 5), ph = i * 1.1 + (sgn > 0 ? 0.5 : 0);
      ctx.beginPath(); ctx.moveTo(lx, y + 1);
      ctx.lineTo(lx + sgn * 7, y + 5 + Math.max(0, Math.sin(S.time * 11 + sh.phase + ph)) * 1.6);
      ctx.stroke();
    }
  }
  for (const sgn of [-1, 1]) { // the claws, held open like an offer
    const cxp = x + dir * 15, cyp = y - 1 + sgn * 6;
    ctx.fillStyle = '#96682c';
    ctx.beginPath(); ctx.ellipse(cxp, cyp, 6, 4, dir * sgn * 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a4e20';
    ctx.beginPath();
    ctx.moveTo(cxp + dir * 4, cyp - 2); ctx.lineTo(cxp + dir * 9, cyp + (sgn > 0 ? 2.5 : -2.5)); ctx.lineTo(cxp + dir * 3, cyp + 2.4);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#a8742f'; // the segmented body, sand over amber — rounder, and outlined
  ctx.beginPath(); ctx.ellipse(x, y - 3, 15, 8.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.3; ctx.stroke();
  ctx.fillStyle = '#c08c3e';
  ctx.beginPath(); ctx.ellipse(x - dir * 2, y - 5, 10, 5.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(90,58,22,0.6)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(x - 6 + i * 5, y - 10); ctx.lineTo(x - 6 + i * 5, y + 3); ctx.stroke();
  }
  const tw = Math.sin(S.time * 3.1 + sh.phase) * 2; // the tail, arched over its back, sting first
  ctx.strokeStyle = '#96682c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x - dir * 13, y - 5);
  ctx.quadraticCurveTo(x - dir * 16, y - 20, x - dir * 2 + tw, y - 24);
  ctx.stroke();
  ctx.fillStyle = '#3d2c12';
  ctx.beginPath();
  ctx.moveTo(x - dir * 2 + tw, y - 24); ctx.lineTo(x + dir * 3 + tw, y - 19); ctx.lineTo(x - dir * 4 + tw, y - 18);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#14100a'; // a row of black beads for eyes — beads no longer: lamps, in the new grammar
  for (const ox of [-2.4, 0, 2.4]) {
    ctx.beginPath(); ctx.arc(x + dir * 11 + ox * 0.4, y - 6 + Math.abs(ox) * 0.5, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(x + dir * 11 - 0.5, y - 6.7, 0.55, 0, Math.PI * 2); ctx.fill();
  if (sh.flash > 0) {
    ctx.globalAlpha = Math.min(1, sh.flash * 4.5);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 4, 16, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  }
  ctx.restore();
}

// The Mire Spitter: Mirefen squatting. A mottled green mound with eyes on
// stalks and a throat sac that swells as the next mouthful of gloom
// gathers — watch the sac, and you know when to step aside.
function drawSpitterVector(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  shadow(ctx, x, y + 8, 19, 5);
  const heave = Math.sin(S.time * 2.8 + sh.phase) * 1.4;
  ctx.fillStyle = '#3d5230'; // the squat legs, folded under it like a stool's
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(x + sgn * 14, y + 5, 7, 4.4, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#4a6338'; // the great mottled body, outlined against the fen
  ctx.beginPath(); ctx.ellipse(x, y - 6 + heave * 0.3, 20, 13.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(18,26,12,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = '#5d7a44';
  ctx.beginPath(); ctx.ellipse(x - 5, y - 11 + heave * 0.3, 11, 6, -0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6f9152'; // warts, each one earned
  for (const [ox, oy, r] of [[-11, -8, 2.4], [3, -14, 2], [10, -6, 2.8], [-2, -4, 1.7]]) {
    ctx.beginPath(); ctx.arc(x + ox, y + oy + heave * 0.3, r, 0, Math.PI * 2); ctx.fill();
  }
  const swell = sh.spitCd !== undefined ? clamp01(1 - sh.spitCd / 0.7) : 0; // the sac, gathering
  ctx.fillStyle = '#8fae5c';
  ctx.beginPath();
  ctx.ellipse(x + dir * 13, y - 2 + heave * 0.3, 5 + swell * 4.5, 4.4 + swell * 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3d5230'; ctx.lineWidth = 3; ctx.lineCap = 'round'; // eyes on short stalks
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(x + sgn * 5, y - 15 + heave * 0.3); ctx.lineTo(x + sgn * 6, y - 21 + heave * 0.3); ctx.stroke();
  }
  for (const sgn of [-1, 1]) { // stalk-eyes in the full grammar now: white, iris, highlight
    ctx.fillStyle = '#f4f2dc';
    ctx.beginPath(); ctx.arc(x + sgn * 6, y - 22 + heave * 0.3, 3.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d8c95c';
    ctx.beginPath(); ctx.arc(x + sgn * 6 + dir * 0.8, y - 22 + heave * 0.3, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#141a10';
    ctx.beginPath(); ctx.arc(x + sgn * 6 + dir * 1.2, y - 22 + heave * 0.3, 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(x + sgn * 6 - 0.8, y - 23.2 + heave * 0.3, 0.7, 0, Math.PI * 2); ctx.fill();
  }
  if (sh.flash > 0) {
    ctx.globalAlpha = Math.min(1, sh.flash * 4.5);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 6, 20, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  }
  ctx.restore();
}

// The Ember Hulk: a mountain that walks. Basalt shoulders, cracks where
// the ember shows through, arms like felled trees — raised high, with the
// ground itself ringed in warning, while its slam gathers.
function drawHulkVector(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  const heave = Math.sin(S.time * 1.6 + sh.phase) * 2;
  const tele = sh.telegraph > 0;
  if (tele) { // the ground itself is warned, in the bomb-maker's own grammar
    const k = 1 - Math.max(0, sh.telegraph) / 0.7;
    ctx.fillStyle = `rgba(240,110,50,${(0.08 + k * 0.14).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(x, y, 125, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,150,70,${(0.4 + k * 0.55).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(x, y, 125, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,160,0.85)';
    ctx.beginPath(); ctx.arc(x, y, 125 * k, 0, Math.PI * 2); ctx.stroke();
  }
  shadow(ctx, x, y + 14, 44, 10);
  ctx.strokeStyle = '#241d18'; ctx.lineWidth = 13; ctx.lineCap = 'round'; // arms like felled trees
  for (const sgn of [-1, 1]) {
    const handY = tele ? y - 52 : y + 12 + heave * 0.4;
    ctx.beginPath();
    ctx.moveTo(x + sgn * 30, y - 26 + heave * 0.3);
    ctx.quadraticCurveTo(x + sgn * 44, tele ? y - 44 : y - 8, x + sgn * 40, handY);
    ctx.stroke();
    ctx.fillStyle = '#2e2620';
    ctx.beginPath(); ctx.arc(x + sgn * 40, handY, 8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#2b241f'; // the mountain of it — even a mountain gets the outline
  ctx.beginPath(); ctx.ellipse(x, y - 18 + heave * 0.3, 42, 29, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(10,8,6,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#362c25';
  ctx.beginPath(); ctx.ellipse(x - dir * 6, y - 34 + heave * 0.3, 28, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = tele ? '#ff9a3d' : '#e86a17'; ctx.lineWidth = 2; // the cracks, where the ember shows
  ctx.shadowColor = '#ff7a1e'; ctx.shadowBlur = tele ? 12 : 7;
  ctx.beginPath(); ctx.moveTo(x - 14, y - 30 + heave * 0.3); ctx.lineTo(x - 4, y - 16 + heave * 0.3); ctx.lineTo(x - 10, y - 4 + heave * 0.3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 10, y - 34 + heave * 0.3); ctx.lineTo(x + 5, y - 20 + heave * 0.3); ctx.lineTo(x + 13, y - 8 + heave * 0.3); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y - 14 + heave * 0.3, 4.4, 0, Math.PI * 2); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#241d18'; // the head: mostly jaw, sunk between the shoulders
  ctx.beginPath(); ctx.ellipse(x + dir * 26, y - 24 + heave * 0.3, 13, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffb347';
  ctx.shadowColor = '#ff9a2e'; ctx.shadowBlur = 9;
  ctx.beginPath(); ctx.arc(x + dir * 30, y - 26 + heave * 0.3, 2.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + dir * 22, y - 26.6 + heave * 0.3, 2.3, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  { // the Hollow should know how much mountain is left
    const w = 74, bx = x - w / 2, by = y - 68 + heave * 0.3;
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,8,10,0.6)';
    ctx.fillText('EMBER HULK', x + 1, by - 3);
    ctx.fillStyle = '#ffd9b0';
    ctx.fillText('EMBER HULK', x, by - 4);
    rr(ctx, bx, by, w, 6, 3);
    ctx.fillStyle = 'rgba(8,10,14,0.66)'; ctx.fill();
    const frac = Math.max(0, sh.hp / sh.maxHp);
    if (frac > 0) {
      rr(ctx, bx + 1, by + 1, (w - 2) * frac, 4, 2);
      ctx.fillStyle = '#e86a17'; ctx.fill();
    }
    ctx.textAlign = 'left';
  }
  if (sh.flash > 0) {
    ctx.globalAlpha = Math.min(1, sh.flash * 4.5);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 18, 42, 28, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  }
  ctx.restore();
}

// ---------------- the Lost Ones, in person -----------------------------------
// One painter per lost soul, hostile or won-over; a wavering one kneels,
// and a converted one walks in a small dawn of her own colour.
function drawLostFigureVector(ctx, S, fig, cam) {
  const def = fig.def;
  const x = fig.x - cam.x, y = fig.y - cam.y;
  const dir = fig.dir >= 0 ? 1 : -1;
  const kneel = fig.state === 'wavering';
  const ky = kneel ? 7 : 0; // kneeling costs a figure seven pixels of pride
  const bob = kneel ? 0 : Math.sin(S.time * 1.9 + fig.phase) * 0.8;
  if (fig.state === 'ally') { // an ally's small dawn
    const glow = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 30);
    glow.addColorStop(0, def.color + '3d');
    glow.addColorStop(1, def.color + '00');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y - 8, 30, 0, Math.PI * 2); ctx.fill();
  }
  shadow(ctx, x, y + 11, 13, 4.4);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.translate(-x, -y);
  if (def.id === 'mireille') drawMireille(ctx, S, x, y, ky, bob, kneel);
  else if (def.id === 'nerissa') drawNerissa(ctx, S, x, y, ky, bob, kneel);
  else drawLilith(ctx, S, x, y, ky, bob, kneel);
  ctx.restore();
  if (fig.flash > 0) { // a bolt's kiss, as with the shades
    ctx.save();
    ctx.globalAlpha = Math.min(1, fig.flash * 4);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 14 + ky, 13, 20, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // the active hunter wears her strength openly, and her name above it
  if (S.lostActive === fig) {
    const w = 58, bx = x - w / 2, by = y - 62 + ky;
    ctx.font = 'bold 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,8,10,0.55)';
    ctx.fillText(def.name.toUpperCase(), x + 1, by - 3);
    ctx.fillStyle = kneel ? '#ffe9a8' : '#f5f0dc';
    ctx.fillText(def.name.toUpperCase(), x, by - 4);
    rr(ctx, bx, by, w, 5.5, 2.7);
    ctx.fillStyle = 'rgba(8,10,14,0.66)'; ctx.fill();
    const frac = Math.max(0, fig.hp / fig.maxHp);
    if (frac > 0) {
      rr(ctx, bx + 1, by + 1, (w - 2) * frac, 3.5, 1.7);
      ctx.fillStyle = kneel ? '#ffd23d' : def.color; ctx.fill();
    }
    ctx.textAlign = 'left';
    if (kneel) { // the universal symbol for "well? say something"
      rr(ctx, x + 14, y - 58 + ky, 22, 16, 6);
      ctx.fillStyle = 'rgba(245,240,220,0.92)'; ctx.fill();
      ctx.fillStyle = '#2c3036';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('…', x + 25, y - 46 + ky);
      ctx.textAlign = 'left';
    }
  }
}

// Borrowed arms, painted plainly: a figure in the answering faction's
// colour, its element worn as a glow at the weapon hand, and its name
// above — guests are introduced. The glade's sprites are small winged
// lights; the Wilds' hedgewitch carries green and a mending sparkle.
function drawAidFigureVector(ctx, S, a, cam) {
  const x = a.x - cam.x, y = a.y - cam.y;
  const dir = a.dir >= 0 ? 1 : -1;
  const bob = Math.sin(S.time * 2.1 + a.phase * 3) * 0.8;
  const glow = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 28);
  glow.addColorStop(0, a.color + '3d');
  glow.addColorStop(1, a.color + '00');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - 8, 28, 0, Math.PI * 2); ctx.fill();
  ctx.font = '8.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8,8,10,0.55)';
  ctx.fillText(a.aidName, x + 1, y - 39 + bob);
  ctx.fillStyle = a.color;
  ctx.fillText(a.aidName, x, y - 40 + bob);
  ctx.textAlign = 'left';
  if (a.aid === 'glimmer') { // a sprite: a small light with wings, nothing wasted
    shadow(ctx, x, y + 6, 7, 2.6);
    const fl = Math.sin(S.time * 14 + a.phase * 5) * 3;
    ctx.fillStyle = 'rgba(255,235,250,0.75)';
    ctx.beginPath(); ctx.ellipse(x - 6, y - 16 + bob - fl * 0.3, 6, 2.6, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 6, y - 16 + bob - fl * 0.3, 6, 2.6, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = a.color;
    ctx.beginPath(); ctx.arc(x, y - 12 + bob, 5.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6fb';
    ctx.beginPath(); ctx.arc(x, y - 13 + bob, 2.2, 0, Math.PI * 2); ctx.fill();
    return;
  }
  shadow(ctx, x, y + 11, 12, 4.2);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.translate(-x, -y);
  // cloak and body in the faction's colour, cut for war
  ctx.fillStyle = a.color;
  ctx.beginPath();
  ctx.moveTo(x - 6, y - 15 + bob); ctx.lineTo(x + 6, y - 15 + bob);
  ctx.lineTo(x + 8.6, y + 10); ctx.lineTo(x - 8.6, y + 10);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(20,16,24,0.35)';
  ctx.fillRect(x - 8.6, y + 6 + bob * 0.2, 17.2, 4); // the hem, road-worn
  // head and hood — the chibi head, hooded in the faction's colour
  headBall(ctx, x, y - 22 + bob, 8.2, '#e8c39a');
  chibiFace(ctx, x, y - 22 + bob, 8.2, dir, { iris: '#2c2620' });
  ctx.fillStyle = a.color;
  ctx.beginPath(); ctx.arc(x, y - 24.5 + bob, 8.8, Math.PI, Math.PI * 2); ctx.lineTo(x + 8.8, y - 21 + bob); ctx.lineTo(x - 8.8, y - 21 + bob); ctx.closePath(); ctx.fill();
  if (a.aid === 'emberkin') { // small horns: the Kin do not hide what they are
    ctx.strokeStyle = '#5a2c1c'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(x - 5.5, y - 29 + bob); ctx.quadraticCurveTo(x - 9.5, y - 35 + bob, x - 7, y - 37 + bob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 5.5, y - 29 + bob); ctx.quadraticCurveTo(x + 9.5, y - 35 + bob, x + 7, y - 37 + bob); ctx.stroke();
  }
  // the arm and its work: a healer's open hand, or a weapon lit by its element
  ctx.strokeStyle = '#e8c39a'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(x + 4, y - 13 + bob); ctx.lineTo(x + 10, y - 7 + bob); ctx.stroke();
  if (a.healer) {
    ctx.fillStyle = '#a8e6a0';
    const tw = 0.6 + 0.4 * Math.sin(S.time * 3 + a.phase * 4);
    ctx.globalAlpha = tw;
    ctx.fillRect(x + 9, y - 12 + bob, 2, 8); ctx.fillRect(x + 6, y - 9 + bob, 8, 2);
    ctx.globalAlpha = 1;
  } else {
    ctx.strokeStyle = ELEMENT_COLORS[a.elem] || '#ffd98a'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(x + 10, y - 7 + bob); ctx.lineTo(x + 15, y - 16 + bob); ctx.stroke();
    ctx.fillStyle = ELEMENT_COLORS[a.elem] || '#ffd98a';
    ctx.beginPath(); ctx.arc(x + 15, y - 17 + bob, 2.1, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  if (a.flash > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, a.flash * 4);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 14, 12, 19, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// Mireille, the Blood-Elf Huntress: crimson hood, crimson hair, pointed
// ears, and a bow that has never once been decorative.
function drawMireille(ctx, S, x, y, ky, bob, kneel) {
  // the long crimson hair, behind everything
  ctx.fillStyle = '#8e1f2c';
  ctx.beginPath();
  ctx.moveTo(x - 6, y - 24 + ky); ctx.quadraticCurveTo(x - 9, y - 6 + ky, x - 7, y + 8);
  ctx.lineTo(x + 7, y + 8); ctx.quadraticCurveTo(x + 9, y - 6 + ky, x + 6, y - 24 + ky);
  ctx.closePath(); ctx.fill();
  // cloak and dress, huntress-cut
  ctx.fillStyle = '#a52a30';
  ctx.beginPath();
  ctx.moveTo(x - 6.4, y - 14 + ky - bob); ctx.lineTo(x + 6.4, y - 14 + ky - bob);
  ctx.lineTo(x + 9.4, y + 10); ctx.lineTo(x - 9.4, y + 10);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7c1d24';
  ctx.beginPath();
  ctx.moveTo(x - 6.4, y - 14 + ky - bob); ctx.lineTo(x + 6.4, y - 14 + ky - bob);
  ctx.lineTo(x + 4.6, y - 4 + ky); ctx.lineTo(x - 4.6, y - 4 + ky);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#d8b25c'; ctx.lineWidth = 1.5; // a belt of old gold
  ctx.beginPath(); ctx.moveTo(x - 5.2, y - 5 + ky); ctx.lineTo(x + 5.2, y - 5 + ky); ctx.stroke();
  // face, elven-pale, with the ears to prove the bloodline — the chibi
  // head, crimson-crowned
  headBall(ctx, x, y - 20.5 + ky - bob, 8.4, '#f0d7c8');
  ctx.fillStyle = '#f0d7c8';
  ctx.beginPath(); ctx.moveTo(x - 7.6, y - 23.5 + ky); ctx.lineTo(x - 13.4, y - 27 + ky); ctx.lineTo(x - 7, y - 19.5 + ky); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 7.6, y - 23.5 + ky); ctx.lineTo(x + 13.4, y - 27 + ky); ctx.lineTo(x + 7, y - 19.5 + ky); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8e1f2c'; // the hood's shadow and the hair's front fall
  ctx.beginPath(); ctx.arc(x, y - 22.5 + ky - bob, 8.8, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  ctx.fillStyle = '#5d1420';
  ctx.beginPath(); ctx.arc(x, y - 28 + ky - bob, 4, 0, Math.PI * 2); ctx.fill(); // the hood, thrown back
  if (kneel) { // eyes shut in defeat: two small strokes where the lamps were
    ctx.strokeStyle = '#5d1420'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 4.6, y - 20 + ky - bob); ctx.lineTo(x - 1.8, y - 20 + ky - bob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 1.8, y - 20 + ky - bob); ctx.lineTo(x + 4.6, y - 20 + ky - bob); ctx.stroke();
  } else {
    chibiFace(ctx, x, y - 20.5 + ky - bob, 8.4, 1, { iris: '#8e1f2c', mouth: 'flat' }); // eyes sharp in the hunt
  }
  // the bow: raised in the hunt, grounded in defeat
  ctx.strokeStyle = '#4c3220'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  if (kneel) {
    ctx.beginPath(); ctx.moveTo(x + 12, y - 2); ctx.lineTo(x + 13.4, y + 11); ctx.stroke();
    ctx.strokeStyle = 'rgba(230,230,220,0.6)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(x + 12, y - 2); ctx.lineTo(x + 13.4, y + 11); ctx.stroke();
  } else {
    const bx = x + 13, by = y - 10 + ky - bob;
    ctx.beginPath(); ctx.arc(bx, by, 11, -1.15, 1.15); ctx.stroke();
    ctx.strokeStyle = 'rgba(230,230,220,0.75)'; ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(bx + Math.cos(-1.15) * 11, by + Math.sin(-1.15) * 11);
    ctx.lineTo(bx + Math.cos(1.15) * 11, by + Math.sin(1.15) * 11);
    ctx.stroke();
    ctx.strokeStyle = '#e8c39a'; ctx.lineWidth = 2.6; // her bow arm
    ctx.beginPath(); ctx.moveTo(x + 5.6, y - 11 + ky); ctx.lineTo(bx - 2, by + 2); ctx.stroke();
  }
  // a quiver's fletching over her shoulder
  ctx.fillStyle = '#e0564b';
  ctx.beginPath(); ctx.moveTo(x - 8.4, y - 16 + ky); ctx.lineTo(x - 11, y - 20 + ky); ctx.lineTo(x - 6.8, y - 19 + ky); ctx.closePath(); ctx.fill();
}

// Nerissa, the Deep-Sea Siren: hair like a tide coming in, finned ears, and
// a gown that finishes in water rather than cloth. She hovers; the fen and
// the pond are the same country to her.
function drawNerissa(ctx, S, x, y, ky, bob, kneel) {
  const hover = kneel ? 0 : Math.sin(S.time * 2.2 + 1) * 1.6;
  const yy = y + ky + hover * 0.4;
  // the water remembers her passing
  ctx.fillStyle = 'rgba(95,198,192,0.20)';
  ctx.beginPath(); ctx.ellipse(x, y + 10, 15, 4, 0, 0, Math.PI * 2); ctx.fill();
  // the long tide of her hair
  ctx.fillStyle = '#1f6e6a';
  ctx.beginPath();
  ctx.moveTo(x - 6.4, yy - 24); ctx.quadraticCurveTo(x - 10, yy - 4, x - 7.4, yy + 9);
  ctx.quadraticCurveTo(x, yy + 12, x + 7.4, yy + 9);
  ctx.quadraticCurveTo(x + 10, yy - 4, x + 6.4, yy - 24);
  ctx.closePath(); ctx.fill();
  // the gown that finishes in a tail-fin of sea silk
  ctx.fillStyle = '#2b8a84';
  ctx.beginPath();
  ctx.moveTo(x - 5.6, yy - 13); ctx.lineTo(x + 5.6, yy - 13);
  ctx.quadraticCurveTo(x + 4.4, yy + 2, x + 8.6, yy + 9 + Math.sin(S.time * 2.6) * 1.2);
  ctx.quadraticCurveTo(x, yy + 6, x - 8.6, yy + 9 - Math.sin(S.time * 2.6) * 1.2);
  ctx.quadraticCurveTo(x - 4.4, yy + 2, x - 5.6, yy - 13);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5fc6c0';
  ctx.beginPath();
  ctx.moveTo(x - 5.6, yy - 13); ctx.lineTo(x + 5.6, yy - 13);
  ctx.lineTo(x + 3.4, yy - 5); ctx.lineTo(x - 3.4, yy - 5);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d8b25c'; // a drowned court's worth of gold at her throat
  ctx.beginPath(); ctx.arc(x, yy - 11.4, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x - 3.4, yy - 12.4, 1.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 3.4, yy - 12.4, 1.2, 0, Math.PI * 2); ctx.fill();
  // face, and the fins that hear the deep — the chibi head, tide-crowned
  headBall(ctx, x, yy - 20.5, 8.4, '#e9d9c9');
  ctx.fillStyle = 'rgba(95,198,192,0.85)';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 7.2, yy - 22.6);
    ctx.lineTo(x + sgn * 14.6, yy - 26);
    ctx.lineTo(x + sgn * 13, yy - 20.4);
    ctx.lineTo(x + sgn * 14, yy - 17.2);
    ctx.lineTo(x + sgn * 7.4, yy - 18.4);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#2b8a84'; // hair over the brow, wet and shining
  ctx.beginPath(); ctx.arc(x, yy - 22.6, 8.8, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  ctx.fillStyle = '#ffd98a'; // a small shell, worn like a crown she found
  ctx.beginPath(); ctx.arc(x - 6, yy - 28, 2.2, 0, Math.PI * 2); ctx.fill();
  if (kneel) { // eyes shut: the tide, held
    ctx.strokeStyle = '#3a4a4a'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 4.6, yy - 20); ctx.lineTo(x - 1.8, yy - 20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 1.8, yy - 20); ctx.lineTo(x + 4.6, yy - 20); ctx.stroke();
  } else {
    chibiFace(ctx, x, yy - 20.5, 8.4, 1, { iris: '#17323a' });
  }
}

// Lilith, the Ember Imp: four feet of horns, twin-tails and grievance, with
// wings too small for her ambitions and a tail that gives her away.
function drawLilith(ctx, S, x, y, ky, bob, kneel) {
  const yy = y + ky * 0.7;
  ctx.save();
  ctx.translate(x, yy + 8);
  ctx.scale(0.84, 0.84);
  ctx.translate(-x, -(yy + 8));
  // the spade tail, lashing with feeling
  const lash = Math.sin(S.time * 3.4) * 2.4;
  ctx.strokeStyle = '#3a2430'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 6, yy + 4); ctx.quadraticCurveTo(x - 13, yy + 2, x - 12 + lash, yy - 5);
  ctx.stroke();
  ctx.fillStyle = '#3a2430';
  ctx.save();
  ctx.translate(x - 12 + lash, yy - 6); ctx.rotate(0.5 + lash * 0.05);
  ctx.beginPath();
  ctx.moveTo(0, 3); ctx.lineTo(-3.4, -2); ctx.quadraticCurveTo(0, -0.6, 0, -3.6);
  ctx.quadraticCurveTo(0, -0.6, 3.4, -2); ctx.closePath(); ctx.fill();
  ctx.restore();
  // small bat wings, beating at hummingbird ambition
  const flap = kneel ? 0.15 : Math.sin(S.time * 17) * 0.3;
  ctx.fillStyle = 'rgba(58,36,48,0.9)';
  for (const sgn of [-1, 1]) {
    ctx.save();
    ctx.translate(x + sgn * 5, yy - 9);
    ctx.rotate(sgn * (0.5 + flap));
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(sgn * 11, -3.4); ctx.lineTo(sgn * 8.6, 2.4); ctx.lineTo(sgn * 4.6, 0.6); ctx.lineTo(sgn * 3, 3.4);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // twin-tails of ember-orange, tied with grievance and ribbon
  ctx.fillStyle = '#e06a1f';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 4.6, yy - 21);
    ctx.quadraticCurveTo(x + sgn * 11, yy - 14, x + sgn * 9.6, yy - 2 + Math.sin(S.time * 2.4 + sgn) * 1.2);
    ctx.quadraticCurveTo(x + sgn * 5.6, yy - 4, x + sgn * 4.8, yy - 12);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2c2430';
    ctx.beginPath(); ctx.arc(x + sgn * 5.2, yy - 19.6, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e06a1f';
  }
  // the little dress, ember-trimmed and entirely too grand for her
  ctx.fillStyle = '#3a2430';
  ctx.beginPath();
  ctx.moveTo(x - 5.6, yy - 12); ctx.lineTo(x + 5.6, yy - 12);
  ctx.lineTo(x + 8.6, yy + 7); ctx.lineTo(x - 8.6, yy + 7);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#f08a3d'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x - 7.8, yy + 5.8); ctx.lineTo(x + 7.8, yy + 5.8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 5.2, yy - 11.6); ctx.lineTo(x + 5.2, yy - 11.6); ctx.stroke();
  // face, and the horns she is proudest of — a chibi head at imp scale,
  // which is to say: mostly head, entirely grievance
  headBall(ctx, x, yy - 18.5, 8.2, '#f2cfae');
  ctx.fillStyle = '#2c2430';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + sgn * 5, yy - 24.2);
    ctx.quadraticCurveTo(x + sgn * 7.6, yy - 29.6, x + sgn * 10.4, yy - 30.6);
    ctx.quadraticCurveTo(x + sgn * 7.2, yy - 25.8, x + sgn * 7.8, yy - 23.2);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#e06a1f'; // fringe
  ctx.beginPath(); ctx.arc(x, yy - 20.8, 8.5, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  if (kneel) { // eyes shut: plans, paused
    ctx.strokeStyle = '#4a2c1a'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 4.8, yy - 18); ctx.lineTo(x - 1.9, yy - 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 1.9, yy - 18); ctx.lineTo(x + 4.8, yy - 18); ctx.stroke();
  } else {
    chibiFace(ctx, x, yy - 18.5, 8.2, 1, { iris: '#7a1f1f', mouth: 'smug' }); // eyes: amber-red, and full of plans
    ctx.fillStyle = '#fff3c4'; // one small fang, deployed when grinning
    ctx.fillRect(x + 1.4, yy - 13.9, 1.5, 1.9);
  }
  ctx.restore();
}

// What the night throws back: shadow bolts (violet, and colder than they
// look) and ember bombs, whose landing-ring fills with warning.
function drawProjectiles(ctx, S, cam) {
  for (const pr of S.projectiles || []) {
    if (pr.kind === 'shadow') {
      const x = pr.x - cam.x, y = pr.y - cam.y;
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 14);
      glow.addColorStop(0, 'rgba(138,127,214,0.55)');
      glow.addColorStop(1, 'rgba(138,127,214,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2c2450';
      ctx.beginPath(); ctx.arc(x, y, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b9aef0';
      ctx.beginPath(); ctx.arc(x - 1.2, y - 1.2, 1.8, 0, Math.PI * 2); ctx.fill();
    } else if (pr.kind === 'spit') { // the spitter's gloom, flying in person
      const x = pr.x - cam.x, y = pr.y - cam.y;
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 12);
      glow.addColorStop(0, 'rgba(143,174,92,0.55)');
      glow.addColorStop(1, 'rgba(143,174,92,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5d7a44';
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b9d189';
      ctx.beginPath(); ctx.arc(x - 1.2, y - 1.2, 1.6, 0, Math.PI * 2); ctx.fill();
    } else { // a bomb: polite enough to announce where it will bloom
      const x = pr.x - cam.x, y = pr.y - cam.y;
      if (pr.state === 'armed') {
        const k = 1 - Math.max(0, pr.fuse) / 0.7;
        ctx.fillStyle = `rgba(240,110,50,${(0.10 + k * 0.16).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x, y, 48, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(255,150,70,${(0.45 + k * 0.5).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 48, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,220,160,0.8)';
        ctx.beginPath(); ctx.arc(x, y, 48 * k, 0, Math.PI * 2); ctx.stroke();
      }
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 13);
      glow.addColorStop(0, 'rgba(255,170,80,0.6)');
      glow.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f08a3d';
      ctx.beginPath(); ctx.arc(x, y, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// A line out on the pond: from the keeper's hands to the bobber, which
// bobs — and, as the wait runs out, dips.
function drawFishing(ctx, S, cam) {
  const f = S.fishing;
  if (!f) return;
  const px = S.player.x - cam.x, py = S.player.y - cam.y - 8;
  const bx = f.x - cam.x, by = f.y - cam.y;
  ctx.strokeStyle = 'rgba(232,226,210,0.75)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(px + S.player.dir * 10, py - 6);
  ctx.quadraticCurveTo((px + bx) / 2, Math.min(py, by) - 16, bx, by); ctx.stroke();
  const dip = f.t < 0.5 ? Math.sin(S.time * 22) * 1.6 : Math.sin(S.time * 3.2) * 1.1;
  ctx.strokeStyle = 'rgba(232,240,255,0.5)';
  ctx.beginPath(); ctx.ellipse(bx, by, 6 + Math.sin(S.time * 2.4) * 1.4, 2.2, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#e0564b';
  ctx.beginPath(); ctx.arc(bx, by - 1 + dip, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f5f0dc';
  ctx.beginPath(); ctx.arc(bx, by - 2.6 + dip, 2.4, Math.PI, Math.PI * 2); ctx.fill();
}

function drawParticles(ctx, S, cam) {
  for (const pt of S.particles) {
    const a = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.globalAlpha = a;
    ctx.fillRect(pt.x - cam.x - pt.size / 2, pt.y - cam.y - pt.size / 2, pt.size, pt.size);
  }
  // ambient embers ride the same pass: they live beside the lights, so the
  // darkness holes keep them visible; fireflies wait until after the dark.
  // Ash from an emberfall sky rides along too, paler and falling the wrong way.
  if (S.ambient) {
    for (const a of S.ambient) {
      if (a.kind !== 'ember' && a.kind !== 'ash') continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, a.life / a.maxLife)) * 0.9;
      ctx.fillStyle = a.kind === 'ash' ? '#d8c6a8' : '#ffb35c';
      ctx.beginPath(); ctx.arc(a.x - cam.x, a.y - cam.y, a.size, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// Fireflies are drawn after the darkness pass so their glow survives it;
// their strength follows the dark itself, so dawn washes them out.
function drawFireflies(ctx, S, cam) {
  if (!S.ambient || S.darkness <= 0.05) return;
  for (const a of S.ambient) {
    if (a.kind !== 'fly') continue;
    const x = a.x - cam.x, y = a.y - cam.y;
    if (x < -12 || x > VIEW_W + 12 || y < -12 || y > VIEW_H + 12) continue;
    const blink = 0.25 + 0.75 * Math.abs(Math.sin(S.time * 1.4 + a.phase));
    const fade = Math.min(1, a.life) * S.darkness;
    ctx.fillStyle = '#d8f79a';
    ctx.globalAlpha = 0.15 * blink * fade;
    ctx.beginPath(); ctx.arc(x, y, a.size * 3.1, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.85 * blink * fade;
    ctx.beginPath(); ctx.arc(x, y, a.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Moonpetals bloom only in the dark, and are drawn with the fireflies so
// their pale light survives the darkness pass.
function drawMoonpetals(ctx, S, cam) {
  if (!isNightTod(S.tod)) return;
  for (const mp of S.world.moonpetals) {
    if (mp.taken) continue;
    const x = mp.x - cam.x, y = mp.y - cam.y;
    if (x < -30 || x > VIEW_W + 30 || y < -30 || y > VIEW_H + 30) continue;
    const pulse = 0.7 + Math.sin(S.time * 2 + mp.phase) * 0.3;
    const glow = ctx.createRadialGradient(x, y - 3, 1, x, y - 3, 17 * pulse + 5);
    glow.addColorStop(0, 'rgba(190,214,255,0.5)');
    glow.addColorStop(1, 'rgba(190,214,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y - 3, 22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3e6b34'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(x, y + 5); ctx.quadraticCurveTo(x + 1.5, y, x, y - 3); ctx.stroke();
    ctx.fillStyle = '#e8f0ff';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * 3.6, y - 4 + Math.sin(a) * 3.6, 2.9, 1.9, a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y - 4, 1.9, 0, Math.PI * 2); ctx.fill();
  }
}

// The fen's mushrooms answer the dark with a glow of their own — unless
// the keeper has already gathered the cluster, and it is still regrowing.
function drawMushroomGlow(ctx, S, cam) {
  if (S.darkness <= 0.25) return;
  for (const mu of S.world.mushrooms) {
    if (mu.harvested > 0) continue;
    const x = mu.x - cam.x, y = mu.y - cam.y;
    if (x < -30 || x > VIEW_W + 30 || y < -30 || y > VIEW_H + 30) continue;
    const pulse = 0.65 + Math.sin(S.time * 1.8 + mu.phase) * 0.35;
    ctx.fillStyle = `rgba(127,232,200,${(0.16 * pulse * S.darkness).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(x, y - 4, 13 * mu.s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(190,255,230,${(0.75 * pulse * S.darkness).toFixed(3)})`;
    for (let i = 0; i < mu.n; i++) {
      const mx = x + (hash(mu.phase * 31 + i * 7) - 0.5) * 16;
      const my = y + (hash(mu.phase * 47 + i * 11) - 0.5) * 9;
      ctx.beginPath(); ctx.arc(mx, my - 4.4 * mu.s, 1.5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Ember Bolts in flight: small suns with somewhere to be.
// A weapon's silhouette, drawn small at (x, y) pointing up-right, in steel
// with its element worn as a gem. Used in the keeper's hand, on the ground
// where the Hollow dropped it, and in the ledgers.
function drawWeaponShape(ctx, type, elem, x, y, sc = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sc, sc);
  const steel = '#c8ccd4', dark = '#5a6068', col = ELEMENT_COLORS[elem] || '#ffe9a8';
  ctx.lineCap = 'round';
  if (type === 'blade') {
    ctx.strokeStyle = dark; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-4, 5); ctx.lineTo(-1, 2); ctx.stroke();
    ctx.fillStyle = steel;
    ctx.beginPath(); ctx.moveTo(-1.6, 2.6); ctx.lineTo(6.5, -5.5); ctx.lineTo(7.5, -7.5); ctx.lineTo(5.5, -6.8); ctx.lineTo(0.4, 0.6); ctx.closePath(); ctx.fill();
  } else if (type === 'spear') {
    ctx.strokeStyle = '#8a613c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(3.5, -3.5); ctx.stroke();
    ctx.fillStyle = steel;
    ctx.beginPath(); ctx.moveTo(2.8, -2.8); ctx.lineTo(7.6, -7.6); ctx.lineTo(4.4, -1.4); ctx.closePath(); ctx.fill();
  } else if (type === 'bow') {
    ctx.strokeStyle = '#8a613c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 7.5, -1.15, 1.15); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,235,220,0.8)'; ctx.lineWidth = 1;
    const bx = Math.cos(-1.15) * 7.5, by = Math.sin(-1.15) * 7.5;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, -by); ctx.stroke();
  } else if (type === 'staff') {
    ctx.strokeStyle = '#6e5133'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-5.5, 5.5); ctx.lineTo(3.5, -3.5); ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(5, -5, 3.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(4, -6, 1.2, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'dagger') {
    ctx.strokeStyle = dark; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-5, 5); ctx.lineTo(-2.4, 2.4); ctx.stroke();
    ctx.fillStyle = steel;
    ctx.beginPath(); ctx.moveTo(-2.8, 2.8); ctx.lineTo(4.5, -4.5); ctx.lineTo(6.8, -5.2); ctx.lineTo(5.2, -6.8); ctx.lineTo(-0.6, 0.6); ctx.closePath(); ctx.fill();
  } else if (type === 'hammer') {
    ctx.strokeStyle = '#8a613c'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-5, 5); ctx.lineTo(2.5, -2.5); ctx.stroke();
    ctx.fillStyle = dark;
    ctx.fillRect(0.5, -7.5, 6.5, 5);
    ctx.fillStyle = steel;
    ctx.fillRect(0.5, -7.5, 6.5, 1.8);
  } else { // bare hands: a small fist of a thing
    ctx.fillStyle = '#e8c39a';
    ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  if (type !== 'staff') { // the element, worn as a gem at the grip
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(-2.6, 2.6, 1.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Gear lying in the grass where its owner fell: a breathing glow in its
// element's colour, and the thing itself, waiting to be walked over.
function drawDrop(ctx, S, d, cam) {
  const g = GEAR[d.id];
  if (!g) return;
  const x = d.x - cam.x, y = d.y - cam.y;
  const pulse = 0.6 + Math.sin(S.time * 3 + d.phase) * 0.25;
  const col = ELEMENT_COLORS[g.elem] || '#ffd98a';
  const glow = ctx.createRadialGradient(x, y - 4, 1, x, y - 4, 26);
  glow.addColorStop(0, col + '55');
  glow.addColorStop(1, col + '00');
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - 4, 26, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  shadow(ctx, x, y + 3, 10, 3.5);
  if (g.slot === 'weapon') drawWeaponShape(ctx, g.type, g.elem, x, y - 4, 1.15);
  else if (g.slot === 'armour') {
    ctx.fillStyle = '#7a6a4d';
    ctx.beginPath(); ctx.moveTo(x, y - 13); ctx.quadraticCurveTo(x + 8, y - 11, x + 7, y - 4);
    ctx.quadraticCurveTo(x + 6, y + 3, x, y + 5); ctx.quadraticCurveTo(x - 6, y + 3, x - 7, y - 4);
    ctx.quadraticCurveTo(x - 8, y - 11, x, y - 13); ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y - 5, 2, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = col;
    ctx.save(); ctx.translate(x, y - 5); ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4, -4, 8, 8); ctx.restore();
  }
}

// Beast Bait, where the keeper threw it: a glistening lump with a smell
// drawn as a slow green curl — and a thin ring counting its ten seconds.
function drawBait(ctx, S, cam) {
  const b = S.bait;
  const x = b.x - cam.x, y = b.y - cam.y;
  shadow(ctx, x, y + 3, 10, 3.5);
  ctx.fillStyle = '#7a3b2e';
  ctx.beginPath(); ctx.ellipse(x, y, 8, 5.4, 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a34d1f';
  ctx.beginPath(); ctx.ellipse(x - 2, y - 1.6, 4.4, 2.8, 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; // a bone, for honesty's sake
  ctx.beginPath(); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x + 7, y - 6); ctx.stroke();
  ctx.strokeStyle = 'rgba(140,190,110,0.55)'; ctx.lineWidth = 1.4; // the smell, rising in curls
  for (const ox of [-3.4, 2.6]) {
    ctx.beginPath(); ctx.moveTo(x + ox, y - 7);
    ctx.quadraticCurveTo(x + ox + 2.4, y - 11, x + ox, y - 15 - Math.sin(S.time * 2.4 + ox) * 1.4); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(232,163,163,0.6)'; ctx.lineWidth = 1.6; // its ten seconds, draining
  ctx.beginPath(); ctx.arc(x, y - 2, 13, -Math.PI / 2, -Math.PI / 2 + (Math.max(0, b.t) / 10) * Math.PI * 2); ctx.stroke();
}

// A ward candle, set in the grass: a stub of wax, a brass dish, and a
// flame that does not flicker the way honest flames do.
function drawCandle(ctx, S, c, cam) {
  const x = c.x - cam.x, y = c.y - cam.y;
  shadow(ctx, x, y + 3, 7, 2.6);
  ctx.fillStyle = '#8a6f1d';
  ctx.beginPath(); ctx.ellipse(x, y + 2, 6.4, 2.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8e2d2';
  ctx.fillRect(x - 2.6, y - 6, 5.2, 8);
  ctx.fillStyle = '#cfc4a8';
  ctx.fillRect(x - 2.6, y - 6, 5.2, 2);
  const fl = 1 + Math.sin(S.time * 9 + c.x * 2.3) * 0.08; // steadier than a torch: it knows its business
  ctx.fillStyle = '#e86a17';
  ctx.beginPath();
  ctx.moveTo(x - 2, y - 6); ctx.quadraticCurveTo(x, y - 13 * fl, x + 2, y - 6);
  ctx.quadraticCurveTo(x, y - 4.4, x - 2, y - 6); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(x, y - 6.4, 1.1, 0, Math.PI * 2); ctx.fill();
}

// A skill, made visible for the breath it lasts: Flame Wave's fan, Dawn
// Ray's white morning, the Storm Call's three arguments, and the rings the
// Snare, the Grasp and the Gale leave on the air.
function drawSkillFx(ctx, S, cam) {
  const fx = S.skillFx;
  if (!fx) return;
  const p = S.player;
  const x = p.x - cam.x, y = p.y - cam.y - 4;
  const k = Math.max(0, fx.t / (fx.max || 0.35));
  const col = ELEMENT_COLORS[fx.elem] || '#ffe9a8';
  ctx.save();
  if (fx.kind === 'flame') {
    ctx.globalAlpha = 0.4 * k;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, 100, fx.ang - 1.15, fx.ang + 1.15);
    ctx.closePath(); ctx.fill();
  } else if (fx.kind === 'ray') {
    const g = ctx.createRadialGradient(x, y, 4, x, y, 215);
    g.addColorStop(0, `rgba(255,246,200,${(0.5 * k).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,246,200,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 215, 0, Math.PI * 2); ctx.fill();
  } else if (fx.kind === 'storm') {
    ctx.strokeStyle = col; ctx.lineWidth = 2.2;
    ctx.globalAlpha = Math.min(1, k * 1.6);
    for (const pt of fx.pts || []) {
      const px = pt.x - cam.x, py = pt.y - cam.y;
      ctx.beginPath();
      ctx.moveTo(px + 6, py - 64);
      ctx.lineTo(px - 2, py - 34);
      ctx.lineTo(px + 4, py - 32);
      ctx.lineTo(px - 3, py - 6);
      ctx.stroke();
    }
  } else if (fx.kind === 'ring') {
    ctx.globalAlpha = 0.65 * k;
    ctx.strokeStyle = col; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(x, y, fx.r * (1.15 - 0.15 * k), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

function drawBolts(ctx, S, cam) {
  for (const b of S.bolts || []) {
    const x = b.x - cam.x, y = b.y - cam.y;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 15);
    glow.addColorStop(0, 'rgba(255,214,120,0.55)');
    glow.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff8e2';
    ctx.beginPath(); ctx.arc(x, y, 1.7, 0, Math.PI * 2); ctx.fill();
  }
}

// The Surge, seen: a ring of the lantern's whole temper, expanding.
function drawSurgeRing(ctx, S, cam) {
  if (!S.surge) return;
  const x = S.player.x - cam.x, y = S.player.y - cam.y - 4;
  const k = Math.min(1, S.surge.t / 0.55);
  ctx.strokeStyle = `rgba(255,214,130,${(0.75 * (1 - k)).toFixed(3)})`;
  ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.arc(x, y, S.surge.r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = `rgba(255,240,200,${(0.5 * (1 - k)).toFixed(3)})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x, y, Math.max(1, S.surge.r - 7), 0, Math.PI * 2); ctx.stroke();
}

// The weather, worn on the world's face: rain in falling lines, fog in
// drifting banks. (Emberfall's ash rides the ambient particle pass.)
function drawWeather(ctx, S) {
  if (S.weather === 'rain') {
    ctx.strokeStyle = 'rgba(174,191,212,0.4)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 0; i < 105; i++) {
      const bx = hash(i * 3.13) * (VIEW_W + 80) - 40;
      const by = hash(i * 7.71) * (VIEW_H + 60) - 30;
      const x = bx + ((S.time * 34 + i * 13) % 60) - 30;
      const y = (by + S.time * 660) % (VIEW_H + 50) - 25;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4.5, y + 13);
    }
    ctx.stroke();
  } else if (S.weather === 'fog') {
    ctx.fillStyle = 'rgba(198,206,214,0.05)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    for (let i = 0; i < 5; i++) {
      const bx = ((hash(i * 7.3) * 1.3 - 0.15) * VIEW_W + S.time * (7 + i * 2.4)) % (VIEW_W + 340) - 170;
      const by = hash(i * 13.7) * VIEW_H * 0.78 + 20;
      const r = 130 + hash(i * 29) * 100;
      const g = ctx.createRadialGradient(bx, by, 4, bx, by, r);
      g.addColorStop(0, 'rgba(205,213,222,0.13)');
      g.addColorStop(1, 'rgba(205,213,222,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// A land's name, a moon's warning: one slow word across the middle sky.
function drawToast(ctx, S) {
  const t = S.toast;
  if (!t) return;
  const a = t.t < 0.45 ? t.t / 0.45 : t.t > t.dur - 0.7 ? Math.max(0, (t.dur - t.t) / 0.7) : 1;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  try { ctx.letterSpacing = '7px'; } catch { /* older engines: no harm done */ }
  ctx.font = 'bold 29px Georgia, serif';
  ctx.fillStyle = 'rgba(8,8,10,0.55)';
  ctx.fillText(t.title, VIEW_W / 2 + 2, 164 + 2);
  ctx.fillStyle = '#f7e8bd';
  ctx.fillText(t.title, VIEW_W / 2, 164);
  if (t.sub) {
    try { ctx.letterSpacing = '2px'; } catch { /* as above */ }
    ctx.font = 'italic 14.5px Georgia, serif';
    ctx.fillStyle = 'rgba(245,240,220,0.85)';
    ctx.fillText(t.sub, VIEW_W / 2, 190);
  }
  ctx.restore();
  ctx.textAlign = 'left';
}

// The Starlight Brooch, at work: a soft sparkle pooled at the screen's edge,
// leaning toward the nearest shard still out in the dark.
function drawBroochSparkle(ctx, S) {
  if (!S.brooch || S.mode !== 'play' || S.dialogue || S.shards >= 3) return;
  let best = null, bd = Infinity;
  for (const sh of S.world.shards) {
    if (sh.taken) continue;
    const d = Math.hypot(sh.x - S.player.x, sh.y - S.player.y);
    if (d < bd) { bd = d; best = sh; }
  }
  if (!best) return;
  const dx = best.x - S.player.x, dy = best.y - S.player.y;
  if (Math.abs(dx) < VIEW_W / 2 && Math.abs(dy) < VIEW_H / 2) return; // already in sight
  const rx = VIEW_W / 2 - 30, ry = VIEW_H / 2 - 30;
  const t = 1 / Math.hypot(dx / rx, dy / ry);
  const drift = 1 + Math.sin(S.time * 2.6) * 0.03; // it leans, patiently
  const x = VIEW_W / 2 + dx * t * drift, y = VIEW_H / 2 + dy * t * drift;
  const a = 0.45 + Math.sin(S.time * 3.4) * 0.25;
  ctx.save();
  ctx.globalAlpha = Math.max(0.15, a);
  ctx.fillStyle = '#dff2ff';
  ctx.beginPath();
  ctx.moveTo(x, y - 8); ctx.quadraticCurveTo(x, y, x + 8, y);
  ctx.quadraticCurveTo(x, y, x, y + 8); ctx.quadraticCurveTo(x, y, x - 8, y);
  ctx.quadraticCurveTo(x, y, x, y - 8); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(x, y, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawFloaters(ctx, S, cam) {
  ctx.textAlign = 'center';
  ctx.font = 'bold 14px system-ui, sans-serif';
  for (const f of S.floaters) {
    const a = Math.max(0, Math.min(1, f.life));
    ctx.fillStyle = 'rgba(10,12,10,0.55)';
    ctx.fillText(f.text, f.x - cam.x + 1, f.y - cam.y + 1);
    ctx.fillStyle = f.color;
    ctx.globalAlpha = a;
    ctx.fillText(f.text, f.x - cam.x, f.y - cam.y);
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
}

function drawGhost(ctx, S, cam) {
  const g = S.ghost;
  if (!g) return;
  const x = g.x - cam.x, y = g.y - cam.y;
  const ok = g.valid && g.affordable;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = ok ? '#7dd87d' : '#e05656';
  ctx.fillStyle = ok ? 'rgba(125,216,125,0.10)' : 'rgba(224,86,86,0.10)';
  ctx.lineWidth = 2;
  const ghostR = g.kind === 'campfire' ? LIGHT.campfire * (S.fireMul ?? 1)
    : g.kind === 'torch' ? LIGHT.torch * (S.fireMul ?? 1)
    : g.kind === 'brazier' ? LIGHT.brazier * (S.fireMul ?? 1)
    : g.kind === 'shelter' ? LIGHT.shelter
    : g.kind === 'tower' ? LIGHT.tower * (S.fireMul ?? 1)
    : g.kind === 'wall' ? 22 : 19; // walls and traps cast no light: the ghost shows only their footprint
  ctx.beginPath(); ctx.arc(x, y, ghostR, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  drawStructure(ctx, S, { kind: g.kind, x: g.x, y: g.y }, cam);
  ctx.restore();
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const cost = COSTS[g.kind];
  const costText = cost.stone > 0 ? `${cost.wood} wood, ${cost.stone} stone` : `${cost.wood} wood`;
  const GHOST_NAMES = {
    wall: 'wooden wall', spikes: 'spike trap', brazier: 'sentry brazier', tower: 'watchtower',
    granary: 'granary', workshop: 'workshop', infirmary: 'infirmary', totem: 'ward totem',
    ballista: 'sentry ballista', bell: 'alarm bell', ditch: 'spike ditch', garden: 'garden plot',
  };
  const locked = g.kind === 'garden' && profRankS(S, 'herbalist') < 2;
  const label = locked
    ? 'A garden plot is Moss’s teaching — Herbalist rank II first'
    : g.affordable
      ? (g.valid ? `Place ${GHOST_NAMES[g.kind] || g.kind} — ${costText}` : 'Too close to something, or in the pond')
      : `Need ${costText}`;
  ctx.fillStyle = ok ? '#dff5d8' : '#f3c1c1';
  ctx.fillText(label, x, y - (g.kind === 'campfire' ? 30 : g.kind === 'torch' ? 40
    : g.kind === 'brazier' ? 50 : g.kind === 'wall' ? 30 : g.kind === 'spikes' ? 28 : 52));
  ctx.textAlign = 'left';
}

function lightList(S) {
  const fm = S.fireMul ?? 1; // rain shrinks every fire's reach
  // the keeper's lantern: the Charm's quarter more, and the Moonveil's
  // silver widening after dark — the same sum main.js walks shades by,
  // with the fairy's dust and a Moon-Kissed nature widening it further
  const lanternOut = LIGHT.lantern * (S.charm ? 1.25 : 1) * (S.moonveil && isNightTod(S.tod) ? 1.15 : 1)
    * (S.glimmer ? 1.1 : 1) * (S.devoted && S.devoted.faylith ? 1.1 : 1)
    * (hasTraitS(S, 'moonkissed') && isNightTod(S.tod) ? 1.1 : 1)
    * (S.oilT > 0 ? 1.25 : 1); // good oil, while it lasts — the same quarter more main.js walks by
  // the lantern's warmth leans toward the keeper's attunement — a third
  // of the way to the turned element's colour, no more: a tint, not a costume
  const acHex = ELEMENT_COLORS[S.attune || 'fire'] || '#ff9a3d';
  const aRgb = [parseInt(acHex.slice(1, 3), 16), parseInt(acHex.slice(3, 5), 16), parseInt(acHex.slice(5, 7), 16)];
  const lanternWarm = [255, 205, 115].map((v, i) => Math.round(v * 0.68 + aRgb[i] * 0.32));
  const out = [{ x: S.player.x, y: S.player.y - 4, r: lanternOut, s: 0.96, warm: lanternWarm }];
  const bz = S.world.pavilion.brazier; // the court's brazier, burning always
  out.push({ x: bz.x, y: bz.y - 8, r: 122 * fm, s: 0.95, warm: [255, 170, 80] });
  if (isNightTod(S.tod)) { // the moon altar wakes with its priestess: a cool silver breathing
    const al = S.world.moonAltar;
    out.push({ x: al.x, y: al.y - 12, r: 52, s: 0.5, warm: [198, 202, 255] });
    const kl = S.world.kaelithStall.lantern; // and the night merchant's violet lamp
    out.push({ x: kl.x, y: kl.y, r: 60, s: 0.6, warm: [170, 146, 255] });
  }
  { // the shrine's stone lantern: a cool, steady light at every hour
    const sl = S.world.shrine.lantern;
    out.push({ x: sl.x, y: sl.y - 14, r: 72, s: 0.6, warm: [190, 214, 255] });
    const cl = S.world.sallyCamp.lantern; // Sally's lantern, warm and unbothered
    out.push({ x: cl.x, y: cl.y, r: 56, s: 0.6, warm: [255, 196, 110] });
  }
  if (bramAbout(S)) { // Bram's dim lantern barely pushes back the dark
    const bp = bramXY(S);
    out.push({ x: bp.x + 12, y: bp.y - 2, r: 48, s: 0.5, warm: [190, 210, 255] });
  }
  if (faylithAbout(S)) { // the glade keeps its own light, pink-gold and entirely unbothered by the hour
    const fg = S.world.fairyGlade;
    out.push({ x: fg.x, y: fg.y - 8, r: 50, s: 0.45, warm: [255, 190, 220] });
  }
  if (kaidaAbout(S) && isNightTod(S.tod)) { // the roost's ember cracks breathe with the dark
    const er = S.world.emberRoost;
    out.push({ x: er.spire.x, y: er.spire.y - 8, r: 42, s: 0.5, warm: [255, 150, 80] });
  }
  if (S.pip) out.push({ x: S.pip.x, y: S.pip.y, r: (42 + 2 * ((S.pipLevel || 1) - 1)) * RACES.spirit.light * (S.bellBuffT > 0 ? 1.35 : 1), s: 0.55, warm: [205, 238, 170] }); // the bell's ringing swells Pip's glow, as it does in the rules — and so does his growing
  for (const a of S.allies || []) out.push({ x: a.x, y: a.y - 6, r: 40, s: 0.5, warm: [255, 200, 140] }); // the won-over carry their own small dawns
  for (const b of S.bolts || []) out.push({ x: b.x, y: b.y, r: 46, s: 0.8, warm: [255, 220, 140] });
  if (S.surge) out.push({ x: S.player.x, y: S.player.y - 4, r: Math.max(20, S.surge.r), s: 0.85, warm: [255, 214, 130] });
  for (const st of S.structures) {
    if (st.kind === 'campfire') {
      const fl = 1 + Math.sin(S.time * 11 + st.x) * 0.05;
      out.push({ x: st.x, y: st.y - 6, r: LIGHT.campfire * fl * fm, s: 1, warm: [255, 160, 60] });
    } else if (st.kind === 'torch') {
      out.push({ x: st.x, y: st.y - 16, r: LIGHT.torch * fm, s: 0.92, warm: [255, 190, 90] });
    } else if (st.kind === 'brazier') {
      out.push({ x: st.x, y: st.y - 14, r: LIGHT.brazier * fm, s: 0.97, warm: [255, 175, 85] });
    } else if (st.kind === 'shelter') {
      out.push({ x: st.x, y: st.y - 6, r: LIGHT.shelter, s: 0.78, warm: [255, 214, 130] });
    } else if (st.kind === 'tower') { // the watchtower's lamp, carried high over its claim
      out.push({ x: st.x, y: st.y - 44, r: LIGHT.tower * fm, s: 0.9, warm: [255, 196, 110] });
    } // walls and spike traps hold no flame, and the dark is welcome to them
  }
  for (const c of S.candles || []) { // ward candles: small, steady, and entirely sure of themselves
    out.push({ x: c.x, y: c.y - 4, r: 72, s: 0.85, warm: [255, 220, 150] });
  }
  return out;
}

function drawDarkness(ctx, S, cam) {
  const d = S.darkness;
  if (d <= 0.01) return;
  const lc = getLightCanvas();
  const l = lc.getContext('2d');
  l.clearRect(0, 0, VIEW_W, VIEW_H);
  l.globalCompositeOperation = 'source-over';
  const blood = bloodMoon(S) && isNightTod(S.tod);
  const darkCol = blood ? [30, 8, 12] : [6, 8, 26]; // a blood moon reddens the dark itself
  l.fillStyle = `rgba(${darkCol[0]},${darkCol[1]},${darkCol[2]},${(d * 0.94).toFixed(3)})`;
  l.fillRect(0, 0, VIEW_W, VIEW_H);
  l.globalCompositeOperation = 'destination-out';
  for (const li of lightList(S)) {
    const x = li.x - cam.x, y = li.y - cam.y;
    const g = l.createRadialGradient(x, y, li.r * 0.12, x, y, li.r);
    g.addColorStop(0, `rgba(255,255,255,${li.s})`);
    g.addColorStop(0.7, `rgba(255,255,255,${li.s * 0.55})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    l.fillStyle = g;
    l.beginPath(); l.arc(x, y, li.r, 0, Math.PI * 2); l.fill();
  }
  ctx.drawImage(lc, 0, 0);
  // warm additive glow so lit places feel like firelight, not holes
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const li of lightList(S)) {
    const x = li.x - cam.x, y = li.y - cam.y;
    const g = ctx.createRadialGradient(x, y, 2, x, y, li.r * 0.8);
    const [r, gg, b] = li.warm;
    g.addColorStop(0, `rgba(${r},${gg},${b},${0.20 * d})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, li.r * 0.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawVignette(ctx) {
  const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.26)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

// ---------------- HUD & screens ----------------

function bar(ctx, x, y, w, h, frac, fill, label) {
  rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(8,10,14,0.62)'; ctx.fill();
  if (frac > 0) {
    rr(ctx, x + 2, y + 2, Math.max(0, (w - 4) * clamp01(frac)), h - 4, (h - 4) / 2);
    ctx.fillStyle = fill; ctx.fill();
  }
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(label, x + 7, y + h - 3.5);
}

// ---------------- minimap & hint line ----------------

// The whole Hollow at a glance, tucked under the vitals: pond, the keeper's
// light-works and the keeper, with the camera's view framed. 150x100 keeps
// the world's 3:2 shape honest (scale 0.0625 on both axes).
function drawMinimap(ctx, S) {
  const MW = 150, MH = 100, MX = 14, MY = 98; // below the emberlight bar
  const sx = MW / WORLD_W, sy = MH / WORLD_H;
  rr(ctx, MX, MY, MW, MH, 8);
  ctx.fillStyle = 'rgba(8,12,9,0.58)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.20)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.save();
  rr(ctx, MX, MY, MW, MH, 8); ctx.clip();
  // the four lands, tinted under everything the keeper needs to find
  ctx.globalAlpha = 0.5;
  ctx.drawImage(getGround(S).minimap, MX, MY);
  ctx.globalAlpha = 1;
  const pd = S.world.pond;
  ctx.fillStyle = 'rgba(84,132,178,0.85)';
  ctx.beginPath(); ctx.ellipse(MX + pd.x * sx, MY + pd.y * sy, Math.max(3, pd.rx * sx), Math.max(2, pd.ry * sy), 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.30)'; ctx.lineWidth = 1;
  ctx.strokeRect(MX + S.cam.x * sx, MY + S.cam.y * sy, VIEW_W * sx, VIEW_H * sy);
  for (const st of S.structures) {
    const x = MX + st.x * sx, y = MY + st.y * sy;
    if (st.kind === 'campfire') {
      ctx.fillStyle = '#f7a83d';
      ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
    } else if (st.kind === 'torch') {
      ctx.fillStyle = '#ffb35c';
      ctx.beginPath(); ctx.arc(x, y, 1.7, 0, Math.PI * 2); ctx.fill();
    } else if (st.kind === 'wall') {
      ctx.fillStyle = '#a8895a';
      ctx.fillRect(x - 2.6, y - 1.2, 5.2, 2.4);
    } else if (st.kind === 'brazier') {
      ctx.fillStyle = '#ff9a3d';
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
    } else if (st.kind === 'spikes') {
      ctx.fillStyle = '#c8ccd4';
      ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
    } else if (st.kind === 'tower') {
      ctx.fillStyle = '#ffd98a'; // a tower reads as a tall mark: a stem and its lamp
      ctx.fillRect(x - 0.8, y - 3.4, 1.6, 5);
      ctx.beginPath(); ctx.arc(x, y - 4.2, 1.7, 0, Math.PI * 2); ctx.fill();
    } else if (st.kind === 'ballista') {
      ctx.fillStyle = '#d8c9a8';
      ctx.fillRect(x - 2.8, y - 0.8, 5.6, 1.6);
      ctx.fillRect(x - 0.8, y - 2.8, 1.6, 5.6);
    } else if (st.kind === 'bell') {
      ctx.fillStyle = '#e8cc6a';
      ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
    } else if (st.kind === 'totem') {
      ctx.fillStyle = '#9a86e0';
      ctx.fillRect(x - 1, y - 3, 2, 6);
    } else if (st.kind === 'ditch') {
      ctx.fillStyle = '#8a7a68';
      ctx.fillRect(x - 3.4, y - 1, 6.8, 2);
    } else if (st.kind === 'garden') {
      ctx.fillStyle = '#7dd87d';
      ctx.fillRect(x - 2.4, y - 2.4, 4.8, 4.8);
    } else if (st.kind === 'feast') {
      ctx.fillStyle = '#f0a35e';
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#d8b25c';
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
  }
  // the beacon, a pale diamond by the spawn clearing
  if (S.world.beacon) {
    const bx = MX + S.world.beacon.x * sx, by = MY + S.world.beacon.y * sy;
    ctx.save();
    ctx.translate(bx, by); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = S.shards >= 3 ? '#ffd23d' : '#e8e2d0';
    ctx.fillRect(-2.8, -2.8, 5.6, 5.6);
    ctx.restore();
  }
  // uncollected shards burn bright enough to steer by
  for (const sh of S.world.shards) {
    if (sh.taken) continue;
    const x = MX + sh.x * sx, y = MY + sh.y * sy;
    ctx.fillStyle = '#10131a';
    ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd23d';
    ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  // the tablets: small grey certainties, six of them now
  ctx.fillStyle = '#9aa0a8';
  for (const t of S.world.tablets) {
    ctx.beginPath(); ctx.arc(MX + t.x * sx, MY + t.y * sy, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  // the Hollow's people, each in their hour
  const npcDot = (wx, wy, color) => {
    const x = MX + wx * sx, y = MY + wy * sy;
    ctx.fillStyle = '#10131a';
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, 2.1, 0, Math.PI * 2); ctx.fill();
  };
  if (mossAbout(S)) npcDot(S.npc.moss.x, S.npc.moss.y, '#59c96b');
  if (seraAbout(S)) npcDot(S.world.pavilion.seat.x, S.world.pavilion.seat.y, '#e56bb1');
  if (bramAbout(S)) { const bp = bramXY(S); npcDot(bp.x, bp.y, '#dfe9f5'); }
  { const yp = yukiXY(S); npcDot(yp.x, yp.y, '#bcd8f5'); } // the shrine keeps all hours
  if (sallyAbout(S)) { const sp = sallyXY(S); npcDot(sp.x, sp.y, '#f0a35e'); }
  if (lunaraAbout(S)) { const lp = lunaraXY(S); npcDot(lp.x, lp.y, '#cfc8f2'); } // silver, by night
  if (sylvarisAbout(S)) { const rp = sylvarisXY(S); npcDot(rp.x, rp.y, '#7fbf5a'); } // ranger green, by day
  if (kaelithAbout(S)) { const kp = kaelithXY(S); npcDot(kp.x, kp.y, '#9a86e0'); } // violet, by night
  if (aureliaAbout(S)) { const ap = aureliaXY(S); npcDot(ap.x, ap.y, '#a8d8f0'); } // sky, by morning
  if (faylithAbout(S)) { const fp = faylithXY(S); npcDot(fp.x, fp.y, '#f2a7d8'); } // glimmer pink, the glade's hours
  if (kaidaAbout(S)) { const kp2 = kaidaXY(S); npcDot(kp2.x, kp2.y, '#e2603c'); } // ember, from dusk on
  // the won-over walk with the keeper; the one still hunting is marked too
  for (const a of S.allies || []) npcDot(a.x, a.y, a.color);
  if (S.lostActive) npcDot(S.lostActive.x, S.lostActive.y, S.lostActive.def.color);
  // the night itself, where the keeper can see it: hunters within 260 of
  // the keeper show as ember-dots — and while the keeper stands in their
  // own claim, every watchtower in it lends its eyes, marking hunters
  // within 520 of the tower. The map's revealed reach is the tower's gift.
  {
    const inClaim = S.structures.some((st) => TERRITORY_ANCHOR_KINDS.has(st.kind)
      && Math.hypot(S.player.x - st.x, S.player.y - st.y) < (st.kind === 'tower' ? TOWER_TERRITORY_R : TERRITORY_R));
    const towers = S.structures.filter((st) => st.kind === 'tower');
    ctx.fillStyle = '#e0564b';
    for (const sh of S.shades) {
      const seen = Math.hypot(sh.x - S.player.x, sh.y - S.player.y) < 260
        || (inClaim && towers.some((st) => Math.hypot(sh.x - st.x, sh.y - st.y) < 520));
      if (!seen) continue;
      ctx.beginPath(); ctx.arc(MX + sh.x * sx, MY + sh.y * sy, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  const px = MX + S.player.x * sx, py = MY + S.player.y * sy;
  ctx.fillStyle = '#10131a';
  ctx.beginPath(); ctx.arc(px, py, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(px, py, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// One quiet line of advice under the clock, following the state of the run.
function hintFor(S) {
  const p = S.player;
  if (S.pendingChoice) return 'Bram’s door stands open: 1 — a new path · 2 — a second signature';
  if (S.classEvent) return 'A vision stirs — speak with Bram by the beacon, at night';
  if (p.hunger <= 0) return 'Starving — eat berries (F), or cook at a campfire';
  if (p.hunger < 25 && (S.inv.roast > 0 || S.inv.berries > 0)) return 'Eat something soon (F)';
  if (S.nearStruct && !S.nearNpc && !S.target) {
    return S.nearStruct.kind === 'spikes'
      ? 'The trap has spent its teeth — hold E to re-arm it (1 wood)'
      : S.nearStruct.kind === 'ditch'
        ? 'The ditch has spent its teeth — hold E to re-set it (1 wood)'
        : 'Your works are bitten — hold E beside one to mend it (1 wood)';
  }
  if (S.inv.bandage > 0 && p.hp < 40 && S.mode === 'play') return 'You are hurt — H binds a bandage, if the dark keeps its distance';
  if (S.inv.kit > 0 && S.nearStruct) return 'U spends the repair kit — one work made whole, no wood';
  if (S.shards >= 3) return 'Return to the beacon — relight the Hollow!';
  const tod = S.tod;
  if (tod > 0.53 && tod < 0.985) {
    if (FACTIONS.some((f) => S.rep[f.id] >= 30) && !(S.allies || []).some((a) => a.aid) && !S.inShelter) {
      return 'The night presses — I calls a Friendly faction to your side, at a price in standing';
    }
    return S.inShelter ? 'Safe in the shelter’s light — rest and heal' : 'The Shades fear light — stay in the glow';
  }
  if (tod >= 0.44 && tod <= 0.53) {
    if (bloodMoon(S)) return 'The moon rises red tonight…';
    if (!S.npc.metSera && S.structures.length > 0) return 'A duchess holds court among the ruins at dusk…';
    if (!S.structures.some((st) => st.kind === 'wall' || st.kind === 'brazier')) {
      return 'Night is coming — B also builds walls, spike traps and sentry braziers';
    }
    return 'Night is coming — stay near light';
  }
  if (!S.buildMode
    && S.inv.wood >= COSTS.campfire.wood && S.inv.stone >= COSTS.campfire.stone
    && !S.structures.some((st) => st.kind === 'campfire')) {
    return 'Press B to build a campfire';
  }
  if (S.npc.questMoss === 'active') return 'Moss wants 3 berries for her pot';
  if (S.npc.questSera === 'active') return 'Something roasted, warm and sweet — for the Duchess';
  if (S.npc.questYuki === 'active') return 'Yuki of the frost shrine waits for 2 moonpetals';
  if (S.npc.questLunara === 'active') return 'Lunara of the moon altar waits for 2 moonpetals — by night';
  if (S.npc.questSylvaris === 'active') return `Sylvaris’s trial — shades felled by your Ember Bolt: ${Math.min(3, S.boltKills - S.npc.boltBase)} / 3`;
  if (S.npc.questAurelia === 'active') return 'Aurelia of the ruined tower waits for a cup of Spirit Tea';
  if (S.npc.questFaylith === 'active') return 'Faylith of the glade waits for a picnic — a Spice Cake and a cup of Spirit Tea';
  if (S.npc.questKaida === 'active') return 'Kaida’s measure: fell the Ember Hulk on a blood-moon night';
  if (S.npc.questKaida === 'ready') return 'The Hulk is felled — Kaida waits by her roost in the dunes';
  if (S.npc.metSally && !S.npc.sallyTraded) return 'Sally in the dunes trades 3 stone for bottled dawn';
  if (tod < 0.44) {
    if (S.day === 1 && !S.npc.metMoss) return 'Someone tends a garden in the Hollow — find her';
    return S.shards === 0
      ? 'Find the Ember Shards — follow the minimap'
      : `Ember Shards ${S.shards}/3 — the minimap shows the rest`;
  }
  return null;
}

function drawHint(ctx, S) {
  const hint = hintFor(S);
  if (!hint) return;
  ctx.font = '11.5px system-ui, sans-serif';
  const w = ctx.measureText(hint).width + 18;
  const x = VIEW_W - 208 - w; // ends clear of the taller clock panel
  rr(ctx, x, 78, w, 19, 9);
  ctx.fillStyle = 'rgba(6,8,12,0.42)'; ctx.fill();
  ctx.fillStyle = 'rgba(245,240,220,0.78)';
  ctx.fillText(hint, x + 9, 91.5);
}

// The road itself, worn at the top of the screen where a new keeper's
// eye lands first: one persistent line that follows the win path from
// real state — survive, gather the shards, return, relight. The hint
// line below the clock still handles the moment; this handles the quest.
function objectiveFor(S) {
  if (S.shards >= 3) return 'Return to the beacon — relight the Hollow!';
  if (!S.structures.some((st) => st.kind === 'campfire')) {
    return 'Survive — gather wood & stone, and raise a campfire (B) before dark';
  }
  return `Recover the Ember Shards — ${S.shards}/3 · the minimap glimmers where they lie`;
}

function drawObjective(ctx, S) {
  const text = objectiveFor(S);
  ctx.font = 'bold 12px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 36;
  const x = VIEW_W / 2 - w / 2;
  rr(ctx, x, 12, w, 22, 11);
  ctx.fillStyle = 'rgba(6,8,12,0.52)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,61,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.save();
  ctx.translate(x + 15, 23); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = S.shards >= 3 ? '#ffd23d' : '#ffb347';
  ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
  ctx.restore();
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'center';
  ctx.fillText(text, x + w / 2 + 7, 27);
  ctx.textAlign = 'left';
}

// The sky's temper as a pocket glyph, for the clock panel's third line.
function drawWeatherIcon(ctx, x, y, kind, S) {
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'rain') {
    ctx.fillStyle = '#aeb9c6';
    ctx.beginPath(); ctx.arc(-2, -1.5, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(2.6, -0.8, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7fb2e0'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
    for (const ox of [-3.4, 0, 3.4]) {
      ctx.beginPath(); ctx.moveTo(ox, 3.4); ctx.lineTo(ox - 1.2, 6.8); ctx.stroke();
    }
  } else if (kind === 'fog') {
    ctx.strokeStyle = '#c3ccd4'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    for (const [oy, w] of [[-3.6, 6.4], [0, 8], [3.6, 5.2]]) {
      ctx.beginPath(); ctx.moveTo(-w, oy); ctx.lineTo(w, oy); ctx.stroke();
    }
  } else if (kind === 'emberfall') {
    ctx.fillStyle = '#f7a83d';
    for (const [ox, oy, r] of [[-3.6, -2.6, 1.9], [1.8, 0.6, 2.4], [-0.8, 3.8, 1.5]]) {
      ctx.beginPath(); ctx.arc(ox, oy + Math.sin(S.time * 2 + ox * 3) * 0.7, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(1.8, 0.2, 1.1, 0, Math.PI * 2); ctx.fill();
  } else { // clear: a small sun, or a small moon after dark
    if (isNightTod(S.tod)) {
      ctx.fillStyle = bloodMoon(S) ? '#e0564b' : '#cfd8ea';
      ctx.beginPath(); ctx.arc(0, 0, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(6,8,12,0.45)';
      ctx.beginPath(); ctx.arc(1.8, -1.2, 3.8, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#f7b731';
      ctx.beginPath(); ctx.arc(0, 0, 3.9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f7b731'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 5.2, Math.sin(a) * 5.2);
        ctx.lineTo(Math.cos(a) * 7, Math.sin(a) * 7);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawHUD(ctx, S) {
  const p = S.player;
  // vitals
  rr(ctx, 14, 12, 232, 58, 9);
  ctx.fillStyle = 'rgba(6,8,12,0.45)'; ctx.fill();
  bar(ctx, 22, 20, 216, 15, p.hp / maxHpOfS(S), p.hp < 25 && Math.floor(S.time * 3) % 2 ? '#ff5a4e' : '#d64545', `HEALTH ${Math.ceil(p.hp)}`);
  bar(ctx, 22, 42, 216, 15, p.hunger / 100, p.hunger <= 0 && Math.floor(S.time * 3) % 2 ? '#ffd23d' : '#e8a33d', `HUNGER ${Math.ceil(p.hunger)}`);

  // emberlight: the lantern's drinkable fire, in blue-gold
  {
    const bx = 14, by = 76, bw = 232, bh = 13;
    rr(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = 'rgba(6,8,12,0.45)'; ctx.fill();
    const frac = clamp01((S.ember || 0) / EMBER_MAX);
    if (frac > 0) {
      const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grad.addColorStop(0, '#4f9fd8');
      grad.addColorStop(1, '#ffd23d');
      rr(ctx, bx + 2, by + 2, Math.max(0, (bw - 4) * frac), bh - 4, (bh - 4) / 2);
      ctx.fillStyle = grad; ctx.fill();
    }
    ctx.font = 'bold 8.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(`EMBERLIGHT ${Math.floor(S.ember || 0)}`, bx + 7, by + bh - 3.5);
    // the Surge's diamond: dark while it sleeps, gold when it wakes,
    // draining like a glass while its cooldown runs out
    const dx = 258, dy = by + bh / 2;
    ctx.save();
    ctx.translate(dx, dy); ctx.rotate(Math.PI / 4);
    if (!S.surgeUnlocked) {
      ctx.fillStyle = 'rgba(120,128,140,0.35)';
      ctx.fillRect(-5.4, -5.4, 10.8, 10.8);
      ctx.strokeStyle = 'rgba(200,208,220,0.4)'; ctx.lineWidth = 1; ctx.strokeRect(-5.4, -5.4, 10.8, 10.8);
    } else if (S.surgeCd > 0) {
      ctx.fillStyle = 'rgba(120,128,140,0.4)';
      ctx.fillRect(-5.4, -5.4, 10.8, 10.8);
      const left = 1 - S.surgeCd / SURGE_CD;
      ctx.fillStyle = '#ffd23d';
      ctx.fillRect(-5.4, 5.4 - 10.8 * left, 10.8, 10.8 * left);
      ctx.strokeStyle = 'rgba(255,233,168,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(-5.4, -5.4, 10.8, 10.8);
    } else {
      const pulse = 0.8 + Math.sin(S.time * 3.6) * 0.2;
      ctx.fillStyle = `rgba(255,210,61,${pulse})`;
      ctx.fillRect(-5.4, -5.4, 10.8, 10.8);
      ctx.fillStyle = 'rgba(255,248,226,0.95)';
      ctx.fillRect(-2.2, -2.2, 4.4, 4.4);
    }
    ctx.restore();
    ctx.font = '7.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.55)';
    ctx.textAlign = 'center';
    ctx.fillText('SURGE', dx, by + bh + 9);
    ctx.textAlign = 'left';
    // Spirit Tea, while it lasts: a small cup and the seconds of swiftness
    if (S.teaT > 0) {
      const tx = 288, ty = by + bh / 2;
      ctx.fillStyle = '#e8eef2';
      ctx.beginPath();
      ctx.moveTo(tx - 6, ty - 3); ctx.lineTo(tx + 6, ty - 3); ctx.lineTo(tx + 4.2, ty + 4); ctx.lineTo(tx - 4.2, ty + 4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#bcd8f5';
      ctx.fillRect(tx - 5.4, ty - 3, 10.8, 2);
      ctx.strokeStyle = '#e8eef2'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(tx + 7.2, ty - 0.2, 2.3, -1.1, 1.1); ctx.stroke();
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(220,238,255,0.9)';
      ctx.fillText(`${Math.ceil(S.teaT)}s`, tx + 12, ty + 3.5);
    }
  }

  // the weapon in hand, the armour on the back, and what the Tree has
  // taught — quiet lines under the clock panel, where the keeper's eye
  // already lives
  if (S.mode === 'play' || S.mode === 'pause') {
    const wg = S.gear && S.gear.weapon && GEAR[S.gear.weapon];
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    let ry = 112;
    if (wg) {
      const pen = penaltyOf(S, wg.type);
      ctx.fillStyle = 'rgba(245,240,220,0.85)';
      ctx.fillText(`${wg.name} · ${ELEMENT_NAMES[wg.elem]} ${wg.dmg}${pen > 0 ? ` · off-path −${pen}%` : ' · signature'}`, VIEW_W - 36, ry);
      drawWeaponShape(ctx, wg.type, wg.elem, VIEW_W - 23, ry - 4, 0.85);
      ry += 14;
    }
    const ag = S.gear && S.gear.armour && GEAR[S.gear.armour];
    if (ag) { // the Armor value, worn openly: the number, and what it buys
      ctx.fillStyle = 'rgba(245,240,220,0.7)';
      ctx.fillText(`Armor ${ag.armor} · turns aside ${Math.round(armorReduction(ag.armor) * 100)}% of harm`, VIEW_W - 14, ry);
      ry += 14;
    }
    if (S.skills && S.skills.length) {
      ctx.fillStyle = 'rgba(245,240,220,0.6)';
      const parts = S.skills.slice(0, 4).map((id, i) => {
        const cd = (S.skillCd && S.skillCd[id]) || 0;
        return `${i + 1} ${SKILLS[id].name}${cd > 0 ? ` (${Math.ceil(cd)})` : ''}`;
      });
      ctx.fillText(parts.join('  ·  '), VIEW_W - 14, ry);
      ry += 14;
    }
    if (S.skillPts > 0) {
      ctx.fillStyle = '#ffe98a';
      ctx.fillText(`✦ ${S.skillPts} skill point${S.skillPts > 1 ? 's' : ''} — K, the Tree waits`, VIEW_W - 14, ry);
      ry += 14;
    }
    // the keeper's growth, kept small: a level, a thin bar of becoming,
    // and the element they are turned toward
    {
      const lv = S.level || 1;
      ctx.fillStyle = 'rgba(245,240,220,0.85)';
      ctx.fillText(`Lv ${lv}${(S.attrPts || 0) > 0 ? ` · ✦ ${S.attrPts} point${S.attrPts > 1 ? 's' : ''} to place — C, T, 5–8` : ''}`, VIEW_W - 14, ry);
      ry += 5;
      const bw = 150, bx = VIEW_W - 14 - bw;
      rr(ctx, bx, ry, bw, 5, 2.5);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
      const frac = lv >= LEVEL_CAP ? 1 : clamp01((S.xp || 0) / xpNext(lv));
      if (frac > 0) {
        rr(ctx, bx + 1, ry + 1, Math.max(3, (bw - 2) * frac), 3, 1.5);
        ctx.fillStyle = '#a8d86a'; ctx.fill();
      }
      ry += 12;
      const at = S.attune || 'fire';
      ctx.fillStyle = ELEMENT_COLORS[at];
      ctx.beginPath(); ctx.arc(VIEW_W - 19, ry - 3.5, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(245,240,220,0.75)';
      ctx.fillText(`${ELEMENT_NAMES[at]} attuned · ${(S.attuned || ['fire']).length}/7 · R turns`, VIEW_W - 28, ry);
    }
    ctx.textAlign = 'left';
  }

  // day / clock
  rr(ctx, VIEW_W - 196, 12, 182, 84, 9);
  ctx.fillStyle = 'rgba(6,8,12,0.45)'; ctx.fill();
  ctx.fillStyle = '#f5f0dc';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`Day ${S.day}`, VIEW_W - 184, 34);
  // shard tally, riding the day line: a small amber diamond and the count
  ctx.font = 'bold 12px system-ui, sans-serif';
  const shardText = `Shards ${S.shards}/3`;
  const shardW = ctx.measureText(shardText).width;
  ctx.fillStyle = S.shards >= 3 ? '#ffd23d' : 'rgba(255,211,106,0.85)';
  ctx.textAlign = 'right';
  ctx.fillText(shardText, VIEW_W - 56, 34);
  ctx.textAlign = 'left';
  ctx.save();
  ctx.translate(VIEW_W - 62 - shardW, 30); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = S.shards > 0 ? '#ffb347' : 'rgba(255,179,71,0.4)';
  ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
  ctx.restore();
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.85)';
  ctx.fillText(`${clockText(S.tod)} · ${phaseName(S.tod)}`, VIEW_W - 184, 56);
  // the sky's temper and the land underfoot share the panel's third line
  drawWeatherIcon(ctx, VIEW_W - 176, 76, S.weather, S);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.75)';
  ctx.fillText(WEATHER_NAMES[S.weather] || 'Clear', VIEW_W - 166, 80);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,233,168,0.8)';
  ctx.fillText(BIOME_NAMES[S.biome] || 'Emberwood', VIEW_W - 56, 80);
  ctx.textAlign = 'left';
  // sun/moon disc — and on the third night, the moon comes up red
  const cx = VIEW_W - 34, cy = 41, a = S.tod * Math.PI * 2 - Math.PI / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.stroke();
  const isDay = S.tod < 0.5;
  ctx.fillStyle = isDay ? '#f7b731' : bloodMoon(S) ? '#e0564b' : '#cfd8ea';
  ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 13, cy + Math.sin(a) * 13, isDay ? 4.6 : 3.8, 0, Math.PI * 2); ctx.fill();

  // minimap & the keeper's hint — in play only, never over the title
  if (S.mode === 'play' || S.mode === 'pause') {
    drawMinimap(ctx, S);
    drawHint(ctx, S);
    drawObjective(ctx, S);
    drawStatusChips(ctx, S);
  }

  // inventory
  const items = [
    ['wood', S.inv.wood, (x, y) => {
      ctx.fillStyle = '#8a613c'; ctx.fillRect(x - 11, y - 4, 22, 8);
      ctx.fillStyle = '#c49a68'; ctx.beginPath(); ctx.arc(x + 11, y, 4, 0, Math.PI * 2); ctx.fill();
    }],
    ['stone', S.inv.stone, (x, y) => {
      ctx.fillStyle = '#9aa0a8'; ctx.beginPath(); ctx.ellipse(x, y, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#bcc2ca'; ctx.beginPath(); ctx.ellipse(x - 3, y - 3, 6, 4, 0, 0, Math.PI * 2); ctx.fill();
    }],
    ['berry', S.inv.berries, (x, y) => {
      ctx.fillStyle = '#d63b47';
      ctx.beginPath(); ctx.arc(x - 5, y + 2, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 5, y + 2, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y - 4, 5.5, 0, Math.PI * 2); ctx.fill();
    }],
    ['roast', S.inv.roast, (x, y) => {
      ctx.fillStyle = '#a34d1f';
      ctx.beginPath(); ctx.arc(x - 5, y + 2, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 5, y + 2, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y - 4, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e88a3d';
      ctx.beginPath(); ctx.arc(x - 1, y - 2, 2, 0, Math.PI * 2); ctx.fill();
    }],
    ['petal', S.inv.moonpetal, (x, y) => {
      ctx.fillStyle = '#e8f0ff';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 4, 2.7, a, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
    }],
    ['tea', S.inv.tea, (x, y) => {
      ctx.strokeStyle = 'rgba(220,238,255,0.75)'; ctx.lineWidth = 1.2; // steam, rising politely
      for (const ox of [-3, 2.4]) {
        ctx.beginPath(); ctx.moveTo(x + ox, y - 6);
        ctx.quadraticCurveTo(x + ox + 2, y - 9.4, x + ox, y - 12); ctx.stroke();
      }
      ctx.fillStyle = '#e8eef2'; // the cup
      ctx.beginPath();
      ctx.moveTo(x - 8, y - 4); ctx.lineTo(x + 8, y - 4); ctx.lineTo(x + 5.6, y + 5); ctx.lineTo(x - 5.6, y + 5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#bcd8f5'; // the tea itself, frost-pale
      ctx.fillRect(x - 7.2, y - 4, 14.4, 2.6);
      ctx.strokeStyle = '#e8eef2'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(x + 9.6, y - 0.4, 3, -1.1, 1.1); ctx.stroke();
      ctx.fillStyle = '#c9ccd4';
      ctx.fillRect(x - 7, y + 6.4, 14, 1.8); // the saucer
    }],
    ['cake', S.inv.cake, (x, y) => {
      ctx.fillStyle = '#c97e35'; // the slice, dune-warm
      rr(ctx, x - 9, y - 6, 18, 12, 3); ctx.fill();
      ctx.fillStyle = '#e8a856';
      rr(ctx, x - 9, y - 6, 18, 4.4, 3); ctx.fill();
      ctx.fillStyle = '#a33b2e'; // the spice, biting back sweet
      for (const [ox, oy] of [[-5, 0], [0, 2.4], [5, -0.6], [2.4, -3]]) {
        ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#f5e8c8';
      ctx.beginPath(); ctx.arc(x - 4.4, y - 5.4, 1.8, 0, Math.PI * 2); ctx.fill();
    }],
    ['glass', S.inv.glass, (x, y) => {
      ctx.save();
      ctx.translate(x, y); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#f7b731'; ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = '#ffd98a'; ctx.fillRect(-7, -7, 7, 7);
      ctx.fillStyle = '#fff6da'; ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
      ctx.restore();
    }],
    ['draught', S.inv.draught, (x, y) => {
      ctx.fillStyle = '#9a86e0'; // Kaelith's bottling: violet, stoppered, faintly smug
      ctx.fillRect(x - 5.4, y - 3, 10.8, 10);
      ctx.fillStyle = '#b9aef0';
      ctx.fillRect(x - 5.4, y - 3, 10.8, 3.4);
      ctx.fillStyle = '#57497a';
      ctx.fillRect(x - 2, y - 7.4, 4, 4.6);
      ctx.fillStyle = '#d8b25c';
      ctx.fillRect(x - 2.4, y - 9.2, 4.8, 2.2);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(x - 3.6, y - 1, 1.6, 6);
    }],
    ['coins', S.inv.coins || 0, (x, y) => {
      ctx.fillStyle = '#d8a83c'; // an Ember Coin: struck amber, warm at the edge
      ctx.beginPath(); ctx.arc(x, y, 8.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2c95c';
      ctx.beginPath(); ctx.arc(x, y, 6.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a8741f';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('E', x, y + 3.4);
      ctx.textAlign = 'left';
    }],
  ];
  // the newer carrying: the fen's caps, the cook-fire's dishes and the
  // keeper's kit ride the bar only while there is something to show —
  // an empty shelf is not news
  const carried = [
    ['mushroom', S.inv.mushroom, (x, y) => {
      ctx.strokeStyle = '#cfd4c2'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y + 6); ctx.lineTo(x, y - 1); ctx.stroke();
      ctx.fillStyle = '#4e7a68';
      ctx.beginPath(); ctx.arc(x, y - 1, 8.4, Math.PI, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7fe8c8';
      ctx.beginPath(); ctx.arc(x - 3.4, y - 5.4, 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 3, y - 6.4, 1.1, 0, Math.PI * 2); ctx.fill();
    }],
    ['skewer', S.inv.skewer, (x, y) => {
      ctx.strokeStyle = '#c49a68'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(x - 8, y + 8); ctx.lineTo(x + 8, y - 8); ctx.stroke();
      ctx.fillStyle = '#4e7a68';
      for (const t of [-0.3, 0.05, 0.4]) {
        ctx.beginPath(); ctx.arc(x + t * 16, y - t * 16, 3.6, 0, Math.PI * 2); ctx.fill();
      }
    }],
    ['pie', S.inv.pie, (x, y) => {
      ctx.fillStyle = '#c97e35';
      ctx.beginPath(); ctx.arc(x, y, 8.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8a856';
      ctx.beginPath(); ctx.arc(x, y, 6.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#a34d1f'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x - 4.4, y - 4.4); ctx.lineTo(x + 4.4, y + 4.4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 4.4, y - 4.4); ctx.lineTo(x - 4.4, y + 4.4); ctx.stroke();
    }],
    ['stew', S.inv.herbalstew, (x, y) => {
      ctx.fillStyle = '#5d7a44';
      ctx.beginPath();
      ctx.moveTo(x - 8.4, y - 3); ctx.lineTo(x + 8.4, y - 3); ctx.lineTo(x + 6, y + 6); ctx.lineTo(x - 6, y + 6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8fae5c';
      ctx.fillRect(x - 8.4, y - 3, 16.8, 2.4);
      ctx.strokeStyle = 'rgba(220,238,200,0.7)'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(x - 2, y - 6); ctx.quadraticCurveTo(x - 1, y - 9, x - 2, y - 11.4); ctx.stroke();
    }],
    ['spiced', S.inv.spiced, (x, y) => {
      ctx.fillStyle = '#a34d1f';
      ctx.beginPath(); ctx.arc(x - 5, y + 2, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 5, y + 2, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y - 4, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e0564b'; // the spice, biting back
      for (const [ox, oy] of [[-3, -2], [2.4, 1], [0, -6]]) {
        ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.3, 0, Math.PI * 2); ctx.fill();
      }
    }],
    ['fish', S.inv.fish || 0, (x, y) => {
      ctx.fillStyle = '#e87f3d'; // an Emberfish: it glows faintly even out of the water
      ctx.beginPath(); ctx.ellipse(x - 1, y, 9, 4.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + 12, y - 5); ctx.lineTo(x + 12, y + 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(x - 5, y - 0.8, 1.4, 0, Math.PI * 2); ctx.fill();
    }],
    ['grilled', S.inv.grilled || 0, (x, y) => {
      ctx.strokeStyle = '#c49a68'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(x - 10, y + 7); ctx.lineTo(x + 9, y - 7); ctx.stroke();
      ctx.fillStyle = '#b45a24'; // the same fish, over fire: darker, prouder
      ctx.beginPath(); ctx.ellipse(x + 1, y - 2, 8, 4, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8a856';
      ctx.beginPath(); ctx.arc(x - 2, y - 3.4, 1.3, 0, Math.PI * 2); ctx.fill();
    }],
    ['chowder', S.inv.chowder || 0, (x, y) => {
      ctx.fillStyle = '#7a4a2e'; // the chowder bowl: pond and fen, steaming
      ctx.beginPath();
      ctx.moveTo(x - 8.6, y - 3); ctx.lineTo(x + 8.6, y - 3); ctx.lineTo(x + 6.2, y + 6); ctx.lineTo(x - 6.2, y + 6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8a856';
      ctx.fillRect(x - 8.6, y - 3, 17.2, 2.6);
      ctx.fillStyle = '#e87f3d';
      ctx.beginPath(); ctx.arc(x - 2.6, y - 1.6, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4e7a68';
      ctx.beginPath(); ctx.arc(x + 2.8, y - 1.6, 1.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(220,238,200,0.7)'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(x + 1, y - 6); ctx.quadraticCurveTo(x + 2, y - 9, x + 1, y - 11.4); ctx.stroke();
    }],
    ['smoked', S.inv.smoked || 0, (x, y) => {
      ctx.fillStyle = '#9aa4ae'; // a smoked moonkoi: the silver gone patient and grey-gold
      ctx.beginPath(); ctx.ellipse(x - 1, y, 9, 4.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + 12, y - 5); ctx.lineTo(x + 12, y + 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d8b25c';
      ctx.beginPath(); ctx.arc(x - 5, y - 0.8, 1.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(200,205,215,0.65)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x - 3, y - 6); ctx.quadraticCurveTo(x - 2, y - 9, x - 3, y - 11); ctx.stroke();
    }],
    ['moonkoi', S.inv.moonkoi || 0, (x, y) => {
      ctx.fillStyle = '#dfe9f5'; // a Moonkoi: silver, and entirely improbable
      ctx.beginPath(); ctx.ellipse(x - 1, y, 9, 4.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + 12, y - 5); ctx.lineTo(x + 12, y + 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c9bff0';
      ctx.beginPath(); ctx.arc(x - 5, y - 0.8, 1.4, 0, Math.PI * 2); ctx.fill();
    }],
    ['moontea', S.inv.moontea, (x, y) => {
      ctx.fillStyle = '#e8eef2';
      ctx.beginPath();
      ctx.moveTo(x - 8, y - 4); ctx.lineTo(x + 8, y - 4); ctx.lineTo(x + 5.6, y + 5); ctx.lineTo(x - 5.6, y + 5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c9bff0'; // the tea itself, moon-pale
      ctx.fillRect(x - 7.2, y - 4, 14.4, 2.6);
      ctx.fillStyle = '#e8f0ff'; // a petal, floating in it
      ctx.beginPath(); ctx.ellipse(x, y - 2.4, 2.6, 1.5, 0.4, 0, Math.PI * 2); ctx.fill();
    }],
    ['tonic', S.inv.tonic || 0, (x, y) => {
      ctx.fillStyle = '#3d5a78'; // the Frostward Tonic: a cold blue vial, frost at the lip
      ctx.fillRect(x - 4.6, y - 2, 9.2, 9);
      ctx.fillStyle = '#9fc6e8';
      ctx.fillRect(x - 4.6, y - 2, 9.2, 3);
      ctx.fillStyle = '#e8f2fa';
      ctx.fillRect(x - 1.8, y - 6.4, 3.6, 4.4);
    }],
    ['bandage', S.inv.bandage, (x, y) => {
      ctx.fillStyle = '#e8e2d2';
      rr(ctx, x - 8, y - 5, 16, 10, 3); ctx.fill();
      ctx.fillStyle = '#b03a30';
      ctx.fillRect(x - 1.4, y - 3.4, 2.8, 6.8);
      ctx.fillRect(x - 3.4, y - 1.4, 6.8, 2.8);
    }],
    ['antidote', S.inv.antidote, (x, y) => {
      ctx.fillStyle = '#4e7a68';
      ctx.fillRect(x - 4.6, y - 2, 9.2, 9);
      ctx.fillStyle = '#7fe8c8';
      ctx.fillRect(x - 4.6, y - 2, 9.2, 3);
      ctx.fillStyle = '#57497a';
      ctx.fillRect(x - 1.8, y - 6.4, 3.6, 4.4);
    }],
    ['oil', S.inv.oil, (x, y) => {
      ctx.fillStyle = '#c98a2d';
      ctx.beginPath();
      ctx.moveTo(x - 2, y - 8); ctx.lineTo(x + 2, y - 8); ctx.lineTo(x + 5.4, y - 1);
      ctx.quadraticCurveTo(x + 6.4, y + 6, x, y + 7); ctx.quadraticCurveTo(x - 6.4, y + 6, x - 5.4, y - 1);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(x - 1.6, y + 1, 1.6, 0, Math.PI * 2); ctx.fill();
    }],
    ['kit', S.inv.kit, (x, y) => {
      ctx.fillStyle = '#6e5133';
      rr(ctx, x - 9, y - 6, 18, 12, 2.4); ctx.fill();
      ctx.fillStyle = '#8a6f4d';
      ctx.fillRect(x - 9, y - 6, 18, 3.4);
      ctx.fillStyle = '#e8e2d2';
      ctx.fillRect(x - 1.2, y - 1, 2.4, 5.6);
      ctx.fillRect(x - 2.8, y + 0.6, 5.6, 2.4);
    }],
    ['bait', S.inv.bait, (x, y) => {
      ctx.fillStyle = '#7a3b2e';
      ctx.beginPath(); ctx.ellipse(x, y + 1, 8.4, 5.8, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x + 2, y - 2); ctx.lineTo(x + 7, y - 6); ctx.stroke();
    }],
    ['candle', S.inv.candle, (x, y) => {
      ctx.fillStyle = '#e8e2d2';
      ctx.fillRect(x - 3.2, y - 2, 6.4, 8.6);
      ctx.fillStyle = '#e86a17';
      ctx.beginPath();
      ctx.moveTo(x - 2.2, y - 2); ctx.quadraticCurveTo(x, y - 9.4, x + 2.2, y - 2);
      ctx.quadraticCurveTo(x, y - 0.4, x - 2.2, y - 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(x, y - 2.6, 1.2, 0, Math.PI * 2); ctx.fill();
    }],
    ['flask', S.inv.flask || 0, (x, y) => {
      ctx.fillStyle = '#8a4a3a'; // an ember flask: stone shoulders, fire in the belly
      ctx.beginPath();
      ctx.moveTo(x - 2, y - 8); ctx.lineTo(x + 2, y - 8); ctx.lineTo(x + 5.6, y - 1);
      ctx.quadraticCurveTo(x + 6.6, y + 6, x, y + 7); ctx.quadraticCurveTo(x - 6.6, y + 6, x - 5.6, y - 1);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f0782e';
      ctx.beginPath(); ctx.arc(x, y + 2, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(x, y + 1.4, 1.2, 0, Math.PI * 2); ctx.fill();
    }],
    ['elixir', S.inv.elixir || 0, (x, y) => {
      ctx.fillStyle = '#c9a83c'; // a dawnlight elixir: the dawn, stoppered in gold glass
      ctx.fillRect(x - 4.2, y - 1, 8.4, 8);
      ctx.fillStyle = '#ffe98a';
      ctx.fillRect(x - 4.2, y - 1, 8.4, 3.2);
      ctx.fillStyle = '#8a6f4d';
      ctx.fillRect(x - 1.6, y - 6.2, 3.2, 5.2);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(x - 2.8, y + 1, 1.4, 4.4);
    }],
  ];
  for (const entry of carried) if (entry[1] > 0) items.push(entry);
  // what the Hollow has given back rides along: passives, icon and name only
  if (S.charm) items.push(['charm', null, (x, y) => {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ffb347'; ctx.fillRect(-6, -6, 12, 12);
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  }]);
  if (S.brooch) items.push(['brooch', null, (x, y) => {
    ctx.fillStyle = '#dff2ff';
    ctx.beginPath();
    ctx.moveTo(x, y - 9); ctx.quadraticCurveTo(x, y, x + 9, y);
    ctx.quadraticCurveTo(x, y, x, y + 9); ctx.quadraticCurveTo(x, y, x - 9, y);
    ctx.quadraticCurveTo(x, y, x, y - 9); ctx.fill();
    ctx.fillStyle = '#e56bb1';
    ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
  }]);
  if (S.frostbell) items.push(['frostbell', null, (x, y) => {
    ctx.fillStyle = '#bcd8f5'; // the bell Yuki rang: a dome, a rim, a patient clapper
    ctx.beginPath(); ctx.arc(x, y - 1, 7.4, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(x - 7.4, y - 1.6, 14.8, 3);
    ctx.fillStyle = '#dceeff';
    ctx.fillRect(x - 8.4, y + 1.4, 16.8, 2.4);
    ctx.fillStyle = '#8fb6dd';
    ctx.beginPath(); ctx.arc(x, y - 9.6, 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#eaf4ff';
    ctx.beginPath(); ctx.arc(x, y + 5.8, 1.7, 0, Math.PI * 2); ctx.fill();
  }]);
  if (S.moonveil) items.push(['moonveil', null, (x, y) => {
    ctx.fillStyle = '#e6d9a0'; // Lunara's crescent, small enough to wear
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.arc(x + 3.2, y - 2, 6.4, 0, Math.PI * 2);
    ctx.fill('evenodd');
    ctx.fillStyle = '#b9aef0';
    ctx.beginPath(); ctx.arc(x - 4.6, y + 4.6, 1.5, 0, Math.PI * 2); ctx.fill();
  }]);
  if (S.quiver) items.push(['quiver', null, (x, y) => {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(0.3);
    ctx.fillStyle = '#6e5133'; // Sylvaris's quiver, riding empty and ready
    ctx.fillRect(-4.4, -4, 8.8, 13);
    ctx.fillStyle = '#8f9a68';
    ctx.beginPath(); ctx.moveTo(-2.6, -4); ctx.lineTo(-4.6, -9.4); ctx.lineTo(0, -6.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8e2d2';
    ctx.beginPath(); ctx.moveTo(2.6, -4); ctx.lineTo(4.8, -9); ctx.lineTo(0.4, -6.6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }]);
  if (S.feather) items.push(['featherfall', null, (x, y) => {
    ctx.fillStyle = '#faf6ea'; // one of Aurelia's feathers, kept
    ctx.beginPath(); ctx.ellipse(x, y - 1, 4.2, 8.6, 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e3b93c';
    ctx.beginPath(); ctx.ellipse(x + 2.6, y + 4.6, 2.6, 3.6, 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x - 2.8, y + 6.8); ctx.lineTo(x + 2.4, y - 8.6); ctx.stroke();
  }]);
  const slotW = 62, totalW = slotW * items.length + 10;
  const ix = (VIEW_W - totalW) / 2, iy = VIEW_H - 66;
  rr(ctx, ix - 6, iy - 6, totalW + 12, 60, 10);
  ctx.fillStyle = 'rgba(6,8,12,0.45)'; ctx.fill();
  items.forEach(([name, count, icon], i) => {
    const x = ix + i * slotW + slotW / 2 - 5;
    rr(ctx, ix + i * slotW, iy, 52, 48, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1; ctx.stroke();
    icon(x, iy + 17);
    if (count !== null) {
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = '#f5f0dc';
      ctx.textAlign = 'center';
      ctx.fillText(String(count), x, iy + 37);
    }
    ctx.font = '8.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.fillText(name.toUpperCase(), x, iy + 48);
    ctx.textAlign = 'left';
  });

  // hints
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.55)';
  ctx.fillText('WASD move · Shift sprint · E gather / talk / repair · F eat / cook · J strike · Q bolt · Space Surge · 1–4 skills · G forge · B build · H·N·L·U·V·O kit · T trade · I call aid · C status · K tree · P pause · M sound', 14, VIEW_H - 12);

  // context prompt
  if (S.mode === 'play' && !S.buildMode) {
    let prompt = null;
    if (S.fishing) prompt = 'The line is out — keep still, keeper…';
    else if (S.nearNpc) {
      prompt = S.nearNpc.kind === 'lost' ? `[E] Speak with ${S.lostActive ? S.lostActive.def.name : 'her'}`
        : S.nearNpc.kind === 'moss' ? '[E] Talk to Moss'
        : S.nearNpc.kind === 'bram' ? '[E] Talk to Bram'
        : S.nearNpc.kind === 'sera' ? '[E] Talk to Seraphine'
        : S.nearNpc.kind === 'yuki' ? '[E] Talk to Yuki'
        : S.nearNpc.kind === 'sally' ? '[E] Talk to Sally'
        : S.nearNpc.kind === 'lunara' ? '[E] Talk to Lunara'
        : S.nearNpc.kind === 'sylvaris' ? '[E] Talk to Sylvaris'
        : S.nearNpc.kind === 'kaelith' ? '[E] Talk to Kaelith'
        : S.nearNpc.kind === 'aurelia' ? '[E] Talk to Aurelia'
        : S.nearNpc.kind === 'faylith' ? '[E] Talk to Faylith'
        : S.nearNpc.kind === 'kaida' ? '[E] Talk to Kaida'
        : '[E] Read the tablet';
      if (prompt && NPC_SOCIAL[S.nearNpc.kind]) prompt += ' · [T] Trade'; // every one of the Hollow's people keeps a small stall
    }
    else if (S.nearFire) prompt = '[F] Cook at the fire · [G] Forge';
    else if (S.target) prompt = `[E] ${S.target.kind === 'tree' ? 'Chop pine' : S.target.kind === 'rock' ? 'Mine rock' : 'Pick berries'}`;
    else if (S.nearShroom) prompt = '[E] Gather the fen mushrooms';
    else if (S.nearGarden) prompt = '[E] Harvest the garden plot';
    else if (S.nearStruct) prompt = S.nearStruct.kind === 'spikes'
      ? '[E] Re-arm the spike trap — 1 wood'
      : S.nearStruct.kind === 'ditch'
        ? '[E] Re-set the spike ditch — 1 wood'
        : `[E] Repair the ${S.nearStruct.kind === 'brazier' ? 'sentry brazier' : S.nearStruct.kind} — 1 wood`;
    else if (S.fishSpot) prompt = '[E] Cast a line';
    else if (S.inv.roast > 0 || S.inv.spiced > 0 || S.inv.grilled > 0 || S.inv.cake > 0 || S.inv.pie > 0 || S.inv.herbalstew > 0 || S.inv.skewer > 0 || S.inv.moonpetal > 0 || S.inv.tea > 0 || S.inv.moontea > 0 || S.inv.fish > 0 || S.inv.berries > 0 || S.inv.draught > 0 || Object.values(S.fine || {}).some((n) => n > 0)) prompt = '[F] Eat';
    if (prompt) {
      ctx.font = 'bold 14px system-ui, sans-serif';
      const w = ctx.measureText(prompt).width + 22;
      const px = (S.player.x - S.cam.x) - w / 2, py = (S.player.y - S.cam.y) - 58;
      rr(ctx, px, py - 17, w, 24, 7);
      ctx.fillStyle = 'rgba(6,8,12,0.66)'; ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.textAlign = 'center';
      ctx.fillText(prompt, S.player.x - S.cam.x, py);
      ctx.textAlign = 'left';
    }
  }

  // build menu: two pages of works — Tab turns between them, and the first
  // page's six stand exactly where they always stood
  if (S.buildMode) {
    const page = S.buildPage || 0;
    const rows = page === 0 ? [
      ['1', 'Campfire', '5 wood · 3 stone', 'campfire'],
      ['2', 'Lean-to shelter', '12 wood · 6 stone', 'shelter'],
      ['3', 'Torch', '4 wood', 'torch'],
      ['4', 'Wooden wall', '3 wood — it holds the line, or is eaten trying', 'wall'],
      ['5', 'Spike trap', '2 wood · 1 stone — six bites, then re-arm it', 'spikes'],
      ['6', 'Sentry brazier', '6 wood · 4 stone — a plain shade will not cross its light', 'brazier'],
      ['7', 'Watchtower', '10 wood · 6 stone — a high lamp, a small claim, and the map sees farther', 'tower'],
      ['8', 'Granary', '8 wood · 4 stone — food’s blessings last half again; the pot gives seconds', 'granary'],
      ['9', 'Workshop', '10 wood · 5 stone — forge prices fall a quarter; mending costs half', 'workshop'],
      ['0', 'Infirmary', '8 wood · 3 stone — mend at 2 health/s near it, in the claim, in the quiet', 'infirmary'],
    ] : [
      ['1', 'Ward totem', '5 wood · 4 stone — the Dark-born in its reach slow and burn', 'totem'],
      ['2', 'Sentry ballista', '12 wood · 6 stone — it shoots the nearest hunter at night, on its own', 'ballista'],
      ['3', 'Alarm bell', '4 wood · 2 stone — rings once a night; your company wakes ready', 'bell'],
      ['4', 'Spike ditch', '3 wood · 1 stone — a low trench: heavy slow, small bites, fourteen settings', 'ditch'],
      ['5', 'Garden plot', '4 wood · 2 stone — Herbalist II: grows mushrooms & berries inside your claim', 'garden'],
    ];
    const panelH = 62 + rows.length * 19;
    rr(ctx, VIEW_W / 2 - 218, 84, 436, panelH, 10);
    ctx.fillStyle = 'rgba(6,8,12,0.72)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,233,168,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 13.5px system-ui, sans-serif';
    ctx.fillText(page === 0 ? 'BUILD — hearth & home (I of II)' : 'BUILD — wards & engines (II of II)', VIEW_W / 2 - 200, 106);
    ctx.font = '12.5px system-ui, sans-serif';
    rows.forEach(([key, name, note, kind], i) => {
      ctx.fillStyle = '#f5f0dc';
      ctx.fillText(`${key}  ${name}   ${note}   ${S.buildMode === kind ? '◀' : ''}`, VIEW_W / 2 - 200, 128 + i * 19);
    });
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillText('Click to place, right where the ghost stands · Tab — the other page · B or Esc — put the tools away', VIEW_W / 2 - 200, 106 + panelH - 40);
  }

  // the campfire forge: four pages, worked like the build menu — three of
  // gear, and a fourth of the keeper's small kit. What is yours is struck
  // through (or counted), what you cannot pay for stays cold. A workshop
  // in the claim takes a quarter off the gear pages, as the rules do.
  if (S.forge !== null && S.forge !== undefined && (S.mode === 'play')) {
    const page = S.forge;
    const titles = ['FORGE — arms of the Hollow (I of IV)', 'FORGE — arms, armour & charms (II of IV)', 'FORGE — the late forge (III of IV)', 'FORGE — the keeper’s kit (IV of IV)'];
    const FH = page >= FORGE_PAGES.length ? 226 : 196; // the kit's page runs longer: eight pockets now, each with its blurb
    rr(ctx, VIEW_W / 2 - 218, 84, 436, FH, 10);
    ctx.fillStyle = 'rgba(6,8,12,0.72)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,180,105,0.4)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#ffb35c';
    ctx.font = 'bold 13.5px system-ui, sans-serif';
    ctx.fillText(titles[page] || titles[0], VIEW_W / 2 - 200, 106);
    ctx.font = '12.5px system-ui, sans-serif';
    if (page >= FORGE_PAGES.length) {
      const names = { wood: 'wood', stone: 'stone', berries: 'berries', mushroom: 'mushrooms' };
      CRAFTS.forEach((c, i) => {
        const afford = Object.entries(c.cost).every(([k, v]) => (S.inv[k] || 0) >= v);
        const y = 126 + i * 15.5;
        ctx.fillStyle = afford ? '#f5f0dc' : 'rgba(245,240,220,0.55)';
        const price = Object.entries(c.cost).map(([k, v]) => `${v} ${names[k] || k}`).join(' · ');
        ctx.fillText(`${i + 1}  ${c.name} — ${price}   ·  you carry ${S.inv[c.id] || 0}`, VIEW_W / 2 - 200, y);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(245,240,220,0.6)';
        ctx.fillText(c.blurb, VIEW_W / 2 - 182, y + 11);
        ctx.font = '12.5px system-ui, sans-serif';
      });
    } else {
      const ids = FORGE_PAGES[page] || FORGE_PAGES[0];
      // the workshop's quarter off, read as the rules read it: the shop
      // must itself stand inside the claim (an anchor's reach of it)
      const anchors = S.structures.filter((st) => TERRITORY_ANCHOR_KINDS.has(st.kind));
      const disc = S.structures.some((st) => st.kind === 'workshop'
        && anchors.some((a) => Math.hypot(st.x - a.x, st.y - a.y) < (a.kind === 'tower' ? TOWER_TERRITORY_R : TERRITORY_R))) ? 0.75 : 1;
      ids.forEach((id, i) => {
        const g = GEAR[id];
        const owned = S.gear && S.gear.owned[id];
        const cost = g.cost ? { wood: Math.floor(g.cost.wood * disc), stone: Math.floor(g.cost.stone * disc) } : null;
        const afford = cost && S.inv.wood >= cost.wood && S.inv.stone >= cost.stone;
        const y = 126 + i * 15.5;
        ctx.fillStyle = owned ? 'rgba(245,240,220,0.38)' : afford ? '#f5f0dc' : 'rgba(245,240,220,0.55)';
        const spec = g.crit ? ` · crit +${Math.round(g.crit * 100)}%` : g.venom ? ' · venom' : g.steal ? ' · lifesteal' : g.emberkill ? ' · ember/kill' : g.slow ? ' · slows' : g.pierce ? ' · piercing' : '';
        const stat = g.slot === 'weapon' ? `${WEAPON_TYPE_NAMES[g.type]} · ${ELEMENT_NAMES[g.elem]} ${g.dmg}${spec}` : g.slot === 'armour' ? `Armor ${g.armor} · −${Math.round(armorReduction(g.armor) * 100)}% harm${g.elemResist ? ` · elem −${Math.round(g.elemResist * 100)}%` : ''}` : 'Charm';
        const price = cost ? `${cost.wood} wood${cost.stone ? ` · ${cost.stone} stone` : ''}` : '';
        ctx.fillText(`${i + 1}  ${g.name} — ${stat}${owned ? '  ·  yours' : `   ${price}`}`, VIEW_W / 2 - 200, y);
        if (owned) { // struck through, as a ledger strikes what is settled
          const w = ctx.measureText(`${i + 1}  ${g.name}`).width;
          ctx.strokeStyle = 'rgba(245,240,220,0.4)';
          ctx.beginPath(); ctx.moveTo(VIEW_W / 2 - 200, y - 4); ctx.lineTo(VIEW_W / 2 - 200 + w, y - 4); ctx.stroke();
        }
      });
    }
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillText('G — turn the page, then close · Esc — step away from the fire', VIEW_W / 2 - 200, 84 + FH - 10);
  }

  // the cook-fire: F at a campfire opens the pot — the recipes are plain
  // about what they want and what they are worth, and the lid goes back on
  // with F, Esc, or a step away from the fire
  if (S.cook && S.mode === 'play') {
    const CH = 204 + Math.max(0, RECIPES.length - 7) * 15.5; // the pot's book grows with its recipes
    rr(ctx, VIEW_W / 2 - 218, 84, 436, CH, 10);
    ctx.fillStyle = 'rgba(6,8,12,0.72)'; ctx.fill();
    ctx.strokeStyle = 'rgba(240,178,122,0.4)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#f0b27a';
    ctx.font = 'bold 13.5px system-ui, sans-serif';
    ctx.fillText('THE COOK-FIRE — what the pot can make', VIEW_W / 2 - 200, 106);
    ctx.font = '12.5px system-ui, sans-serif';
    const names = { berries: 'berry', mushroom: 'mushroom', wood: 'wood', roast: 'roast', moonpetal: 'moonpetal', fish: 'emberfish' };
    RECIPES.forEach((r, i) => {
      const afford = Object.entries(r.needs).every(([k, v]) => (S.inv[k] || 0) >= v);
      const y = 126 + i * 15.5;
      ctx.fillStyle = afford ? '#f5f0dc' : 'rgba(245,240,220,0.55)';
      const needs = Object.entries(r.needs).map(([k, v]) => `${v} ${names[k] || k}`).join(' + ');
      ctx.fillText(`${i + 1}  ${r.name} — ${needs}   ·   ${r.note}`, VIEW_W / 2 - 200, y);
    });
    // the last row is a table, not a recipe: a master Cook (rank III)
    // lays a Keeper's Feast the whole company eats from (see main.js)
    {
      const fy = 126 + RECIPES.length * 15.5 + 6;
      ctx.font = '12.5px system-ui, sans-serif';
      if (profRankS(S, 'cook') >= 3) {
        const afford = S.inv.roast >= 1 && S.inv.cake >= 1 && S.inv.pie >= 1;
        ctx.fillStyle = afford ? '#f5f0dc' : 'rgba(245,240,220,0.55)';
        ctx.fillText('Y  Keeper’s Feast — 1 roast + 1 cake + 1 pie   ·   a table your company eats from', VIEW_W / 2 - 200, fy);
      } else {
        ctx.fillStyle = 'rgba(245,240,220,0.4)';
        ctx.fillText('Y  Keeper’s Feast — a master Cook (rank III) sets this table', VIEW_W / 2 - 200, fy);
      }
    }
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillText('A number cooks · F or Esc — put the lid back on', VIEW_W / 2 - 200, 84 + CH - 12);
  }

  // the horn's menu: who will answer a call for aid tonight, at what price
  // in standing, and — for those who will not — the reason, plainly
  if (S.aidOpen && S.mode === 'play') {
    const rows = S.aidRows || [];
    const H = 84 + rows.length * 21;
    rr(ctx, VIEW_W / 2 - 218, 84, 436, H, 10);
    ctx.fillStyle = 'rgba(6,8,12,0.78)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    ctx.font = 'bold 13.5px system-ui, sans-serif';
    ctx.fillText('CALL FOR AID — the Hollow answers its friends', VIEW_W / 2 - 200, 106);
    ctx.font = '12px system-ui, sans-serif';
    rows.forEach((r, i) => {
      const y = 128 + i * 21;
      ctx.fillStyle = r.can ? r.color : 'rgba(245,240,220,0.45)';
      ctx.fillText(`${(i + 1) % 10}  ${r.label}`, VIEW_W / 2 - 200, y);
      ctx.font = '10.5px system-ui, sans-serif';
      ctx.fillStyle = r.can ? 'rgba(245,240,220,0.75)' : 'rgba(245,240,220,0.5)';
      ctx.fillText(r.sub, VIEW_W / 2 - 182, y + 11);
      ctx.font = '12px system-ui, sans-serif';
    });
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillText('A number calls · I or Esc — lower the horn · borrowed arms go home at dawn', VIEW_W / 2 - 200, 84 + H - 8);
  }

  // the stall: a trader's stock, the keeper's coin, and — at the general
  // stall — the pages where the keeper sells. Prices already carry the
  // till's diplomacy; ★ marks the Market's daily special.
  if (S.trade && S.mode === 'play') {
    const t = S.trade, soc = NPC_SOCIAL[t.npc];
    const rows = t.rows || [];
    const H = 96 + rows.length * 19;
    rr(ctx, VIEW_W / 2 - 218, 84, 436, H, 10);
    ctx.fillStyle = 'rgba(6,8,12,0.78)'; ctx.fill();
    ctx.strokeStyle = 'rgba(216,168,60,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#f2c95c';
    ctx.font = 'bold 13.5px system-ui, sans-serif';
    const pageName = (t.pages && t.pages[t.page]) || 'Stock';
    ctx.fillText(t.npc === 'kaelith' ? `THE UMBRAL STALL — ${pageName}` : `${soc.name.toUpperCase()} — ${pageName}`, VIEW_W / 2 - 200, 106);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#ffd98a';
    ctx.textAlign = 'right';
    ctx.fillText(`Ember Coins: ${S.inv.coins || 0}`, VIEW_W / 2 + 200, 106);
    ctx.textAlign = 'left';
    rows.forEach((r, i) => {
      const y = 130 + i * 19;
      ctx.fillStyle = r.can ? '#f5f0dc' : 'rgba(245,240,220,0.5)';
      ctx.fillText(`${i + 1}  ${r.label}`, VIEW_W / 2 - 200, y);
      ctx.font = '10.5px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(245,240,220,0.55)';
      ctx.fillText(r.note || '', VIEW_W / 2 - 182, y + 10.5);
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = r.can ? '#ffd98a' : 'rgba(255,217,138,0.5)';
      ctx.textAlign = 'right';
      ctx.fillText(r.price || '', VIEW_W / 2 + 200, y);
      ctx.textAlign = 'left';
    });
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillText(t.pages && t.pages.length > 1
      ? 'A number trades · Tab — turn the page · Esc — fold the awning'
      : 'A number trades · Esc — fold the awning', VIEW_W / 2 - 200, 84 + H - 8);
  }

  // centre announcements
  if (S.msg && S.msgT > 0) {
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.min(1, S.msgT);
    ctx.fillStyle = 'rgba(8,8,10,0.6)';
    const w = ctx.measureText(S.msg).width + 40;
    rr(ctx, VIEW_W / 2 - w / 2, 96, w, 38, 10); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(S.msg, VIEW_W / 2, 122);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy); line = w; yy += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

function drawTitle(ctx, S) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, 'rgba(5,7,16,0.55)');
  g.addColorStop(0.55, 'rgba(5,7,16,0.72)');
  g.addColorStop(1, 'rgba(5,7,16,0.88)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // a great lantern above the title
  const lx = VIEW_W / 2, ly = 92;
  const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 90);
  glow.addColorStop(0, 'rgba(255,205,110,0.5)');
  glow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(lx, ly, 90, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2c3036';
  ctx.fillRect(lx - 13, ly - 17, 26, 34);
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(lx - 8, ly - 10, 16, 20);
  ctx.fillStyle = '#fff3c4';
  ctx.fillRect(lx - 3.5, ly - 5 + Math.sin(S.time * 6) * 1.2, 7, 11);

  // Embers on the title wind: a dozen sparks riding up past the name,
  // placed by hash and hour alone, so the screen breathes in the live
  // game and stands identical in a staged frame.
  for (let i = 0; i < 16; i++) {
    const speed = 7 + (i % 5) * 2.2;
    const ex = ((i * 331.7) % (VIEW_W + 40)) - 20 + Math.sin(S.time * 0.4 + i * 1.93) * 16;
    const ey = VIEW_H + 12 - ((S.time * speed + i * 83) % (VIEW_H + 24));
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(S.time * 1.3 + i * 2.7));
    ctx.globalAlpha = 0.5 * tw;
    ctx.fillStyle = i % 3 ? '#ffb35c' : '#ffd98a';
    ctx.beginPath(); ctx.arc(ex, ey, 1.3 + (i % 3) * 0.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f7e8bd';
  ctx.font = 'bold 64px Georgia, serif';
  try { ctx.letterSpacing = '5px'; } catch { /* an older canvas: the name stands unspaced */ }
  ctx.fillText(TITLE, VIEW_W / 2, 196);
  try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
  ctx.fillStyle = '#d8b25c';
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillText(SUBTITLE, VIEW_W / 2, 228);
  // a gold rule and diamond, the seal under the name
  ctx.strokeStyle = 'rgba(216,178,92,0.75)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(VIEW_W / 2 - 120, 240); ctx.lineTo(VIEW_W / 2 - 12, 240); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(VIEW_W / 2 + 12, 240); ctx.lineTo(VIEW_W / 2 + 120, 240); ctx.stroke();
  ctx.save();
  ctx.translate(VIEW_W / 2, 240); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#d8b25c'; ctx.fillRect(-3.6, -3.6, 7.2, 7.2);
  ctx.restore();
  ctx.fillStyle = 'rgba(245,240,220,0.88)';
  ctx.font = '14.5px system-ui, sans-serif';
  wrapText(ctx, STORY, VIEW_W / 2, 262, 520, 21);

  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 14.5px system-ui, sans-serif';
  ctx.fillText(OBJECTIVE, VIEW_W / 2, 325);

  ctx.font = '12.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.8)';
  const controls = [
    'WASD / arrows — walk      Shift — sprint',
    'E — gather or talk (or click)      F — eat, or cook at a campfire (the pot opens; a number chooses)',
    'B — build, two pages (Tab turns): hearth & home, then wards & engines — click to place',
    'J — strike with your weapon · Q — Ember Bolt, in your attuned element · Space — Lantern Surge (the Tablets teach it)',
    '1–4 — elemental skills, once learned · R — turn your attunement · X — Sunshard Glass: call the dawn early (night only)',
    'G — forge arms, armour & the keeper’s kit at a campfire · K — the Skill Tree (points for dawns, errands, victories)',
    'The kit, spent standing: H bandage · N antidote · L lantern oil · U repair kit · V beast bait · O ward candle · Y ember flask · Z dawnlight elixir',
    'C — the keeper’s status & gear · choose who carries the lantern, their calling, and two traits of their nature',
    'T — trade with whoever stands before you: Ember Coins buy what barter cannot (Kaelith keeps the general stall)',
    'I — call for aid in the dark: factions who hold you Friendly answer, at a price in standing',
    'Learn a trade from a Friend of the Hollow — herbalist, cook, engineer, merchant, fisher · cast a line at the pond’s edge (E)',
    'P / Esc — pause      M — sound on/off      R — restart after the end · E beside a bitten work — mend it for 1 wood',
  ];
  controls.forEach((c, i) => ctx.fillText(c, VIEW_W / 2, 343 + i * 11.0)); // twelve lines now — trades and the pond joined, so the leading breathes tighter still

  const pulse = 0.65 + Math.sin(S.time * 3.2) * 0.35;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('Click, or press Enter, to take up the lantern', VIEW_W / 2, 478);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawGameOver(ctx, S) {
  const o = S.overStats || { days: 0, time: 0, wood: 0, stone: 0, berries: 0, roast: 0, built: 0 };
  ctx.fillStyle = 'rgba(10,4,6,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e0564b';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText('THE LIGHT WENT OUT', VIEW_W / 2, 138);
  ctx.fillStyle = 'rgba(245,240,220,0.85)';
  ctx.font = 'italic 16px Georgia, serif';
  ctx.fillText('The Hollow keeps your lantern now. It will wait for the next keeper.', VIEW_W / 2, 168);
  const mm = Math.floor(o.time / 60), ss = Math.floor(o.time % 60);
  const rows = [
    ['Days survived', String(o.days)],
    ['Time in the Hollow', `${mm}:${String(ss).padStart(2, '0')}`],
    ['Wood chopped', String(o.wood)],
    ['Stone mined', String(o.stone)],
    ['Berries picked', String(o.berries)],
    ['Berries roasted', String(o.roast)],
    ['Structures built', String(o.built)],
  ];
  ctx.font = '16px system-ui, sans-serif';
  rows.forEach(([k, v], i) => {
    const y = 224 + i * 27;
    ctx.fillStyle = 'rgba(245,240,220,0.65)';
    ctx.textAlign = 'right';
    ctx.fillText(k, VIEW_W / 2 - 14, y);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(v, VIEW_W / 2 + 14, y);
    ctx.font = '16px system-ui, sans-serif';
  });
  const pulse = 0.65 + Math.sin(S.time * 3.2) * 0.35;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Press R to light it again', VIEW_W / 2, 452);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawVictory(ctx, S) {
  const o = S.wonStats || { days: 1, time: 0, wood: 0, stone: 0, berries: 0, roast: 0, built: 0 };
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, 'rgba(24,16,4,0.72)');
  g.addColorStop(1, 'rgba(10,6,2,0.88)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // the beacon flame, crowning the screen as it crowns the pillar
  const lx = VIEW_W / 2, ly = 74;
  const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 84);
  glow.addColorStop(0, 'rgba(255,205,110,0.55)');
  glow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(lx, ly, 84, 0, Math.PI * 2); ctx.fill();
  const fl = 1 + Math.sin(S.time * 11) * 0.12;
  ctx.fillStyle = '#e86a17';
  ctx.beginPath();
  ctx.moveTo(lx - 9, ly + 8); ctx.quadraticCurveTo(lx, ly - 22 * fl, lx + 9, ly + 8);
  ctx.quadraticCurveTo(lx, ly + 13, lx - 9, ly + 8); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(lx, ly + 6, 3, 0, Math.PI * 2); ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23d';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText('THE HOLLOW RELIT', VIEW_W / 2, 138);
  ctx.fillStyle = 'rgba(245,240,220,0.85)';
  ctx.font = 'italic 16px Georgia, serif';
  ctx.fillText('Three shards, one flame — the Hollow burns bright again, keeper.', VIEW_W / 2, 168);
  const mm = Math.floor(o.time / 60), ss = Math.floor(o.time % 60);
  const rows = [
    ['Days taken', String(o.days)],
    ['Time in the Hollow', `${mm}:${String(ss).padStart(2, '0')}`],
    ['Ember Shards', '3 / 3'],
    ['Wood chopped', String(o.wood)],
    ['Stone mined', String(o.stone)],
    ['Berries picked', String(o.berries)],
    ['Berries roasted', String(o.roast)],
    ['Structures built', String(o.built)],
  ];
  ctx.font = '16px system-ui, sans-serif';
  rows.forEach(([k, v], i) => {
    const y = 218 + i * 26;
    ctx.fillStyle = 'rgba(245,240,220,0.65)';
    ctx.textAlign = 'right';
    ctx.fillText(k, VIEW_W / 2 - 14, y);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(v, VIEW_W / 2 + 14, y);
    ctx.font = '16px system-ui, sans-serif';
  });
  const pulse = 0.65 + Math.sin(S.time * 3.2) * 0.35;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Press R to keep another Hollow', VIEW_W / 2, 452);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawPause(ctx, S) {
  ctx.fillStyle = 'rgba(5,7,12,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5f0dc';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 6);
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.75)';
  ctx.fillText('The lantern waits. P or Esc to go on.', VIEW_W / 2, VIEW_H / 2 + 24);
  ctx.textAlign = 'left';
}

// The conversation box: a name plate in the speaker's colour, the line, and
// a patient "E ▸" waiting at the corner. Drawn last, over everything.
function drawDialogue(ctx, S) {
  const d = S.dialogue;
  const bw = 776, bh = 106, bx = (VIEW_W - bw) / 2, by = VIEW_H - bh - 16;
  rr(ctx, bx, by, bw, bh, 12);
  ctx.fillStyle = 'rgba(8,10,16,0.90)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1; ctx.stroke();
  // name plate
  ctx.font = 'bold 12px system-ui, sans-serif';
  const nw = ctx.measureText(d.name).width + 22;
  rr(ctx, bx + 14, by - 11, nw, 22, 7);
  ctx.fillStyle = d.color; ctx.fill();
  ctx.fillStyle = '#10131a';
  ctx.textAlign = 'center';
  ctx.fillText(d.name, bx + 14 + nw / 2, by + 3.5);
  ctx.textAlign = 'left';
  // a living person's regard, worn on the same strip: hearts, tier, count
  if (d.npcId && S.affinity && S.affinity[d.npcId] !== undefined) {
    const v = S.affinity[d.npcId];
    const filled = Math.round(v / 25);
    const hearts = '♥'.repeat(filled) + '♡'.repeat(4 - filled);
    ctx.font = '12px system-ui, sans-serif';
    const hw = ctx.measureText(hearts).width;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ff8fab';
    ctx.fillText(hearts, bx + bw - 14, by + 3.5);
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.85)';
    ctx.fillText(`${affTierName(v)} · ${v}`, bx + bw - 22 - hw, by + 3.5);
    ctx.textAlign = 'left';
  }
  // who is speaking, worn quietly under the plate: their people, and the
  // nature they bring — set by main.js when the conversation opens
  if (d.raceLine) {
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.55)';
    ctx.fillText(d.raceLine, bx + 20, by + 20);
  }
  // the line itself
  ctx.font = '15.5px system-ui, sans-serif';
  ctx.fillStyle = '#f5f0dc';
  wrapText(ctx, d.lines[d.idx], bx + 20, by + 36, bw - 40, 22);
  // advance prompt, breathing gently
  const pulse = 0.55 + Math.sin(S.time * 3.4) * 0.35;
  ctx.globalAlpha = Math.max(0.25, pulse);
  ctx.font = 'bold 12.5px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'right';
  ctx.fillText('E ▸', bx + bw - 16, by + bh - 13);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

// ---------------- the keeper's condition, worn openly ------------------------
// Small chips under the minimap: one per active status, a glyph in its
// colour and the time it has left. The panel (below) tells the whole story.
function drawStatusGlyph(ctx, id, x, y, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
  if (id === 'warmth') { // a small flame
    ctx.beginPath();
    ctx.moveTo(0, 6); ctx.quadraticCurveTo(-4.6, 1, -2.2, -3);
    ctx.quadraticCurveTo(-0.8, -5.4, 0, -7); ctx.quadraticCurveTo(1, -5, 2.4, -2.8);
    ctx.quadraticCurveTo(4.6, 1, 0, 6); ctx.fill();
  } else if (id === 'tea') { // a cup
    ctx.beginPath();
    ctx.moveTo(-5, -2.4); ctx.lineTo(5, -2.4); ctx.lineTo(3.8, 3.6); ctx.lineTo(-3.8, 3.6);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(6.4, -0.4, 2, -1.1, 1.1); ctx.stroke();
  } else if (id === 'wellfed') { // a leaf
    ctx.beginPath(); ctx.ellipse(0, 0, 5.6, 3.2, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(8,10,14,0.5)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-4.4, 2.6); ctx.lineTo(4.4, -2.6); ctx.stroke();
  } else if (id === 'chilled' || id === 'chilling') { // a snowflake
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -5.4, Math.sin(a) * -5.4);
      ctx.lineTo(Math.cos(a) * 5.4, Math.sin(a) * 5.4);
      ctx.stroke();
    }
  } else if (id === 'drenched') { // a droplet
    ctx.beginPath();
    ctx.moveTo(0, -6.4); ctx.quadraticCurveTo(4.8, 0.4, 3.4, 3.2);
    ctx.quadraticCurveTo(1.6, 6, 0, 6); ctx.quadraticCurveTo(-1.6, 6, -3.4, 3.2);
    ctx.quadraticCurveTo(-4.8, 0.4, 0, -6.4); ctx.fill();
  } else if (id === 'gloom') { // a crescent, eating its own light
    ctx.beginPath(); ctx.arc(0, 0, 5.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(8,10,14,0.88)';
    ctx.beginPath(); ctx.arc(2.2, -1.4, 4.2, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'song') { // a note, holding the feet
    ctx.beginPath(); ctx.ellipse(-1.8, 3.4, 2.8, 2, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0.8, 3); ctx.lineTo(0.8, -5.4); ctx.lineTo(4.6, -3.8); ctx.lineTo(4.6, -1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.8, -5.4); ctx.lineTo(4.6, -3.8); ctx.stroke();
  } else if (id === 'nightsight') { // an eye, opened wider than the dark allows
    ctx.beginPath();
    ctx.moveTo(-6, 0); ctx.quadraticCurveTo(0, -6.4, 6, 0); ctx.quadraticCurveTo(0, 6.4, -6, 0);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'stung') { // a barb, still arguing with the leg it lives in
    ctx.beginPath(); ctx.moveTo(-4.8, 4.8); ctx.lineTo(3.2, -3.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3.2, -3.2); ctx.lineTo(0.4, -3.4); ctx.lineTo(3.4, -0.4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-1.2, 1.2); ctx.lineTo(-4, 0.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1.2, -1.2); ctx.lineTo(0.6, -4); ctx.stroke();
  } else if (id === 'gale') { // the wind, caught mid-favour: three turning strokes
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 2.6, Math.sin(a) * 2.6, 3.1, a, a + 2.2); ctx.stroke();
    }
  } else if (id === 'stone') { // a small mountain, worn as skin
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * 5.6, py = Math.sin(a) * 5.6;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'fired') { // a pepper's star: spice, worn in the blood
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -5.6, Math.sin(a) * -5.6);
      ctx.lineTo(Math.cos(a) * 5.6, Math.sin(a) * 5.6);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'moontea') { // a crescent over a cup: the altar's tea
    ctx.beginPath(); ctx.arc(-1.4, -2.6, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(8,10,14,0.88)';
    ctx.beginPath(); ctx.arc(0.4, -3.8, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-5, 2.6); ctx.lineTo(5, 2.6); ctx.lineTo(3.8, 6); ctx.lineTo(-3.8, 6);
    ctx.closePath(); ctx.fill();
  } else if (id === 'stewwarm') { // a pot, still steaming
    ctx.beginPath();
    ctx.moveTo(-5.4, -1); ctx.lineTo(5.4, -1); ctx.lineTo(4.2, 5); ctx.lineTo(-4.2, 5);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-2.4, -3.4); ctx.quadraticCurveTo(-1.4, -5.4, -2.4, -6.8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2.2, -3.4); ctx.quadraticCurveTo(3.2, -5.4, 2.2, -6.8); ctx.stroke();
  } else if (id === 'bandage') { // a bound cross
    ctx.fillRect(-1.8, -5.6, 3.6, 11.2);
    ctx.fillRect(-5.6, -1.8, 11.2, 3.6);
  } else if (id === 'oil') { // a lamp, burning wider than it should
    ctx.fillRect(-4.6, 1.4, 9.2, 4.4);
    ctx.beginPath();
    ctx.moveTo(0, -6.6); ctx.quadraticCurveTo(3, -1.6, 0, 1.2);
    ctx.quadraticCurveTo(-3, -1.6, 0, -6.6); ctx.fill();
  } else if (id === 'bell') { // the bell itself, mid-ring
    ctx.beginPath(); ctx.arc(0, -0.6, 4.8, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(-4.8, -1.2, 9.6, 2);
    ctx.fillRect(-5.8, 0.8, 11.6, 1.8);
    ctx.beginPath(); ctx.arc(0, 4.6, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -0.6, 7.6, -2.4, -0.7); ctx.stroke();
  } else if (id === 'infirmary') { // a cross in a ring: care, at hand
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillRect(-1.4, -4, 2.8, 8);
    ctx.fillRect(-4, -1.4, 8, 2.8);
  } else if (id === 'dry') { // a droplet, struck through: the rain refused
    ctx.beginPath();
    ctx.moveTo(0, -6.4); ctx.quadraticCurveTo(4.8, 0.4, 3.4, 3.2);
    ctx.quadraticCurveTo(1.6, 6, 0, 6); ctx.quadraticCurveTo(-1.6, 6, -3.4, 3.2);
    ctx.quadraticCurveTo(-4.8, 0.4, 0, -6.4); ctx.fill();
    ctx.strokeStyle = 'rgba(8,10,14,0.85)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-5, 5); ctx.lineTo(5, -5); ctx.stroke();
  } else if (id === 'tide') { // a wave, curling: the pond's blessing
    ctx.beginPath(); ctx.arc(-1, 1, 4.6, 0.6, 2.6); ctx.stroke();
    ctx.beginPath(); ctx.arc(2.4, -1.6, 3, 0.4, 2.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-5.4, 5.4); ctx.lineTo(5.4, 5.4); ctx.stroke();
  } else if (id === 'feast') { // a platter under its dome: the table, remembered
    ctx.beginPath(); ctx.arc(0, 1.4, 5.4, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(-6.4, 1.4, 12.8, 1.8);
    ctx.beginPath(); ctx.arc(0, -4.6, 1.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawStatusChips(ctx, S) {
  const list = S.statusList || [];
  if (!list.length) return;
  let x = 14;
  const y = 206; // beneath the minimap, in the quiet margin
  ctx.font = 'bold 8.5px system-ui, sans-serif';
  for (const st of list.slice(0, 6)) {
    const timed = /^\d+s$|%/.test(st.remain);
    const tw = timed ? ctx.measureText(st.remain).width + 5 : 0;
    const w = 24 + tw;
    rr(ctx, x, y, w, 22, 6);
    ctx.fillStyle = 'rgba(6,8,12,0.55)'; ctx.fill();
    ctx.strokeStyle = st.color; ctx.lineWidth = 1; ctx.globalAlpha = 0.65; ctx.stroke(); ctx.globalAlpha = 1;
    drawStatusGlyph(ctx, st.id, x + 12, y + 11, st.color);
    if (timed) {
      ctx.fillStyle = 'rgba(245,240,220,0.9)';
      ctx.fillText(st.remain, x + 23, y + 14.5);
    }
    x += w + 5;
  }
}

// ---------------- the ledger's third page: trades & feats -----------------------
// The keeper's second education, and the Hollow's memory of them: five
// trades with their masters, ranks and the next rank's promise — and the
// feats, lit gold as they are earned. Read on the panel's third page (C,
// then T twice).
function drawProfPanel(ctx, S) {
  const done = FEATS.filter((f) => (S.feats || {})[f.id]).length;
  const { X, Y, W, H } = panelFrame(ctx, 'TRADES & TRIUMPHS',
    `Day ${S.day} · feats ${done} of ${FEATS.length} — the Hollow remembers`);
  const LX = X + 26, LW = 256;
  const MX = X + 302, MW = 256;
  const RX = X + 578, RW = W - 578 - 26;
  const ROMAN = ['0', 'I', 'II', 'III'];

  let ly = panelSection(ctx, LX, Y + 88, 'THE FIVE TRADES', LW);
  ctx.font = '10.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.6)';
  ctx.fillText('Learned from a Friend among the Hollow’s people.', LX, ly);
  ly += 16;
  for (const P of PROFESSIONS) {
    const taught = !!((S.profTaught || {})[P.id]);
    const rank = profRankS(S, P.id);
    const xp = (S.profs || {})[P.id] || 0;
    const mentor = NPC_SOCIAL[P.mentor];
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = taught ? P.color : 'rgba(200,206,216,0.45)';
    ctx.fillText(P.name, LX, ly);
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.55)';
    ctx.textAlign = 'right';
    ctx.fillText(mentor ? `${mentor.name} teaches` : '', LX + LW, ly);
    ctx.textAlign = 'left';
    ly += 13;
    ctx.font = '11px system-ui, sans-serif';
    if (!taught) {
      ctx.fillStyle = 'rgba(200,206,216,0.5)';
      ctx.fillText(`Untaught — stand Friend with ${mentor ? mentor.name : 'its master'} to learn`, LX + 8, ly);
    } else if (rank >= 3) {
      ctx.fillStyle = '#ffd23d';
      ctx.fillText(`Rank III — mastered · ${xp} practice`, LX + 8, ly);
    } else {
      ctx.fillStyle = 'rgba(245,240,220,0.85)';
      ctx.fillText(`Rank ${ROMAN[rank]} · ${xp} practice — rank ${ROMAN[rank + 1]} at ${P.xp[rank]}`, LX + 8, ly);
    }
    ly += 12.5;
    ctx.font = '10px system-ui, sans-serif';
    for (let r = 0; r < 3; r++) {
      const got = taught && rank > r;
      ctx.fillStyle = got ? 'rgba(245,240,220,0.8)' : 'rgba(200,206,216,0.4)';
      ctx.fillText(`${got ? '✦' : '·'} ${ROMAN[r + 1]} — ${P.perks[r]}`, LX + 8, ly);
      ly += 11.5;
    }
    ly += 9;
  }

  const featCol = (x, w, list, title) => {
    let fy = panelSection(ctx, x, Y + 88, title, w);
    for (const f of list) {
      const got = !!((S.feats || {})[f.id]);
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillStyle = got ? '#ffd23d' : 'rgba(200,206,216,0.5)';
      ctx.fillText(`${got ? '✦' : '·'} ${f.name}`, x, fy);
      fy += 12;
      ctx.font = '10.5px system-ui, sans-serif';
      ctx.fillStyle = got ? 'rgba(245,240,220,0.7)' : 'rgba(200,206,216,0.4)';
      wrapText(ctx, f.desc, x + 12, fy, w - 14, 12.5);
      fy += 26;
    }
    return fy;
  };
  featCol(MX, MW, FEATS.slice(0, 8), 'FEATS OF THE HOLLOW');
  const ry = featCol(RX, RW, FEATS.slice(8), 'FEATS, CONTINUED');
  ctx.font = 'italic 11px Georgia, serif';
  ctx.fillStyle = 'rgba(245,240,220,0.55)';
  wrapText(ctx, 'What the keeper does, the Hollow keeps. Feats are announced as they are earned — there is no other ledger of them, and no other judge.', RX, ry + 6, RW - 4, 14);

  ctx.font = '11.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.5)';
  ctx.textAlign = 'center';
  ctx.fillText('T — back to the keeper · C or Esc — close · the world waits, but the night does not hurry', VIEW_W / 2, Y + H - 14);
  ctx.textAlign = 'left';
}

// ---------------- the character status panel (C) -----------------------------
// The keeper's whole ledger on one page: bars, blessings, companions and
// errands. The world waits behind it — opening the panel pauses the run.
function drawStatusPanel(ctx, S) {
  if (S.panelPage === 2) { drawProfPanel(ctx, S); return; } // the ledger's third page: trades & feats
  if (S.panelPage === 1) { drawGearPanel(ctx, S); return; } // the ledger's second page: calling, arms & craft
  const p = S.player;
  const W = 840, H = 524, X = (VIEW_W - W) / 2, Y = (VIEW_H - H) / 2;
  ctx.fillStyle = 'rgba(4,5,9,0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  rr(ctx, X, Y, W, H, 14);
  ctx.fillStyle = 'rgba(9,11,18,0.96)'; ctx.fill();
  ctx.strokeStyle = 'rgba(216,178,92,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
  rr(ctx, X + 5, Y + 5, W - 10, H - 10, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1; ctx.stroke();

  ctx.textAlign = 'center';
  try { ctx.letterSpacing = '4px'; } catch { /* older engines: no harm done */ }
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillStyle = '#f7e8bd';
  ctx.fillText('KEEPER OF THE HOLLOW', VIEW_W / 2, Y + 38);
  try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
  ctx.font = '12.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.8)';
  const moon = bloodMoon(S) && isNightTod(S.tod) ? ' · BLOOD MOON' : '';
  ctx.fillText(
    `Day ${S.day} · ${clockText(S.tod)} ${phaseName(S.tod)} · ${BIOME_NAMES[S.biome] || 'Emberwood'} · ${WEATHER_NAMES[S.weather] || 'Clear'}${moon}`,
    VIEW_W / 2, Y + 60);
  ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(216,178,92,0.35)';
  ctx.beginPath(); ctx.moveTo(X + 26, Y + 72); ctx.lineTo(X + W - 26, Y + 72); ctx.stroke();

  const LX = X + 26, LW = 256; // left column: the keeper, their blessings, their company
  const MX = X + 302, MW = 256; // middle: effects upon them, and their errands
  const RX = X + 578, RW = W - 578 - 26; // right: the heart's ledger, and the Hollow's politics
  let ly = Y + 88;
  bar(ctx, LX, ly, LW, 15, p.hp / maxHpOfS(S), '#d64545', `HEALTH ${Math.ceil(p.hp)} / ${maxHpOfS(S)}`);
  bar(ctx, LX, ly + 21, LW, 15, p.hunger / 100, '#e8a33d', `HUNGER ${Math.ceil(p.hunger)} / 100`);
  bar(ctx, LX, ly + 42, LW, 15, (S.ember || 0) / EMBER_MAX, '#7fb2e0', `EMBERLIGHT ${Math.floor(S.ember || 0)} / ${EMBER_MAX}`);
  ly += 72;
  ctx.font = '12.5px system-ui, sans-serif';
  ctx.fillStyle = '#f5f0dc';
  ctx.fillText(`Ember Shards  ${S.shards} / 3`, LX, ly);
  ctx.fillStyle = 'rgba(245,240,220,0.75)';
  ctx.textAlign = 'right';
  ctx.fillText(`Days survived  ${Math.max(0, S.day - 1)}`, LX + LW, ly);
  ctx.textAlign = 'left';
  ly += 17;
  ctx.fillText(S.surgeUnlocked
    ? 'Lantern Surge  learned — Space, while it lasts'
    : `Lantern Surge  sleeping — Tablets teach it (${S.tabletsRead.filter(Boolean).length}/3)`, LX, ly);
  ly += 22;
  // the keeper's growth, in the ledger's small hand: a level and its
  // becoming, the four attributes, and the elements that have turned
  {
    const lv = S.level || 1;
    const at = S.attune || 'fire';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(lv >= LEVEL_CAP ? `Level ${lv} — the full measure` : `Level ${lv} · XP ${S.xp || 0} / ${xpNext(lv)}`, LX, ly);
    ctx.textAlign = 'right';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = ELEMENT_COLORS[at];
    ctx.fillText(`◆ ${ELEMENT_NAMES[at]} attuned · ${(S.attuned || ['fire']).length}/7`, LX + LW, ly);
    ctx.textAlign = 'left';
    ly += 17;
    const a = S.attrs || { might: 5, swift: 5, vigor: 5, spirit: 5 };
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.8)';
    ctx.fillText(`Might ${a.might} · Swift ${a.swift} · Vigor ${a.vigor} · Spirit ${a.spirit}`, LX, ly);
    ctx.textAlign = 'right';
    ctx.font = '11px system-ui, sans-serif';
    if ((S.attrPts || 0) > 0) {
      ctx.fillStyle = '#ffe98a';
      ctx.fillText(`${S.attrPts} point${S.attrPts > 1 ? 's' : ''} to place — T, 5–8`, LX + LW, ly);
    } else {
      ctx.fillStyle = 'rgba(245,240,220,0.55)';
      ctx.fillText(`Regalia — ${RELIC_TIERS[S.relicTier || 0].name}`, LX + LW, ly);
    }
    ctx.textAlign = 'left';
    ly += 17;
    // the turned elements, named in their own colours; the rest sleep
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    let ex = LX;
    ctx.fillText('Turned —', ex, ly);
    ex += ctx.measureText('Turned —').width + 5;
    for (const el of (S.attuned || ['fire'])) {
      ctx.fillStyle = ELEMENT_COLORS[el];
      const nm = ELEMENT_NAMES[el];
      ctx.fillText(nm, ex, ly);
      ex += ctx.measureText(nm).width + 8;
    }
    ctx.fillStyle = 'rgba(245,240,220,0.45)';
    ctx.fillText('· deeds wake the rest', ex, ly);
    ly += 19;
  }

  const section = (x, y, title, w) => {
    ctx.font = 'bold 11px system-ui, sans-serif';
    try { ctx.letterSpacing = '2.5px'; } catch { /* as above */ }
    ctx.fillStyle = '#d8b25c';
    ctx.fillText(title, x, y);
    try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
    ctx.strokeStyle = 'rgba(216,178,92,0.25)';
    ctx.beginPath(); ctx.moveTo(x, y + 5); ctx.lineTo(x + w, y + 5); ctx.stroke();
    return y + 20;
  };

  ly = section(LX, ly, 'BLESSINGS OF THE HOLLOW', LW);
  const passives = [
    { owned: S.charm, name: 'Ember Charm', color: '#ffb347', desc: 'Lantern light +25% — Moss’s gift' },
    { owned: S.brooch, name: 'Starlight Brooch', color: '#dff2ff', desc: 'Points to the nearest shard' },
    { owned: S.frostbell, name: 'Frostbell', color: '#bcd8f5', desc: 'Shades in your light slow 25%' },
    { owned: S.moonveil, name: 'Moonveil Charm', color: '#c9bff0', desc: 'Night lantern light +15%' },
    { owned: S.quiver, name: 'Ranger’s Quiver', color: '#8fce62', desc: 'Ember Bolt costs 15 Emberlight' },
    { owned: S.feather, name: 'Featherfall Charm', color: '#faf0d8', desc: 'Movement +10% — Aurelia’s lesson' },
    { owned: S.glimmer, name: 'Glimmerdust', color: '#f2a7d8', desc: 'Lantern +10% · wildlife keeps its calm' },
    { owned: S.dscale, name: 'Dragonscale', color: '#e2603c', desc: 'Your fire +20% · the Hulk’s slam softer' },
  ];
  for (const ps of passives) {
    ctx.save();
    ctx.translate(LX + 8, ly - 3.5); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = ps.owned ? ps.color : 'rgba(140,148,160,0.3)';
    ctx.fillRect(-4.4, -4.4, 8.8, 8.8);
    ctx.restore();
    ctx.font = 'bold 12.5px system-ui, sans-serif';
    ctx.fillStyle = ps.owned ? '#f5f0dc' : 'rgba(200,206,216,0.45)';
    ctx.fillText(ps.name, LX + 22, ly);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = ps.owned ? 'rgba(245,240,220,0.65)' : 'rgba(200,206,216,0.35)';
    ctx.fillText(ps.owned ? ps.desc : 'Not yet found', LX + 22, ly + 10.5);
    ly += 19;
  }
  ly += 4;
  ly = section(LX, ly, 'COMPANIONS', LW);
  ctx.font = '12px system-ui, sans-serif';
  const companionRow = (name, color, state) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(LX + 7, ly - 4, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(name, LX + 20, ly);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.fillText(state, LX + 20 + ctx.measureText(name).width + 8, ly);
    ctx.font = '12px system-ui, sans-serif';
    ly += 15;
  };
  companionRow('Pip, firefly sprite', '#d8f79a', S.pip ? `· Spirit · following you · Lv ${S.pipLevel || 1}` : '· Spirit · with Bram, by night');
  for (const def of LOST_ONES) {
    const st = S.lostState[def.id];
    const ally = (S.allies || []).find((a) => a.id === def.id && !a.aid);
    const state = st === 'converted' ? `· following — won over · Lv ${ally ? ally.level || 1 : 1}`
      : st === 'banished' ? '· banished, gone'
      : S.lostActive && S.lostActive.id === def.id
        ? (S.lostActive.state === 'wavering' ? '· wavering — waiting on you' : '· hunting you, tonight')
        : '· comes by night';
    companionRow(`${def.name} · ${RACES[LOST_RACE[def.id]].name}`, def.color, state);
  }

  let ry = section(MX, Y + 88, 'ACTIVE EFFECTS', MW);
  const list = S.statusList || [];
  if (!list.length) {
    ctx.font = 'italic 12px Georgia, serif';
    ctx.fillStyle = 'rgba(245,240,220,0.55)';
    ctx.fillText('None — the Hollow is quiet in you, for now.', MX, ry);
    ry += 20;
  }
  for (const st of list.slice(0, 5)) {
    rr(ctx, MX, ry - 10, 13, 13, 3.5);
    ctx.fillStyle = st.color; ctx.fill();
    ctx.font = 'bold 12.5px system-ui, sans-serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(st.name, MX + 20, ry + 1);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = st.color;
    const nw = ctx.measureText(st.name).width;
    ctx.fillText(st.remain, MX + 26 + nw, ry + 1);
    ctx.fillStyle = 'rgba(245,240,220,0.62)';
    wrapText(ctx, st.desc, MX + 20, ry + 14, MW - 24, 13.5);
    ry += 36;
  }
  if (list.length > 5) {
    ctx.font = 'italic 11px Georgia, serif';
    ctx.fillStyle = 'rgba(245,240,220,0.5)';
    ctx.fillText(`…and ${list.length - 5} more — the chips under the map keep count.`, MX, ry - 4);
    ry += 10;
  }
  ry += 6;
  ry = section(MX, ry, 'ERRANDS OF THE HOLLOW', MW);
  ctx.font = '11.5px system-ui, sans-serif';
  const n = S.npc;
  const quests = [];
  quests.push(!n.metMoss ? 'Moss — unmet, somewhere green'
    : n.questMoss === 'active' ? `Moss’s pot — berries ${Math.min(S.inv.berries, 3)}/3`
    : n.questMoss === 'done' ? 'Moss’s stew — wood for a bowl' : 'Moss — met');
  quests.push(!n.metSera ? 'The Duchess — unmet; dusk hours'
    : n.questSera === 'active' ? `A roast for the Duchess — ${S.inv.roast > 0 ? 'ready' : 'cook one'}`
    : 'The Duchess — fond, her word');
  quests.push(!n.metYuki ? 'Yuki — unmet, far in the snow'
    : n.questYuki === 'active' ? `Shrine petals — ${Math.min(S.inv.moonpetal, 2)}/2`
    : 'The shrine brews tea — 1 petal');
  quests.push(!n.metSally ? 'Sally — unmet; bring stones'
    : !n.sallyTraded ? `Sally’s bargain — stone ${Math.min(S.inv.stone, 3)}/3`
    : 'Sally’s cakes — stone a slice');
  quests.push(!n.metLunara ? 'Lunara — unmet; night hours'
    : n.questLunara === 'active' ? `Altar petals — ${Math.min(S.inv.moonpetal, 2)}/2`
    : 'The Moonveil — worn');
  quests.push(!n.metSylvaris ? 'Sylvaris — unmet, in Emberwood'
    : n.questSylvaris === 'active' ? `Ranger’s trial — bolt-felled ${Math.min(3, S.boltKills - n.boltBase)}/3`
    : 'The Quiver — bolts fly cheaper');
  quests.push(!n.metAurelia ? 'Aurelia — unmet; dawn hours'
    : n.questAurelia === 'active' ? `Tea for the tower — ${S.inv.tea > 0 ? 'ready' : 'brew it first'}`
    : 'Featherfall — worn light');
  quests.push(!n.metFaylith ? 'Faylith — unmet, in a green glade'
    : n.questFaylith === 'active' ? `A picnic for the glade — cake ${S.inv.cake > 0 ? '✓' : '…'} · tea ${S.inv.tea > 0 ? '✓' : '…'}`
    : 'The Glimmer — worn on the light');
  quests.push(!n.metKaida ? 'Kaida — unmet; ember hours'
    : n.questKaida === 'active' ? 'The Mountain’s measure — fell the Hulk'
    : n.questKaida === 'ready' ? 'Kaida waits — the mountain is felled'
    : 'Dragonscale — worn in the blood');
  quests.push(`Keeper’s Tablets — ${S.tabletsRead.filter(Boolean).length} / ${S.world.tablets.length} read`);
  quests.push(S.shards >= 3 ? 'The beacon waits — carry them home' : `Ember Shards — gathered ${S.shards} / 3`);
  for (const q of quests) {
    ctx.fillStyle = 'rgba(216,178,92,0.85)';
    ctx.fillText('·', MX + 2, ry);
    ctx.fillStyle = 'rgba(245,240,220,0.85)';
    ctx.fillText(q, MX + 12, ry);
    ry += 15.5;
  }

  // the right column: first the heart's ledger — every living person of the
  // Hollow, how warmly they hold the keeper (Bram keeps no ledger; the dead
  // do not hold opinions, only regrets)
  let dy = section(RX, Y + 88, 'AFFINITY', RW);
  for (const id of AFFINITY_IDS) {
    const soc = NPC_SOCIAL[id];
    const v = S.affinity[id];
    ctx.fillStyle = soc.color;
    ctx.beginPath(); ctx.arc(RX + 5, dy - 4, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(soc.name, RX + 15, dy);
    // their people, in a smaller hand after the name — ten rows now, and
    // the column keeps its manners by breathing a little tighter
    const nameW = ctx.measureText(soc.name).width;
    ctx.font = '9.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.5)';
    ctx.fillText(RACES[NPC_RACE[id]].name, RX + 21 + nameW, dy);
    // and their strongest thread in the web, when the column has room:
    // a heart for their closest friend, a cross for their bitterest foe
    const raceW = ctx.measureText(RACES[NPC_RACE[id]].name).width;
    let bondBest = null;
    for (const bd of BONDS) {
      if (bd.a !== id && bd.b !== id) continue;
      const other = bd.a === id ? bd.b : bd.a;
      const v = (S.bonds || {})[bd.a < bd.b ? bd.a + '|' + bd.b : bd.b + '|' + bd.a] || 0;
      if (Math.abs(v) >= 20 && (!bondBest || Math.abs(v) > Math.abs(bondBest.v))) bondBest = { other, v };
    }
    if (bondBest) {
      const oname = NPC_SOCIAL[bondBest.other] ? NPC_SOCIAL[bondBest.other].name
        : bondBest.other === 'bram' ? 'Bram'
        : (LOST_ONES.find((l) => l.id === bondBest.other) || {}).name || '';
      const mark = `${bondBest.v > 0 ? '♥' : '✕'} ${oname}`;
      const mx = RX + 27 + nameW + raceW;
      if (oname && mx + ctx.measureText(mark).width < RX + RW - 70) {
        ctx.fillStyle = bondBest.v > 0 ? '#a8d86a' : '#e06a5a';
        ctx.fillText(mark, mx, dy);
      }
    }
    const filled = Math.round(v / 25);
    ctx.textAlign = 'right';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = '#ff8fab';
    ctx.fillText('♥'.repeat(filled) + '♡'.repeat(4 - filled), RX + RW - 62, dy);
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.7)';
    ctx.fillText(`${affTierName(v)} ${v}`, RX + RW, dy);
    ctx.textAlign = 'left';
    dy += 17;
  }
  dy += 6;
  // then the Hollow's politics: ten factions, their standing, their count
  dy = section(RX, dy, 'DIPLOMACY', RW);
  const standingColor = (rep) => (rep <= -50 ? '#e06a5a' : rep <= -10 ? '#e8a33d' : rep < 30 ? 'rgba(245,240,220,0.55)' : rep < 70 ? '#a8d86a' : '#7fd6c9');
  for (const f of FACTIONS) {
    const rep = S.rep[f.id];
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(f.name, RX, dy);
    // the web, worn compactly: each faction's strongest friend and
    // bitterest foe among its peers, in the panel's small hand
    let friend = null, foe = null;
    for (const g of FACTIONS) {
      if (g.id === f.id) continue;
      const lv = (S.rel || {})[f.id < g.id ? f.id + '|' + g.id : g.id + '|' + f.id] || 0;
      if (lv >= 1 && (!friend || lv > friend.lv)) friend = { id: g.id, lv };
      if (lv <= -1 && (!foe || lv < foe.lv)) foe = { id: g.id, lv };
    }
    let mx = RX + ctx.measureText(f.name).width + 8; // measured in the name's own font
    ctx.font = '9px system-ui, sans-serif';
    if (friend) { ctx.fillStyle = '#a8d86a'; ctx.fillText('♥' + FACTION_SHORT[friend.id], mx, dy); mx += 24; }
    if (foe) { ctx.fillStyle = '#e06a5a'; ctx.fillText('✕' + FACTION_SHORT[foe.id], mx, dy); }
    ctx.textAlign = 'right';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = standingColor(rep);
    ctx.fillText(`${standingName(rep)} · ${rep > 0 ? '+' : ''}${rep}`, RX + RW, dy);
    ctx.textAlign = 'left';
    dy += 17;
  }
  ctx.font = '9.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.5)';
  ctx.fillText('♥ friend · ✕ foe, in the Hollow’s web — an ally’s rival will not serve you', RX, dy + 3);

  ctx.font = '11.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.5)';
  ctx.textAlign = 'center';
  ctx.fillText('T — turn the page: calling & craft, then trades & feats · C or Esc — close · the world waits, but the night does not hurry', VIEW_W / 2, Y + H - 14);
  ctx.textAlign = 'left';
}

// ---------------- the ledger's second page: calling, arms & craft ----------------
// The keeper as the Hollow's crafts know them: the path they walk, what they
// wear into the dark, how surely each kind of weapon sits in their hands,
// and what the Tree has taught them. 1 / 2 / 3 cycle what is worn.
function panelFrame(ctx, title, subtitle) {
  const W = 840, H = 524, X = (VIEW_W - W) / 2, Y = (VIEW_H - H) / 2;
  ctx.fillStyle = 'rgba(4,5,9,0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  rr(ctx, X, Y, W, H, 14);
  ctx.fillStyle = 'rgba(9,11,18,0.96)'; ctx.fill();
  ctx.strokeStyle = 'rgba(216,178,92,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
  rr(ctx, X + 5, Y + 5, W - 10, H - 10, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'center';
  try { ctx.letterSpacing = '4px'; } catch { /* older engines: no harm done */ }
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillStyle = '#f7e8bd';
  ctx.fillText(title, VIEW_W / 2, Y + 38);
  try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
  ctx.font = '12.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.8)';
  ctx.fillText(subtitle, VIEW_W / 2, Y + 60);
  ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(216,178,92,0.35)';
  ctx.beginPath(); ctx.moveTo(X + 26, Y + 72); ctx.lineTo(X + W - 26, Y + 72); ctx.stroke();
  return { X, Y, W, H };
}

function panelSection(ctx, x, y, title, w) {
  ctx.font = 'bold 11px system-ui, sans-serif';
  try { ctx.letterSpacing = '2.5px'; } catch { /* as above */ }
  ctx.fillStyle = '#d8b25c';
  ctx.fillText(title, x, y);
  try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
  ctx.strokeStyle = 'rgba(216,178,92,0.25)';
  ctx.beginPath(); ctx.moveTo(x, y + 5); ctx.lineTo(x + w, y + 5); ctx.stroke();
  return y + 20;
}

function drawGearPanel(ctx, S) {
  const { X, Y, W, H } = panelFrame(ctx, 'THE KEEPER’S CRAFT',
    S.cls && CLASS_BY_ID[S.cls] ? `${CLASS_BY_ID[S.cls].name} · Day ${S.day} · ${BIOME_NAMES[S.biome] || 'Emberwood'}` : 'Unchosen — the lantern waits');
  const LX = X + 26, LW = 256;
  const MX = X + 302, MW = 256;
  const RX = X + 578, RW = W - 578 - 26;
  const c = S.cls && CLASS_BY_ID[S.cls];

  // left: the calling
  let ly = panelSection(ctx, LX, Y + 88, 'CALLING', LW);
  if (c) {
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillStyle = c.color;
    ctx.fillText(c.name, LX, ly + 8);
    ly += 30;
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.85)';
    wrapText(ctx, c.desc, LX, ly, LW - 4, 15);
    ly += 62;
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.75)';
    wrapText(ctx, `Blood — Human · ${RACES.human.blurb}`, LX, ly, LW - 4, 14);
    ly += 30;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(`Signature arm — ${WEAPON_TYPE_NAMES[c.sig]}`, LX, ly);
    ly += 17;
    ctx.fillStyle = 'rgba(245,240,220,0.75)';
    ctx.fillText(c.stats, LX, ly);
    ly += 17;
    if ((S.secondSig || []).length) {
      ctx.fillStyle = '#ffe98a';
      ctx.fillText(`Second signature — ${S.secondSig.map((t) => WEAPON_TYPE_NAMES[t]).join(', ')}`, LX, ly);
      ly += 17;
    }
    if (S.classEvent) {
      ctx.fillStyle = '#ffe98a';
      wrapText(ctx, 'A vision stirs: mastery calls. Speak with Bram by the beacon, at night.', LX, ly, LW - 4, 15);
      ly += 32;
    }
    if (S.pendingChoice) {
      ctx.fillStyle = '#ffe98a';
      wrapText(ctx, 'Bram’s door stands open — close this page: 1 for the new path, 2 for the second signature.', LX, ly, LW - 4, 15);
      ly += 32;
    }
  }
  ly += 6;
  ly = panelSection(ctx, LX, ly, 'THE TREE', LW);
  ctx.font = '12.5px system-ui, sans-serif';
  ctx.fillStyle = '#f5f0dc';
  ctx.fillText(`Skill points — ${S.skillPts || 0}`, LX, ly);
  ly += 17;
  ctx.font = '11.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.7)';
  wrapText(ctx, 'Earned at dawn, for errands done, for souls won over and for the Hulk felled. K opens the Tree.', LX, ly, LW - 4, 15);
  ly += 50; // the note above wraps to three lines
  ly = panelSection(ctx, LX, ly, 'YOUR NATURE — TRAITS', LW);
  const myTraits = (S.traits || []).map((id) => TRAIT_BY_ID[id]).filter(Boolean);
  if (!myTraits.length) {
    ctx.font = 'italic 11.5px Georgia, serif';
    ctx.fillStyle = 'rgba(245,240,220,0.55)';
    ctx.fillText('None chosen — the road in was hurried.', LX, ly);
    ly += 16;
  }
  for (const t of myTraits) {
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = '#ffe98a';
    ctx.fillText(t.name, LX, ly);
    ly += 13;
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.7)';
    wrapText(ctx, t.desc, LX + 10, ly, LW - 14, 13);
    ly += 26;
  }

  // middle: what is worn, and what is carried
  let my = panelSection(ctx, MX, Y + 88, 'EQUIPMENT — 1 · 2 · 3 TO CYCLE', MW);
  const slotRow = (label, id, keyHint) => {
    const g = id && GEAR[id];
    ctx.font = 'bold 10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(216,178,92,0.9)';
    ctx.fillText(`${label}  [${keyHint}]`, MX, my);
    my += 15;
    if (g) {
      if (g.slot === 'weapon') drawWeaponShape(ctx, g.type, g.elem, MX + 8, my - 3, 1.1);
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = '#f5f0dc';
      ctx.fillText(g.name, MX + 20, my);
      my += 14;
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = ELEMENT_COLORS[g.elem] || 'rgba(245,240,220,0.7)';
      const detail = g.slot === 'weapon'
        ? `${WEAPON_TYPE_NAMES[g.type]} · ${ELEMENT_NAMES[g.elem]} · damage ${g.dmg}${penaltyOf(S, g.type) > 0 ? ` · off-path −${penaltyOf(S, g.type)}%` : ' · signature weight'}`
        : g.slot === 'armour' ? `Armor ${g.armor} · turns aside ${Math.round(armorReduction(g.armor) * 100)}% of harm (${g.armor} / ${g.armor + 60})${g.elemResist ? ` · elemental −${Math.round(g.elemResist * 100)}%` : ''}${g.swift ? ` · pace +${Math.round(g.swift * 100)}%` : ''}` : `Charm · ${g.blurb}`;
      ctx.fillText(detail, MX + 20, my);
      my += 13;
      if (g.slot === 'armour') {
        // the whole sum, as the body feels it: the armour's share, then
        // the calling's ward and the craft's small mercies multiplied in —
        // the same arithmetic main.js prices every blow with
        let total = (c ? c.def : 1) * (1 - armorReduction(g.armor));
        if (S.tree && S.tree.ironskin) total *= 0.9;
        if ((S.traits || []).includes('thickskin')) total *= 0.92;
        ctx.font = '10.5px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,233,168,0.75)';
        ctx.fillText(`With calling & craft: ${Math.round((1 - total) * 100)}% of harm turned aside in all`, MX + 20, my);
        my += 13;
      }
      ctx.font = 'italic 10.5px Georgia, serif';
      ctx.fillStyle = 'rgba(245,240,220,0.55)';
      ctx.fillText(g.blurb, MX + 20, my);
      my += 13;
      if (g.relic) { // the regalia, priced in its own coin: tier and gift
        const tier = RELIC_TIERS[S.relicTier || 0];
        ctx.font = '10.5px system-ui, sans-serif';
        ctx.fillStyle = '#ffd98a';
        const note = id === 'dawnkeeper-arm' ? `Regalia · ${tier.name} — wears your attunement, always your signature arm`
          : id === 'keeper-mantle' ? `Regalia · ${tier.name} — turns aside ${Math.round(tier.mantleResist * 100)}% of elemental harm besides`
          : `Regalia · ${tier.name} — learning +${Math.round(tier.heartXp * 100)}% · ember +${Math.round(tier.heartEmber * 100)}%${(S.relicTier || 0) >= 2 ? ' · awakenings grant a skill point' : ''}`;
        wrapText(ctx, note, MX + 20, my, MW - 24, 12.5);
        my += 25;
      }
      my += 7;
    } else {
      ctx.font = 'italic 12px Georgia, serif';
      ctx.fillStyle = 'rgba(245,240,220,0.5)';
      ctx.fillText(label === 'CHARM' ? 'Nothing worn — and the belt is bare for it' : 'Bare hands, and the Hollow’s opinion of them', MX + 20, my);
      my += 33;
    }
  };
  slotRow('WEAPON', S.gear && S.gear.weapon, '1');
  slotRow('ARMOUR', S.gear && S.gear.armour, '2');
  slotRow('CHARM', S.gear && S.gear.charm, '3');
  my += 2;
  my = panelSection(ctx, MX, my, 'IN YOUR PACK', MW);
  ctx.font = '10.5px system-ui, sans-serif';
  const ownedIds = GEAR_ORDER.filter((id) => S.gear && S.gear.owned[id]);
  if (!ownedIds.length) {
    ctx.fillStyle = 'rgba(245,240,220,0.5)';
    ctx.fillText('Nothing yet — the forge and the fallen provide.', MX, my);
    my += 14;
  }
  let packShown = 0;
  for (const id of ownedIds) {
    if (my > Y + H - 34) break; // the pack is deep; the page is not — count the rest honestly
    const g = GEAR[id];
    const worn = S.gear.weapon === id || S.gear.armour === id || S.gear.charm === id;
    ctx.fillStyle = worn ? '#ffe98a' : 'rgba(245,240,220,0.72)';
    const tag = g.slot === 'weapon' ? `${WEAPON_TYPE_NAMES[g.type]} ${g.dmg}` : g.slot === 'armour' ? `Armor ${g.armor}` : 'charm';
    ctx.fillText(`${worn ? '▸ ' : '· '}${g.name} (${tag})`, MX, my);
    my += 13.5;
    packShown++;
  }
  if (packShown < ownedIds.length) {
    ctx.fillStyle = 'rgba(245,240,220,0.5)';
    ctx.fillText(`…and ${ownedIds.length - packShown} more pieces, riding lower in the pack`, MX, my);
    my += 13.5;
  }

  // right: first the keeper's own growth — four attributes, raised a
  // point at a time with the keys 5–8 while this page is open
  let ry = panelSection(ctx, RX, Y + 88, 'ATTRIBUTES — GROWN, NOT GIVEN', RW);
  ctx.font = '11px system-ui, sans-serif';
  if ((S.attrPts || 0) > 0) {
    ctx.fillStyle = '#ffe98a';
    ctx.fillText(`${S.attrPts} attribute point${S.attrPts > 1 ? 's' : ''} unspent — press 5–8 to place`, RX, ry);
  } else {
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.fillText(`Level ${S.level || 1} · a point with every level · R turns your attunement`, RX, ry);
  }
  ry += 15;
  ATTRIBUTES.forEach((at, i) => {
    const v = (S.attrs && S.attrs[at.id]) || 5;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(`[${i + 5}] ${at.name}`, RX, ry);
    ctx.textAlign = 'right';
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.65)';
    ctx.fillText(`${v} · ${at.line}`, RX + RW, ry);
    ctx.textAlign = 'left';
    ry += 15;
  });
  ry += 5;
  // then the hands' education, and the arts they have been taught
  ry = panelSection(ctx, RX, ry, 'PROFICIENCY', RW);
  for (const t of WEAPON_TYPES) {
    const v = Math.floor((S.prof && S.prof[t]) || 0);
    const sig = isSigOf(S, t);
    ctx.font = 'bold 11.5px system-ui, sans-serif';
    ctx.fillStyle = sig ? '#ffe98a' : '#f5f0dc';
    ctx.fillText(WEAPON_TYPE_NAMES[t], RX, ry);
    ctx.textAlign = 'right';
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.7)';
    ctx.fillText(sig ? `${v} · signature` : `${v} · −${penaltyOf(S, t)}%`, RX + RW, ry);
    ctx.textAlign = 'left';
    rr(ctx, RX, ry + 5, RW, 6, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fill();
    if (v > 0) {
      rr(ctx, RX, ry + 5, Math.max(4, (RW * v) / 100), 6, 3);
      ctx.fillStyle = sig ? '#ffd23d' : '#7fb2e0'; ctx.fill();
    }
    ry += 24;
  }
  ry += 4;
  ry = panelSection(ctx, RX, ry, 'SKILLS LEARNED', RW);
  if (!S.skills || !S.skills.length) {
    ctx.font = 'italic 11.5px Georgia, serif';
    ctx.fillStyle = 'rgba(245,240,220,0.55)';
    wrapText(ctx, 'None yet — the Tree’s Ember Arts branch teaches seven, one to an element.', RX, ry, RW - 4, 15);
    ry += 32;
  }
  (S.skills || []).forEach((id, i) => {
    const sk = SKILLS[id];
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = ELEMENT_COLORS[sk.elem];
    ctx.fillText(i < 4 ? `[${i + 1}] ${sk.name}` : `${sk.name} (unslotted)`, RX, ry);
    ctx.textAlign = 'right';
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.65)';
    ctx.fillText(`${ELEMENT_NAMES[sk.elem]} · ${sk.cost}`, RX + RW, ry);
    ctx.textAlign = 'left';
    ry += 16;
  });

  ctx.font = '11.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.5)';
  ctx.textAlign = 'center';
  ctx.fillText('1 weapon · 2 armour · 3 charm — cycle what you wear · 5–8 — place an attribute point · T — trades & feats · C or Esc — close', VIEW_W / 2, Y + H - 14);
  ctx.textAlign = 'left';
}

// ---------------- the skill tree (K) -----------------------------------------
// Three branches against the dark: the Craft that keeps a keeper whole, the
// Arts that spend their light, and the Body that endures. A point a node,
// bought by letter, and the points themselves counted in dawns and deeds.
function drawSkillTree(ctx, S) {
  const W = 880, H = 500, X = (VIEW_W - W) / 2, Y = (VIEW_H - H) / 2;
  ctx.fillStyle = 'rgba(4,5,9,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  rr(ctx, X, Y, W, H, 14);
  ctx.fillStyle = 'rgba(9,11,18,0.96)'; ctx.fill();
  ctx.strokeStyle = 'rgba(216,178,92,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
  rr(ctx, X + 5, Y + 5, W - 10, H - 10, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'center';
  try { ctx.letterSpacing = '4px'; } catch { /* as above */ }
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillStyle = '#f7e8bd';
  ctx.fillText('THE SKILL TREE', VIEW_W / 2, Y + 38);
  try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
  ctx.font = '12.5px system-ui, sans-serif';
  ctx.fillStyle = S.skillPts > 0 ? '#ffe98a' : 'rgba(245,240,220,0.8)';
  ctx.fillText(`Skill points — ${S.skillPts || 0} · a dawn, an errand, a soul or a Hulk earns one`, VIEW_W / 2, Y + 60);
  ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(216,178,92,0.35)';
  ctx.beginPath(); ctx.moveTo(X + 26, Y + 72); ctx.lineTo(X + W - 26, Y + 72); ctx.stroke();

  const colW = 272, gap = (W - 52 - colW * 3) / 2;
  TREE_BRANCHES.forEach((br, bi) => {
    const bx = X + 26 + bi * (colW + gap);
    let by = panelSection(ctx, bx, Y + 92, br.name.toUpperCase(), colW);
    for (const node of TREE_NODES.filter((n) => n.branch === br.id)) {
      const learned = !!(S.tree && S.tree[node.id]);
      const afford = (S.skillPts || 0) > 0;
      const letter = node.key.replace('Key', '');
      ctx.font = 'bold 12.5px system-ui, sans-serif';
      ctx.fillStyle = learned ? '#a8d86a' : afford ? '#f5f0dc' : 'rgba(245,240,220,0.55)';
      const sk = node.skill && SKILLS[node.skill];
      if (sk) { // the arts wear their element
        ctx.fillStyle = learned ? '#a8d86a' : ELEMENT_COLORS[sk.elem];
      }
      ctx.fillText(learned ? `✓ ${node.name}` : `[${letter}] ${node.name}`, bx, by);
      ctx.textAlign = 'right';
      ctx.font = '10.5px system-ui, sans-serif';
      ctx.fillStyle = learned ? 'rgba(168,216,106,0.8)' : 'rgba(255,233,168,0.75)';
      ctx.fillText(learned ? 'learned' : '1 pt', bx + colW, by);
      ctx.textAlign = 'left';
      ctx.font = '10.5px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(245,240,220,0.6)';
      ctx.fillText(node.desc, bx + 12, by + 13);
      by += 30;
    }
  });

  ctx.font = '11.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.5)';
  ctx.textAlign = 'center';
  ctx.fillText('Press a node’s letter to learn it · K or Esc — close', VIEW_W / 2, Y + H - 14);
  ctx.textAlign = 'left';
}

// ---------------- the choosing of a keeper --------------------------------------
// Before the calling, the person: the Hollow asks once who carries the
// lantern — a woman or a man — and remembers. Two figures stand side by
// side in the new chibi manner, long hair or short, under the same hood.
function drawGenderSelectVector(ctx, S) {
  ctx.fillStyle = 'rgba(5,7,16,0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  try { ctx.letterSpacing = '4px'; } catch { /* as above */ }
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillStyle = '#f7e8bd';
  ctx.fillText('WHO CARRIES THE LANTERN?', VIEW_W / 2, 84);
  try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.8)';
  ctx.fillText('The Hollow does not mind. It asks only so it may picture you rightly — in every dusk,', VIEW_W / 2, 110);
  ctx.fillText('every portrait, every retelling. Press 1 or F — or 2 or M — or click a figure.', VIEW_W / 2, 128);

  const figure = (cx, cy, gender) => {
    // one keeper, standing for inspection: hood, hair, face, lantern, blade
    shadow(ctx, cx, cy + 34, 20, 6);
    ctx.fillStyle = '#54603a'; // the Warden's green, before any calling is chosen
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy - 6); ctx.lineTo(cx + 11, cy - 6);
    ctx.lineTo(cx + 15, cy + 32); ctx.lineTo(cx - 15, cy + 32);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.strokeStyle = '#d8b25c'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(cx - 13.4, cy + 27); ctx.lineTo(cx + 13.4, cy + 27); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - 4); ctx.lineTo(cx, cy + 27); ctx.stroke();
    ctx.fillStyle = '#274e4a'; // the hood, behind the head
    ctx.beginPath(); ctx.arc(cx, cy - 15, 15.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.2; ctx.stroke();
    headBall(ctx, cx, cy - 14.5, 13.2, '#e8c39a');
    ctx.fillStyle = '#5d3d28';
    if (gender === 'f') {
      ctx.beginPath(); ctx.arc(cx, cy - 18.5, 13.4, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
      ctx.fillRect(cx - 15.2, cy - 16, 5.6, 42); ctx.fillRect(cx + 9.6, cy - 16, 5.6, 42);
      ctx.beginPath(); ctx.arc(cx - 12.4, cy + 26, 2.8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 12.4, cy + 26, 2.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d8b25c'; // a gold clasp in the long fall, because she would
      ctx.beginPath(); ctx.arc(cx - 12.4, cy + 12, 1.7, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(cx, cy - 17.5, 13.4, Math.PI * 1.04, Math.PI * 1.96); ctx.fill();
      ctx.fillRect(cx - 13.6, cy - 17, 3.4, 9); ctx.fillRect(cx + 10.2, cy - 17, 3.4, 9);
    }
    chibiFace(ctx, cx, cy - 14.5, 13.2, 1, { iris: '#3a5a54' });
    // the lantern, held at the side, already lit
    const glow = ctx.createRadialGradient(cx + 24, cy + 6, 2, cx + 24, cy + 6, 22);
    glow.addColorStop(0, 'rgba(255,214,130,0.55)');
    glow.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx + 24, cy + 6, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(cx + 21.4, cy + 1, 5.2, 8);
    ctx.strokeStyle = '#8a6f3c'; ctx.lineWidth = 1.2; ctx.strokeRect(cx + 21.4, cy + 1, 5.2, 8);
    drawWeaponShape(ctx, 'blade', 'fire', cx - 22, cy + 8, 1.15);
  };

  const cw = 250, ch = 300, gap = 40;
  const x0 = (VIEW_W - (cw * 2 + gap)) / 2, y0 = 152;
  const cards = [
    { g: 'f', key: '1 · F', title: 'THE KEEPER, A WOMAN', line: 'Long hair under the hood, and the dark', line2: 'has never once mistaken her for prey.' },
    { g: 'm', key: '2 · M', title: 'THE KEEPER, A MAN', line: 'Short-cropped and lantern-steady;', line2: 'the dark is welcome to try its luck.' },
  ];
  cards.forEach((cd, i) => {
    const x = x0 + i * (cw + gap);
    rr(ctx, x, y0, cw, ch, 12);
    ctx.fillStyle = 'rgba(10,12,20,0.92)'; ctx.fill();
    ctx.strokeStyle = '#d8b25c'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = '#d8b25c';
    ctx.fillText(cd.key, x + cw / 2, y0 + 36);
    ctx.save();
    ctx.translate(x + cw / 2, y0 + 112);
    ctx.scale(1.3, 1.3);
    figure(0, 0, cd.g);
    ctx.restore();
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(cd.title, x + cw / 2, y0 + 196);
    ctx.font = 'italic 11.5px Georgia, serif';
    ctx.fillStyle = 'rgba(245,240,220,0.65)';
    ctx.fillText(cd.line, x + cw / 2, y0 + 224);
    ctx.fillText(cd.line2, x + cw / 2, y0 + 240);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.55)';
    ctx.fillText('The same lantern, the same road —', x + cw / 2, y0 + 272);
    ctx.fillText('only the telling differs.', x + cw / 2, y0 + 288);
  });
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.55)';
  ctx.fillText('Then: your calling, and two traits of your nature. The Hollow keeps all three answers.', VIEW_W / 2, y0 + ch + 30);
  ctx.textAlign = 'left';
}

// ---------------- the choosing of a calling -------------------------------------
// Between the title and the first dawn: five paths, laid out as cards, and
// the number keys to walk one. The Hollow will hold the keeper to it —
// unless mastery, one day, opens Bram's door.
function drawClassSelect(ctx, S) {
  ctx.fillStyle = 'rgba(5,7,16,0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  try { ctx.letterSpacing = '4px'; } catch { /* as above */ }
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillStyle = '#f7e8bd';
  ctx.fillText('CHOOSE YOUR CALLING', VIEW_W / 2, 84);
  try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.8)';
  ctx.fillText('Every keeper walks a path, and every path has its arm. With your signature weapon you strike at full weight;', VIEW_W / 2, 110);
  ctx.fillText('with any other, at 55% — until proficiency buys the difference back. Press 1–5 — then choose two traits, the nature you bring.', VIEW_W / 2, 128);

  const cw = 168, ch = 300, gap = 12;
  const totalW = cw * CLASSES.length + gap * (CLASSES.length - 1);
  const x0 = (VIEW_W - totalW) / 2, y0 = 152;
  CLASSES.forEach((c, i) => {
    const x = x0 + i * (cw + gap);
    rr(ctx, x, y0, cw, ch, 12);
    ctx.fillStyle = 'rgba(10,12,20,0.92)'; ctx.fill();
    ctx.strokeStyle = c.color; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = c.color;
    ctx.fillText(String(i + 1), x + cw / 2, y0 + 34);
    ctx.font = 'bold 17px Georgia, serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(c.name, x + cw / 2, y0 + 62);
    const starter = GEAR[c.starter];
    drawWeaponShape(ctx, starter.type, starter.elem, x + cw / 2, y0 + 92, 1.7);
    ctx.font = 'bold 11.5px system-ui, sans-serif';
    ctx.fillStyle = ELEMENT_COLORS[starter.elem];
    ctx.fillText(`${starter.name}`, x + cw / 2, y0 + 116);
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.75)';
    ctx.fillText(`Signature — ${WEAPON_TYPE_NAMES[c.sig]} · ${ELEMENT_NAMES[starter.elem]} ${starter.dmg}`, x + cw / 2, y0 + 132);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.85)';
    const statLines = c.stats.split(' · ');
    statLines.forEach((ln, li) => ctx.fillText(ln, x + cw / 2, y0 + 156 + li * 15));
    ctx.font = 'italic 10.5px Georgia, serif';
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    wrapText(ctx, c.desc, x + cw / 2, y0 + 216, cw - 20, 14);
  });
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.55)';
  ctx.fillText('Master an arm outside your calling, and an old ghost by the beacon may have words for you.', VIEW_W / 2, y0 + ch + 30);
  ctx.textAlign = 'left';
}

// ---------------- the choosing of a nature --------------------------------------
// The calling chosen, the keeper's nature remains: two traits of the
// eighteen, taken by letter — every gift with its price printed beside it,
// in the open, as the Hollow insists. Press a letter to take a trait, and
// again to put it back; with two held, Enter takes up the lantern.
function drawTraitSelect(ctx, S) {
  ctx.fillStyle = 'rgba(5,7,16,0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  try { ctx.letterSpacing = '4px'; } catch { /* older engines: no harm done */ }
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillStyle = '#f7e8bd';
  ctx.fillText('CHOOSE YOUR NATURE', VIEW_W / 2, 64);
  try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.8)';
  const c = S.cls && CLASS_BY_ID[S.cls];
  ctx.fillText(
    `A ${c ? c.name : 'keeper'} of Human blood — Emberlight +5%, proficiency +10%, and every road open. Now, two traits of your own:`,
    VIEW_W / 2, 90);
  ctx.fillText('press a trait’s letter to take it, and again to put it back. Two held, Enter takes up the lantern.', VIEW_W / 2, 108);

  const colX = [52, 492], colW = 416, rowH = 40, y0 = 128;
  ctx.textAlign = 'left';
  PICKABLE_TRAITS.forEach((t, i) => {
    const col = i < 9 ? 0 : 1;
    const x = colX[col], y = y0 + (i % 9) * rowH;
    const held = (S.traits || []).includes(t.id);
    rr(ctx, x, y, colW, rowH - 6, 9);
    ctx.fillStyle = held ? 'rgba(60,48,16,0.92)' : 'rgba(10,12,20,0.88)';
    ctx.fill();
    ctx.strokeStyle = held ? '#ffd23d' : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = held ? 1.6 : 1;
    ctx.stroke();
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = held ? '#ffd23d' : 'rgba(245,240,220,0.75)';
    ctx.fillText(`[${TRAIT_KEYS[i]}]`, x + 12, y + 16);
    ctx.fillStyle = held ? '#ffeec2' : '#f5f0dc';
    ctx.fillText(t.name, x + 44, y + 16);
    if (held) {
      ctx.fillStyle = '#ffd23d';
      ctx.fillText('✓ held', x + colW - 46, y + 16);
    }
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.62)';
    ctx.fillText(t.desc, x + 44, y + 29);
  });
  ctx.textAlign = 'center';
  const n = (S.traits || []).length;
  ctx.font = 'bold 13.5px system-ui, sans-serif';
  ctx.fillStyle = n === 2 ? '#ffe98a' : 'rgba(245,240,220,0.6)';
  ctx.fillText(
    n === 2 ? 'Two held — press Enter, and take up the lantern'
      : `Choose ${2 - n} more — ${n} of 2 held`,
    VIEW_W / 2, y0 + 9 * rowH + 26);
  ctx.textAlign = 'left';
}


// ================= part 5: the pixel grammar =================================
// The Hollow's people, redrawn a third time — now as true pixel art, in
// the manner of the little knight-tales' sprites: every figure is painted
// once, pixel by pixel, into a small offscreen canvas at native size
// (people on a 34×30 grid), given a baked dark outline, cached, and then
// blitted at ×2 with smoothing off, so the grid stays crisp at a glance.
// Moe is a discipline here: eyes a full four pixels tall with the
// highlight left in, blush at the cheek, hair with a shine band, and
// silhouettes that read across the field — ears, wings, horns, tails.
// The painters below are the game's character painters now; the part-4
// vector figures survive beside them, renamed *Vector, as the record of
// the previous manner (nothing calls them). Everything around the
// figures — glows, labels, bars, the lantern and the swinging weapon —
// stays vector, exactly as it was. Per-frame cost is a handful of
// blits: the pixels are paid for once, at first sight.
const PXS = 2; // screen pixels per sprite pixel, for people-sized sprites
const PX_LINE = '#221826'; // the outline every sprite is baked in
const pxCache = new Map();
function pxGet(key, build) {
  let s = pxCache.get(key);
  if (!s) { s = build(); pxCache.set(key, s); }
  return s;
}
function pxOutlined(cv, col) {
  const sil = document.createElement('canvas');
  sil.width = cv.width; sil.height = cv.height;
  const sg = sil.getContext('2d');
  sg.drawImage(cv, 0, 0);
  sg.globalCompositeOperation = 'source-in';
  sg.fillStyle = col; sg.fillRect(0, 0, cv.width, cv.height);
  const out = document.createElement('canvas');
  out.width = cv.width + 2; out.height = cv.height + 2;
  const og = out.getContext('2d');
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (dx || dy) og.drawImage(sil, 1 + dx, 1 + dy);
  }
  og.drawImage(cv, 1, 1);
  return out;
}
function pxFlashOf(img) {
  const f = document.createElement('canvas');
  f.width = img.width; f.height = img.height;
  const fg = f.getContext('2d');
  fg.drawImage(img, 0, 0);
  fg.globalCompositeOperation = 'source-in';
  fg.fillStyle = '#fff3c4'; fg.fillRect(0, 0, f.width, f.height);
  return f;
}
// Paint a sprite: paint(P) plots native pixels (P.p a point, P.r a block,
// P.row a run). The record's anchor (ax, ay) is the native point that sits
// on the figure's ground point when blitted — for people, the middle of
// the last row but one, so a blit at (x, y + 11) stands them exactly
// where the vector figures stood.
function pxMake(w, h, paint, o = {}) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  const P = {
    p(x, y, c) { g.fillStyle = c; g.fillRect(x | 0, y | 0, 1, 1); },
    r(x, y, rw, rh, c) { g.fillStyle = c; g.fillRect(x | 0, y | 0, rw | 0, rh | 0); },
    row(y, x1, x2, c) { g.fillStyle = c; g.fillRect(x1 | 0, y | 0, x2 - x1 + 1, 1); },
  };
  paint(P);
  let img = cv, pad = 0;
  if (!o.noOutline) { img = pxOutlined(cv, o.outline || PX_LINE); pad = 1; }
  return {
    img, flash: pxFlashOf(img),
    ax: (o.ax !== undefined ? o.ax : w / 2) + pad,
    ay: (o.ay !== undefined ? o.ay : h - 1) + pad,
    sc: o.sc || PXS,
  };
}
function pxBlit(ctx, spr, x, gy, o = {}) {
  const sc = spr.sc * (o.scMul || 1);
  const w = spr.img.width * sc, h = spr.img.height * sc;
  const dx = x - spr.ax * sc + (o.dx || 0), dy = gy - spr.ay * sc + (o.dy || 0);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  const img = o.flash ? spr.flash : spr.img;
  if (o.flip) {
    ctx.translate(dx + w, dy); ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, w, h);
  } else {
    ctx.drawImage(img, dx, dy, w, h);
  }
  ctx.restore();
  ctx.imageSmoothingEnabled = true;
}
// The shared letters of the grammar. The head box is rows 3–14, columns
// 11–22 of the 34×30 grid: a great round lamp of a head, near half the
// figure, as the manner demands.
function pxHead(P, skin) {
  P.row(3, 13, 20, skin);
  P.row(4, 12, 21, skin);
  P.r(11, 5, 12, 8, skin);
  P.row(13, 12, 21, skin);
  P.row(14, 13, 20, skin);
}
// The face in the box: eyes four pixels tall — white, a tall iris with a
// lighter crown, the pupil, and two highlights, the great one left in —
// brows, blush, and a mouth of the requested temper. opt: { iris,
// irisTop, slit, closed, glow, mouth, brow, noBlush, noBrows, blushCol }
function pxFace(P, o = {}) {
  const line = '#33222a';
  if (o.closed) {
    P.row(10, 13, 15, line); P.row(10, 19, 21, line);
  } else if (o.glow) {
    for (const ex of [13, 19]) { P.r(ex, 8, 3, 4, o.glow); P.p(ex, 8, '#ffffff'); }
  } else {
    for (const ex of [13, 19]) {
      P.r(ex, 8, 3, 4, '#fffdf4');
      P.r(ex, 9, 3, 3, o.iris || '#3a2c22');
      P.row(9, ex, ex + 2, o.irisTop || o.iris || '#3a2c22');
      if (o.slit) P.r(ex + 1, 9, 1, 3, '#17121c');
      else { P.p(ex + 1, 10, '#17121c'); P.p(ex + 1, 11, '#17121c'); }
      P.p(ex, 9, '#ffffff'); // the great highlight, always left in
      P.p(ex + 2, 11, 'rgba(255,255,255,0.85)');
      P.row(7, ex, ex + 2, line); // the lash line
    }
  }
  if (!o.noBrows) {
    const b = o.brow || '#4a3626';
    P.row(6, 13, 15, b); P.row(6, 19, 21, b);
  }
  if (!o.noBlush) {
    const bl = o.blushCol || '#f09a92';
    P.row(11, 10, 11, bl); P.row(11, 22, 23, bl);
    P.p(10, 12, bl); P.p(23, 12, bl);
  }
  const m = o.mouth || 'smile', mc = '#7a342c';
  if (m === 'flat') P.row(13, 16, 18, mc);
  else if (m === 'o') P.p(17, 13, mc);
  else if (m === 'smug') { P.p(17, 13, mc); P.p(18, 12, mc); }
  else if (m === 'frown') { P.p(16, 14, mc); P.p(17, 13, mc); P.p(18, 14, mc); }
  else { P.p(16, 13, mc); P.p(17, 14, mc); P.p(18, 13, mc); }
}
// Two legs in two tempers: together, or mid-stride.
function pxLegs(P, frame, cloth, boot) {
  if (frame) {
    P.r(12, 25, 3, 3, cloth); P.r(19, 25, 3, 3, cloth);
    P.r(11, 28, 4, 2, boot); P.r(19, 28, 4, 2, boot);
  } else {
    P.r(13, 25, 3, 3, cloth); P.r(18, 25, 3, 3, cloth);
    P.r(13, 28, 3, 2, boot); P.r(18, 28, 3, 2, boot);
  }
}

// ---- the keeper, in pixels ---------------------------------------------------
// Variants by palette: gender, the calling's cloak and trim, the armour
// worn over it (the Mantle by its awakening), and the stride's two
// frames. The lantern and the weapon stay vector, in the painter below —
// a held thing should swing like a held thing.
const ARMOUR_TINT_PX = {
  barkplate: ['#7a5a34', '#96754a'], frostweave: ['#a8c4de', '#d3e4f2'],
  'lurker-hide': ['#5d7a44', '#74925a'], dawnplate: ['#cfc088', '#ece0ac'],
};
const MANTLE_TINT_PX = [['#6a5a72', '#857490'], ['#7a5a52', '#9a7a68'], ['#8a6a4a', '#c9a86a'], ['#a8842e', '#ffd98a']];
function sprKeeperFor(gender, clsId, armId, tier, frame) {
  const clsDef = clsId && CLASS_BY_ID[clsId];
  const cloak = (clsDef && clsDef.cloak) || '#54603a';
  const trim = (clsDef && clsDef.color) || '#d8b25c';
  const key = `keeper:${gender}:${clsId || 'none'}:${armId || 'none'}:${armId === 'keeper-mantle' ? tier : 0}:${frame}`;
  return pxGet(key, () => pxMake(34, 30, (P) => {
    const female = gender !== 'm';
    // the hood, a rim behind the head
    P.r(9, 2, 16, 3, '#274e4a'); P.r(9, 5, 2, 9, '#274e4a'); P.r(23, 5, 2, 9, '#274e4a');
    // a woman's hair falls behind the body, clasped in gold
    if (female) {
      P.r(9, 10, 3, 14, '#4a3226'); P.r(22, 10, 3, 14, '#4a3226');
      P.p(10, 21, '#d8b25c'); P.p(23, 21, '#d8b25c');
    }
    pxLegs(P, frame, '#26343a', '#1a2329');
    // the cloak: the calling's colour, its trim at hem and front
    P.r(11, 15, 12, 10, cloak);
    P.r(21, 15, 2, 10, cloak); // a breath of shade down the right side
    P.row(24, 11, 22, trim);
    P.r(17, 16, 1, 8, trim);
    // the scarf, red as ever
    P.r(11, 15, 12, 2, '#c8402f');
    // armour worn over the cloak tints the chest
    const tint = armId === 'keeper-mantle' ? MANTLE_TINT_PX[tier || 0]
      : ARMOUR_TINT_PX[armId];
    if (tint) {
      P.r(13, 17, 8, 6, tint[0]);
      P.row(17, 13, 20, tint[1]);
      P.row(20, 13, 20, 'rgba(30,24,18,0.35)');
      if (armId === 'keeper-mantle' && (tier || 0) >= 2) P.p(17, 19, '#ffdc82');
    }
    pxHead(P, '#e8c39a');
    // hair, as they chose to be: a fringe with its shine band, and for
    // the keeper as a woman the two falls over the shoulders
    P.r(11, 3, 12, 2, '#4a3226');
    P.row(4, 11, 22, '#63452e'); // the shine band
    if (female) { P.r(10, 5, 2, 8, '#4a3226'); P.r(22, 5, 2, 8, '#4a3226'); }
    else { P.r(10, 5, 2, 3, '#4a3226'); P.r(22, 5, 2, 3, '#4a3226'); }
    pxFace(P, { iris: '#3a5a54', irisTop: '#5f8a80', brow: '#3a281c' });
  }));
}
const sprKeeper = (S, frame) => sprKeeperFor(S.gender === 'm' ? 'm' : 'f', S.cls, S.gear && S.gear.armour, S.relicTier || 0, frame);

// The keeper, in person (pixel edition): the attunement's aura and the
// shadow stay vector; the figure is a blit; the lantern, the Arm's
// smoulder and the swinging weapon ride over it as they always did.
function drawPlayer(ctx, S, cam) {
  const p = S.player;
  const x = p.x - cam.x, y = p.y - cam.y;
  const blink = p.invuln > 0 && Math.floor(S.time * 14) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.45;
  const attCol = ELEMENT_COLORS[S.attune || 'fire'] || '#ffd98a';
  const auraR = 25 + Math.sin(S.time * 2.4) * 1.6;
  const ag = ctx.createRadialGradient(x, y - 10, 2, x, y - 10, auraR);
  ag.addColorStop(0, hexA(attCol, 0.20));
  ag.addColorStop(1, hexA(attCol, 0));
  ctx.fillStyle = ag;
  ctx.beginPath(); ctx.arc(x, y - 10, auraR, 0, Math.PI * 2); ctx.fill();
  shadow(ctx, x, y + 10, 13, 5);
  const bob = p.moving ? Math.abs(Math.sin(p.walk * 2.4)) * 1.3 : Math.sin(S.time * 2) * 0.5;
  const frame = p.moving ? (Math.floor(p.walk * 2.4 / Math.PI) % 2) : 0;
  pxBlit(ctx, sprKeeper(S, frame), x, y + 11, { dy: -bob });
  ctx.save();
  ctx.translate(0, -bob);
  // lantern, held out to the facing side
  const lx = x + p.dir * 13, ly = y - 6 + (p.moving ? Math.sin(p.walk * 2.4) * 1.6 : Math.sin(S.time * 2) * 0.8);
  ctx.strokeStyle = '#3a3f45'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + p.dir * 7, y - 10); ctx.lineTo(lx, ly - 5); ctx.stroke();
  ctx.fillStyle = '#3a3f45';
  ctx.fillRect(lx - 4, ly - 5, 8, 11);
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(lx - 2.4, ly - 2.6, 4.8, 6);
  ctx.fillStyle = '#fff3c4';
  ctx.fillRect(lx - 1.2, ly - 1.2, 2.4, 3);
  // the weapon, carried in the other hand — and, mid-swing, riding the
  // arc of the blow itself, turned to point the way the blow is travelling
  const wg = S.gear && S.gear.weapon && GEAR[S.gear.weapon];
  if (wg && wg.relic && p.swingT <= 0) {
    const tierGlow = [0.10, 0.16, 0.24, 0.34][S.relicTier || 0];
    const wg2 = ctx.createRadialGradient(x - p.dir * 11, y - 1, 1, x - p.dir * 11, y - 1, 13);
    wg2.addColorStop(0, hexA(ELEMENT_COLORS[wg.elem] || '#ffd98a', tierGlow));
    wg2.addColorStop(1, hexA(ELEMENT_COLORS[wg.elem] || '#ffd98a', 0));
    ctx.fillStyle = wg2;
    ctx.beginPath(); ctx.arc(x - p.dir * 11, y - 1, 13, 0, Math.PI * 2); ctx.fill();
  }
  if (wg && p.swingT <= 0) drawWeaponShape(ctx, wg.type, wg.elem, x - p.dir * 11, y - 1, 1.05);
  if (p.swingT > 0) {
    const sa = p.swingAng || 0;
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.swingT / 0.18) * 0.75;
    ctx.strokeStyle = ELEMENT_COLORS[p.swingElem] || '#ffe9a8';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y - 4, 30, sa - 0.95, sa + 0.95); ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x, y - 4, 23, sa - 0.8, sa + 0.8); ctx.stroke();
    ctx.restore();
    if (wg) {
      ctx.save();
      ctx.translate(x, y - 4);
      ctx.rotate(sa + Math.PI / 4);
      drawWeaponShape(ctx, wg.type, wg.elem, 25, 0, 1.15);
      ctx.restore();
    }
  }
  ctx.restore(); // the body's bob
  ctx.restore();
}

// The choosing of who carries the lantern (pixel edition): the same two
// cards, the same words — but the figures standing for inspection are
// the keeper's own sprites now, lantern-glow and blade and all.
function drawGenderSelect(ctx, S) {
  ctx.fillStyle = 'rgba(5,7,16,0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  try { ctx.letterSpacing = '4px'; } catch { /* as above */ }
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillStyle = '#f7e8bd';
  ctx.fillText('WHO CARRIES THE LANTERN?', VIEW_W / 2, 84);
  try { ctx.letterSpacing = '0px'; } catch { /* as above */ }
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.8)';
  ctx.fillText('The Hollow does not mind. It asks only so it may picture you rightly — in every dusk,', VIEW_W / 2, 110);
  ctx.fillText('every portrait, every retelling. Press 1 or F — or 2 or M — or click a figure.', VIEW_W / 2, 128);

  const figure = (cx, cy, gender) => {
    shadow(ctx, cx, cy + 34, 20, 6);
    pxBlit(ctx, sprKeeperFor(gender, null, null, 0, 0), cx, cy + 34, { scMul: 1.45 });
    // the lantern, held at the side, already lit
    const glow = ctx.createRadialGradient(cx + 24, cy + 6, 2, cx + 24, cy + 6, 22);
    glow.addColorStop(0, 'rgba(255,214,130,0.55)');
    glow.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx + 24, cy + 6, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(cx + 21.4, cy + 1, 5.2, 8);
    ctx.strokeStyle = '#8a6f3c'; ctx.lineWidth = 1.2; ctx.strokeRect(cx + 21.4, cy + 1, 5.2, 8);
    drawWeaponShape(ctx, 'blade', 'fire', cx - 22, cy + 8, 1.15);
  };

  const cw = 250, ch = 300, gap = 40;
  const x0 = (VIEW_W - (cw * 2 + gap)) / 2, y0 = 152;
  const cards = [
    { g: 'f', key: '1 · F', title: 'THE KEEPER, A WOMAN', line: 'Long hair under the hood, and the dark', line2: 'has never once mistaken her for prey.' },
    { g: 'm', key: '2 · M', title: 'THE KEEPER, A MAN', line: 'Short-cropped and lantern-steady;', line2: 'the dark is welcome to try its luck.' },
  ];
  cards.forEach((cd, i) => {
    const x = x0 + i * (cw + gap);
    rr(ctx, x, y0, cw, ch, 12);
    ctx.fillStyle = 'rgba(10,12,20,0.92)'; ctx.fill();
    ctx.strokeStyle = '#d8b25c'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = '#d8b25c';
    ctx.fillText(cd.key, x + cw / 2, y0 + 36);
    figure(x + cw / 2, y0 + 112, cd.g);
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(cd.title, x + cw / 2, y0 + 196);
    ctx.font = 'italic 11.5px Georgia, serif';
    ctx.fillStyle = 'rgba(245,240,220,0.65)';
    ctx.fillText(cd.line, x + cw / 2, y0 + 224);
    ctx.fillText(cd.line2, x + cw / 2, y0 + 240);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.55)';
    ctx.fillText('The same lantern, the same road —', x + cw / 2, y0 + 272);
    ctx.fillText('only the telling differs.', x + cw / 2, y0 + 288);
  });
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.55)';
  ctx.fillText('Then: your calling, and two traits of your nature. The Hollow keeps all three answers.', VIEW_W / 2, y0 + ch + 30);
  ctx.textAlign = 'left';
}

// ---- the Hollow's people, in pixels -------------------------------------------
// Moss the herbalist: green cloak, a hat wide enough to garden in, and a
// basket that is never quite empty — hers are the only legs in the
// village that actually walk anywhere, so she keeps both stride frames.
function sprMoss(frame) {
  return pxGet(`moss:${frame}`, () => pxMake(34, 30, (P) => {
    // the basket, on her left arm: woven brown, and never empty
    P.r(2, 18, 7, 6, '#8a613c');
    P.row(18, 2, 8, '#6e4c2c');
    P.p(4, 19, '#d63b47'); P.p(6, 19, '#7dd87d'); P.p(5, 20, '#e58bb1');
    pxLegs(P, frame, '#2c2420', '#241c16');
    // the cloak, garden green, with its rope belt
    P.r(11, 15, 12, 10, '#3f7a35');
    P.r(21, 15, 2, 10, '#356b2c');
    P.row(20, 11, 22, '#c9a86a');
    P.r(9, 16, 2, 7, '#356b2c'); P.r(23, 16, 2, 7, '#356b2c'); // arms
    P.p(10, 23, '#e8c39a'); P.p(23, 23, '#e8c39a'); // hands
    pxHead(P, '#e8c39a');
    // brown hair escaping the hat, and the great hat itself
    P.r(10, 5, 2, 7, '#5d4028'); P.r(22, 5, 2, 7, '#5d4028');
    P.row(4, 3, 30, '#5d7a2e'); // the brim, wide enough to garden in
    P.r(11, 1, 12, 3, '#6d8a35');
    P.row(1, 13, 20, '#7d9a40');
    P.p(26, 3, '#e58bb1'); P.p(27, 4, '#e58bb1'); P.p(26, 4, '#d63b47'); // a flower in the brim
    pxFace(P, { iris: '#4a6a2a', irisTop: '#7a9a4a', brow: '#4a3018' });
  }));
}
function drawMoss(ctx, S, cam) {
  const m = S.npc.moss;
  const x = m.x - cam.x, y = m.y - cam.y;
  const bob = m.moving ? Math.abs(Math.sin(m.walk * 2.4)) * 1.6 : Math.sin(S.time * 1.8) * 0.7;
  shadow(ctx, x, y + 10, 12, 4.6);
  const frame = m.moving ? (Math.floor(m.walk * 2.4 / Math.PI) % 2) : 0;
  pxBlit(ctx, sprMoss(frame), x, y + 11, { dy: -bob * 0.4 });
}

// Seraphine, Duchess of the Ember Court: a grand gown, hair swept up
// with a bun, and the brooch that has outlived its court. Her fan stays
// vector — a fan that never rests should flutter like one.
function sprSera() {
  return pxGet('sera', () => pxMake(34, 30, (P) => {
    // the gown: narrow at the waist, grand at the hem, gold at both
    P.r(13, 15, 8, 3, '#7c2145');
    P.r(12, 18, 10, 4, '#7c2145');
    P.r(11, 22, 12, 4, '#7c2145');
    P.r(9, 26, 16, 4, '#7c2145');
    P.r(11, 18, 3, 11, '#93355c'); // the cel shade, worn on the left as ever
    P.row(15, 13, 20, '#d8b25c');
    P.row(28, 10, 23, '#d8b25c');
    P.r(10, 16, 2, 6, '#93355c'); P.r(22, 16, 2, 6, '#93355c'); // sleeves
    // the brooch that will one day change hands
    P.p(17, 17, '#bfeaff'); P.p(16, 18, '#bfeaff'); P.p(18, 18, '#bfeaff'); P.p(17, 19, '#bfeaff'); P.p(17, 18, '#ffffff');
    pxHead(P, '#f0d7c8');
    // styled hair, swept up, with the bun and its gold pin
    P.r(11, 3, 12, 2, '#2a2030');
    P.r(10, 5, 2, 4, '#2a2030'); P.r(22, 5, 2, 4, '#2a2030');
    P.r(12, 0, 5, 3, '#2a2030'); // the bun
    P.p(13, 1, '#d8b25c');
    pxFace(P, { iris: '#7c2145', irisTop: '#b44a74', mouth: 'smug', noBlush: true, brow: '#241a28' });
  }));
}
function drawSera(ctx, S, cam) {
  const seat = S.world.pavilion.seat;
  const x = seat.x - cam.x, y = seat.y - cam.y + Math.sin(S.time * 1.3) * 0.6;
  shadow(ctx, x, y + 12, 17, 5);
  pxBlit(ctx, sprSera(), x, y + 12, {});
  // the fan, fluttering at court speed, and the arm that holds it
  const fx = x + 15, fy = y - 13, fa = -0.5 + Math.sin(S.time * 2.4) * 0.16;
  ctx.strokeStyle = '#f0d7c8'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + 9, y - 16); ctx.lineTo(fx - 1, fy + 1); ctx.stroke();
  ctx.save();
  ctx.translate(fx, fy); ctx.rotate(fa);
  ctx.fillStyle = '#e8d9b0';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 10.5, -Math.PI * 0.86, -Math.PI * 0.14); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#b39b5e'; ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI * (0.78 - i * 0.18);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10); ctx.stroke();
  }
  ctx.restore();
}

// Bram, the keeper who failed: a pale shape by the beacon, more memory
// than man. No outline is baked into a ghost — he is drawn soft, at a
// ghost's alpha, and where his legs should be there are only wisps:
// three trailing tongues of the man, swaying in two frames.
function sprBram(frame) {
  return pxGet(`bram:${frame}`, () => pxMake(34, 30, (P) => {
    // the long pale cloak, dissolving where the legs would be
    P.r(11, 14, 12, 12, '#aebfd4');
    P.r(11, 14, 3, 12, '#c3d2e4');
    P.r(12, 26, 10, 1, '#aebfd4');
    // the wispy tail of a ghost, in place of legs
    if (frame === 0) {
      P.r(12, 27, 2, 3, '#aebfd4'); P.r(16, 27, 3, 2, '#aebfd4'); P.r(21, 27, 2, 3, '#aebfd4');
    } else {
      P.r(13, 27, 2, 2, '#aebfd4'); P.r(17, 27, 2, 3, '#aebfd4'); P.r(20, 27, 2, 2, '#aebfd4');
    }
    // the hood, roomy around a ghost's great pale head
    P.r(9, 2, 16, 3, '#cdd9e8'); P.r(9, 5, 2, 9, '#cdd9e8'); P.r(23, 5, 2, 9, '#cdd9e8');
    pxHead(P, '#eef3fa');
    pxFace(P, { glow: '#7896be', mouth: 'flat', noBlush: true, noBrows: true });
  }, { noOutline: true }));
}
function drawBram(ctx, S, cam) {
  const bp = bramXY(S);
  const x = bp.x - cam.x, y = bp.y - cam.y + Math.sin(S.time * 1.5) * 2.4;
  ctx.fillStyle = 'rgba(160,180,205,0.20)';
  ctx.beginPath(); ctx.ellipse(x, y + 13, 12, 3.6, 0, 0, Math.PI * 2); ctx.fill();
  const frame = Math.floor(S.time * 1.6) % 2;
  pxBlit(ctx, sprBram(frame), x, y + 13, { alpha: 0.55 });
  // his lantern, held low — its glow is drawn by the darkness pass
  const lx = x + 12, ly = y - 2 + Math.sin(S.time * 1.7) * 1.1;
  ctx.strokeStyle = 'rgba(120,134,156,0.85)'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(x + 6, y - 12); ctx.lineTo(lx, ly - 4); ctx.stroke();
  ctx.fillStyle = 'rgba(90,102,122,0.9)';
  ctx.fillRect(lx - 3.4, ly - 4, 6.8, 9.4);
  ctx.fillStyle = 'rgba(207,227,255,0.9)';
  ctx.fillRect(lx - 1.9, ly - 1.8, 3.8, 5);
}

// Yuki, the Frost Shrine Maiden: white and crimson, long dark hair under
// a crimson ribbon, and the little bell the frost itself seems to
// answer — baked into her hand now, wand, rings and all.
function sprYuki() {
  return pxGet('yuki', () => pxMake(34, 30, (P) => {
    // long hair, behind everything: a dark fall to her waist and below
    P.r(9, 6, 16, 21, '#23202b');
    // the crimson hakama: a wide skirt of folded pleats
    P.r(12, 20, 10, 3, '#a52a30');
    P.r(10, 23, 14, 3, '#a52a30');
    P.r(9, 26, 16, 4, '#a52a30');
    P.p(13, 24, '#7c1d24'); P.p(17, 25, '#7c1d24'); P.p(21, 24, '#7c1d24'); // the pleats
    // the white top, sleeves falling past her hands
    P.r(11, 15, 12, 6, '#f2f0ea');
    P.r(8, 15, 3, 7, '#efece4'); P.r(23, 15, 3, 7, '#efece4');
    P.p(15, 16, '#c8402f'); P.p(18, 16, '#c8402f'); P.p(17, 17, '#c8402f'); // the crossed collar cords
    // the bell wand, held low in her right hand: a wand of gold rings
    P.r(27, 18, 1, 7, '#8a6a48');
    P.p(27, 17, '#e3b93c'); P.p(26, 19, '#e3b93c'); P.p(28, 19, '#e3b93c'); P.p(27, 21, '#e3b93c');
    P.p(27, 16, '#fff3c4');
    pxHead(P, '#f4ddc4');
    // the hair's front fall, and the crimson ribbon at the side
    P.r(11, 3, 12, 2, '#23202b');
    P.row(4, 11, 22, '#37324a'); // the shine band
    P.r(10, 5, 2, 9, '#23202b'); P.r(22, 5, 2, 9, '#23202b');
    P.r(25, 1, 3, 2, '#c22f38'); P.r(24, 3, 4, 2, '#c22f38'); P.p(24, 5, '#c22f38'); // the ribbon
    pxFace(P, { iris: '#3a4a6a', irisTop: '#5f7aa8', brow: '#1c1a24' });
  }));
}
function drawYuki(ctx, S, cam) {
  const yp = yukiXY(S);
  const x = yp.x - cam.x, y = yp.y - cam.y;
  const bob = Math.sin(S.time * 1.6 + 1) * 0.6;
  shadow(ctx, x, y + 11, 12, 4.2);
  pxBlit(ctx, sprYuki(), x, y + 11, { dy: -bob * 0.4 });
  // now and then the bell catches the frost-light, and answers it
  const btw = hash(Math.floor(S.time * 1.4) + 77);
  if (btw > 0.62) {
    ctx.fillStyle = `rgba(230,242,255,${(btw - 0.3).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(x + 23, y - 19, 1.4, 0, Math.PI * 2); ctx.fill();
  }
}

// Sally, the Dune Scavenger: fox ears poking clean through the sun
// scarf, goggles pushed up and ready for business, a satchel heavy with
// other people's history — and the tail, a fox's banner, big and fluffy
// and swaying in two frames behind her, white at the end of it.
function sprSally(frame) {
  return pxGet(`sally:${frame}`, () => pxMake(34, 30, (P) => {
    // the great tail first, behind everything, arguing with the wind
    if (frame === 0) {
      P.r(1, 20, 7, 8, '#d97c2e'); P.r(2, 18, 5, 2, '#d97c2e');
      P.r(0, 24, 3, 5, '#f2ede2'); P.p(1, 22, '#f2ede2'); // the white end of it
    } else {
      P.r(2, 20, 7, 8, '#d97c2e'); P.r(3, 18, 5, 2, '#d97c2e');
      P.r(1, 23, 3, 5, '#f2ede2'); P.p(2, 21, '#f2ede2');
    }
    // the scarf's own tail, swaying with its owner
    P.r(frame === 0 ? 7 : 8, 7, 2, 5, '#e07b2a');
    pxLegs(P, 0, '#5d4a30', '#3a2c1c');
    // shirt and vest
    P.r(11, 15, 12, 9, '#e3d3ae');
    P.r(11, 15, 3, 9, '#4c6e5a'); P.r(20, 15, 3, 9, '#4c6e5a');
    P.r(9, 16, 2, 6, '#e3d3ae'); P.r(23, 16, 2, 6, '#e3d3ae'); // arms
    P.p(10, 22, '#d9a066'); P.p(23, 22, '#d9a066');
    // the satchel, slung across, heavy with other people's history
    P.r(25, 19, 6, 6, '#8a613c');
    P.r(25, 19, 6, 2, '#75522f');
    P.p(28, 21, '#d8b25c');
    P.p(14, 17, '#6e5133'); P.p(19, 20, '#6e5133'); // the strap, diagonal as ever
    pxHead(P, '#d9a066');
    // the sun scarf, wrapped over the hair, with its knot
    P.r(10, 3, 14, 3, '#e07b2a');
    P.row(6, 10, 23, '#c96a24');
    P.p(23, 5, '#e07b2a');
    // goggles, pushed up on her forehead and ready for business
    P.r(13, 4, 3, 2, '#5d4a2c'); P.r(18, 4, 3, 2, '#5d4a2c');
    P.p(14, 4, '#9fc6d8'); P.p(19, 4, '#9fc6d8');
    // the ears: fox triangles through the scarf, dark at the tips,
    // pale within — longer now, and proud of it
    for (const sgn of [-1, 1]) {
      const bx = sgn < 0 ? 8 : 23;
      P.r(bx + 1, 0, 2, 2, '#5d3a1e'); // the dark tip
      P.r(bx, 2, 4, 2, '#d97c2e');
      P.r(bx, 4, 4, 2, '#d97c2e');
      P.p(bx + 1, 3, '#f2c9a0'); P.p(bx + 2, 4, '#f2c9a0'); // the pale inner ear
    }
    pxFace(P, { iris: '#5a3a1a', irisTop: '#8a5f30', brow: '#4a2c12' });
    P.p(19, 14, '#ffffff'); // one tooth, proudly
  }));
}
function drawSally(ctx, S, cam) {
  const sp = sallyXY(S);
  const x = sp.x - cam.x, y = sp.y - cam.y;
  const bob = Math.sin(S.time * 2.1 + 2) * 0.7;
  shadow(ctx, x, y + 11, 12, 4.2);
  const frame = Math.floor(S.time * 1.8) % 2;
  pxBlit(ctx, sprSally(frame), x, y + 11, { dy: -bob * 0.4 });
}

// Lunara, priestess of the moon elves: silver hair, a crescent worn like
// a small polite crown, and ears a full canvas wide — long, unhurried,
// and tipped with moonlight violet, so no one mistakes her people.
function sprLunara() {
  return pxGet('lunara', () => pxMake(34, 30, (P) => {
    // the ears first, behind the hair: blades of pale skin to the very
    // edge of her silhouette, violet at the tips
    P.row(6, 4, 10, '#f4e9dc'); P.row(7, 2, 10, '#f4e9dc'); P.row(8, 5, 10, '#f4e9dc');
    P.p(2, 7, '#c9bff0'); P.p(3, 7, '#c9bff0');
    P.row(6, 23, 29, '#f4e9dc'); P.row(7, 23, 31, '#f4e9dc'); P.row(8, 23, 28, '#f4e9dc');
    P.p(30, 7, '#c9bff0'); P.p(31, 7, '#c9bff0');
    // silver hair, behind everything: moonlight that learned to fall
    P.r(9, 5, 3, 21, '#d5d8e6'); P.r(22, 5, 3, 21, '#d5d8e6');
    P.r(10, 20, 14, 6, '#c3c7da'); // the fall behind the robe
    // the pale violet robe: a long bell of cloth, silver at the hem
    P.r(12, 15, 10, 5, '#8f86c9');
    P.r(11, 20, 12, 5, '#8f86c9');
    P.r(9, 25, 16, 5, '#8f86c9');
    P.r(11, 15, 3, 14, '#a79ede');
    P.row(20, 11, 22, '#6f66ad'); // the sash
    P.row(28, 10, 23, '#e8e6f5'); // the silver hem
    P.r(8, 15, 3, 8, '#847bbf'); P.r(23, 15, 3, 8, '#847bbf'); // sleeves, long and still
    pxHead(P, '#f4e9dc');
    // the hair's front fall, with its shine band
    P.r(11, 3, 12, 2, '#d5d8e6');
    P.row(4, 11, 22, '#eef0fa');
    P.r(10, 5, 2, 7, '#d5d8e6'); P.r(22, 5, 2, 7, '#d5d8e6');
    // the crescent hairpiece: gold horns above her brow
    P.p(16, 0, '#e6d9a0'); P.p(17, 0, '#e6d9a0'); P.p(15, 1, '#e6d9a0'); P.p(19, 1, '#e6d9a0'); P.p(15, 2, '#e6d9a0'); P.p(19, 2, '#e6d9a0');
    P.p(17, 16, '#b9aef0'); // a small moonstone at her throat
    pxFace(P, { iris: '#6f66ad', irisTop: '#a79ede', brow: '#8a86ad' });
  }));
}
function drawLunara(ctx, S, cam) {
  const lp = lunaraXY(S);
  const x = lp.x - cam.x, y = lp.y - cam.y;
  const bob = Math.sin(S.time * 1.4 + 3) * 0.6;
  shadow(ctx, x, y + 11, 12, 4.2);
  pxBlit(ctx, sprLunara(), x, y + 11, { dy: -bob * 0.4 });
}

// Sylvaris, ranger of the wood elves: a leaf-cloak, a quiver riding
// high, ears shorter than her cousin's and sharper than her tongue, and
// her bow — yew, strung, patient — baked into her left hand.
function sprSylvaris() {
  return pxGet('sylvaris', () => pxMake(34, 30, (P) => {
    // the quiver, riding her back: brown leather, two fletchings showing
    P.r(4, 8, 4, 12, '#6e5133');
    P.p(5, 6, '#8f9a68'); P.p(6, 7, '#8f9a68'); P.p(7, 6, '#e8e2d2'); P.p(7, 7, '#e8e2d2');
    // the bow, held easy: an arc of yew and a string of pale gut
    P.r(2, 11, 1, 15, '#6e5133');
    P.p(3, 12, '#6e5133'); P.p(3, 24, '#6e5133');
    P.r(4, 13, 1, 11, '#d8d4c4');
    // wood-elven ears: mid-length blades through the chestnut
    P.row(6, 5, 10, '#eecfae'); P.row(7, 6, 10, '#eecfae');
    P.row(6, 23, 28, '#eecfae'); P.row(7, 23, 27, '#eecfae');
    pxLegs(P, 0, '#3a2e20', '#2c2115');
    // the leaf cloak: green layers, scalloped like its namesake
    P.r(11, 14, 12, 11, '#3f6030');
    P.r(10, 18, 1, 7, '#3f6030'); P.r(23, 18, 1, 7, '#3f6030');
    P.row(25, 11, 22, '#3f6030');
    P.p(12, 16, '#557d3e'); P.p(16, 15, '#557d3e'); P.p(20, 16, '#557d3e'); P.p(14, 18, '#557d3e'); P.p(19, 18, '#557d3e'); // leaf scales
    P.row(14, 14, 19, '#c9a86a'); // a cord at the throat
    P.r(6, 17, 4, 2, '#3f6030'); // her arm to the bow
    pxHead(P, '#eecfae');
    // chestnut hair escaping the hood that isn't there, fringe and falls
    P.r(11, 3, 12, 2, '#7a4a28');
    P.row(4, 11, 22, '#9a683c');
    P.r(10, 5, 2, 8, '#7a4a28'); P.r(22, 5, 2, 8, '#7a4a28');
    pxFace(P, { iris: '#2e4630', irisTop: '#4a7a4a', brow: '#4a2e16' });
  }));
}
function drawSylvaris(ctx, S, cam) {
  const rp = sylvarisXY(S);
  const x = rp.x - cam.x, y = rp.y - cam.y;
  const bob = Math.sin(S.time * 1.9 + 0.6) * 0.6;
  shadow(ctx, x, y + 11, 12, 4.2);
  pxBlit(ctx, sprSylvaris(), x, y + 11, { dy: -bob * 0.4 });
}

// Kaelith, merchant of the dark elves: ash-grey skin, white hair swept
// back, a coat cut like a closing argument — and the longest ears in
// the Hollow, dark-elven blades that reach the edge of the world. A
// vial of his stock rides between two fingers, as it always did.
function sprKaelith() {
  return pxGet('kaelith', () => pxMake(34, 30, (P) => {
    // dark-elven ears: long blades through the white, grey at the tips
    P.row(6, 1, 10, '#a3a8b0'); P.row(7, 2, 10, '#a3a8b0'); P.row(8, 4, 10, '#a3a8b0');
    P.p(1, 6, '#7d838a'); P.p(2, 6, '#7d838a');
    P.row(6, 23, 32, '#a3a8b0'); P.row(7, 23, 31, '#a3a8b0'); P.row(8, 23, 29, '#a3a8b0');
    P.p(31, 6, '#7d838a'); P.p(32, 6, '#7d838a');
    // the high collar, up behind his ears like a held secret
    P.r(8, 4, 2, 10, '#241f2b'); P.r(24, 4, 2, 10, '#241f2b');
    // the coat: near-black violet, long, its lining showing at the front
    P.r(11, 15, 12, 9, '#2c2733');
    P.r(10, 24, 14, 5, '#2c2733');
    P.r(16, 16, 2, 13, '#463a5e'); // the lining, and the open front
    P.row(27, 10, 23, '#57497a'); P.row(28, 10, 23, '#57497a'); // the hem band
    P.p(14, 18, '#d8b25c'); P.p(14, 21, '#d8b25c'); P.p(14, 24, '#d8b25c'); // three small certainties of brass
    P.r(23, 16, 2, 5, '#2c2733'); // the raised arm
    P.p(24, 21, '#a3a8b0');
    // a vial of his stock, between two fingers
    P.r(26, 13, 2, 4, '#9a86e0');
    P.p(26, 12, '#e2dcff'); P.p(27, 14, '#e2dcff');
    P.r(13, 28, 3, 2, '#1c1820'); P.r(18, 28, 3, 2, '#1c1820'); // boots below the coat
    pxHead(P, '#a3a8b0');
    // white hair, swept back from the ash-grey brow in two peaks
    P.r(11, 2, 12, 3, '#eef0f2');
    P.p(13, 1, '#eef0f2'); P.p(20, 1, '#eef0f2');
    P.row(3, 11, 22, '#ffffff');
    pxFace(P, { iris: '#7a4a8c', irisTop: '#b48ec9', mouth: 'smug', noBlush: true, brow: '#d8d8de' });
  }));
}
function drawKaelith(ctx, S, cam) {
  const kp = kaelithXY(S);
  const x = kp.x - cam.x, y = kp.y - cam.y;
  const bob = Math.sin(S.time * 1.5 + 5) * 0.5;
  shadow(ctx, x, y + 11, 12, 4.2);
  pxBlit(ctx, sprKaelith(), x, y + 11, { dy: -bob * 0.4 });
}

// Aurelia of the winged folk: the wings are the portrait now — two fans
// of long feathers spanning her whole silhouette, white warmed to gold
// at the tips, in two frames of a slow perch-flap. Sky-blue dress, gold
// sash, and feet that point like a dancer's.
function sprAurelia(frame) {
  return pxGet(`aurelia:${frame}`, () => pxMake(34, 30, (P) => {
    // the wings, behind everything: two-tone fans, gold at the flight edge
    const lift = frame === 0 ? 0 : 3;
    for (const sgn of [-1, 1]) {
      const x0 = sgn < 0 ? 0 : 23; // each wing's root at her shoulder
      P.r(sgn < 0 ? 4 : 24, 5 + lift, 6, 3, '#faf6ea');
      P.r(sgn < 0 ? 2 : 25, 7 + lift, 7, 3, '#f4efe2');
      P.r(sgn < 0 ? 0 : 26, 9 + lift, 8, 3, '#efe6d0');
      P.r(sgn < 0 ? 0 : 27, 12 + lift, 7, 2, '#e3b93c'); // the gold tips
      P.r(sgn < 0 ? 6 : 25, 4 + lift, 4, 2, '#faf6ea'); // the covert fan
      void x0;
    }
    pxLegs(P, 0, '#f6e3c8', '#e8cba6'); // bare legs, and a dancer's feet
    // the sky-blue dress, gold at the sash
    P.r(11, 15, 12, 9, '#7db8dd');
    P.r(11, 15, 3, 9, '#a5d2ee');
    P.row(19, 11, 22, '#d8b25c');
    P.r(9, 16, 2, 5, '#f6e3c8'); P.r(23, 16, 2, 5, '#f6e3c8'); // bare arms
    pxHead(P, '#f6e3c8');
    // golden hair, wind-combed, and the circlet that stays on out of habit
    P.r(11, 3, 12, 2, '#ecd28a');
    P.row(4, 11, 22, '#f7e8b0');
    P.r(10, 5, 2, 9, '#ecd28a'); P.r(22, 5, 2, 9, '#ecd28a');
    P.row(4, 12, 21, '#d8b25c'); // the circlet, over the fringe
    P.p(17, 4, '#7db8dd');
    pxFace(P, { iris: '#33506b', irisTop: '#5f87ad', brow: '#8a6a2a' });
  }));
}
function drawAurelia(ctx, S, cam) {
  const ap = aureliaXY(S);
  const x = ap.x - cam.x, y = ap.y - cam.y;
  const bob = Math.sin(S.time * 1.8 + 2) * 1.1; // she perches the way others hover: barely touching
  shadow(ctx, x, y + 13, 13, 3.6);
  const frame = Math.floor(S.time * 1.1) % 2;
  pxBlit(ctx, sprAurelia(frame), x, y + 13, { dy: -bob * 0.5 });
}

// Faylith, queen of the Glimmer Court: at fairy scale (her sprites blit
// at ×1.6), with wings grown large, translucent and patterned — a
// separate sprite behind the body, fluttering in two fast frames — two
// antenna-like strands of hair, a dress of layered petals, and the wand
// whose star spends sparks.
function sprFaylithWings(frame) {
  return pxGet(`faywings:${frame}`, () => pxMake(34, 20, (P) => {
    const lift = frame === 0 ? 0 : 3;
    const glass = 'rgba(240,250,255,0.55)', glass2 = 'rgba(240,250,255,0.38)', vein = 'rgba(247,200,232,0.85)';
    for (const sgn of [-1, 1]) {
      const m = (x) => (sgn < 0 ? x : 33 - x);
      // the great upper wing, fanning up and out
      P.r(Math.min(m(4), m(13)), 2 + lift, 10, 2, glass);
      P.r(Math.min(m(2), m(13)), 4 + lift, 12, 2, glass);
      P.r(Math.min(m(3), m(12)), 6 + lift, 10, 2, glass);
      // the smaller lower wing
      P.r(Math.min(m(6), m(12)), 9 + lift, 7, 2, glass2);
      P.r(Math.min(m(7), m(11)), 11 + lift, 5, 2, glass2);
      // the pattern: three pink freckles a wing, as a fingerprint
      P.p(m(6), 4 + lift, vein); P.p(m(9), 5 + lift, vein); P.p(m(7), 7 + lift, vein);
    }
  }, { noOutline: true, ay: 10, sc: 1.6 }));
}
function sprFaylith() {
  return pxGet('faylith', () => pxMake(34, 30, (P) => {
    // golden hair in two long falls
    P.r(9, 5, 3, 13, '#eec95e'); P.r(22, 5, 3, 13, '#eec95e');
    pxLegs(P, 0, '#f4ddc4', '#f4ddc4'); // bare legs, and feet that have never touched mud
    // a dress of layered petals, pink over cream, with a gold sash
    P.r(12, 15, 10, 5, '#e58bb1');
    P.r(11, 20, 12, 4, '#e58bb1');
    P.r(12, 15, 3, 9, '#f7c8e8');
    P.row(19, 11, 22, '#d8b25c'); // the sash of office
    P.p(11, 24, '#f2d06b'); P.p(15, 25, '#f2d06b'); P.p(19, 24, '#f2d06b'); P.p(22, 25, '#f2d06b'); // the petal hem
    P.r(9, 16, 2, 5, '#f4ddc4'); P.r(23, 16, 2, 5, '#f4ddc4'); // bare arms
    // the wand: a hazel switch tipped with a star
    P.r(26, 13, 1, 8, '#8a613c');
    P.p(26, 11, '#ffe98a'); P.p(25, 12, '#ffe98a'); P.p(27, 12, '#ffe98a'); P.p(26, 13, '#ffe98a'); P.p(26, 12, '#fff6d8');
    pxHead(P, '#f4ddc4');
    P.r(11, 3, 12, 2, '#f7d774');
    P.row(4, 11, 22, '#fce98e');
    // a crown of living blossom, and two antenna-like strands of hair
    P.p(12, 3, '#e58bb1'); P.p(17, 2, '#e58bb1'); P.p(22, 3, '#e58bb1'); P.p(17, 3, '#f7b731');
    P.p(14, 1, '#f7d774'); P.p(13, 0, '#f7d774'); P.p(12, 0, '#f2a7d8');
    P.p(20, 1, '#f7d774'); P.p(21, 0, '#f7d774'); P.p(22, 0, '#f2a7d8');
    pxFace(P, { iris: '#7a2d4d', irisTop: '#b45a7d', brow: '#a8842e' });
  }, { outline: 'rgba(90,40,70,0.85)', sc: 1.6 }));
}
function drawFaylith(ctx, S, cam) {
  const fp = faylithXY(S);
  const x = fp.x - cam.x, y = fp.y - cam.y;
  const bob = Math.sin(S.time * 2.1 + 0.7) * 2.2 - 2; // she hovers; the ground is a rumour
  ctx.fillStyle = 'rgba(20,26,16,0.20)';
  ctx.beginPath(); ctx.ellipse(x, y + 11, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
  const glow = ctx.createRadialGradient(x, y - 10 + bob, 1, x, y - 10 + bob, 26);
  glow.addColorStop(0, 'rgba(247,200,232,0.34)');
  glow.addColorStop(1, 'rgba(247,200,232,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - 10 + bob, 26, 0, Math.PI * 2); ctx.fill();
  const wframe = Math.floor(S.time * 9) % 2;
  pxBlit(ctx, sprFaylithWings(wframe), x, y + 11 + bob, { dy: -22 });
  pxBlit(ctx, sprFaylith(), x, y + 11, { dy: bob });
}

// Kaida of the Ember Kin: horns grown great — basalt, ember-tipped,
// curving back like a drawn argument — a long dragon tail with ridge
// plates and a spade tip swaying in two frames, scale patches worn like
// jewellery she grew, and slit-pupilled ember eyes that miss nothing.
function sprKaida(frame) {
  return pxGet(`kaida:${frame}`, () => pxMake(34, 30, (P) => {
    // the tail first, behind everything: ridged, spade-tipped, opinionated
    const tx = frame === 0 ? 0 : 1;
    P.r(1 + tx, 21, 8, 6, '#8a4632');
    P.r(2 + tx, 19, 5, 2, '#8a4632');
    P.r(0 + tx, 17, 3, 3, '#6e3524'); // the spade tip
    P.p(3 + tx, 22, '#c9552e'); P.p(6 + tx, 24, '#c9552e'); P.p(4 + tx, 26, '#c9552e'); // ridge plates
    // dark red hair in a high tail, down her right side
    P.r(24, 4, 3, 18, '#6e1f16');
    pxLegs(P, 0, '#4a3430', '#38261f');
    P.p(13, 29, '#d8cfc0'); P.p(15, 29, '#d8cfc0'); P.p(19, 29, '#d8cfc0'); P.p(21, 29, '#d8cfc0'); // claws
    // the scaled torso: ember-red plates, gold at the rim
    P.r(11, 15, 12, 10, '#a03d26');
    P.row(15, 11, 22, '#d8b25c');
    P.p(13, 18, '#7c2c1c'); P.p(17, 18, '#7c2c1c'); P.p(21, 18, '#7c2c1c');
    P.p(15, 21, '#7c2c1c'); P.p(19, 21, '#7c2c1c'); P.p(13, 24, '#7c2c1c'); P.p(18, 24, '#7c2c1c'); // the scale arcs
    // one shoulder guard of black basalt, cracked with slow fire
    P.r(22, 13, 4, 4, '#3f3835');
    P.p(23, 14, '#ff9a3d'); P.p(24, 15, '#ff9a3d');
    // arms: scaled to the elbow, ringed with tribute below it
    P.r(8, 15, 3, 7, '#b85c38'); P.r(23, 16, 2, 6, '#b85c38');
    P.row(19, 8, 10, '#e3b93c'); P.p(9, 22, '#c98a5e'); P.p(24, 22, '#c98a5e');
    pxHead(P, '#c98a5e');
    // the horns: basalt, ember-tipped, curving back over the brow
    for (const sgn of [-1, 1]) {
      const bx = sgn < 0 ? 8 : 21;
      P.r(bx, 3, 5, 3, '#3a3230');
      P.r(sgn < 0 ? bx - 1 : bx + 3, 1, 3, 3, '#3a3230');
      P.p(sgn < 0 ? bx - 1 : bx + 5, 0, '#ff7a30'); // the ember tip
      P.p(sgn < 0 ? bx : bx + 4, 2, '#574c48');
    }
    P.r(11, 3, 12, 2, '#6e1f16'); // the fringe of dark red
    P.row(4, 11, 22, '#8a2a1c');
    // the temple scales, worn like jewellery she grew
    P.p(11, 10, '#a03d26'); P.p(10, 11, '#a03d26'); P.p(22, 10, '#a03d26'); P.p(23, 11, '#a03d26');
    pxFace(P, { iris: '#e8862e', irisTop: '#ffb35c', slit: true, mouth: 'smug', noBlush: true, brow: '#4a1f14' });
    // scales again, over the face the helper laid (she wears them proud)
    P.p(11, 10, '#a03d26'); P.p(22, 10, '#a03d26');
  }));
}
function drawKaida(ctx, S, cam) {
  const kp = kaidaXY(S);
  const x = kp.x - cam.x, y = kp.y - cam.y;
  const bob = Math.sin(S.time * 1.4 + 3) * 0.7;
  shadow(ctx, x, y + 12, 13, 4.4);
  const frame = Math.floor(S.time * 1.6) % 2;
  pxBlit(ctx, sprKaida(frame), x, y + 12, { dy: -bob * 0.4, scMul: 1.06 });
}

// ---- the lamia's pool, and the lamia -------------------------------------------
// Sessha keeps the fen's hours, as the rules in main.js keep them.
const sesshaAbout = (S) => S.tod < 0.80 || S.tod >= 0.985;
const sesshaXY = (S) => S.world.lamiaPool.stand;

// Her site: a steaming pool in a ring of old stones — the water dark and
// warm, the steam rising at every hour in slow, seeded breaths.
function drawLamiaPool(ctx, S, cam) {
  const lp = S.world.lamiaPool;
  if (!lp) return;
  const x = lp.x - cam.x, y = lp.y - cam.y;
  ctx.fillStyle = 'rgba(20,30,22,0.45)';
  ctx.beginPath(); ctx.ellipse(x, y + 4, lp.rx + 10, lp.ry + 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2c4a3e'; // the pool itself, fen-dark and warm
  ctx.beginPath(); ctx.ellipse(x, y, lp.rx, lp.ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a6350';
  ctx.beginPath(); ctx.ellipse(x - 5, y - 3, lp.rx * 0.66, lp.ry * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(168,236,216,0.16)';
  ctx.beginPath(); ctx.ellipse(x - 9, y - 6, lp.rx * 0.34, lp.ry * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  for (const st of lp.stones) { // the ring of old stones that keeps her counsel
    const sx = st.x - cam.x, sy = st.y - cam.y;
    shadow(ctx, sx, sy + 3, 8 * st.s, 3);
    ctx.save();
    ctx.translate(sx, sy); ctx.rotate(st.rot);
    ctx.fillStyle = '#84898f';
    ctx.beginPath(); ctx.ellipse(0, -2, 7.6 * st.s, 5.4 * st.s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.ellipse(-1.6, -4, 3.4 * st.s, 2 * st.s, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(84,120,58,0.55)'; // the fen moss, claiming its share
    ctx.beginPath(); ctx.ellipse(2, -1, 3 * st.s, 1.8 * st.s, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // the steam: three slow breaths, rising and thinning, at every hour
  for (let i = 0; i < 3; i++) {
    const ph = (S.time * 0.14 + i * 0.37) % 1;
    const sx = x + Math.sin(S.time * 0.7 + i * 2.1) * 9 + (i - 1) * 11;
    const sy = y - 4 - ph * 26;
    ctx.fillStyle = `rgba(230,245,240,${((1 - ph) * 0.15).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(sx, sy, 3.6 + ph * 6.4, 0, Math.PI * 2); ctx.fill();
  }
}

// Sessha, the lamia of Mirefen: a woman's grace above the waist and a
// great emerald coil below it — ring on ring of scaled muscle, gold-
// banded, with a curling tail-tip that sways in two frames and a shimmer
// that walks her scales. Slit-pupilled amber eyes, a gold circlet, small
// fin-fans at her ears, and a forked tongue she mostly keeps to herself.
function sprSessha(frame) {
  return pxGet(`sessha:${frame}`, () => pxMake(36, 34, (P) => {
    // the tail tip, curling up at her left, gold-banded
    const ty = frame === 0 ? 0 : 1;
    P.r(1, 22 + ty, 4, 3, '#3f7a4d');
    P.r(2, 20 + ty, 3, 2, '#3f7a4d');
    P.p(2, 21 + ty, '#c9963c'); P.p(4, 23 + ty, '#c9963c');
    // the coil: ring on ring, widening to the water
    P.r(11, 24, 14, 2, '#3f7a4d');
    P.r(9, 26, 18, 2, '#35704a');
    P.r(6, 28, 24, 3, '#3f7a4d');
    P.r(3, 31, 30, 3, '#35704a');
    P.row(28, 7, 28, '#c9963c'); // a band of old gold, worn in the scales
    P.row(32, 4, 31, 'rgba(0,0,0,0.18)');
    // the belly plates, paler, down the front of the coil
    P.r(15, 26, 6, 8, '#8fae7d');
    P.row(29, 15, 20, 'rgba(0,0,0,0.15)'); P.row(32, 15, 20, 'rgba(0,0,0,0.15)');
    // scale speckles, and the shimmer that walks them (frame by frame)
    P.p(10, 29, '#2e5c3a'); P.p(24, 29, '#2e5c3a'); P.p(18, 27, '#2e5c3a'); P.p(27, 32, '#2e5c3a'); P.p(8, 32, '#2e5c3a');
    P.p(frame === 0 ? 12 : 22, 28, '#c8ecd8'); P.p(frame === 0 ? 25 : 14, 31, '#c8ecd8');
    // the torso: a fen-green wrap with bronze at its edges
    P.r(13, 15, 10, 9, '#2f6e5e');
    P.row(15, 13, 22, '#c9963c');
    P.row(20, 13, 22, '#c9963c');
    P.p(15, 17, '#26594c'); P.p(19, 18, '#26594c'); P.p(17, 22, '#26594c'); // scale-work in the weave
    P.r(11, 16, 2, 6, '#e0aa72'); P.r(23, 16, 2, 6, '#e0aa72'); // bare arms
    P.row(18, 23, 24, '#c9963c'); // a gold armlet
    // dark green-black hair, long, behind the shoulders
    P.r(11, 5, 2, 15, '#1e2b22'); P.r(23, 5, 2, 15, '#1e2b22');
    // small fin-fans at her ears, fen-green and veined
    P.r(8, 6, 3, 2, '#63c98a'); P.r(8, 8, 2, 2, '#63c98a'); P.p(9, 7, '#2e5c3a');
    P.r(25, 6, 3, 2, '#63c98a'); P.r(26, 8, 2, 2, '#63c98a'); P.p(26, 7, '#2e5c3a');
    // her face, laid for the wider canvas: the head box at columns 13–24
    P.row(3, 15, 22, '#e0aa72');
    P.row(4, 14, 23, '#e0aa72');
    P.r(13, 5, 12, 8, '#e0aa72');
    P.row(13, 14, 23, '#e0aa72');
    P.row(14, 15, 22, '#e0aa72');
    // fringe, and the gold circlet with its fen-green gem
    P.r(13, 3, 12, 2, '#1e2b22');
    P.row(4, 13, 24, '#2c4234');
    P.row(4, 14, 23, '#c9963c'); // the circlet, over the fringe
    P.p(18, 4, '#63c98a');
    // her face, drawn for the wider box: slit amber eyes and all
    const line = '#33222a';
    for (const ex of [15, 21]) {
      P.r(ex, 8, 3, 4, '#fffdf4');
      P.r(ex, 9, 3, 3, '#d8a03c');
      P.row(9, ex, ex + 2, '#f2c96a');
      P.r(ex + 1, 9, 1, 3, '#17121c'); // the slit pupil
      P.p(ex, 9, '#ffffff');
      P.row(7, ex, ex + 2, line);
    }
    P.row(6, 15, 17, '#1e2b22'); P.row(6, 21, 23, '#1e2b22'); // brows
    P.row(11, 12, 13, '#f09a92'); P.row(11, 24, 25, '#f09a92'); // blush
    P.p(18, 13, '#7a342c'); P.p(19, 14, '#7a342c'); P.p(20, 13, '#7a342c'); // the smile
    P.p(21, 14, '#e56b7a'); // and the tongue, mostly kept to herself
  }));
}
function drawSessha(ctx, S, cam) {
  const sp = sesshaXY(S);
  const x = sp.x - cam.x, y = sp.y - cam.y;
  const bob = Math.sin(S.time * 1.3 + 1) * 0.7; // a coil's slow breathing
  ctx.fillStyle = 'rgba(20,30,22,0.30)';
  ctx.beginPath(); ctx.ellipse(x, y + 11, 17, 4.6, 0, 0, Math.PI * 2); ctx.fill();
  const frame = Math.floor(S.time * 1.6) % 2;
  pxBlit(ctx, sprSessha(frame), x, y + 11, { dy: -bob * 0.3 });
}

// Pip, in pixels: a thumb-sized winged light — round body, great eyes,
// and wings that beat too fast to see properly, in two frames. Her glow
// and her celebration stay vector, as befits a light.
function sprPip(frame) {
  return pxGet(`pip:${frame}`, () => pxMake(16, 14, (P) => {
    // wings, beating too fast to see properly
    if (frame === 0) {
      P.r(0, 2, 4, 2, 'rgba(240,250,255,0.75)'); P.r(12, 2, 4, 2, 'rgba(240,250,255,0.75)');
      P.r(1, 4, 3, 1, 'rgba(240,250,255,0.5)'); P.r(12, 4, 3, 1, 'rgba(240,250,255,0.5)');
    } else {
      P.r(0, 5, 4, 2, 'rgba(240,250,255,0.75)'); P.r(12, 5, 4, 2, 'rgba(240,250,255,0.75)');
    }
    // her round self
    P.r(5, 3, 6, 1, '#f4ffd8');
    P.r(4, 4, 8, 6, '#f4ffd8');
    P.r(5, 10, 6, 1, '#f4ffd8');
    P.r(6, 5, 4, 4, '#ffe98a'); // the warm heart of her
    P.p(6, 6, '#3a4426'); P.p(9, 6, '#3a4426'); // eyes — big, bright, highlighted
    P.p(6, 5, '#ffffff'); P.p(9, 5, '#ffffff');
    P.p(7, 8, '#3a4426'); P.p(8, 8, '#3a4426'); // the small smile
    P.p(8, 2, '#d8f79a'); // one antenna of light
  }, { ax: 8, ay: 7 }));
}
function drawPip(ctx, S, cam) {
  const pip = S.pip;
  const x = pip.x - cam.x, y = pip.y - cam.y;
  const glowR = 17 + 2 * ((S.pipLevel || 1) - 1);
  const glow = ctx.createRadialGradient(x, y, 1, x, y, glowR);
  glow.addColorStop(0, 'rgba(216,247,154,0.5)');
  glow.addColorStop(1, 'rgba(216,247,154,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, glowR, 0, Math.PI * 2); ctx.fill();
  const frame = Math.floor(S.time * 13) % 2;
  pxBlit(ctx, sprPip(frame), x, y, {});
  if (pip.sparkle > 0) { // celebration: a small crown of stars
    ctx.fillStyle = '#ffe98a';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + S.time * 3.4;
      const sx = x + Math.cos(a) * 11, sy = y + Math.sin(a) * 9;
      ctx.globalAlpha = Math.min(1, pip.sparkle);
      ctx.beginPath(); ctx.arc(sx, sy, 1.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// ---- the Hollow's wildlife, in pixels ------------------------------------------
// Four quiet neighbours, one to a land, drawn side-on as the manner of
// beasts demands, and flipped by their heading as they always were.
function sprCritter(kind, frame) {
  return pxGet(`critter:${kind}:${frame}`, () => {
    if (kind === 'deer') return pxMake(34, 24, (P) => {
      // legs in two tempers
      if (frame === 0) { P.r(9, 15, 2, 8, '#8a6a44'); P.r(13, 15, 2, 8, '#8a6a44'); P.r(22, 15, 2, 8, '#8a6a44'); P.r(26, 15, 2, 8, '#8a6a44'); }
      else { P.r(8, 15, 2, 8, '#8a6a44'); P.r(14, 15, 2, 8, '#8a6a44'); P.r(21, 15, 2, 8, '#8a6a44'); P.r(27, 15, 2, 8, '#8a6a44'); }
      P.r(6, 7, 21, 8, '#b08954'); // the body
      P.row(7, 8, 24, '#c39a63');
      P.p(5, 9, '#e8dcc4'); P.r(4, 8, 2, 3, '#e8dcc4'); // the tail flash
      P.r(24, 3, 3, 6, '#a37f4e'); // the neck
      P.r(26, 2, 7, 5, '#b08954'); // the head
      P.p(32, 5, '#22242a'); // the nose
      P.p(29, 4, '#22242a'); P.p(29, 3, '#ffffff'); // the eye, lit
      P.p(26, 1, '#6e5133'); P.p(25, 0, '#6e5133'); P.p(28, 0, '#6e5133'); P.p(29, 1, '#6e5133'); // antlers
    });
    if (kind === 'hare') return pxMake(20, 18, (P) => {
      // the long ears, laid back
      P.r(3, 1, 8, 2, '#f7fafc'); P.r(4, 3, 7, 1, '#f7fafc');
      P.r(5, 2, 4, 1, '#e8a0b4');
      P.r(4, 8, 11, 7, '#eef1f4'); // the body
      P.row(8, 6, 13, '#ffffff');
      P.r(12, 5, 7, 6, '#eef1f4'); // the head
      P.p(3, 10, '#ffffff'); P.r(2, 9, 2, 3, '#ffffff'); // the tail
      P.p(16, 7, '#2c3036'); P.p(16, 6, '#ffffff'); // the eye
      P.p(18, 9, '#e8a0b4'); // the nose
      P.r(6, 15, 3, 2, '#e2e6ea'); P.r(13, 15, 3, 2, '#e2e6ea'); // feet
    });
    if (kind === 'fox') return pxMake(34, 20, (P) => {
      // the great tail, white at the end of it
      P.r(1, 7, 9, 6, '#cf7227');
      P.r(0, 8, 3, 4, '#f2ede2');
      if (frame === 0) { P.r(11, 13, 2, 6, '#b45f26'); P.r(16, 13, 2, 6, '#b45f26'); P.r(23, 13, 2, 6, '#b45f26'); P.r(27, 13, 2, 6, '#b45f26'); }
      else { P.r(10, 13, 2, 6, '#b45f26'); P.r(17, 13, 2, 6, '#b45f26'); P.r(22, 13, 2, 6, '#b45f26'); P.r(28, 13, 2, 6, '#b45f26'); }
      P.r(9, 6, 19, 8, '#d97c2e'); // the body
      P.r(22, 10, 6, 4, '#e8e2d2'); // the chest
      P.r(25, 3, 7, 6, '#d97c2e'); // the head, all nose and ears
      P.p(31, 7, '#22242a'); P.p(27, 5, '#22242a'); P.p(27, 4, '#ffffff');
      P.p(25, 1, '#d97c2e'); P.p(24, 0, '#d97c2e'); P.p(29, 0, '#d97c2e'); P.p(30, 1, '#d97c2e'); // ears
    });
    // tortoise: the fen's slow green hill
    return pxMake(28, 16, (P) => {
      P.r(4, 12, 4, 3, '#77875a'); P.r(19, 12, 4, 3, '#77875a'); // feet, when they bother
      P.r(3, 6, 20, 7, '#5a6e46'); // the mossback shell
      P.r(5, 3, 16, 4, '#6b8052');
      P.row(3, 8, 17, '#7fae5c');
      P.p(8, 5, '#7fae5c'); P.p(15, 4, '#7fae5c'); // living moss on the old roof
      P.row(10, 4, 21, 'rgba(40,50,32,0.5)'); // a shell seam
      P.r(22, 8, 5, 4, '#8a9a6c'); // the head, out for a look
      P.p(25, 9, '#22242a'); P.p(25, 8, '#ffffff');
    });
  });
}
function drawCritter(ctx, S, c, cam) {
  const x = c.x - cam.x, y = c.y - cam.y;
  const dir = c.dir >= 0 ? 1 : -1;
  const hop = c.moving ? Math.abs(Math.sin(c.walk * 2.6)) : 0;
  const bobF = c.kind === 'hare' ? hop * 4.4 : hop * 2;
  shadow(ctx, x, y + 8, c.kind === 'tortoise' ? 15 : 13, 3.8);
  const frame = c.moving ? (Math.floor(c.walk * 2.6 / Math.PI) % 2) : 0;
  pxBlit(ctx, sprCritter(c.kind, frame), x, y + 9, { flip: dir < 0, dy: -bobF });
}

// ---- borrowed arms, in pixels ---------------------------------------------------
// A figure in the answering faction's colour, hooded, its element worn
// as light at the weapon hand; the Wilds' hedgewitch carries green and
// a mending cross; the Kin's guard does not hide his horns; the glade's
// sprites are small winged lights, and nothing else is wasted on them.
function sprAid(a) {
  const key = `aid:${a.color}:${a.elem || ''}:${a.healer ? 1 : 0}:${a.aid}`;
  return pxGet(key, () => pxMake(34, 30, (P) => {
    if (a.aid === 'emberkin') { // small horns: the Kin do not hide what they are
      P.p(12, 1, '#5a2c1c'); P.p(11, 0, '#5a2c1c'); P.p(21, 1, '#5a2c1c'); P.p(22, 0, '#5a2c1c');
    }
    pxLegs(P, 0, '#2c2620', '#201a16');
    // cloak and body in the faction's colour, cut for war
    P.r(11, 14, 12, 11, a.color);
    P.row(23, 11, 22, 'rgba(20,16,24,0.35)'); P.row(24, 11, 22, 'rgba(20,16,24,0.35)'); // the hem, road-worn
    P.r(16, 15, 2, 9, 'rgba(20,16,24,0.25)');
    pxHead(P, '#e8c39a');
    // the hood, in the faction's colour, over the hair that isn't shown
    P.r(10, 2, 14, 3, a.color);
    P.r(9, 4, 2, 6, a.color); P.r(23, 4, 2, 6, a.color);
    pxFace(P, { iris: '#2c2620', irisTop: '#4a3a2c', noBlush: true, brow: '#2c2018' });
    // the arm and its work: a healer's cross, or a weapon lit by its element
    P.r(23, 16, 2, 6, '#e8c39a');
    if (a.healer) {
      P.r(26, 15, 2, 7, '#a8e6a0'); P.r(24, 17, 6, 2, '#a8e6a0');
    } else {
      const ec = ELEMENT_COLORS[a.elem] || '#ffd98a';
      P.p(25, 15, ec); P.p(26, 13, ec); P.p(27, 11, ec); P.p(28, 9, ec); P.p(28, 8, '#ffffff');
    }
  }));
}
function sprAidSprite(color) {
  return pxGet(`aidsprite:${color}`, () => pxMake(16, 14, (P) => {
    P.r(0, 2, 4, 2, 'rgba(255,235,250,0.75)'); P.r(12, 2, 4, 2, 'rgba(255,235,250,0.75)');
    P.r(5, 3, 6, 1, color);
    P.r(4, 4, 8, 6, color);
    P.r(5, 10, 6, 1, color);
    P.r(6, 5, 4, 3, '#fff6fb');
    P.p(6, 6, '#4a2438'); P.p(9, 6, '#4a2438');
  }, { ax: 8, ay: 7 }));
}
function drawAidFigure(ctx, S, a, cam) {
  const x = a.x - cam.x, y = a.y - cam.y;
  const dir = a.dir >= 0 ? 1 : -1;
  const bob = Math.sin(S.time * 2.1 + a.phase * 3) * 0.8;
  const glow = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 28);
  glow.addColorStop(0, a.color + '3d');
  glow.addColorStop(1, a.color + '00');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - 8, 28, 0, Math.PI * 2); ctx.fill();
  ctx.font = '8.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8,8,10,0.55)';
  ctx.fillText(a.aidName, x + 1, y - 51 + bob);
  ctx.fillStyle = a.color;
  ctx.fillText(a.aidName, x, y - 52 + bob);
  ctx.textAlign = 'left';
  if (a.aid === 'glimmer') { // a sprite: a small light with wings, nothing wasted
    shadow(ctx, x, y + 6, 7, 2.6);
    const fl = Math.sin(S.time * 14 + a.phase * 5) * 1.6;
    pxBlit(ctx, sprAidSprite(a.color), x, y - 12 + bob, { dy: -fl * 0.4 });
    return;
  }
  shadow(ctx, x, y + 11, 12, 4.2);
  pxBlit(ctx, sprAid(a), x, y + 11, { flip: dir < 0, dy: -bob * 0.4, flash: a.flash > 0 });
}

// ---- the Lost Ones, in pixels ----------------------------------------------------
// One sprite per lost soul, hostile or won-over; a wavering one kneels
// (eyes shut, weapons grounded, the whole figure lowered), and a
// converted one walks in a small dawn of her own colour.
function sprMireillePx(kneel, frame) {
  return pxGet(`mireille:${kneel ? 1 : 0}:${frame}`, () => pxMake(34, 30, (P) => {
    // the long crimson hair, behind everything
    P.r(9, 5, 3, 20, '#8e1f2c'); P.r(22, 5, 3, 20, '#8e1f2c');
    P.r(11, 18, 12, 7, '#7c1622');
    if (!kneel) pxLegs(P, frame, '#4a1c22', '#2e1418');
    // cloak and dress, huntress-cut
    P.r(11, 14, 12, kneel ? 13 : 11, '#a52a30');
    P.r(12, 14, 10, 5, '#7c1d24');
    P.row(19, 11, 22, '#d8b25c'); // a belt of old gold
    P.r(9, 15, 2, 6, '#a52a30'); P.r(23, 15, 2, 6, '#a52a30');
    // a quiver's fletching over her shoulder
    P.p(9, 12, '#e0564b'); P.p(8, 11, '#e0564b'); P.p(10, 11, '#f2ede2');
    // the bow: raised in the hunt, grounded in defeat
    if (kneel) {
      P.r(27, 16, 1, 13, '#4c3220'); P.p(28, 17, '#d8d4c4'); P.p(28, 27, '#d8d4c4');
    } else {
      P.r(27, 8, 1, 16, '#4c3220'); P.p(26, 9, '#4c3220'); P.p(26, 23, '#4c3220');
      P.r(25, 10, 1, 13, '#d8d4c4');
      P.r(23, 15, 3, 2, '#e8c39a'); // her bow arm
    }
    // elven ears, long and blood-tinted at the tips
    P.row(6, 4, 10, '#f0d7c8'); P.row(7, 3, 10, '#f0d7c8'); P.p(3, 7, '#c94a5a');
    P.row(6, 23, 29, '#f0d7c8'); P.row(7, 23, 30, '#f0d7c8'); P.p(30, 7, '#c94a5a');
    pxHead(P, '#f0d7c8');
    P.r(11, 3, 12, 2, '#8e1f2c');
    P.row(4, 11, 22, '#b03040');
    P.r(13, 0, 8, 2, '#5d1420'); // the hood, thrown back
    pxFace(P, kneel
      ? { closed: true, noBlush: true, brow: '#5d1420' }
      : { iris: '#8e1f2c', irisTop: '#c94a5a', mouth: 'flat', brow: '#5d1420' });
  }));
}
function sprNerissaPx(kneel, frame) {
  return pxGet(`nerissa:${kneel ? 1 : 0}:${frame}`, () => pxMake(34, 30, (P) => {
    // the long tide of her hair
    P.r(9, 5, 3, 20, '#1f6e6a'); P.r(22, 5, 3, 20, '#1f6e6a');
    P.r(11, 16, 12, 8, '#1a5c58');
    // no legs for the deep-sea folk: a fish tail, scaled and shimmering,
    // ending in a fin fluke that sways — or, kneeling, a humble coil
    if (kneel) {
      P.r(10, 23, 14, 3, '#2b8a84');
      P.r(7, 26, 20, 4, '#23706a');
      P.row(27, 8, 25, '#5fc6c0');
    } else {
      P.r(13, 21, 8, 4, '#2b8a84');
      P.r(14, 25, 6, 2, '#23706a');
      if (frame === 0) { P.r(11, 27, 7, 3, '#5fc6c0'); P.r(17, 27, 6, 3, '#5fc6c0'); }
      else { P.r(12, 27, 7, 3, '#5fc6c0'); P.r(18, 27, 5, 3, '#5fc6c0'); }
      P.p(15, 22, '#5fc6c0'); P.p(18, 24, '#5fc6c0'); // scale shimmer
      P.p(frame === 0 ? 16 : 17, 23, '#d8f7f0');
    }
    // the gown's top, and a drowned court's worth of gold at her throat
    P.r(12, 14, 10, 7, '#2b8a84');
    P.r(12, 14, 10, 3, '#5fc6c0');
    P.p(17, 16, '#d8b25c'); P.p(14, 15, '#d8b25c'); P.p(20, 15, '#d8b25c');
    P.r(10, 15, 2, 6, '#e9d9c9'); P.r(22, 15, 2, 6, '#e9d9c9'); // bare arms
    // finned ears: fans of sea-silk at the head's sides
    for (const sgn of [-1, 1]) {
      const bx = sgn < 0 ? 6 : 25;
      P.r(bx, 5, 3, 2, 'rgba(95,198,192,0.85)');
      P.r(bx + (sgn < 0 ? -1 : 1), 7, 3, 2, 'rgba(95,198,192,0.85)');
      P.r(bx, 9, 3, 2, 'rgba(95,198,192,0.7)');
    }
    pxHead(P, '#e9d9c9');
    P.r(11, 3, 12, 2, '#2b8a84'); // hair over the brow, wet and shining
    P.row(4, 11, 22, '#3fa39b');
    P.p(11, 2, '#ffd98a'); P.p(12, 1, '#ffd98a'); // a small shell, worn like a crown she found
    pxFace(P, kneel
      ? { closed: true, noBlush: true, brow: '#1f4a46' }
      : { iris: '#17323a', irisTop: '#2b6e7a', brow: '#1f4a46' });
  }));
}
function sprLilithPx(kneel, frame) {
  return pxGet(`lilith:${kneel ? 1 : 0}:${frame}`, () => pxMake(34, 30, (P) => {
    // small bat wings, folded in defeat, beating at hummingbird ambition otherwise
    for (const sgn of [-1, 1]) {
      const bx = sgn < 0 ? 4 : 24;
      if (kneel) { P.r(bx, 14, 5, 6, 'rgba(58,36,48,0.9)'); P.p(bx + 1, 20, 'rgba(58,36,48,0.9)'); }
      else if (frame === 0) { P.r(bx - 1, 8, 7, 3, 'rgba(58,36,48,0.9)'); P.r(bx, 11, 5, 3, 'rgba(58,36,48,0.9)'); P.p(bx + 1, 14, 'rgba(58,36,48,0.9)'); }
      else { P.r(bx - 1, 12, 7, 3, 'rgba(58,36,48,0.9)'); P.r(bx, 15, 5, 2, 'rgba(58,36,48,0.9)'); }
    }
    // the spade tail, lashing with feeling
    const lash = frame === 0 ? 0 : 2;
    P.r(6, 24, 5, 2, '#3a2430');
    P.r(3 + lash, 21, 3, 3, '#3a2430');
    P.p(3 + lash, 20, '#3a2430'); P.p(5 + lash, 20, '#3a2430'); P.p(4 + lash, 19, '#3a2430'); // the spade
    // twin-tails of ember-orange, tied with grievance and ribbon
    P.r(9, 5, 3, 13, '#e06a1f'); P.r(22, 5, 3, 13, '#e06a1f');
    P.p(10, 6, '#2c2430'); P.p(23, 6, '#2c2430');
    if (!kneel) pxLegs(P, frame, '#2c2430', '#241c26');
    // the little dress, ember-trimmed and entirely too grand for her
    P.r(12, 14, 10, kneel ? 13 : 11, '#3a2430');
    P.row(15, 12, 21, '#f08a3d'); P.row(24, 12, 21, '#f08a3d');
    P.r(10, 15, 2, 6, '#3a2430'); P.r(22, 15, 2, 6, '#3a2430');
    pxHead(P, '#f2cfae');
    // the horns she is proudest of: dark, curving up and out
    for (const sgn of [-1, 1]) {
      const bx = sgn < 0 ? 10 : 20;
      P.r(bx, 2, 4, 3, '#2c2430');
      P.r(sgn < 0 ? bx - 1 : bx + 2, 0, 3, 2, '#2c2430');
    }
    P.r(11, 3, 12, 2, '#e06a1f'); // the fringe
    P.row(4, 11, 22, '#f08a3d');
    if (kneel) pxFace(P, { closed: true, noBlush: true, brow: '#4a2c1a' });
    else {
      pxFace(P, { iris: '#7a1f1f', irisTop: '#b43a2a', mouth: 'smug', brow: '#4a2c1a' });
      P.p(19, 14, '#fff3c4'); // one small fang, deployed when grinning
    }
  }, { sc: 1.8 }));
}
function drawLostFigure(ctx, S, fig, cam) {
  const def = fig.def;
  const x = fig.x - cam.x, y = fig.y - cam.y;
  const dir = fig.dir >= 0 ? 1 : -1;
  const kneel = fig.state === 'wavering';
  const ky = kneel ? 7 : 0; // kneeling costs a figure seven pixels of pride
  const bob = kneel ? 0 : Math.sin(S.time * 1.9 + fig.phase) * 0.8;
  if (fig.state === 'ally') { // an ally's small dawn
    const glow = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 30);
    glow.addColorStop(0, def.color + '3d');
    glow.addColorStop(1, def.color + '00');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y - 8, 30, 0, Math.PI * 2); ctx.fill();
  }
  if (def.id === 'nerissa' && !kneel) { // the water remembers her passing
    ctx.fillStyle = 'rgba(95,198,192,0.20)';
    ctx.beginPath(); ctx.ellipse(x, y + 10, 15, 4, 0, 0, Math.PI * 2); ctx.fill();
  }
  shadow(ctx, x, y + 11, 13, 4.4);
  const hover = def.id === 'nerissa' && !kneel ? Math.sin(S.time * 2.2 + 1) * 1.2 : 0;
  const frame = def.id === 'lilith' ? (Math.floor(S.time * 8 + fig.phase) % 2)
    : (Math.floor(S.time * 2.2 + fig.phase) % 2);
  const spr = def.id === 'mireille' ? sprMireillePx(kneel, frame)
    : def.id === 'nerissa' ? sprNerissaPx(kneel, frame)
    : sprLilithPx(kneel, frame);
  pxBlit(ctx, spr, x, y + 11 + ky, { flip: dir < 0, dy: -bob - hover, flash: fig.flash > 0 });
  // the active hunter wears her strength openly, and her name above it
  if (S.lostActive === fig) {
    const w = 58, bx = x - w / 2, by = y - 66 + ky;
    ctx.font = 'bold 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,8,10,0.55)';
    ctx.fillText(def.name.toUpperCase(), x + 1, by - 3);
    ctx.fillStyle = kneel ? '#ffe9a8' : '#f5f0dc';
    ctx.fillText(def.name.toUpperCase(), x, by - 4);
    rr(ctx, bx, by, w, 5.5, 2.7);
    ctx.fillStyle = 'rgba(8,10,14,0.66)'; ctx.fill();
    const frac = Math.max(0, fig.hp / fig.maxHp);
    if (frac > 0) {
      rr(ctx, bx + 1, by + 1, (w - 2) * frac, 3.5, 1.7);
      ctx.fillStyle = kneel ? '#ffd23d' : def.color; ctx.fill();
    }
    ctx.textAlign = 'left';
    if (kneel) { // the universal symbol for "well? say something"
      rr(ctx, x + 14, y - 62 + ky, 22, 16, 6);
      ctx.fillStyle = 'rgba(245,240,220,0.92)'; ctx.fill();
      ctx.fillStyle = '#2c3036';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('…', x + 25, y - 50 + ky);
      ctx.textAlign = 'left';
    }
  }
}

// ---- the night's hunters, in pixels ----------------------------------------------
// Simpler sprites than the people's, in the same language: dark shapes
// with burning eyes, cached like everything else, flashed whole when a
// bolt kisses them. The smoky wisps, the cold mist, the telegraph ring
// and the Hulk's name-bar stay vector around them.
function sprShadePx(kind, frame) {
  const stalker = kind === 'stalker';
  const body = stalker ? '#1a1030' : '#0b0b13';
  const limb = stalker ? '#160e2a' : '#0a0a12';
  const eye = stalker ? '#8fe8ff' : '#ffb347';
  return pxGet(`shade:${kind}:${frame}`, () => pxMake(34, 22, (P) => {
    // four legs, trotting in two tempers
    for (const [lx, up] of [[7, frame === 0], [13, frame === 1], [21, frame === 1], [27, frame === 0]]) {
      P.r(lx, 15, 2, up ? 5 : 7, limb);
    }
    // the tail, curving away behind
    P.r(1, 9, 4, 2, limb); P.p(0, 8, limb); P.p(5, 11, limb);
    // the body: a low, round dark, and the head at its front
    P.r(5, 7, 21, 9, body);
    P.row(6, 8, 22, body); P.row(16, 8, 22, body);
    P.r(22, 5, 10, 10, body);
    P.row(4, 24, 30, body);
    // ears, pricked
    P.p(24, 3, body); P.p(25, 2, body); P.p(29, 3, body); P.p(30, 2, body);
    // burning eyes — ice-blue on a stalker, amber on the rest
    P.r(27, 8, 2, 2, eye); P.p(27, 8, '#ffffff');
    P.r(24, 9, 2, 2, eye);
    if (stalker) { P.p(30, 12, '#8fe8ff'); P.p(23, 13, '#4a3a6e'); } // a stalker's violet flecks
  }, { outline: 'rgba(40,34,66,0.9)' }));
}
function drawShade(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  const stalker = sh.kind === 'stalker';
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  ctx.fillStyle = stalker ? 'rgba(18,10,34,0.35)' : 'rgba(8,8,14,0.35)';
  for (let i = 0; i < 3; i++) { // smoky wisps
    ctx.beginPath();
    ctx.arc(x - dir * (14 + i * 8), y - 8 + Math.sin(S.time * 3 + i * 2 + sh.phase) * 3, 7 - i * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  shadow(ctx, x, y + 8, 20, 5);
  const frame = Math.floor(S.time * 6 + sh.phase) % 2;
  pxBlit(ctx, sprShadePx(sh.kind, frame), x, y + 10, {
    flip: dir < 0, scMul: sh.scale ?? 1,
    alpha: Math.max(0, Math.min(1, sh.fade)), flash: sh.flash > 0,
  });
}

// A Night Wraith: a tattered white shroud with long arms and a face that
// is mostly absence — its hem torn into slow tongues, in two frames.
function sprWraithPx(frame) {
  return pxGet(`wraith:${frame}`, () => pxMake(22, 30, (P) => {
    // the long arms, hanging forward
    P.r(1, 13, 2, 13, '#c9cedb'); P.r(19, 13, 2, 13, '#c9cedb');
    P.p(2, 26, '#c9cedb'); P.p(19, 26, '#c9cedb');
    // the shroud: a pale bell of cloth
    P.r(6, 3, 10, 3, '#e3e7ef');
    P.r(4, 6, 14, 18, '#e3e7ef');
    P.r(12, 6, 6, 18, 'rgba(150,158,178,0.5)'); // the shroud's shaded side
    // the torn hem, in two tempers
    if (frame === 0) { P.r(4, 24, 3, 4, '#e3e7ef'); P.r(9, 24, 3, 2, '#e3e7ef'); P.r(14, 24, 3, 5, '#e3e7ef'); P.r(18, 24, 2, 3, '#e3e7ef'); }
    else { P.r(4, 24, 3, 2, '#e3e7ef'); P.r(9, 24, 3, 5, '#e3e7ef'); P.r(14, 24, 3, 3, '#e3e7ef'); P.r(18, 24, 2, 4, '#e3e7ef'); }
    // the face: a dark hollow, and in it two violet sparks of attention
    P.r(7, 7, 8, 9, '#14121f');
    P.row(6, 8, 13, '#14121f'); P.row(16, 8, 13, '#14121f');
    P.r(8, 10, 2, 2, '#b9aef0'); P.r(12, 10, 2, 2, '#b9aef0');
    P.p(8, 10, '#ffffff'); P.p(12, 10, '#ffffff');
  }, { outline: 'rgba(52,50,74,0.85)' }));
}
function drawWraith(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const sway = Math.sin(S.time * 3.2 + sh.phase) * 2.2;
  const drift = Math.sin(S.time * 5.1 + sh.phase) * 1.6;
  shadow(ctx, x, y + 9, 15, 4);
  const frame = Math.floor(S.time * 2.4 + sh.phase) % 2;
  pxBlit(ctx, sprWraithPx(frame), x, y + 10, {
    dx: sway * 0.5, dy: drift * 0.4,
    alpha: Math.max(0, Math.min(1, sh.fade)), flash: sh.flash > 0,
  });
}

// The Fen Lurker: Mirefen standing up. A moss-humped brute with arms
// like roots and eyes like drowned lanterns, in no hurry at all.
function sprLurkerPx() {
  return pxGet('lurker', () => pxMake(44, 26, (P) => {
    // root-arms, knuckles in the mud
    P.r(2, 13, 4, 10, '#26331f'); P.r(38, 13, 4, 10, '#26331f');
    P.p(3, 23, '#77875a'); P.p(39, 23, '#77875a');
    // the great mossy body, and the hill of its back
    P.r(6, 9, 30, 12, '#31402a');
    P.row(8, 9, 32, '#31402a'); P.row(21, 9, 32, '#31402a');
    P.r(10, 3, 20, 6, '#3d4f31');
    P.p(13, 4, '#5a7a3a'); P.p(21, 3, '#5a7a3a'); P.p(17, 5, '#7fae5c'); P.p(26, 4, '#7fae5c'); // living moss on the old roof
    // the head is mostly brow, and the brow is mostly warning
    P.r(30, 9, 11, 9, '#2a3823');
    P.row(8, 32, 39, '#2a3823');
    P.r(35, 12, 2, 2, '#ffb347'); P.p(35, 12, '#ffffff'); // drowned-lantern eyes
    P.r(32, 13, 2, 2, '#ffb347');
    P.p(12, 14, '#5a7a3a'); P.p(20, 17, '#5a7a3a'); P.p(26, 12, '#5a7a3a'); // moss on the hide
  }, { outline: 'rgba(14,20,10,0.9)' }));
}
function drawLurker(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  const heave = Math.sin(S.time * 2.2 + sh.phase) * 1.8;
  shadow(ctx, x, y + 10, 32, 8);
  pxBlit(ctx, sprLurkerPx(), x, y + 11, {
    flip: dir < 0, dy: heave * 0.3,
    alpha: Math.max(0, Math.min(1, sh.fade)), flash: sh.flash > 0,
  });
}

// The Frost Revenant: Frostmere's grief, walking upright. A tall bell
// of old snow with arms of rime, a crown of icicles, and eyes lit like
// deep ice from beneath. Frost smokes off it wherever it stands.
function sprRevenantPx(frame) {
  return pxGet(`revenant:${frame}`, () => pxMake(22, 30, (P) => {
    // the long arms of rime
    P.r(1, 13, 2, 13, '#a9c8de'); P.r(19, 13, 2, 13, '#a9c8de');
    // the robe of old snow, torn into slow points
    P.r(6, 5, 10, 3, '#dfeaf4');
    P.r(4, 8, 14, 16, '#dfeaf4');
    P.r(12, 8, 6, 16, 'rgba(140,175,205,0.55)'); // the robe's shaded side
    if (frame === 0) { P.r(4, 24, 3, 4, '#dfeaf4'); P.r(9, 24, 3, 2, '#dfeaf4'); P.r(14, 24, 3, 5, '#dfeaf4'); }
    else { P.r(4, 24, 3, 2, '#dfeaf4'); P.r(9, 24, 3, 5, '#dfeaf4'); P.r(14, 24, 3, 3, '#dfeaf4'); }
    // a crown of icicles, grown not made
    P.p(6, 2, '#bcd9ee'); P.p(6, 3, '#bcd9ee'); P.p(9, 1, '#bcd9ee'); P.p(9, 2, '#bcd9ee'); P.p(9, 3, '#bcd9ee');
    P.p(12, 2, '#bcd9ee'); P.p(12, 3, '#bcd9ee'); P.p(15, 3, '#bcd9ee');
    // the face is a hollow the cold looks out of
    P.r(7, 9, 8, 8, '#16222e');
    P.row(8, 8, 13, '#16222e'); P.row(17, 8, 13, '#16222e');
    P.r(8, 12, 2, 2, '#9fe8ff'); P.r(12, 12, 2, 2, '#9fe8ff');
    P.p(8, 12, '#ffffff'); P.p(12, 12, '#ffffff');
  }, { outline: 'rgba(40,58,78,0.85)' }));
}
function drawRevenant(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  ctx.fillStyle = 'rgba(190,220,245,0.20)'; // its own cold, smoking off it
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + Math.sin(S.time * 1.7 + i * 2.1 + sh.phase) * 9, y + 6 - i * 1.5, 7 - i * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  shadow(ctx, x, y + 9, 14, 4);
  const frame = Math.floor(S.time * 2.2 + sh.phase) % 2;
  pxBlit(ctx, sprRevenantPx(frame), x, y + 10, {
    alpha: Math.max(0, Math.min(1, sh.fade)), flash: sh.flash > 0,
  });
}

// The Dune Stinger: a scorpion the size of a dog, sand over amber, with
// a tail that thinks for itself. Buried, it is only a mound and that
// tail's patient tip — the dunes' way of smiling.
function sprStingerPx(frame) {
  return pxGet(`stinger:${frame}`, () => pxMake(34, 24, (P) => {
    // legs, three a side, in a hurry
    for (const [lx, up] of [[9, frame === 0], [14, frame === 1], [19, frame === 0], [24, frame === 1]]) {
      P.r(lx, 17, 2, up ? 4 : 6, '#7a4e20');
    }
    // the tail, arched over its back, sting first
    P.r(3, 12, 3, 3, '#96682c'); P.r(4, 8, 3, 5, '#96682c'); P.r(6, 5, 4, 3, '#96682c');
    P.r(10, 3, 5, 2, '#96682c'); P.r(14 + frame, 2, 3, 3, '#3d2c12'); // the sting
    // the segmented body, sand over amber
    P.r(7, 11, 19, 8, '#a8742f');
    P.row(10, 9, 23, '#a8742f'); P.row(19, 9, 23, '#a8742f');
    P.r(9, 10, 14, 4, '#c08c3e');
    P.p(13, 12, 'rgba(90,58,22,0.6)'); P.p(18, 12, 'rgba(90,58,22,0.6)'); P.p(15, 16, 'rgba(90,58,22,0.6)'); // the segments
    // the claws, held open like an offer
    P.r(26, 10, 5, 4, '#96682c'); P.p(31, 9, '#7a4e20'); P.p(31, 14, '#7a4e20');
    P.r(26, 16, 5, 3, '#96682c');
    // a row of black beads for eyes — beads no longer: lamps
    P.p(23, 12, '#14100a'); P.p(25, 12, '#14100a'); P.p(24, 11, '#ffffff');
  }, { outline: 'rgba(46,30,10,0.9)' }));
}
function sprStingerBuriedPx(frame) {
  return pxGet(`stingerburied:${frame}`, () => pxMake(28, 12, (P) => {
    P.r(3, 6, 21, 5, '#c8a468'); // the mound
    P.row(5, 6, 20, '#c8a468');
    P.r(6, 4, 9, 3, '#b8935a');
    // the tail's patient tip, wagging slow
    P.r(19 + frame, 1, 2, 6, '#8a5a28');
    P.p(19 + frame, 0, '#5c3a16');
  }, { outline: 'rgba(70,50,20,0.7)' }));
}
function drawStinger(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  const frame = Math.floor(S.time * 2.2 + sh.phase) % 2;
  if (sh.state === 'buried') {
    pxBlit(ctx, sprStingerBuriedPx(frame), x, y + 4, {
      alpha: Math.max(0, Math.min(1, sh.fade)),
    });
    return;
  }
  shadow(ctx, x, y + 7, 17, 4.5);
  pxBlit(ctx, sprStingerPx(Math.floor(S.time * 7 + sh.phase) % 2), x, y + 8, {
    flip: dir < 0,
    alpha: Math.max(0, Math.min(1, sh.fade)), flash: sh.flash > 0,
  });
}

// The Mire Spitter: Mirefen squatting. A mottled green mound with eyes
// on stalks and a throat sac that swells as the next mouthful of gloom
// gathers — two sacs are baked, and the painter picks by the swelling.
function sprSpitterPx(swell) {
  return pxGet(`spitter:${swell}`, () => pxMake(32, 24, (P) => {
    // eyes on short stalks, in the full grammar: white, iris, highlight
    P.r(10, 4, 2, 4, '#3d5230'); P.r(19, 4, 2, 4, '#3d5230');
    for (const ex of [9, 18]) {
      P.r(ex, 1, 4, 4, '#f4f2dc');
      P.r(ex + 1, 2, 2, 2, '#d8c95c');
      P.p(ex + 2, 3, '#141a10'); P.p(ex + 1, 2, '#ffffff');
    }
    // the squat legs, folded under it like a stool's
    P.r(3, 18, 6, 4, '#3d5230'); P.r(23, 18, 6, 4, '#3d5230');
    // the great mottled body
    P.r(5, 8, 22, 12, '#4a6338');
    P.row(7, 7, 24, '#4a6338'); P.row(20, 7, 24, '#4a6338');
    P.r(8, 9, 12, 5, '#5d7a44');
    P.p(7, 11, '#6f9152'); P.p(15, 9, '#6f9152'); P.p(21, 13, '#6f9152'); P.p(12, 16, '#6f9152'); // warts, each one earned
    // the throat sac, gathering
    if (swell) { P.r(24, 12, 6, 7, '#8fae5c'); P.row(11, 25, 28, '#8fae5c'); }
    else { P.r(25, 13, 4, 5, '#8fae5c'); }
  }, { outline: 'rgba(16,24,10,0.9)' }));
}
function drawSpitter(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  const heave = Math.sin(S.time * 2.8 + sh.phase) * 1.4;
  shadow(ctx, x, y + 8, 19, 5);
  const swell = sh.spitCd !== undefined ? clamp01(1 - sh.spitCd / 0.7) : 0;
  pxBlit(ctx, sprSpitterPx(swell > 0.5 ? 1 : 0), x, y + 9, {
    flip: dir < 0, dy: heave * 0.3,
    alpha: Math.max(0, Math.min(1, sh.fade)), flash: sh.flash > 0,
  });
}

// The Ember Hulk: a mountain that walks. Basalt shoulders, cracks where
// the ember shows through, arms like felled trees — two sprites are
// baked, arms down and arms raised, and the painter picks by the slam
// that is gathering. The warning ring and the name-bar stay vector.
function sprHulkPx(raised) {
  return pxGet(`hulk:${raised ? 1 : 0}`, () => pxMake(56, 44, (P) => {
    // arms like felled trees
    if (raised) {
      P.r(3, 2, 7, 20, '#241d18'); P.r(46, 2, 7, 20, '#241d18');
      P.r(2, 0, 9, 5, '#2e2620'); P.r(45, 0, 9, 5, '#2e2620'); // the fists, high
    } else {
      P.r(2, 18, 7, 20, '#241d18'); P.r(47, 18, 7, 20, '#241d18');
      P.r(1, 36, 9, 6, '#2e2620'); P.r(46, 36, 9, 6, '#2e2620');
    }
    // the mountain of it
    P.r(10, 14, 36, 24, '#2b241f');
    P.row(13, 13, 42, '#2b241f'); P.row(38, 13, 42, '#2b241f');
    P.r(14, 8, 28, 8, '#362c25'); // the shoulders
    P.row(7, 17, 38, '#362c25');
    // the cracks, where the ember shows through
    const crack = raised ? '#ff9a3d' : '#e86a17';
    P.p(20, 18, crack); P.p(21, 22, crack); P.p(20, 26, crack); P.p(21, 30, crack);
    P.p(34, 16, crack); P.p(33, 21, crack); P.p(35, 26, crack);
    P.r(26, 24, 3, 3, crack); P.p(27, 25, '#ffd9b0'); // the heart of it
    // the head: mostly jaw, sunk between the shoulders
    P.r(38, 16, 13, 10, '#241d18');
    P.row(26, 40, 48, '#241d18');
    P.r(44, 19, 2, 2, '#ffb347'); P.p(44, 19, '#ffffff'); // burning eyes
    P.r(41, 20, 2, 2, '#ffb347');
    P.row(24, 41, 48, '#171310'); // the jaw
  }, { outline: 'rgba(8,6,5,0.9)' }));
}
function drawHulk(ctx, S, sh, cam) {
  const x = sh.x - cam.x, y = sh.y - cam.y;
  const dir = sh.dir >= 0 ? 1 : -1;
  const heave = Math.sin(S.time * 1.6 + sh.phase) * 2;
  const tele = sh.telegraph > 0;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.fade));
  if (tele) { // the ground itself is warned, in the bomb-maker's own grammar
    const k = 1 - Math.max(0, sh.telegraph) / 0.7;
    ctx.fillStyle = `rgba(240,110,50,${(0.08 + k * 0.14).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(x, y, 125, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,150,70,${(0.4 + k * 0.55).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(x, y, 125, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,160,0.85)';
    ctx.beginPath(); ctx.arc(x, y, 125 * k, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  shadow(ctx, x, y + 14, 44, 10);
  pxBlit(ctx, sprHulkPx(tele ? 1 : 0), x, y + 15, {
    flip: dir < 0, dy: heave * 0.3,
    alpha: Math.max(0, Math.min(1, sh.fade)), flash: sh.flash > 0,
  });
  { // the Hollow should know how much mountain is left
    const w = 74, bx = x - w / 2, by = y - 72 + heave * 0.3;
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,8,10,0.6)';
    ctx.fillText('EMBER HULK', x + 1, by - 3);
    ctx.fillStyle = '#ffd9b0';
    ctx.fillText('EMBER HULK', x, by - 4);
    rr(ctx, bx, by, w, 6, 3);
    ctx.fillStyle = 'rgba(8,10,14,0.66)'; ctx.fill();
    const frac = Math.max(0, sh.hp / sh.maxHp);
    if (frac > 0) {
      rr(ctx, bx + 1, by + 1, (w - 2) * frac, 4, 2);
      ctx.fillStyle = '#e86a17'; ctx.fill();
    }
    ctx.textAlign = 'left';
  }
}
