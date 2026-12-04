import * as THREE from '../vendor/three.module.js';

// ============================================================================
// Mixamo sword clips, retargeted onto the Grab3D skeleton.
//
// tools/fbx2clip.py turns each Mixamo FBX into a tiny JSON clip. Every bone of
// a clip stores D, the world-space rotation that bone underwent in the source
// (q_anim * inverse(q_rest)), plus the source's rest bone direction. To play it
// on our A-pose character we line up the swing per bone:
//
//   qBoneRoot = D * fix * qRestRoot        (fix: our rest bone dir -> source rest dir)
//
// so our bone ends up pointing exactly where the Mixamo bone points, with the
// source's twist kept, and no need for matching rest poses. Everything is done
// in the model's own space (the actor's yaw is applied by its root, not here),
// walking the hierarchy from the root so parents are already posed.
// ============================================================================

export const CATEGORY = {
  Hips: 'torso', Spine: 'torso', Spine01: 'torso', Spine02: 'torso',
  neck: 'head', Head: 'head',
  LeftShoulder: 'arms', RightShoulder: 'arms', LeftArm: 'arms', RightArm: 'arms',
  LeftForeArm: 'arms', RightForeArm: 'arms', LeftHand: 'arms', RightHand: 'arms',
  LeftUpLeg: 'legs', LeftLeg: 'legs', LeftFoot: 'legs', LeftToeBase: 'legs',
  RightUpLeg: 'legs', RightLeg: 'legs', RightFoot: 'legs', RightToeBase: 'legs',
};

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();

/**
 * Rest orientation, rest bone direction and rest world position of every bone,
 * all in the model's own space (computed once per rig).
 */
export function restWorld(rig) {
  if (rig._mixamoRest) return rig._mixamoRest;
  const { bones, rest, root } = rig;
  const q = new Map();
  const dir = new Map();
  const pos = new Map();
  const order = [];
  const visit = (obj, parentQ, parentP) => {
    for (const child of obj.children) {
      if (child.isBone) {
        const r = rest[child.name];
        const restQ = r ? r.q : child.quaternion;
        const restP = r ? r.p : child.position;
        const wq = parentQ.clone().multiply(restQ);
        const wp = parentP.clone().add(restP.clone().applyQuaternion(parentQ));
        q.set(child.name, wq);
        pos.set(child.name, wp);
        order.push(child.name);
        visit(child, wq, wp);
      } else {
        visit(child, parentQ, parentP);
      }
    }
  };
  visit(root, new THREE.Quaternion(), new THREE.Vector3());
  for (const name of order) {
    // the bone's own +Y is the bone (Mixamo and Grab3D both run it down local Y)
    dir.set(name, new THREE.Vector3(0, 1, 0).applyQuaternion(q.get(name)).normalize());
  }
  rig._mixamoRest = { q, dir, pos, order };
  return rig._mixamoRest;
}

function deltaAt(clip, entry, t, out) {
  const d = entry.d;
  const frames = clip.frames;
  const fps = clip.fps || 30;
  let f = t * fps;
  if (f < 0) f = 0;
  if (f > frames - 1) f = frames - 1;
  const i0 = Math.floor(f);
  const i1 = Math.min(frames - 1, i0 + 1);
  const k = f - i0;
  const a = i0 * 4;
  out.set(d[a], d[a + 1], d[a + 2], d[a + 3]);
  if (k > 0.0001) {
    const b = i1 * 4;
    _qb.set(d[b], d[b + 1], d[b + 2], d[b + 3]);
    out.slerp(_qb, k);
  }
  return out;
}

/**
 * Pose `rig` from a clip at time `t`. Call after resetPose(rig).
 * opts.weight  0..1 master blend
 * opts.groups  { torso, head, arms, legs } multipliers (torso/head default 1)
 * opts.hips    also return the clip's hips translation (metres, model space)
 * opts.yaw     the clip's world is our model's world turned by this (radians)
 */
export function applyClip(rig, clip, t, opts = {}) {
  if (!clip) return null;
  const { bones } = rig;
  const rest = restWorld(rig);
  const wMaster = opts.weight == null ? 1 : opts.weight;
  const groups = Object.assign({ torso: 1, head: 1, arms: 0, legs: 0 }, opts.groups || {});
  const rootWorld = new Map();
  const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), opts.yaw || 0);
  const yawInv = yawQ.clone().invert();

  for (const name of rest.order) {
    const bone = bones[name];
    if (!bone) continue;
    const parentWorld = bone.parent && bone.parent.isBone && rootWorld.has(bone.parent.name)
      ? rootWorld.get(bone.parent.name)
      : new THREE.Quaternion();
    const restQ = rest.q.get(name);
    const entry = clip.bones[name];
    const cat = CATEGORY[name] || 'torso';
    const w = Math.min(1, Math.max(0, (groups[cat] == null ? 1 : groups[cat]) * wMaster));
    if (!entry || w <= 0.0001) {
      rootWorld.set(name, parentWorld.clone().multiply(bone.quaternion));
      continue;
    }
    deltaAt(clip, entry, t, _qa);
    const dq = yawQ.clone().multiply(_qa).multiply(yawInv);   // clip world -> model axes
    let target;
    const srcDir = entry.dir;
    const ourDir = rest.dir.get(name);
    if (opts.mode === 'local' && entry.q) {
      // the source's delta re-expressed in its own rest frame, then applied to
      // ours: keeps the source's twist around the bone, no direction fix
      const qSrcRest = new THREE.Quaternion(entry.q[0], entry.q[1], entry.q[2], entry.q[3]);
      const dl = qSrcRest.clone().invert().multiply(dq).multiply(qSrcRest);
      target = restQ.clone().multiply(dl);
    } else if (srcDir && ourDir && entry.q) {
      // swing + roll: point our bone where the source bone points, then turn it
      // about its own axis until our reference axis matches the source's
      const dS0 = _v2.set(srcDir[0], srcDir[1], srcDir[2]).applyQuaternion(yawQ).normalize();
      const dS1 = dS0.clone().applyQuaternion(dq).normalize();
      const swing = new THREE.Quaternion().setFromUnitVectors(_v1.copy(ourDir).normalize(), dS1);
      target = swing.multiply(restQ);
      const twist = opts.twist == null ? 1 : opts.twist;
      if (opts.mode !== 'swingOnly' && twist > 0.001) {
        // how much the source turned about its own bone axis, applied on ours
        const swingSrc = new THREE.Quaternion().setFromUnitVectors(dS0, dS1);
        const tq = swingSrc.clone().invert().multiply(dq);          // pure twist of the source
        const ang = 2 * Math.atan2(tq.y, tq.w);                      // about the source bone axis
        const roll = new THREE.Quaternion().setFromAxisAngle(dS1, ang * twist);
        target = roll.multiply(target);
      }
    } else if (srcDir && ourDir) {
      // our rest dir -> the source's rest dir, both in the same (model) space
      _v1.copy(ourDir).normalize();
      _v2.set(srcDir[0], srcDir[1], srcDir[2]).applyQuaternion(yawQ).normalize();
      const fix = new THREE.Quaternion().setFromUnitVectors(_v1, _v2);
      target = dq.clone().multiply(fix).multiply(restQ);
    } else {
      target = dq.clone().multiply(restQ);
    }
    const qLocal = parentWorld.clone().invert().multiply(target);
    if (w >= 0.9999) bone.quaternion.copy(qLocal);
    else bone.quaternion.copy(bone.quaternion.clone().slerp(qLocal, w));
    rootWorld.set(name, parentWorld.clone().multiply(bone.quaternion));
  }
  rig.root.updateMatrixWorld(true);

  if (opts.hips && clip.hips) {
    const frames = clip.frames;
    const f = Math.max(0, Math.min(frames - 1, t * (clip.fps || 30)));
    const i0 = Math.floor(f);
    const i1 = Math.min(frames - 1, i0 + 1);
    const k = f - i0;
    const a = clip.hips[i0];
    const b = clip.hips[i1];
    const p = new THREE.Vector3(
      a[0] + (b[0] - a[0]) * k,
      a[1] + (b[1] - a[1]) * k,
      a[2] + (b[2] - a[2]) * k,
    );
    return p.applyQuaternion(yawQ);
  }
  return null;
}

/** How far each bone ends up from where the clip wants it (degrees) — lab check. */
export function clipError(rig, clip, t) {
  const rest = restWorld(rig);
  const out = {};
  for (const name of rest.order) {
    const entry = clip.bones[name];
    if (!entry || !entry.dir) continue;
    const bone = rig.bones[name];
    deltaAt(clip, entry, t, _qa);
    const want = new THREE.Vector3(entry.dir[0], entry.dir[1], entry.dir[2]).applyQuaternion(_qa).normalize();
    const got = new THREE.Vector3(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion())).normalize();
    out[name] = Math.round(THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.max(-1, got.dot(want))))));
  }
  return out;
}

const _cache = new Map();

export async function loadClips(url) {
  if (_cache.has(url)) return _cache.get(url);
  const p = fetch(url).then((r) => {
    if (!r.ok) throw new Error('clips ' + r.status + ' ' + url);
    return r.json();
  });
  _cache.set(url, p);
  return p;
}
