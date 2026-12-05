import * as THREE from '../vendor/three.module.js';
import { PALETTE } from './fighter-config.js';

// ============================================================================
// 浪人 (RONIN) — the plain samurai the roster was missing.
//
// Every other body in the game wears a kabuto. This one is the same Grab3D
// samurai with the helmet taken off: the head-weighted triangles that make up
// the kabuto (dome, kuwagata, brim, fukigaeshi, shikoro) are dropped from the
// index buffer, and hair, a chonmage and a hachimaki are built on the same
// rig. Because it is the same body and the same skeleton, every Mixamo sword
// clip and all seven outfit colours work without any further change.
//
// The numbers below are in the model's own metres and were tuned against
// renders of the rest pose (see tools/ronin-shots.py).
// ============================================================================

const FACE = {
  // the face is the only part of the head we keep: an ellipsoid around it
  x: 0, y: 1.487, z: 0.048,
  rx: 0.104, ry: 0.102, rz: 0.118,
  top: 1.445,      // above this line only the face itself survives
  maxX: 0.105,     // the face box (the helmet flaps live outside it)
  minY: 1.372,
  maxY: 1.549,
  minZ: -0.02,
  maxZ: 0.30,
  headW: 0.34,     // …and below it only strongly head-weighted cloth leaves
  flapY: 1.41,     // the helmet flaps hang from here out to the sides
  flapX: 0.098,    // …and out past this half-width
  browY: 1.533,    // everything fully above the brows is forehead under the helmet
};

const HAIR = {
  c: { x: 0, y: 1.517, z: 0.016 },
  r: { x: 0.095, y: 0.113, z: 0.122 },
  front: 1.533, side: 1.468, back: 1.452, peak: 0.004,
  band: { y: 1.534, h: 0.020, scale: 1.028 },
};

const HEAD_BONE = 'Head';

const headIndexCache = new WeakMap(); // source geometry -> filtered index

/**
 * Drop the kabuto from a cloned samurai. The geometry object returned is shared
 * between every ronin built from the same template (only the skeleton differs).
 */
export function stripKabuto(root) {
  let mesh = null;
  root.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; });
  if (!mesh || !mesh.skeleton) return null;
  const src = mesh.geometry;
  let cached = headIndexCache.get(src);
  if (!cached) {
    cached = buildHeadGeometry(src, mesh.skeleton);
    headIndexCache.set(src, cached);
  }
  mesh.geometry = cached;
  return mesh;
}

function buildHeadGeometry(src, skeleton) {
  const pos = src.attributes.position;
  const si = src.attributes.skinIndex;
  const sw = src.attributes.skinWeight;
  let headBone = -1;
  skeleton.bones.forEach((b, i) => { if (b.name === HEAD_BONE) headBone = i; });

  const index = src.index ? src.index.array : null;
  const triCount = index ? index.length / 3 : pos.count / 3;
  const keep = [];
  const headW = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    if (headBone < 0 || !si || !sw) continue;
    let w = 0;
    for (let m = 0; m < 4; m++) if (si.getComponent(i, m) === headBone) w += sw.getComponent(i, m);
    headW[i] = w;
  }
  for (let t = 0; t < triCount; t++) {
    const a = index ? index[t * 3] : t * 3;
    const b = index ? index[t * 3 + 1] : t * 3 + 1;
    const c = index ? index[t * 3 + 2] : t * 3 + 2;
    if (isKabuto(pos, headW, a, b, c)) continue;
    keep.push(a, b, c);
  }

  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) g.setAttribute(name, src.attributes[name]);
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
  g.boundingBox = null;
  g.boundingSphere = null;
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function vertexOutsideFace(pos, vi) {
  const x = pos.getX(vi), y = pos.getY(vi), z = pos.getZ(vi);
  const dx = (x - FACE.x) / FACE.rx;
  const dy = (y - FACE.y) / FACE.ry;
  const dz = (z - FACE.z) / FACE.rz;
  return dx * dx + dy * dy + dz * dz > 1;
}

/**
 * A triangle belongs to the kabuto when any of its corners is outside the face.
 * Judging every corner (not the centroid) matters on the Draco-simplified
 * mesh, where huge triangles would otherwise leave the brim and the shikoro
 * flaps behind as red spikes.
 */
function isKabuto(pos, headW, a, b, c) {
  const vs = [a, b, c];
  // the strip of forehead that only existed under the kabuto: gone, so the
  // hair (which sits in front of the brow) never has to fight the skin
  if (pos.getY(a) > FACE.browY && pos.getY(b) > FACE.browY && pos.getY(c) > FACE.browY) return true;
  let cy = 0, cx = 0, cz = 0, w = 0;
  for (const vi of vs) {
    cx += pos.getX(vi); cy += pos.getY(vi); cz += pos.getZ(vi);
    w += headW[vi];
  }
  cy /= 3; cx /= 3; cz /= 3; w /= 3;

  // 1) the helmet flaps hang beside the neck, away from the face box
  for (const vi of vs) {
    const y = pos.getY(vi), x = Math.abs(pos.getX(vi));
    if (y > FACE.flapY && x > FACE.flapX) return true;
  }
  // 2) above the jaw line only the face itself survives
  if (cy > FACE.top || Math.max(...vs.map((vi) => pos.getY(vi))) > FACE.top) {
    for (const vi of vs) if (vertexOutsideFace(pos, vi)) return true;
    return false;
  }
  // 3) around the jaw/neck only strongly head-weighted pieces outside the box
  if (w <= FACE.headW) return false;
  return cx < -FACE.maxX || cx > FACE.maxX || cy < FACE.minY || cy > FACE.maxY
    || cz < FACE.minZ || cz > FACE.maxZ;
}

/** Hairline height at an azimuth (0 = facing front, PI = back of the head). */
function hairlineY(theta) {
  const c = Math.cos(theta);           // +1 front, 0 at the ears, -1 back
  let y;
  if (c > 0.35) {
    // the hairline stays high across the brow — a smooth blend here would pull
    // hair down over the eyes at the temples
    y = HAIR.front;
  } else if (c > -0.05) {
    y = HAIR.front + (HAIR.side - HAIR.front) * ((0.35 - c) / 0.40);
  } else {
    y = HAIR.side + (HAIR.back - HAIR.side) * Math.min(1, (-0.05 - c) / 0.95);
  }
  y -= HAIR.peak * Math.pow(Math.max(0, c), 8);
  return y;
}

function hairShell(rings = 26, segs = 72) {
  const pos = [], idx = [];
  for (let j = 0; j <= rings; j++) {
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      const phiMax = Math.acos(clamp((hairlineY(th) - HAIR.c.y) / HAIR.r.y));
      const phi = (j / rings) * phiMax;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      pos.push(HAIR.c.x + HAIR.r.x * sp * Math.sin(th), HAIR.c.y + HAIR.r.y * cp, HAIR.c.z + HAIR.r.z * sp * Math.cos(th));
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
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A band of cloth riding the same shell at a constant height (the hachimaki). */
function bandStrip(rows = 4, segs = 72) {
  const { y: y0, h, scale } = HAIR.band;
  const pos = [], idx = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      const y = y0 + (1 - j / rows) * h;
      const phi = Math.acos(clamp((y - HAIR.c.y) / HAIR.r.y));
      const sp = Math.sin(phi), cp = Math.cos(phi);
      pos.push(HAIR.c.x + HAIR.r.x * scale * sp * Math.sin(th), HAIR.c.y + HAIR.r.y * scale * cp, HAIR.c.z + HAIR.r.z * scale * sp * Math.cos(th));
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i, b = a + 1, c = a + segs + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function clamp(v) { return Math.max(-1, Math.min(1, v)); }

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

/**
 * Hair, chonmage and hachimaki on the (helmet-free) rig.
 * The band takes the outfit's accent colour, so all seven PRO colours read.
 */
export function addRoninHair({ rig, color = 'blue', env = null }) {
  const p = PALETTE[color] || PALETTE.blue;
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1c1613, roughness: 0.80, metalness: 0.05,
    envMap: env || null, envMapIntensity: 0.55,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(p.accent), roughness: 0.86, metalness: 0.02,
    side: THREE.DoubleSide, envMap: env || null, envMapIntensity: 0.6,
  });

  const g = new THREE.Group();
  g.name = 'ronin-hair';

  const shell = new THREE.Mesh(hairShell(), hairMat);
  shell.name = 'ronin-hair-shell';
  g.add(shell);

  // chonmage: a short base rising from the crown and a bun lying back
  const top = new THREE.Vector3(HAIR.c.x, HAIR.c.y + HAIR.r.y * 0.965, HAIR.c.z - 0.020);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.026, 16), hairMat);
  base.position.set(top.x, top.y + 0.008, top.z - 0.008);
  base.rotation.x = -1.05;
  g.add(base);
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.026, 18, 14), hairMat);
  bun.scale.set(0.95, 0.85, 1.55);
  bun.position.set(top.x, top.y + 0.016, top.z - 0.042);
  bun.rotation.x = -0.95;
  g.add(bun);

  // hachimaki: the band plus the knot and its two short tails at the back
  const band = new THREE.Mesh(bandStrip(), bandMat);
  band.name = 'ronin-hachimaki';
  g.add(band);
  const phiB = Math.acos(clamp((HAIR.band.y + HAIR.band.h * 0.45 - HAIR.c.y) / HAIR.r.y));
  const knotZ = HAIR.c.z - HAIR.r.z * HAIR.band.scale * Math.sin(phiB);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), bandMat);
  knot.position.set(0, HAIR.band.y + HAIR.band.h * 0.45, knotZ - 0.004);
  knot.scale.set(1.3, 0.85, 1.0);
  g.add(knot);
  for (const s of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.050, 0.004), bandMat);
    tail.position.set(s * 0.014, HAIR.band.y + HAIR.band.h * 0.45 - 0.028, knotZ - 0.008);
    tail.rotation.z = s * 0.22;
    tail.rotation.x = -0.10;
    g.add(tail);
  }

  mountOnBone(rig, HEAD_BONE, g, [0, 0, 0]);
  return g;
}
