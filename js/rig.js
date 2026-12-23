import * as THREE from '../vendor/three.module.js';

const DEG = Math.PI / 180;

export function buildRig(root) {
  const bones = {};
  root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const rest = {};
  for (const k in bones) {
    rest[k] = { q: bones[k].quaternion.clone(), p: bones[k].position.clone() };
  }
  return { bones, rest, root };
}

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

/** Reset every bone to its rest transform. */
export function resetPose(rig) {
  const { bones, rest } = rig;
  for (const k in bones) {
    bones[k].quaternion.copy(rest[k].q);
    bones[k].position.copy(rest[k].p);
  }
}

/**
 * pose = { BoneName: [rx,ry,rz] degrees } additive on top of rest, in bone local space.
 * "__hips" = [dx,dy,dz] offsets the Hips bone position (metres).
 */
export function applyPose(rig, pose) {
  resetPose(rig);
  addPose(rig, pose);
}

export function addPose(rig, pose) {
  const { bones, rest } = rig;
  for (const name in pose) {
    if (name === '__hips') {
      const v = pose[name];
      if (bones.Hips) bones.Hips.position.copy(rest.Hips.p).add(new THREE.Vector3(v[0] || 0, v[1] || 0, v[2] || 0));
      continue;
    }
    const b = bones[name];
    if (!b) continue;
    const v = pose[name];
    if (typeof v === 'number') _e.set(0, 0, v * DEG);
    else _e.set((v[0] || 0) * DEG, (v[1] || 0) * DEG, (v[2] || 0) * DEG, v[3] || 'XYZ');
    _q.setFromEuler(_e);
    b.quaternion.multiply(_q);
  }
}

export function lerpPose(a, b, t) {
  const out = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.forEach((k) => {
    const va = norm(a[k]), vb = norm(b[k]);
    out[k] = [
      va[0] + (vb[0] - va[0]) * t,
      va[1] + (vb[1] - va[1]) * t,
      va[2] + (vb[2] - va[2]) * t,
    ];
  });
  return out;
}
function norm(v) {
  if (!v) return [0, 0, 0];
  if (typeof v === 'number') return [0, 0, v];
  return [v[0] || 0, v[1] || 0, v[2] || 0];
}

// ---------------------------------------------------------------- IK
const _wq = new THREE.Quaternion();
const _pq = new THREE.Quaternion();

function boneAxisWorld(bone, child, out) {
  const a = bone.getWorldPosition(new THREE.Vector3());
  const b = child.getWorldPosition(new THREE.Vector3());
  return out.copy(b).sub(a).normalize();
}

function aimBone(bone, child, dirWorld) {
  const cur = boneAxisWorld(bone, child, new THREE.Vector3());
  const delta = new THREE.Quaternion().setFromUnitVectors(cur, dirWorld);
  bone.getWorldQuaternion(_wq);
  const target = delta.multiply(_wq); // world orientation after turning
  bone.parent.getWorldQuaternion(_pq);
  bone.quaternion.copy(_pq.invert().multiply(target));
  bone.updateMatrixWorld(true);
}

/**
 * Analytic two bone IK (upper -> lower -> end), pole decides the joint side.
 * target/pole are world-space Vector3. Returns the reached end position.
 */
export function twoBoneIK(upper, lower, end, target, pole) {
  const S = upper.getWorldPosition(new THREE.Vector3());
  const E0 = lower.getWorldPosition(new THREE.Vector3());
  const H0 = end.getWorldPosition(new THREE.Vector3());
  const l1 = S.distanceTo(E0);
  const l2 = E0.distanceTo(H0);
  const toTarget = new THREE.Vector3().subVectors(target, S);
  let d = toTarget.length();
  const dMin = Math.abs(l1 - l2) + 1e-3;
  const dMax = l1 + l2 - 1e-3;
  d = Math.min(Math.max(d, dMin), dMax);
  const dir = toTarget.clone().normalize();
  // pole plane
  const poleDir = new THREE.Vector3().subVectors(pole, S);
  poleDir.addScaledVector(dir, -poleDir.dot(dir));
  if (poleDir.lengthSq() < 1e-7) poleDir.set(0, 0, 1).addScaledVector(dir, -dir.z);
  poleDir.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const E = S.clone().addScaledVector(dir, a).addScaledVector(poleDir, h);
  aimBone(upper, lower, E.clone().sub(S).normalize());
  const E2 = lower.getWorldPosition(new THREE.Vector3());
  aimBone(lower, end, S.clone().addScaledVector(dir, d).sub(E2).normalize());
  return end.getWorldPosition(new THREE.Vector3());
}

/** Give a bone an explicit world orientation. */
export function setWorldQuat(bone, qWorld) {
  bone.parent.getWorldQuaternion(_pq);
  bone.quaternion.copy(_pq.invert().multiply(qWorld.clone()));
  bone.updateMatrixWorld(true);
}

export function worldQuatOf(obj) {
  return obj.getWorldQuaternion(new THREE.Quaternion());
}

export const EASE = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => t * (2 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuart: (t) => 1 - Math.pow(1 - t, 4),
  outExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outBack: (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2),
  outElastic: (t) => {
    const c4 = (2 * Math.PI) / 3;
    return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
};

export function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
