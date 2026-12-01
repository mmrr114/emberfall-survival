// All drawing for EMBERFALL. Everything is drawn in code — no images, no fonts
// beyond the system stack. The world is painted in daylight colours, then a
// warm dawn/dusk wash and a darkness pass (with light holes punched for the
// lantern, campfires and shelters) give the day/night cycle its mood.
import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, LIGHT, COSTS, TITLE, SUBTITLE, STORY, OBJECTIVE } from './config.js';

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
  const cam = S.cam;
  const dl = S.daylight;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);

  // ---- ground ----
  ctx.fillStyle = css(mix([26, 40, 28], [96, 140, 74], dl));
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawPond(ctx, S, cam, dl);
  drawScatter(ctx, S, cam);

  // ---- world entities, depth-sorted by base y ----
  const drawables = [];
  const inView = (x, y, m = 110) => x > cam.x - m && x < cam.x + VIEW_W + m && y > cam.y - m && y < cam.y + VIEW_H + m;
  for (const t of S.world.trees) if (inView(t.x, t.y)) drawables.push({ y: t.y, f: () => drawTree(ctx, S, t, cam) });
  for (const r of S.world.rocks) if (inView(r.x, r.y)) drawables.push({ y: r.y, f: () => drawRock(ctx, S, r, cam) });
  for (const b of S.world.bushes) if (inView(b.x, b.y)) drawables.push({ y: b.y, f: () => drawBush(ctx, S, b, cam) });
  for (const st of S.structures) if (inView(st.x, st.y)) drawables.push({ y: st.y + 4, f: () => drawStructure(ctx, S, st, cam) });
  if (S.world.beacon && inView(S.world.beacon.x, S.world.beacon.y)) {
    drawables.push({ y: S.world.beacon.y + 6, f: () => drawBeacon(ctx, S, cam) });
  }
  for (const sh of S.world.shards) if (!sh.taken && inView(sh.x, sh.y)) drawables.push({ y: sh.y, f: () => drawShard(ctx, S, sh, cam) });
  for (const sh of S.shades) if (inView(sh.x, sh.y)) drawables.push({ y: sh.y, f: () => drawShade(ctx, S, sh, cam) });
  if (S.mode !== 'over') drawables.push({ y: S.player.y, f: () => drawPlayer(ctx, S, cam) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.f();

  drawParticles(ctx, S, cam);
  if (S.buildMode) drawGhost(ctx, S, cam);
  drawFloaters(ctx, S, cam);

  // ---- sky mood: warm wash, then darkness with light holes, then glows ----
  if (S.warm > 0.02) {
    ctx.fillStyle = `rgba(255,126,44,${(S.warm * 0.15).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  drawDarkness(ctx, S, cam);
  drawFireflies(ctx, S, cam);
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
  else if (S.mode === 'over') { drawGameOver(ctx, S); }
  else if (S.mode === 'won') { drawVictory(ctx, S); }
  else {
    drawHUD(ctx, S);
    if (S.mode === 'pause') drawPause(ctx, S);
  }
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
}

function drawScatter(ctx, S, cam) {
  ctx.lineWidth = 2;
  for (const g of S.world.grass) {
    const x = g.x - cam.x, y = g.y - cam.y;
    if (x < -20 || x > VIEW_W + 20 || y < -20 || y > VIEW_H + 20) continue;
    ctx.strokeStyle = `rgba(30,66,30,${0.5 * g.tone})`;
    ctx.beginPath();
    ctx.moveTo(x - 4, y); ctx.lineTo(x - 5, y - g.h * 0.8);
    ctx.moveTo(x, y); ctx.lineTo(x + g.lean * 8, y - g.h);
    ctx.moveTo(x + 4, y); ctx.lineTo(x + 5, y - g.h * 0.75);
    ctx.stroke();
  }
  for (const f of S.world.flowers) {
    const x = f.x - cam.x, y = f.y - cam.y;
    if (x < -12 || x > VIEW_W + 12 || y < -12 || y > VIEW_H + 12) continue;
    ctx.fillStyle = f.c;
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
  ctx.fillStyle = '#6b4a2f';
  ctx.fillRect(x - 3.5, y - 16, 7, 16);
  const g1 = `rgb(${38 * t.shade | 0},${96 * t.shade | 0},${46 * t.shade | 0})`;
  const g2 = `rgb(${30 * t.shade | 0},${78 * t.shade | 0},${38 * t.shade | 0})`;
  const tiers = [[40, 30], [31, 26], [21, 22]];
  let base = y - 12;
  ctx.fillStyle = g1;
  for (let i = 0; i < 3; i++) {
    const [w, h] = tiers[i];
    const hh = h * (t.h / 56);
    ctx.beginPath();
    ctx.moveTo(x - w / 2 + sway * (i + 1) * 0.4, base);
    ctx.lineTo(x + w / 2 + sway * (i + 1) * 0.4, base);
    ctx.lineTo(x + sway * (i + 1) * 0.55, base - hh);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = g2;
    base -= hh * 0.62;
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
  ctx.fillStyle = '#8d9299';
  ctx.beginPath();
  const pts = [[-16, 4], [-11, -9], [-2, -15], [9, -12], [16, 1], [10, 6], [-6, 7]];
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a7adb5';
  ctx.beginPath();
  ctx.moveTo(-11, -9); ctx.lineTo(-2, -15); ctx.lineTo(9, -12); ctx.lineTo(2, -4); ctx.lineTo(-6, -3);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  if (r.hp < r.maxHp) {
    ctx.strokeStyle = 'rgba(30,30,34,0.6)'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(x - 6, y - 8); ctx.lineTo(x, y - 2); ctx.lineTo(x - 3, y + 4); ctx.stroke();
  }
}

function drawBush(ctx, S, b, cam) {
  const x = b.x - cam.x, y = b.y - cam.y;
  shadow(ctx, x, y + 3, 16 * b.s, 5);
  ctx.fillStyle = '#2f6e35';
  for (const [ox, oy, r] of [[-9, -3, 10], [9, -3, 10], [0, -9, 12], [-4, 1, 9], [5, 1, 9]]) {
    ctx.beginPath(); ctx.arc(x + ox * b.s, y + oy * b.s, r * b.s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#3c8542';
  ctx.beginPath(); ctx.arc(x - 3 * b.s, y - 8 * b.s, 8 * b.s, 0, Math.PI * 2); ctx.fill();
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
}

function drawPlayer(ctx, S, cam) {
  const p = S.player;
  const x = p.x - cam.x, y = p.y - cam.y;
  const blink = p.invuln > 0 && Math.floor(S.time * 14) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.45;
  shadow(ctx, x, y + 10, 13, 5);
  const step = p.moving ? Math.sin(p.walk * 2.4) * 4 : 0;
  ctx.fillStyle = '#26343a';
  ctx.fillRect(x - 6, y + 2 + Math.max(0, step), 5, 9);
  ctx.fillRect(x + 2, y + 2 + Math.max(0, -step), 5, 9);
  // cloak
  ctx.fillStyle = '#2f5f5a';
  ctx.beginPath();
  ctx.moveTo(x - 10, y + 6); ctx.quadraticCurveTo(x - 11, y - 12, x - 5, y - 15);
  ctx.lineTo(x + 5, y - 15); ctx.quadraticCurveTo(x + 11, y - 12, x + 10, y + 6);
  ctx.quadraticCurveTo(x, y + 10, x - 10, y + 6); ctx.fill();
  ctx.fillStyle = '#c8402f'; // scarf
  ctx.fillRect(x - 6, y - 13, 12, 4);
  // hood + face
  ctx.fillStyle = '#274e4a';
  ctx.beginPath(); ctx.arc(x, y - 18, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8c39a';
  ctx.beginPath(); ctx.arc(x, y - 17, 5.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#22242a';
  const look = p.dir * 1.6;
  ctx.fillRect(x - 3 + look, y - 18, 1.8, 2.4);
  ctx.fillRect(x + 1.4 + look, y - 18, 1.8, 2.4);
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
  ctx.restore();
}

function drawShade(ctx, S, sh, cam) {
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
  ctx.fillStyle = bodyCol; // body
  ctx.beginPath(); ctx.ellipse(x, y - 5, 21, 10.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + dir * 19, y - 11, 8, 0, Math.PI * 2); ctx.fill(); // head
  ctx.beginPath(); // ears
  ctx.moveTo(x + dir * 14, y - 16); ctx.lineTo(x + dir * 16, y - 23); ctx.lineTo(x + dir * 19, y - 17);
  ctx.moveTo(x + dir * 21, y - 17); ctx.lineTo(x + dir * 24, y - 23); ctx.lineTo(x + dir * 25, y - 15);
  ctx.fill();
  ctx.fillStyle = stalker ? '#8fe8ff' : '#ffb347'; // burning eyes — ice-blue on a stalker
  ctx.shadowColor = stalker ? '#4fd2ff' : '#ff9a2e'; ctx.shadowBlur = 7;
  ctx.beginPath(); ctx.arc(x + dir * 21.5, y - 12, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + dir * 16.5, y - 12, 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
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
  if (S.ambient) {
    for (const a of S.ambient) {
      if (a.kind !== 'ember') continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, a.life / a.maxLife)) * 0.9;
      ctx.fillStyle = '#ffb35c';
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
  const ghostR = g.kind === 'campfire' ? LIGHT.campfire : g.kind === 'torch' ? LIGHT.torch : LIGHT.shelter;
  ctx.beginPath(); ctx.arc(x, y, ghostR, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  drawStructure(ctx, S, { kind: g.kind, x: g.x, y: g.y }, cam);
  ctx.restore();
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const cost = COSTS[g.kind];
  const costText = cost.stone > 0 ? `${cost.wood} wood, ${cost.stone} stone` : `${cost.wood} wood`;
  const label = g.affordable
    ? (g.valid ? `Place ${g.kind} — ${costText}` : 'Too close to something, or in the pond')
    : `Need ${costText}`;
  ctx.fillStyle = ok ? '#dff5d8' : '#f3c1c1';
  ctx.fillText(label, x, y - (g.kind === 'campfire' ? 30 : g.kind === 'torch' ? 40 : 52));
  ctx.textAlign = 'left';
}

function lightList(S) {
  const out = [{ x: S.player.x, y: S.player.y - 4, r: LIGHT.lantern, s: 0.96, warm: [255, 205, 115] }];
  for (const st of S.structures) {
    if (st.kind === 'campfire') {
      const fl = 1 + Math.sin(S.time * 11 + st.x) * 0.05;
      out.push({ x: st.x, y: st.y - 6, r: LIGHT.campfire * fl, s: 1, warm: [255, 160, 60] });
    } else if (st.kind === 'torch') {
      out.push({ x: st.x, y: st.y - 16, r: LIGHT.torch, s: 0.92, warm: [255, 190, 90] });
    } else {
      out.push({ x: st.x, y: st.y - 6, r: LIGHT.shelter, s: 0.78, warm: [255, 214, 130] });
    }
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
  l.fillStyle = `rgba(6,8,26,${(d * 0.94).toFixed(3)})`;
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
  const MW = 150, MH = 100, MX = 14, MY = 80;
  const sx = MW / WORLD_W, sy = MH / WORLD_H;
  rr(ctx, MX, MY, MW, MH, 8);
  ctx.fillStyle = 'rgba(8,12,9,0.58)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.20)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.save();
  rr(ctx, MX, MY, MW, MH, 8); ctx.clip();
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
  if (p.hunger <= 0) return 'Starving — eat berries (F), or cook at a campfire';
  if (p.hunger < 25 && (S.inv.roast > 0 || S.inv.berries > 0)) return 'Eat something soon (F)';
  if (S.shards >= 3) return 'Return to the beacon — relight the Hollow!';
  const tod = S.tod;
  if (tod > 0.53 && tod < 0.985) {
    return S.inShelter ? 'Safe in the shelter’s light — rest and heal' : 'The Shades fear light — stay in the glow';
  }
  if (tod >= 0.44 && tod <= 0.53) return 'Night is coming — stay near light';
  if (!S.buildMode
    && S.inv.wood >= COSTS.campfire.wood && S.inv.stone >= COSTS.campfire.stone
    && !S.structures.some((st) => st.kind === 'campfire')) {
    return 'Press B to build a campfire';
  }
  if (tod < 0.44) {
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
  const x = VIEW_W - 14 - w;
  rr(ctx, x, 78, w, 19, 9);
  ctx.fillStyle = 'rgba(6,8,12,0.42)'; ctx.fill();
  ctx.fillStyle = 'rgba(245,240,220,0.78)';
  ctx.fillText(hint, x + 9, 91.5);
}

function drawHUD(ctx, S) {
  const p = S.player;
  // vitals
  rr(ctx, 14, 12, 232, 58, 9);
  ctx.fillStyle = 'rgba(6,8,12,0.45)'; ctx.fill();
  bar(ctx, 22, 20, 216, 15, p.hp / 100, p.hp < 25 && Math.floor(S.time * 3) % 2 ? '#ff5a4e' : '#d64545', `HEALTH ${Math.ceil(p.hp)}`);
  bar(ctx, 22, 42, 216, 15, p.hunger / 100, p.hunger <= 0 && Math.floor(S.time * 3) % 2 ? '#ffd23d' : '#e8a33d', `HUNGER ${Math.ceil(p.hunger)}`);

  // day / clock
  rr(ctx, VIEW_W - 196, 12, 182, 58, 9);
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
  // sun/moon disc
  const cx = VIEW_W - 34, cy = 41, a = S.tod * Math.PI * 2 - Math.PI / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.stroke();
  const isDay = S.tod < 0.5;
  ctx.fillStyle = isDay ? '#f7b731' : '#cfd8ea';
  ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 13, cy + Math.sin(a) * 13, isDay ? 4.6 : 3.8, 0, Math.PI * 2); ctx.fill();

  // minimap & the keeper's hint — in play only, never over the title
  if (S.mode === 'play' || S.mode === 'pause') {
    drawMinimap(ctx, S);
    drawHint(ctx, S);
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
  ];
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
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.textAlign = 'center';
    ctx.fillText(String(count), x, iy + 37);
    ctx.font = '8.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.fillText(name.toUpperCase(), x, iy + 48);
    ctx.textAlign = 'left';
  });

  // hints
  ctx.font = '11.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.55)';
  ctx.fillText('WASD move · Shift sprint · E gather · F eat / cook · B build · P pause · M sound', 14, VIEW_H - 12);

  // context prompt
  if (S.mode === 'play' && !S.buildMode) {
    let prompt = null;
    if (S.nearFire && S.inv.berries > 0) prompt = '[F] Cook a berry at the fire';
    else if (S.target) prompt = `[E] ${S.target.kind === 'tree' ? 'Chop pine' : S.target.kind === 'rock' ? 'Mine rock' : 'Pick berries'}`;
    else if (S.inv.roast > 0 || S.inv.berries > 0) prompt = '[F] Eat';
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

  // build menu
  if (S.buildMode) {
    const lines = [
      'BUILD — click to place, right where the ghost stands',
      `1  Campfire   5 wood · 3 stone   ${S.buildMode === 'campfire' ? '◀' : ''}`,
      `2  Lean-to shelter   12 wood · 6 stone   ${S.buildMode === 'shelter' ? '◀' : ''}`,
      `3  Torch   4 wood   ${S.buildMode === 'torch' ? '◀' : ''}`,
      'B or Esc — put the tools away',
    ];
    rr(ctx, VIEW_W / 2 - 218, 84, 436, 114, 10);
    ctx.fillStyle = 'rgba(6,8,12,0.72)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,233,168,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 13.5px system-ui, sans-serif';
    ctx.fillText(lines[0], VIEW_W / 2 - 200, 106);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#f5f0dc';
    ctx.fillText(lines[1], VIEW_W / 2 - 200, 128);
    ctx.fillText(lines[2], VIEW_W / 2 - 200, 148);
    ctx.fillText(lines[3], VIEW_W / 2 - 200, 168);
    ctx.fillStyle = 'rgba(245,240,220,0.6)';
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillText(lines[4], VIEW_W / 2 - 200, 188);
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

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f7e8bd';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText(TITLE, VIEW_W / 2, 196);
  ctx.fillStyle = '#d8b25c';
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillText(SUBTITLE, VIEW_W / 2, 228);
  ctx.fillStyle = 'rgba(245,240,220,0.88)';
  ctx.font = '14.5px system-ui, sans-serif';
  wrapText(ctx, STORY, VIEW_W / 2, 262, 520, 21);

  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 14.5px system-ui, sans-serif';
  ctx.fillText(OBJECTIVE, VIEW_W / 2, 330);

  ctx.font = '13.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,240,220,0.8)';
  const controls = [
    'WASD / arrows — walk      Shift — sprint',
    'E — gather (or click a resource)      F — eat, or cook at a campfire',
    'B — build: 1 campfire, 2 shelter, 3 torch, click to place',
    'P / Esc — pause      M — sound on/off      R — restart after the end',
  ];
  controls.forEach((c, i) => ctx.fillText(c, VIEW_W / 2, 362 + i * 21));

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
