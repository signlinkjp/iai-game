// ============================================================================
// 浪人 (RONIN) — the plain samurai.
//
// The Grab3D samurai has no skull under its kabuto: the crown *is* the helmet
// shell, so taking the helmet off leaves an open, jagged rim just above the
// brows. This module
//   1. cuts the kabuto away on a smooth rim that hides under the forehead band,
//   2. rebuilds the cranium as a sculpted hair mass that starts behind the band
//      and closes the head (no skin or helmet shell can show through),
//   3. lays tapered strand cards over it so the silhouette breaks up like hair,
//   4. gathers it into a topknot on the crown with a paper cord,
//   5. wraps a cloth hachimaki that hugs the forehead and rides over the hair
//      towards the back, with a knot and two tails.
//
// Everything is generated at runtime (geometry + canvas textures), so the
// download does not change and the module is shared by every ronin instance.
// ============================================================================
import * as THREE from '../vendor/three.module.js';
import { PALETTE } from './fighter-config.js';

const D2R = Math.PI / 180;

// cranium fitted to the skin that survives the helmet cut: the brow sits at
// z = 0.150, the temples at x = ±0.072, the occiput at z = -0.090
export const SKULL = {
  c: new THREE.Vector3(0, 1.520, 0.043),
  r: new THREE.Vector3(0.0760, 0.100, 0.103),
};

const TIE_AZ = 180, TIE_EL = 54;   // where the hair is gathered

export function dirAz(azDeg, elDeg) {
  const az = azDeg * D2R, el = elDeg * D2R;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
}
export function surfPoint(d, lift = 0, out = new THREE.Vector3()) {
  const k = 1 + lift;
  return out.set(SKULL.c.x + SKULL.r.x * d.x * k, SKULL.c.y + SKULL.r.y * d.y * k, SKULL.c.z + SKULL.r.z * d.z * k);
}
export function surfNormal(d, out = new THREE.Vector3()) {
  return out.set(d.x / SKULL.r.x, d.y / SKULL.r.y, d.z / SKULL.r.z).normalize();
}

/**
 * The hair edge, as elevation (deg) per azimuth (deg, 0 = front).
 * Front: the band's top edge. Sides/back: down past the ears to the nape.
 */
export function hairEdge(azDeg) {
  const a = ((azDeg % 360) + 360) % 360;
  const c = Math.cos(a * D2R);
  const off = ((a + 180) % 360) - 180;           // -180..180
  const q = Math.abs(off) / 180;                  // 0 front .. 1 back
  const drop = Math.pow(Math.sin(q * Math.PI / 2), 2.1);   // stays high at the temples
  const wiggle = 1.4 * Math.sin(a * D2R * 5.0) + 0.7 * Math.sin(a * D2R * 9.0 + 1.1);
  return 13.0 - 70.0 * drop + wiggle * (0.3 + 0.7 * drop);
}

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---------------------------------------------------------------------------
// Textures, generated at runtime so the bundle stays asset-free
// ---------------------------------------------------------------------------
let TEX = null;

/** opaque strand field for the hair mass: lines running along v (the flow) */
function strandFieldTexture() {
  const W = 512, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#6a625b'; g.fillRect(0, 0, W, H);
  const R = rng(5150);
  // fine, nearly straight strands running the full height (the combing direction)
  for (let i = 0; i < 2600; i++) {
    const x0 = R() * W;
    const w = 0.5 + R() * 1.1;
    const v = R() < 0.55 ? 28 + Math.floor(R() * 55) : 150 + Math.floor(R() * 85);
    const a = 0.22 + R() * 0.38;
    const bump = (R() - 0.5) * 5;
    g.strokeStyle = `rgba(${v},${v - 3},${v - 6},${a})`;
    g.lineWidth = w;
    g.beginPath(); g.moveTo(x0, 0); g.bezierCurveTo(x0 + bump, H * 0.33, x0 - bump, H * 0.66, x0 + bump * 0.5, H); g.stroke();
    g.beginPath(); g.moveTo(x0, -H); g.bezierCurveTo(x0 + bump, -H * 0.66, x0 - bump, -H * 0.33, x0 + bump * 0.5, 0); g.stroke();
  }
  for (let i = 0; i < 380; i++) {
    const x0 = R() * W;
    g.strokeStyle = `rgba(255,255,255,${0.05 + R() * 0.10})`;
    g.lineWidth = 0.5 + R() * 0.8;
    g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + (R() - 0.5) * 6, H); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { canvas: c, map: t };
}

/** alpha strand card for the loose hair */
function strandCardTexture() {
  const W = 512, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  const R = rng(4412);
  for (let i = 0; i < 86; i++) {
    const x0 = R() * W;
    const len = H * (0.62 + R() * 0.38);
    const bend = (R() - 0.5) * 34;
    const v = 105 + Math.floor(R() * 150);
    g.strokeStyle = `rgba(${v},${v - 3},${v - 6},${0.45 + R() * 0.5})`;
    g.lineWidth = 2.0 + R() * 4.0;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, H);
    g.bezierCurveTo(x0 + bend * 0.3, H - len * 0.35, x0 + bend, H - len * 0.72, x0 + bend * 0.7, H - len);
    g.stroke();
  }
  // tip fade (canvas top == card tip)
  const img = g.getImageData(0, 0, W, H), px = img.data;
  for (let y = 0; y < H; y++) {
    const t = y / H;
    const fade = t < 0.45 ? Math.pow(t / 0.45, 1.5) : 1;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      px[o + 3] = Math.round(px[o + 3] * fade);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { map: t, alpha: px, W, H };
}

function normalFromCanvas(canvas, strength) {
  const W = canvas.width, H = canvas.height;
  const src = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    lum[i] = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.6 + src[i * 4 + 2] * 0.1) / 255 * (src[i * 4 + 3] / 255);
  }
  const at = (x, y) => lum[((y + H) % H) * W + ((x + W) % W)];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const o = (y * W + x) * 4;
      img.data[o] = Math.round(128 + dx * 127);
      img.data[o + 1] = Math.round(128 - dy * 127);
      img.data[o + 2] = 255;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function normalFromAlpha(card) {
  const { alpha, W, H } = card;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) lum[i] = (alpha[i * 4] * 0.3 + alpha[i * 4 + 1] * 0.6 + alpha[i * 4 + 2] * 0.1) / 255 * (alpha[i * 4 + 3] / 255);
  const at = (x, y) => lum[((y + H) % H) * W + ((x + W) % W)];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 3.0;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 3.0;
      const o = (y * W + x) * 4;
      img.data[o] = Math.round(128 + dx * 127);
      img.data[o + 1] = Math.round(128 - dy * 127);
      img.data[o + 2] = 255;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function clothTexture() {
  const S = 512;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, S, S);
  const R = rng(20345);
  // a twill weave: diagonal threads, light where they ride over, dark in the gaps
  const step = 11;                       // thread spacing in px
  g.lineWidth = step * 0.72;
  for (let i = -S; i < S * 2; i += step) {
    g.strokeStyle = `rgba(255,255,255,${0.16 + R() * 0.08})`;
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke();
    g.strokeStyle = `rgba(40,38,34,${0.14 + R() * 0.08})`;
    g.beginPath(); g.moveTo(i + step * 0.42, 0); g.lineTo(i + step * 0.42 + S, S); g.stroke();
  }
  for (let i = -S; i < S * 2; i += step) {
    g.strokeStyle = `rgba(255,255,255,${0.10 + R() * 0.06})`;
    g.beginPath(); g.moveTo(i, S); g.lineTo(i + S, 0); g.stroke();
    g.strokeStyle = `rgba(30,28,26,${0.10 + R() * 0.06})`;
    g.beginPath(); g.moveTo(i + step * 0.45, S); g.lineTo(i + step * 0.45 + S, 0); g.stroke();
  }
  // slubs and wear
  for (let i = 0; i < 900; i++) {
    const v = R() < 0.5 ? 255 : 25;
    g.fillStyle = `rgba(${v},${v},${v},${0.03 + R() * 0.06})`;
    g.fillRect(R() * S, R() * S, 1 + R() * step, 1 + R() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { canvas: c, map: t };
}

export function textures() {
  if (TEX) return TEX;
  const card = strandCardTexture();
  const field = strandFieldTexture();
  const clothResult = clothTexture();
  TEX = {
    field: field.map,
    fieldNormal: normalFromCanvas(field.canvas, 1.8),
    card: card.map,
    cardNormal: normalFromAlpha(card),
    cloth: clothResult.map,
    clothNormal: normalFromCanvas(clothResult.canvas, 1.8),
  };
  return TEX;
}

// ---------------------------------------------------------------------------
// The hair mass
// ---------------------------------------------------------------------------
/** angle (rad) between a direction and the topknot, for the gathered swell */
function tieAngle(azDeg, elDeg) {
  const d = dirAz(azDeg, elDeg);
  const tie = dirAz(TIE_AZ, TIE_EL);
  return Math.acos(Math.max(-1, Math.min(1, d.dot(tie))));
}

function thickness(azDeg, t) {
  // t: 0 at the hair edge, 1 at the crown
  const base = 0.0026 + 0.0095 * Math.pow(t, 1.2);
  // clumps: grooves running with the flow
  const phase = azDeg * D2R * 17 + 0.9 * Math.sin(azDeg * D2R * 4.3) + 1.4 * t;
  const ridge = Math.pow(0.5 + 0.5 * Math.sin(phase), 0.45);      // broad ridges, tight grooves
  const clump = 0.0036 * (ridge - 0.6) + 0.0013 * Math.sin(phase * 2.3 + 0.6);
  // broad lumps so the mass is not a surface of revolution
  const lump = 0.0030 * Math.sin(azDeg * D2R * 2.0 + 0.8) * (0.3 + 0.7 * t)
    + 0.0018 * Math.sin(azDeg * D2R * 5.0 + 2.1) * (0.2 + 0.8 * t);
  // a little extra volume over the front-top, where combed-back hair piles up
  const front = Math.max(0, Math.cos(azDeg * D2R)) * 0.004 * Math.pow(t, 1.6);
  // the hair swells where it is gathered into the topknot
  const el = 90 - (90 - hairEdge(azDeg)) * t;
  const gather = 0.013 * Math.exp(-Math.pow(tieAngle(azDeg, el) / 0.42, 2));
  return base + clump + lump + front + gather;
}

function makeCap() {
  const rings = 46, segs = 144;
  const pos = [], nor = [], uv = [], col = [], idx = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    for (let i = 0; i <= segs; i++) {
      const azDeg = -180 + (i / segs) * 360;
      const edge = hairEdge(azDeg);
      const el = 90 - (90 - edge) * Math.pow(t, 1.0);
      const d = dirAz(azDeg, el);
      const p = surfPoint(d, thickness(azDeg, t));
      // combed back: shift the mass a touch toward the back at the crown,
      // flatten the very top so the head is not a ball
      const top = Math.max(0, d.y);
      p.z -= 0.010 * Math.pow(top, 2.4);
      p.y -= 0.010 * Math.pow(top, 6);
      // fuller occiput, slightly narrower temples
      const back = Math.max(0, -d.z);
      p.z -= 0.004 * back * (1 - t * 0.3);
      p.x *= 1 - 0.03 * Math.max(0, Math.sign(d.x)) * 0;
      pos.push(p.x, p.y, p.z);
      const n = surfNormal(d);
      nor.push(n.x, n.y, n.z);
      uv.push((i / segs) * 13, t * 2.0);
      const a = 0.55 + 0.45 * Math.pow(clamp01(t * 4), 0.7);
      const tone = 0.72 + 0.32 * Math.pow(clamp01(t * 1.6), 0.6);
      col.push(tone, tone, tone, a);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i, b = a + 1, c = a + segs + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// Strand cards
// ---------------------------------------------------------------------------
function makeFlowCards({ count, seed, elMin, elMax, width, lift0, lift1, flow, spread }) {
  const R = rng(seed);
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const tie = dirAz(TIE_AZ, TIE_EL);
  const d0 = new THREE.Vector3(), dT = new THREE.Vector3(), axis = new THREE.Vector3();
  const p = new THREE.Vector3(), n = new THREE.Vector3(), side = new THREE.Vector3(), tan = new THREE.Vector3();
  const pL = new THREE.Vector3(), pR = new THREE.Vector3();

  for (let c = 0; c < count; c++) {
    const az = -180 + R() * 360;
    const edge = hairEdge(az);
    const top = 88;
    const t = Math.pow(R(), 0.9);
    const el = edge + (top - edge) * (elMin + (elMax - elMin) * t) + (R() - 0.5) * 4;
    d0.copy(dirAz(az, Math.max(edge + 0.5, el)));
    dT.copy(tie);
    const tiltAxis = d0.clone().cross(dT);
    if (tiltAxis.lengthSq() < 1e-9) continue;
    tiltAxis.normalize();
    dT.applyAxisAngle(tiltAxis, (R() - 0.5) * spread * 26 * D2R).normalize();

    const angle = Math.acos(Math.max(-1, Math.min(1, d0.dot(dT))));
    axis.copy(d0).cross(dT).normalize();
    if (!Number.isFinite(axis.x)) continue;

    const segs = 8;
    const total = angle * flow * (0.88 + R() * 0.16);
    const base = pos.length / 3;
    const shade = 0.72 + R() * 0.5;
    const w0 = width * (0.7 + R() * 0.6);
    const l0 = lift0 * (0.7 + R() * 0.6);
    const l1 = lift1 * (0.8 + R() * 0.4);

    for (let i = 0; i <= segs; i++) {
      const s = i / segs;
      const q = d0.clone().applyAxisAngle(axis, total * s);
      const lift = l0 + (l1 - l0) * Math.pow(s, 1.3) + 0.0015 * Math.sin(s * 9 + c);
      surfPoint(q, lift, p);
      surfNormal(q, n);
      tan.copy(tie).sub(q).normalize();
      side.copy(n).cross(tan).normalize();
      const w = w0 * (1 - 0.6 * Math.pow(s, 1.4));
      pL.copy(p).addScaledVector(side, w * 0.5);
      pR.copy(p).addScaledVector(side, -w * 0.5);
      pos.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      nor.push(n.x, n.y, n.z, n.x, n.y, n.z);
      const uo = R() * 0.62;
      uv.push(uo, s, uo + 0.36, s);
      col.push(shade, shade * 0.97, shade * 0.93, 1, shade, shade * 0.97, shade * 0.93, 1);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2, b = a + 1, c2 = a + 2, d2 = a + 3;
      idx.push(a, c2, b, b, c2, d2);
    }
  }
  return buffered(pos, nor, uv, col, idx);
}

/** hair that leaves the mass: at the hairline, the nape and in front of the ears */
function makeFringeCards({ count, seed, azMin, azMax, lenDegMin, lenDegMax, width, lift0, flare }) {
  const R = rng(seed);
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3(), side = new THREE.Vector3(), tan = new THREE.Vector3();
  const pL = new THREE.Vector3(), pR = new THREE.Vector3();
  for (let c = 0; c < count; c++) {
    const az = azMin + (azMax - azMin) * R();
    const edge = hairEdge(az);
    const el0 = edge + 1.5 + R() * 3.5;
    const lenDeg = lenDegMin + (lenDegMax - lenDegMin) * R();
    const segs = 6;
    const base = pos.length / 3;
    const shade = 0.66 + R() * 0.45;
    const w0 = width * (0.65 + R() * 0.7);
    const drift = (R() - 0.5) * 16;
    for (let i = 0; i <= segs; i++) {
      const s = i / segs;
      const el = el0 - lenDeg * s;
      const d = dirAz(az + drift * s * s, el);
      const lift = lift0 * (1 - 0.5 * s) + flare * Math.sin(Math.PI * Math.min(1, s * 1.15));
      surfPoint(d, lift, p);
      surfNormal(d, n);
      tan.copy(dirAz(az + drift, el - 1)).sub(dirAz(az + drift, el)).normalize();
      side.copy(n).cross(tan).normalize();
      const w = w0 * (1 - 0.65 * Math.pow(s, 1.3));
      pL.copy(p).addScaledVector(side, w * 0.5);
      pR.copy(p).addScaledVector(side, -w * 0.5);
      pos.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      nor.push(n.x, n.y, n.z, n.x, n.y, n.z);
      const uo = R() * 0.6;
      uv.push(uo, s, uo + 0.38, s);
      col.push(shade, shade * 0.97, shade * 0.93, 1, shade, shade * 0.97, shade * 0.93, 1);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2, b = a + 1, c2 = a + 2, d2 = a + 3;
      idx.push(a, c2, b, b, c2, d2);
    }
  }
  return buffered(pos, nor, uv, col, idx);
}

function buffered(pos, nor, uv, col, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------------------
// Topknot
// ---------------------------------------------------------------------------
function tiePoint() {
  const p = surfPoint(dirAz(TIE_AZ, TIE_EL), thickness(TIE_AZ, 1));
  p.y += 0.012;
  return p;
}

function tube(curve, rFn, { radial = 14, segs = 16, uRepeat = 2.5 } = {}) {
  const pos = [], nor = [], uv = [], idx = [];
  const p = new THREE.Vector3(), tan = new THREE.Vector3(), side = new THREE.Vector3(), up2 = new THREE.Vector3();
  const ref = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPoint(t, p);
    curve.getTangent(t, tan).normalize();
    side.copy(tan).cross(ref);
    if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
    side.normalize();
    up2.copy(side).cross(tan).normalize();
    const r = rFn(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ox = Math.cos(a) * r, oy = Math.sin(a) * r;
      const nx = side.x * ox + up2.x * oy, ny = side.y * ox + up2.y * oy, nz = side.z * ox + up2.z * oy;
      pos.push(p.x + nx, p.y + ny, p.z + nz);
      const nn = new THREE.Vector3(nx, ny, nz).normalize();
      nor.push(nn.x, nn.y, nn.z);
      uv.push((j / radial) * uRepeat, t);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + 1, c = a + radial + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return buffered(pos, nor, uv, new Array(pos.length / 3 * 4).fill(1), idx);
}

function makeTopknot() {
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const T = tiePoint();
  const R = rng(51773);

  // the bundle: gathered hair rising from the crown, leaning back
  const P0 = T.clone().add(new THREE.Vector3(0, -0.012, 0.004));
  const P1 = T.clone().add(new THREE.Vector3(0.001, 0.004, -0.004));
  const P2 = T.clone().add(new THREE.Vector3(0.001, 0.014, -0.018));
  const P3 = T.clone().add(new THREE.Vector3(0.000, 0.018, -0.034));
  const curve = new THREE.CatmullRomCurve3([P0, P1, P2, P3]);
  const tubeGeo = tube(curve, (t) => 0.0145 * (1 - 0.30 * t) * (1 + 0.08 * Math.sin(t * 5)), { radial: 16, segs: 18, uRepeat: 2.2 });
  mergeInto(tubeGeo, pos, nor, uv, col, idx);

  // a few loose strands leaving the end of the knot
  const end = P3.clone();
  const tanEnd = new THREE.Vector3(0, 0.55, -0.83).normalize();
  for (let i = 0; i < 3; i++) {
    const base = pos.length / 3;
    const w = 0.006 + R() * 0.005;
    const len = 0.008 + R() * 0.008;
    const dir = tanEnd.clone()
      .add(new THREE.Vector3((R() - 0.5) * 0.45, (R() - 0.5) * 0.3, (R() - 0.5) * 0.3)).normalize();
    const side = dir.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    const segs = 4;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const p = end.clone().addScaledVector(dir, len * t);
      p.y -= 0.006 * t * t;
      const ww = w * (1 - 0.7 * t);
      pos.push(p.x - side.x * ww, p.y - side.y * ww, p.z - side.z * ww, p.x + side.x * ww, p.y + side.y * ww, p.z + side.z * ww);
      nor.push(0, 1, 0, 0, 1, 0);
      uv.push(R() * 0.5, t, R() * 0.5 + 0.4, t);
      const sh = 0.8 + R() * 0.3;
      col.push(sh, sh * 0.97, sh * 0.93, 1, sh, sh * 0.97, sh * 0.93, 1);
    }
    for (let k = 0; k < segs; k++) {
      const a = base + k * 2, b = a + 1, c2 = a + 2, d2 = a + 3;
      idx.push(a, c2, b, b, c2, d2);
    }
  }
  return buffered(pos, nor, uv, col, idx);
}

function mergeInto(geo, pos, nor, uv, col, idx) {
  const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv, ix = geo.index.array;
  const off = pos.length / 3;
  for (let i = 0; i < p.count; i++) {
    pos.push(p.getX(i), p.getY(i), p.getZ(i));
    nor.push(n.getX(i), n.getY(i), n.getZ(i));
    uv.push(u.getX(i), u.getY(i));
    const sh = 0.85 + 0.3 * ((i * 37) % 11) / 11;
    col.push(sh, sh * 0.97, sh * 0.93, 1);
  }
  for (let i = 0; i < ix.length; i++) idx.push(ix[i] + off);
}

/** the cream paper cord wound round the base of the topknot */
function makeCord() {
  const T = tiePoint();
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xcfc3a8, roughness: 0.95, metalness: 0 });
  for (let k = 0; k < 1; k++) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.0115, 0.0022, 8, 22), mat);
    m.rotation.set(Math.PI / 2 - 0.22, 0, 0);
    m.position.copy(T).add(new THREE.Vector3(0, 0.006, 0.000));
    g.add(m);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Hachimaki
// ---------------------------------------------------------------------------
const BAND = {
  front: { top: 1.546, bot: 1.527, lift: 0.020 },
  side: { top: 1.541, bot: 1.522, lift: 0.024 },
  back: { top: 1.535, bot: 1.516, lift: 0.030 },
  knotAz: 152,
};

function bandShape(azDeg) {
  const c = Math.cos(azDeg * D2R);
  const front = Math.max(0, c), back = Math.max(0, -c);
  const mix = (a, b, w) => a + (b - a) * w;
  const top = mix(BAND.side.top, BAND.front.top, Math.pow(front, 1.3)) + mix(0, BAND.back.top - BAND.side.top, back);
  const bot = mix(BAND.side.bot, BAND.front.bot, Math.pow(front, 1.3)) + mix(0, BAND.back.bot - BAND.side.bot, back);
  const lift = mix(BAND.side.lift, BAND.front.lift, Math.pow(front, 2)) + mix(0, BAND.back.lift - BAND.side.lift, back);
  return { top, bot, lift };
}

function bandPoint(azDeg, y, extra, out) {
  const q = clamp01((y - SKULL.c.y) / SKULL.r.y);
  const sinPhi = Math.sqrt(Math.max(0.05, 1 - q * q));
  const a = SKULL.r.x * sinPhi, b = SKULL.r.z * sinPhi;
  const az = azDeg * D2R;
  const k = 1 + extra;
  return out.set(a * k * Math.sin(az), y, SKULL.c.z + b * k * Math.cos(az));
}

function makeBand() {
  const segs = 120, rows = 10;
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const P = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const az = -180 + (i / segs) * 360;
    const { top, bot, lift } = bandShape(az);
    // cloth gathers a little where it is tied and sags at the front
    const sag = -0.0022 * Math.pow(Math.max(0, Math.cos(az * D2R)), 2);
    const gather = 0.0035 * Math.exp(-Math.pow(((az - BAND.knotAz + 540) % 360 - 180) / 26, 2));
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const y = top + (bot - top) * v + sag;
      const wrinkle = 0.0011 * Math.sin(az * D2R * 11 + v * 1.7) + 0.0007 * Math.sin(az * D2R * 23 + 2.2);
      const fold = 0.0055 * Math.sin(az * D2R * 3.0 + 0.6) + 0.0022 * Math.sin(az * D2R * 7.0 + 1.9);
      const bulge = 0.0050 * Math.sin(v * Math.PI) + gather * Math.sin(v * Math.PI) + fold * Math.sin(v * Math.PI);
      bandPoint(az, y, lift + bulge + wrinkle, P);
      pos.push(P.x, P.y, P.z);
      nor.push(Math.sin(az * D2R), 0, Math.cos(az * D2R));
      uv.push((i / segs) * 14, v * 1.2);
      // cloth shading: the band lifts off the brow at the bottom and catches
      // the light across the middle
      const shade = 0.74 + 0.34 * Math.sin(Math.min(1, Math.max(0, v)) * Math.PI * 0.92);
      col.push(shade, shade, shade);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j, b = a + 1, c = a + rows + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** the knot and its two tails, tied at the back-left of the head */
function makeBandKnot() {
  const g = new THREE.Group();
  const az = BAND.knotAz;
  const { top, bot, lift } = bandShape(az);
  const y = (top + bot) / 2;
  const P = bandPoint(az, y, lift + 0.010, new THREE.Vector3());
  const R = rng(31771);
  // two crossing loops of cloth
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0042, 8, 18, Math.PI * 1.35),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
    loop.scale.set(1, 0.55, 1);
    loop.rotation.set(0.35 * s, 0.9, 0.5 * s);
    loop.position.copy(P).add(new THREE.Vector3(0.004 * s, 0.004 * s, 0));
    g.add(loop);
  }
  // cloth centre wrap
  const centre = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
  centre.scale.set(1.2, 1.0, 0.9);
  centre.position.copy(P);
  g.add(centre);
  // two tails with a lazy wave and a tapered tip
  for (const s of [-1, 1]) {
    const pos = [], idx = [], nor = [], uv = [];
    const segs = 8, N = 3;
    const len = 0.062 + 0.012 * R();
    const base = P.clone().add(new THREE.Vector3(0.004 * s, -0.004, 0.002));
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y2 = base.y - len * t;
      const sway = 0.010 * Math.sin(t * 2.4 + s) * t;
      const z2 = base.z - 0.010 * t + sway;
      const x2 = base.x + 0.012 * s * t;
      const w = 0.011 * (1 - 0.55 * t);
      pos.push(x2 - w * 0.5, y2, z2, x2 + w * 0.5, y2, z2);
      nor.push(0, 0, 1, 0, 0, 1);
      uv.push(0, t, 1, t);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide })));
  }
  return g;
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------
let GEO = null;
function geometries() {
  if (GEO) return GEO;
  GEO = {
    cap: makeCap(),
    long: makeFlowCards({ count: 120, seed: 11, elMin: 0.0, elMax: 0.5, width: 0.013, lift0: 0.008, lift1: 0.018, flow: 1.0, spread: 0.5 }),


    fringe: makeFringeCards({ count: 70, seed: 901, azMin: 62, azMax: 298, lenDegMin: 4, lenDegMax: 14, width: 0.011, lift0: 0.010, flare: 0.0035 }),

    knot: makeTopknot(),
    band: makeBand(),
  };
  return GEO;
}

function mountOnBone(rig, boneName, obj, pos) {
  const bone = rig.bones[boneName];
  if (!bone) return false;
  const holder = new THREE.Object3D();
  holder.name = 'ronin-' + boneName;
  bone.add(holder);
  bone.updateMatrixWorld(true);
  const desired = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
  const inv = new THREE.Matrix4().copy(bone.matrixWorld).invert();
  new THREE.Matrix4().multiplyMatrices(inv, desired).decompose(holder.position, holder.quaternion, holder.scale);
  holder.add(obj);
  holder.updateMatrixWorld(true);
  return true;
}

export function addRoninHair({ rig, color = 'blue', env = null, accent = null }) {
  const pal = PALETTE[color] || PALETTE.blue;
  if (accent == null) accent = pal.main;
  const tx = textures();
  const group = new THREE.Group();
  group.name = 'ronin-hair';
  const g = geometries();

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x2a211b, map: tx.card, normalMap: tx.cardNormal, normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.78, metalness: 0.02, alphaTest: 0.34, side: THREE.DoubleSide,
    vertexColors: true, envMap: env || null, envMapIntensity: 0.5,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x2b211b, map: tx.field, normalMap: tx.fieldNormal, normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.95, metalness: 0.0,
    vertexColors: true, transparent: true, depthWrite: true,
    envMap: env || null, envMapIntensity: 0.35,
  });
  const bandCol = new THREE.Color(accent).lerp(new THREE.Color(0x5a5f68), 0.30);
  const bandMat = new THREE.MeshStandardMaterial({
    color: bandCol, map: tx.cloth, normalMap: tx.clothNormal, normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.97, metalness: 0.0, side: THREE.DoubleSide, vertexColors: true,
    envMap: env || null, envMapIntensity: 0.25,
  });

  const cap = new THREE.Mesh(g.cap, capMat); cap.name = 'ronin-hair-cap'; group.add(cap);
  for (const [k, name] of [['long', 'long'], ['fringe', 'fringe']]) {
    const m = new THREE.Mesh(g[k], hairMat); m.name = 'ronin-hair-' + name; group.add(m);
  }
  const knot = new THREE.Mesh(g.knot, hairMat); knot.name = 'ronin-hair-knot'; group.add(knot);
  group.add(makeCord());
  const band = new THREE.Mesh(g.band, bandMat); band.name = 'ronin-hachimaki'; group.add(band);
  const knotGroup = makeBandKnot();
  knotGroup.name = 'ronin-hachimaki-knot';
  knotGroup.traverse(o => { if (o.isMesh) o.material = bandMat; });
  group.add(knotGroup);

  mountOnBone(rig, 'Head', group, [0, 0, 0]);
  return group;
}

// ---------------------------------------------------------------------------
// Helmet cut
// ---------------------------------------------------------------------------
export function stripKabuto(root) {
  let mesh = null;
  root.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; });
  if (!mesh || !mesh.skeleton) return null;
  mesh.geometry = buildHeadGeometry(mesh.geometry, mesh.skeleton);
  return mesh;
}

const cutCache = new WeakMap();

function buildHeadGeometry(src, skeleton) {
  let hit = cutCache.get(src);
  if (hit) return hit;
  const pos = src.attributes.position;
  const si = src.attributes.skinIndex, sw = src.attributes.skinWeight;
  let headBone = -1;
  skeleton.bones.forEach((b, i) => { if (b.name === 'Head') headBone = i; });
  const headW = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    if (headBone < 0 || !si || !sw) continue;
    let w = 0;
    for (let m = 0; m < 4; m++) if (si.getComponent(i, m) === headBone) w += sw.getComponent(i, m);
    headW[i] = w;
  }
  const index = src.index ? src.index.array : null;
  const nTri = index ? index.length / 3 : pos.count / 3;
  const keep = [];
  for (let t = 0; t < nTri; t++) {
    const a = index ? index[t * 3] : t * 3;
    const b = index ? index[t * 3 + 1] : t * 3 + 1;
    const c = index ? index[t * 3 + 2] : t * 3 + 2;
    if (isHelmet(pos, headW, a, b, c)) continue;
    keep.push(a, b, c);
  }
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) g.setAttribute(name, src.attributes[name]);
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  cutCache.set(src, g);
  return g;
}

/** world y of the rim, per azimuth: safely under the band */
function rimY(azDeg) {
  const c = Math.cos(azDeg * D2R);
  return 1.528 + 0.002 * Math.max(0, c) - 0.012 * Math.max(0, -c);
}

function isHelmet(pos, headW, a, b, c) {
  const vs = [a, b, c];
  let w = 0, anyHead = false;
  for (const vi of vs) { w += headW[vi]; if (headW[vi] > 0.5) anyHead = true; }
  w /= 3;
  if (!anyHead && w < 0.45) return false;

  let cx = 0, cy = 0, cz = 0;
  for (const vi of vs) { cx += pos.getX(vi); cy += pos.getY(vi); cz += pos.getZ(vi); }
  cx /= 3; cy /= 3; cz /= 3;

  // everything above the rim goes: the bowl, the crest, the brim
  for (const vi of vs) {
    const x = pos.getX(vi), y = pos.getY(vi), z = pos.getZ(vi);
    const az = Math.atan2(x, z - SKULL.c.z) / D2R;
    if (y > rimY(az)) return true;
  }
  // the neck guard / side flaps that hang below it, well outside the skull
  const dx = cx / SKULL.r.x, dy = (cy - SKULL.c.y) / SKULL.r.y, dz = (cz - SKULL.c.z) / SKULL.r.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (cy > 1.42 && dist > 1.42 && cz < 0.11) return true;
  return false;
}
