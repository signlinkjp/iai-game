import * as THREE from '../vendor/three.module.js';
import { PALETTE } from './fighter-config.js';

// ============================================================================
// 将軍 (SHOGUN) — the fourth playable body.
//
// The skeleton, body and armour are the Grab3D samurai; clothing-material.js
// re-lacquers them black with gold fittings for this profile. On top of that
// the shogun gets the silhouette that makes him unmistakable at phone size:
// a tall gold kuwagata crest with a sun maedate on the kabuto, an o-sode pair
// hung from the shoulders, and a gold koshimaki at the waist. A longer tachi is
// built by the stage (props.js). Every piece rides on the rig's own bones.
// ============================================================================

const MODEL = {
  head: 'Head',
  chest: 'Spine01',
  belly: 'Spine02',
  shoulderL: 'LeftShoulder',
  shoulderR: 'RightShoulder',
};

function materials(color, env) {
  const p = PALETTE[color] || PALETTE.blue;
  const mk = (c, metal, rough, inten) => new THREE.MeshStandardMaterial({
    color: c instanceof THREE.Color ? c : new THREE.Color(c),
    metalness: metal, roughness: rough, envMap: env || null, envMapIntensity: inten,
  });
  return {
    gold: mk(0xffc95e, 1.0, 0.26, 1.5),
    goldDeep: mk(0xc4892a, 1.0, 0.40, 1.2),
    lacquer: mk(0x171210, 0.55, 0.24, 1.1),
    cloth: mk(new THREE.Color(p.main).multiplyScalar(0.7), 0.2, 0.72, 0.6),
    cord: mk(new THREE.Color(p.accent), 0.4, 0.55, 0.9),
  };
}

/** One kuwagata blade (鍬形): a slim gold horn sweeping up and out. */
function kuwagataBlade(side) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.014 * side, 0.080, 0.046 * side, 0.150, 0.082 * side, 0.222);
  s.lineTo(0.100 * side, 0.268);
  s.bezierCurveTo(0.080 * side, 0.196, 0.048 * side, 0.126, 0.022 * side, 0.058);
  s.bezierCurveTo(0.013 * side, 0.034, 0.008 * side, 0.013, 0.006 * side, 0.0);
  s.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.014, bevelEnabled: true, bevelSize: 0.0030, bevelThickness: 0.0024, bevelSegments: 1, curveSegments: 12,
  });
  geo.translate(0, 0, -0.0055);
  return geo;
}

function mountOnBone(rig, boneName, obj, pos, quat, scale = [1, 1, 1]) {
  const bone = rig.bones[boneName];
  if (!bone) return false;
  const holder = new THREE.Object3D();
  holder.name = 'shogun-' + boneName;
  bone.add(holder);
  bone.updateMatrixWorld(true);
  const desired = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    quat ? new THREE.Quaternion(...quat) : new THREE.Quaternion(),
    new THREE.Vector3(...scale),
  );
  const inv = new THREE.Matrix4().copy(bone.matrixWorld).invert();
  const local = new THREE.Matrix4().multiplyMatrices(inv, desired);
  local.decompose(holder.position, holder.quaternion, holder.scale);
  holder.add(obj);
  holder.updateMatrixWorld(true);
  return true;
}

/**
 * Dress a samurai rig as the shogun.
 * color: one of PALETTE (the lacquer tint and the cords take it).
 */
export function addShogunOrnaments({ rig, color = 'black', env = null }) {
  const M = materials(color, env);
  let mounted = 0;

  // ---------------------------------------------------------------- kabuto crest
  const crest = new THREE.Group();
  crest.name = 'shogun-kuwagata';
  for (const side of [-1, 1]) {
    const blade = new THREE.Mesh(kuwagataBlade(side), M.gold);
    blade.rotation.z = side * -0.06;
    blade.position.x = side * 0.018;
    crest.add(blade);
  }
  // sun maedate between the horns, facing forward
  const sunMat = M.gold.clone();
  sunMat.side = THREE.DoubleSide;
  const sun = new THREE.Mesh(new THREE.CircleGeometry(0.034, 24), sunMat);
  sun.position.set(0, 0.052, 0.007);
  crest.add(sun);
  const sunBack = new THREE.Mesh(new THREE.CircleGeometry(0.034, 24), sunMat);
  sunBack.rotation.y = Math.PI;
  sunBack.position.set(0, 0.052, -0.001);
  crest.add(sunBack);
  const sunRim = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.006, 8, 24), M.goldDeep);
  sunRim.position.set(0, 0.052, 0.0);
  crest.add(sunRim);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.090, 0.014, 0.016), M.goldDeep);
  base.position.set(0, 0.006, 0.0);
  crest.add(base);
  if (mountOnBone(rig, MODEL.head, crest, [0, 1.640, 0.120])) mounted++;

  // ---------------------------------------------------------------- o-sode
  // three slim lames per shoulder, hung just outside the arm and angled down
  for (const [side, bone] of [[-1, MODEL.shoulderR], [1, MODEL.shoulderL]]) {
    const sode = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const w = 0.105 - i * 0.006;
      const lame = new THREE.Mesh(new THREE.BoxGeometry(w, 0.042, 0.085), i % 2 ? M.lacquer : M.cloth);
      lame.position.set(side * (0.012 + i * 0.010), -0.030 - i * 0.046, -0.010);
      lame.rotation.z = side * (0.22 + i * 0.10);
      sode.add(lame);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.007, 0.088), M.gold);
      trim.position.set(side * (0.012 + i * 0.010), -0.051 - i * 0.046, -0.010);
      trim.rotation.z = side * (0.22 + i * 0.10);
      sode.add(trim);
    }
    if (mountOnBone(rig, bone, sode, [side * 0.055, 1.285, 0.005])) mounted++;
  }

  // ---------------------------------------------------------------- gold mon on the do
  const mon = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.010, 20), M.gold);
  disc.rotation.x = Math.PI / 2;
  mon.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.0045, 6, 18), M.goldDeep);
  ring.position.z = 0.006;
  mon.add(ring);
  if (mountOnBone(rig, MODEL.chest, mon, [0.004, 1.235, 0.175])) mounted++;

  // ---------------------------------------------------------------- koshimaki
  const belt = new THREE.Group();
  for (const a of [-0.55, 0, 0.55]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.062, 0.016), M.goldDeep);
    band.position.set(Math.sin(a) * 0.158, 0, Math.cos(a) * 0.158);
    band.rotation.y = a;
    belt.add(band);
  }
  const knot = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.009, 6, 16), M.cord);
  knot.position.set(0, 0.004, 0.170);
  belt.add(knot);
  if (mountOnBone(rig, MODEL.belly, belt, [0.003, 0.958, 0.010])) mounted++;

  return mounted;
}
