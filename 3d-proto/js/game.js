import * as THREE from '../vendor/three.module.js';
import { createRenderer, buildWorld } from './scene.js';
import { loadCharacter } from './character.js';
import { makeMaterials, buildKatana, buildSaya, buildSparks, burstSparks, updateSparks } from './props.js';
import { resetPose, addPose, twoBoneIK, setWorldQuat, EASE, clamp01, lerp, smoothstep } from './rig.js';
import { unlockAudio, sfx, startAmbience } from './audio.js';

const Q = new URLSearchParams(location.search);
const DBG = Q.has('dbg');
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;

// ============================================================================
// Tuning
// ============================================================================
const CFG = {
  gap: 0.95,               // each fighter stands this far either side of centre (X)
  reactSlowMo: 0.32,
  cutOffset: 0.322,        // winner's contact time (s after their own reaction)
  drawStart: 0.055,
  drawEnd: 0.185,
  raiseEnd: 0.252,
  cutEnd: 0.322,
  followEnd: 0.46,
  idleReady: [1400, 4200],
  noReact: 1800,
};

// ============================================================================
// Keyframe helper
// ============================================================================
function kf(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i];
    const [t1, v1, ez] = keys[i + 1];
    if (t <= t1) {
      const k = clamp01((t - t0) / (t1 - t0));
      const e = ez ? ez(k) : EASE.inOutCubic(k);
      return v0 + (v1 - v0) * e;
    }
  }
  return keys[keys.length - 1][1];
}
const S = (t) => EASE.inOutCubic(clamp01(t));
const OUT = (t) => EASE.outCubic(clamp01(t));

// ============================================================================
// Three setup
// ============================================================================
const canvas = document.getElementById('gl');
const renderer = createRenderer(canvas);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.05, 160);
const world = buildWorld(scene, renderer);

const mats = makeMaterials(world.env);
mats.shadowTex = world.shadowTex;
const katanaProto = buildKatana(mats);
const sayaProto = buildSaya(mats);

// ============================================================================
// Camera rig
// ============================================================================
const cam = {
  pos: V(0, 1.4, 8.4), target: V(0, 1.1, 0), fov: 42, roll: 0,
  goal: { pos: V(0, 1.4, 8.4), target: V(0, 1.1, 0), fov: 42, roll: 0 },
  speed: 1.6, shake: 0,
};
function setCam(pos, target, fov, roll = 0, speed = 1.6) {
  cam.goal.pos.copy(pos); cam.goal.target.copy(target); cam.goal.fov = fov; cam.goal.roll = roll;
  cam.speed = speed;
}
function updateCam(dt) {
  const k = 1 - Math.exp(-cam.speed * dt);
  cam.pos.lerp(cam.goal.pos, k);
  cam.target.lerp(cam.goal.target, k);
  cam.fov += (cam.goal.fov - cam.fov) * k;
  cam.roll += (cam.goal.roll - cam.roll) * k;
  const s = cam.shake;
  camera.position.copy(cam.pos).add(V(
    (Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s,
  ));
  camera.fov = cam.fov;
  camera.lookAt(cam.target);
  camera.rotation.z += cam.roll;
  camera.updateProjectionMatrix();
  cam.shake *= Math.exp(-dt * 8);
}

// ============================================================================
// Actors
// ============================================================================
function makeActor(char, isPlayer) {
  const yaw = isPlayer ? Math.PI / 2 : -Math.PI / 2;     // faces +X (player) / -X (opponent)
  const base = V(isPlayer ? -CFG.gap : CFG.gap, 0, 0);
  const forward = V(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
  const side = V(Math.cos(yaw), 0, -Math.sin(yaw)).normalize(); // model-local +X (its left)

  const root = char.root;
  root.position.copy(base);
  root.rotation.set(0, yaw, 0);
  root.scale.setScalar(isPlayer ? 1.0 : 0.965);
  root.updateMatrixWorld(true);

  // rest foot anchors (root-local) measured from the model itself
  const fL = root.worldToLocal(char.rig.bones.LeftFoot.getWorldPosition(new THREE.Vector3()));
  const fR = root.worldToLocal(char.rig.bones.RightFoot.getWorldPosition(new THREE.Vector3()));
  const footQ = {
    L: char.rig.bones.LeftFoot.getWorldQuaternion(new THREE.Quaternion()),
    R: char.rig.bones.RightFoot.getWorldQuaternion(new THREE.Quaternion()),
  };
  const footY = fL.y;

  const feetLocal = { L: V(fL.x, footY, fL.z), R: V(fR.x, footY, fR.z) };
  const feetHome = {
    L: root.localToWorld(feetLocal.L.clone()),
    R: root.localToWorld(feetLocal.R.clone()),
  };

  scene.add(root);

  const saya = sayaProto.clone();
  saya.position.set(0, 0, 0);
  char.holder.add(saya);

  const katana = katanaProto.clone();
  scene.add(katana);

  const a = {
    char, isPlayer, root, rig: char.rig, yaw, base, forward, side,
    feetLocal, feetHome, footY, footQ,
    feet: { L: feetHome.L.clone(), R: feetHome.R.clone() },
    steps: [],
    saya, katana,
    react: 0.3, outcome: 'lose', hitAt: 1e9,
    breathPhase: isPlayer ? 0.6 : 2.3,
    sword: null, dropFrom: null, droppedT: 1e9,
    knee: new THREE.Vector3(),
  };
  char.shadow.material.opacity = 0.62;
  scene.add(char.shadow);
  a.shadow = char.shadow;
  return a;
}

let P = null, O = null;

// ============================================================================
// Foot stepper
// ============================================================================
function buildSteps(a, plan) {
  // plan: [{foot:'L'|'R', t0, t1, dz, lift}]
  const cur = { L: a.feetHome.L.clone(), R: a.feetHome.R.clone() };
  a.steps = plan.map((p) => {
    const from = cur[p.foot].clone();
    const to = from.clone().addScaledVector(a.forward, p.dz);
    const s = { ...p, from, to };
    cur[p.foot] = to;
    return s;
  });
}

function footAt(a, side, u) {
  let pos = a.feetHome[side].clone();
  let lift = 0;
  for (const s of a.steps) {
    if (s.foot !== side) continue;
    if (u < s.t0) break;
    if (u >= s.t1) { pos = s.to.clone(); continue; }
    const k = clamp01((u - s.t0) / (s.t1 - s.t0));
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    pos = s.from.clone().lerp(s.to, e);
    lift = Math.sin(Math.PI * k) * (s.lift || 0);
    break;
  }
  pos.y = a.footY + lift;
  return pos;
}

// ============================================================================
// Body pose curves (degrees, additive on the rest pose)
// ============================================================================
function baseBody() {
  return {
    hipDrop: -0.045, hipPitch: 2, hipYaw: 0, hipRoll: 0,
    s2P: 2, s2Y: 0, s1P: 1, s1Y: 0, sP: 1, sY: 0, sR: 0,
    chestP: 0, chestY: 0,
    neckP: 0, neckY: 0, headP: 0, headY: 0,
    shL: 0, shR: 0,
    breath: 1, sway: 0,
  };
}

function winnerBody(u) {
  const b = baseBody();
  b.hipDrop = kf(u, [
    [-3, -0.06], [0.0, -0.06], [0.055, -0.10], [0.185, -0.075], [0.252, -0.035],
    [0.322, -0.155], [0.46, -0.185], [0.62, -0.09], [0.95, -0.06], [2.6, -0.055],
    [-1, -0.06],
  ]);
  b.hipPitch = kf(u, [
    [-3, 2], [0.0, 2], [0.055, 6], [0.185, 3], [0.252, -2], [0.322, 13], [0.46, 18], [0.72, 8], [1.1, 4], [2.6, 3],
  ]);
  b.hipYaw = kf(u, [
    [-3, 0], [0.0, 0], [0.055, 9], [0.185, 5], [0.252, -2], [0.322, -18], [0.46, -24], [0.75, -9], [1.2, -3], [2.6, -2],
  ]);
  b.hipRoll = kf(u, [
    [-3, 0], [0.055, -2.5], [0.252, 1], [0.322, 3], [0.46, 4], [0.9, 0], [2.6, 0],
  ]);
  b.s2P = kf(u, [[-3, 1], [0.055, 3], [0.252, -1], [0.322, 7], [0.46, 9], [1.0, 2], [2.6, 1]]);
  b.s2Y = kf(u, [[-3, 0], [0.055, 4], [0.252, -2], [0.322, -6], [0.46, -8], [1.0, -2], [2.6, 0]]);
  b.s1P = kf(u, [[-3, 1], [0.055, 3], [0.252, -2], [0.322, 6], [0.46, 8], [1.0, 2], [2.6, 1]]);
  b.s1Y = kf(u, [[-3, 0], [0.055, 5], [0.252, -3], [0.322, -8], [0.46, -10], [1.0, -2], [2.6, 0]]);
  b.sP = kf(u, [[-3, 1], [0.055, 2], [0.252, -3], [0.322, 5], [0.46, 7], [1.0, 1], [2.6, 0]]);
  b.sY = kf(u, [[-3, 0], [0.055, 6], [0.252, -4], [0.322, -10], [0.46, -12], [1.0, -3], [2.6, 0]]);
  b.sR = kf(u, [[-3, 0], [0.055, 1.5], [0.322, -2], [0.46, -3], [1.0, 0], [2.6, 0]]);
  b.chestY = kf(u, [[-3, 0], [0.055, 3], [0.252, -3], [0.322, -8], [0.46, -10], [0.95, -4], [1.4, -10], [2.6, -9]]);
  b.chestP = kf(u, [[-3, 0], [0.055, 1], [0.252, -3], [0.322, 3], [0.46, 4], [1.0, 0], [2.6, 0]]);
  b.neckP = kf(u, [[-3, 0], [0.252, -2], [0.322, -3], [0.46, -4], [1.0, 0], [2.6, 0]]);
  b.headP = kf(u, [[-3, 0], [0.055, 2], [0.252, -2], [0.322, 2], [0.5, 3], [1.0, 1], [2.6, 1]]);
  b.shL = kf(u, [[-3, 0], [0.055, -2], [0.322, 2], [0.46, 2], [1.0, 0], [2.6, 0]]);
  b.shR = kf(u, [[-3, 0], [0.055, 3], [0.252, -3], [0.322, -4], [0.46, -3], [1.0, 0], [2.6, 0]]);
  // breathing: calm in the miai, held through the cut, released in zanshin
  b.breath = kf(u, [[-3, 1], [0.0, 1], [0.055, 0], [0.6, 0], [1.3, 0.8], [2.6, 1]]);
  return b;
}

function loserBody(u, hitAge) {
  const b = baseBody();
  b.hipDrop = -0.075;
  if (hitAge < 0) {
    // waiting / starting a slower draw
    const k = clamp01(u / 0.3);
    const startle = smoothstep(0, 0.06, u) * (1 - smoothstep(0.1, 0.26, u));
    b.hipDrop = -0.075 - 0.025 * k - 0.012 * startle;
    b.hipPitch = 3 + 2 * k;
    b.hipYaw = 5 * k;
    b.s2Y = 2 * k; b.s1Y = 2 * k; b.sY = 3 * k;
    b.headP = -2 * startle;
    return b;
  }
  const h = smoothstep(0, 0.12, hitAge);
  const k = smoothstep(0.08, 0.62, hitAge);
  b.hipDrop = -0.075 - 0.03 * h - 0.42 * k;
  b.hipPitch = 2 - 12 * h + 34 * k;
  b.hipYaw = 4 - 22 * h + 26 * k;
  b.hipRoll = 3 * h - 3 * k;
  b.s2P = 1 - 7 * h + 18 * k;
  b.s2Y = 2 - 7 * h + 8 * k;
  b.s1P = 1 - 9 * h + 20 * k;
  b.s1Y = 2 - 7 * h + 9 * k;
  b.sP = 0 - 10 * h + 22 * k;
  b.sY = 0 - 8 * h + 10 * k;
  b.sR = 3 * h - 3 * k;
  b.chestP = -9 * h + 15 * k;
  b.chestY = -4 * h + 5 * k;
  b.neckP = 9 * h + 10 * k;
  b.headP = 11 * h + 12 * k;
  b.shL = 3 * h;
  b.shR = -5 * h;
  b.breath = 1 - h;
  return b;
}

// ============================================================================
// Sword frames
// ============================================================================
const SW = {
  raised: { p: V(-0.20, 1.60, -0.20), d: V(-0.38, 0.80, -0.46) },
  cut: { p: V(0.00, 1.12, 0.42), d: V(0.18, -0.20, 0.945) },
  follow: { p: V(0.13, 1.06, 0.30), d: V(0.60, -0.28, 0.75) },
  zan: { p: V(0.08, 0.99, 0.215), d: V(0.52, -0.76, 0.38) },
};
const GRIP = 0.165;        // hand position along the tsuka from the kashira
const LEFT_GRIP = 0.075;   // left hand, below the right

function sayaWorld(a) {
  a.saya.updateMatrixWorld(true);
  const pos = a.saya.getWorldPosition(new THREE.Vector3());
  const quat = a.saya.getWorldQuaternion(new THREE.Quaternion());
  const dir = V(0, 1, 0).applyQuaternion(quat).normalize();
  return { pos, quat, dir };
}
function localToWorldDir(a, d) {
  return d.clone().applyQuaternion(a.root.getWorldQuaternion(new THREE.Quaternion())).normalize();
}
const CAM_REF = V(0, 0, 1);
function qFromDir(d, ref = CAM_REF) {
  // sword +Y = blade direction; the flat of the blade faces the camera so the
  // swing reads as a broad stroke instead of a hairline
  const y = d.clone().normalize();
  let x = ref.clone().addScaledVector(y, -ref.dot(y));
  if (x.lengthSq() < 1e-5) x = V(1, 0, 0);
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

function swordFrame(a, u, s) {
  // returns {p: hand position (world), d: blade direction (world), slide, fromSaya}
  // before the draw starts the sword rests in the saya
  if (u <= CFG.drawStart) {
    return { p: s.pos.clone().addScaledVector(s.dir, GRIP), d: s.dir.clone(), slide: 0, fromSaya: true };
  }
  if (u < CFG.drawEnd) {
    const k = EASE.outCubic(clamp01((u - CFG.drawStart) / (CFG.drawEnd - CFG.drawStart)));
    const slide = 0.62 * k;
    const p = s.pos.clone().addScaledVector(s.dir, GRIP - slide);
    // once the blade has cleared the mouth, lift it toward the first cut
    const lift = smoothstep(0.45, 1.0, k);
    const dDrawn = localToWorldDir(a, V(0.10, 0.30, 0.95));
    const q = qFromDir(s.dir.clone()).slerp(qFromDir(dDrawn), lift * 0.92);
    const d = V(0, 1, 0).applyQuaternion(q).normalize();
    return { p, d, slide, fromSaya: true };
  }
  if (u < CFG.raiseEnd) {
    const k = EASE.inOutCubic(clamp01((u - CFG.drawEnd) / (CFG.raiseEnd - CFG.drawEnd)));
    const dS = localToWorldDir(a, V(0.10, 0.30, 0.95));
    const p0 = s.pos.clone().addScaledVector(s.dir, GRIP - 0.62);
    const p1 = a.root.localToWorld(SW.raised.p.clone());
    const d1 = localToWorldDir(a, SW.raised.d);
    const q = qFromDir(dS).slerp(qFromDir(d1), k);
    const d = V(0, 1, 0).applyQuaternion(q).normalize();
    return { p: p0.clone().lerp(p1, k), d, slide: 0.62, fromSaya: false };
  }
  const seq = [
    [CFG.raiseEnd, SW.raised, CFG.cutEnd, SW.cut, EASE.inCubic],
    [CFG.cutEnd, SW.cut, CFG.followEnd, SW.follow, EASE.outCubic],
    [CFG.followEnd, SW.follow, 0.9, SW.zan, EASE.outCubic],
  ];
  for (const [t0, A, t1, B, ez] of seq) {
    if (u < t1) {
      const k = ez(clamp01((u - t0) / (t1 - t0)));
      const p0 = a.root.localToWorld(A.p.clone());
      const p1 = a.root.localToWorld(B.p.clone());
      const d0 = localToWorldDir(a, A.d);
      const d1 = localToWorldDir(a, B.d);
      const q = qFromDir(d0).slerp(qFromDir(d1), k);
      const d = V(0, 1, 0).applyQuaternion(q).normalize();
      return { p: p0.clone().lerp(p1, k), d, slide: 0.62, fromSaya: false };
    }
  }
  return { p: a.root.localToWorld(SW.zan.p.clone()), d: localToWorldDir(a, SW.zan.d), slide: 0.62, fromSaya: false };
}

// ============================================================================
// Apply an actor's whole body for animation time T
// ============================================================================
const _q = new THREE.Quaternion();
function applyBody(a, bp) {
  resetPose(a.rig);
  const B = a.rig.bones;
  const add = (name, x, y, z) => {
    const b = B[name];
    if (!b) return;
    _q.setFromEuler(new THREE.Euler(x * DEG, y * DEG, z * DEG, 'XYZ'));
    b.quaternion.multiply(_q);
  };
  add('Hips', bp.hipPitch, bp.hipYaw, bp.hipRoll);
  add('Spine02', bp.s2P, bp.s2Y, bp.sR * 0.4);
  add('Spine01', bp.s1P, bp.s1Y, bp.sR * 0.6);
  add('Spine', bp.sP, bp.sY, bp.sR);
  add('neck', bp.neckP, bp.neckY || 0, 0);
  add('Head', bp.headP, bp.headY || 0, 0);
  if (B.LeftShoulder) B.LeftShoulder.rotateZ(bp.shL * DEG);
  if (B.RightShoulder) B.RightShoulder.rotateZ(-bp.shR * DEG);
}

function rootPosAt(a, u, hitAge) {
  const isWinner = a.outcome === 'win';
  let feet = { L: a.feetHome.L.clone(), R: a.feetHome.R.clone() };
  if (isWinner) {
    feet.L = footAt(a, 'L', u);
    feet.R = footAt(a, 'R', u);
  } else if (hitAge > 0.03) {
    const k = smoothstep(0.03, 0.5, hitAge);
    feet.R.addScaledVector(a.forward, -0.52 * k);
    feet.L.addScaledVector(a.forward, -0.16 * k);
  }
  const mid = feet.L.clone().add(feet.R).multiplyScalar(0.5);
  let lean = 0;
  if (isWinner) lean = kf(u, [[0, 0], [0.055, 0.02], [0.252, 0.02], [0.322, 0.06], [0.46, 0.05], [0.9, 0.02], [2.6, 0]]);
  return feet.L.clone().add(feet.R).multiplyScalar(0.5).set(
    mid.x + a.forward.x * lean,
    (a.outcome === 'win' ? winnerBody(u) : loserBody(u, hitAge)).hipDrop,
    mid.z + a.forward.z * lean,
  );
}

function poseActor(a, T, booth) {
  const isWinner = a.outcome === 'win';
  const u = T - a.react;
  const hitAge = T - a.hitAt;
  let bp;
  let feet = { L: a.feetHome.L.clone(), R: a.feetHome.R.clone() };
  let sword = null;
  let leftMode = 'saya';

  if (isWinner) {
    bp = winnerBody(u);
    feet.L = footAt(a, 'L', u);
    feet.R = footAt(a, 'R', u);
  } else {
    bp = loserBody(u, hitAge);
    // rear (right) foot slides back as the knee gives way
    if (hitAge > 0.03) {
      const k = smoothstep(0.03, 0.5, hitAge);
      feet.R.addScaledVector(a.forward, -0.52 * k);
      feet.L.addScaledVector(a.forward, -0.16 * k);
    }
  }

  // -- breathing overlays (only while calm)
  const nowS = performance.now() / 1000;
  const br = bp.breath;
  const breath = Math.sin(nowS * 1.55 + a.breathPhase);
  const sway = Math.sin(nowS * 0.62 + a.breathPhase * 0.7);
  bp.hipDrop += br * (0.004 * breath);
  bp.hipRoll += br * (0.9 * sway);
  bp.hipYaw += br * (1.1 * sway);
  bp.s2P += br * (0.7 * breath);

  // -- root transform from the planted feet
  const rp = rootPosAt(a, u, hitAge);
  a.root.position.set(rp.x, bp.hipDrop, rp.z);
  a.root.rotation.set(0, a.yaw, 0);
  a.root.updateMatrixWorld(true);

  // -- torso
  applyBody(a, bp);
  a.root.updateMatrixWorld(true);

  const B = a.rig.bones;
  const s = sayaWorld(a);

  // sayabiki: pull the scabbard back while drawing
  let sayaPull = 0;
  if (isWinner) {
    sayaPull = kf(u, [[0, 0], [0.06, 0], [0.11, 0.10], [0.20, 0.07], [0.30, 0], [2.6, 0]]);
  }
  a.saya.position.set(0, sayaPull, 0);
  s.pos.addScaledVector(s.dir, sayaPull);
  a.saya.updateMatrixWorld(true);

  // -- sword
  if (isWinner) {
    sword = swordFrame(a, u, s);
    if (u > CFG.raiseEnd) leftMode = 'grip';
    if (u > 1.0) leftMode = 'release';
  } else {
    if (hitAge < 0) {
      const uu = Math.max(0, u);
      const k = clamp01(uu / 0.26);
      const slide = 0.30 * EASE.outCubic(k);
      sword = { p: s.pos.clone().addScaledVector(s.dir, GRIP - slide), d: s.dir.clone(), slide, fromSaya: true };
      if (u > 0.12) leftMode = 'saya';
    } else {
      // sword leaves the hand and falls
      if (!a.dropFrom) {
        a.dropFrom = { p: a.katana.position.clone(), q: a.katana.quaternion.clone() };
        a.droppedT = 0;
      }
      a.droppedT += 0; // advanced by caller through T? use hitAge directly
      const t = hitAge;
      const p0 = a.dropFrom.p;
      const q0 = a.dropFrom.q;
      const target = a.root.localToWorld(V(0.50, 0.03, 0.18));
      const fall = Math.min(1, t / 0.62);
      const e = fall * fall;
      a.katana.position.set(
        lerp(p0.x, target.x, e),
        lerp(p0.y, 0.03, e),
        lerp(p0.z, target.z, e),
      );
      const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, a.yaw + 0.5, 0.25));
      a.katana.quaternion.copy(q0).slerp(q1, smoothstep(0, 1, fall));
      sword = null;
    }
  }

  // -- place the sword from the hand frame
  if (sword) {
    const origin = sword.p.clone().addScaledVector(sword.d, -GRIP);
    a.katana.position.copy(origin);
    a.katana.quaternion.copy(qFromDir(sword.d));
  }

  // -- arms
  const rootQ = a.root.getWorldQuaternion(new THREE.Quaternion());
  const rShoulder = B.RightArm.getWorldPosition(new THREE.Vector3());
  const lShoulder = B.LeftArm.getWorldPosition(new THREE.Vector3());

  let rightTarget, leftTarget;
  if (isWinner) {
    rightTarget = sword.p.clone();
    const gripBase = sword.p.clone();
    const sayaMouth = s.pos.clone().addScaledVector(s.dir, 0.235);
    if (leftMode === 'grip') {
      leftTarget = gripBase.clone().addScaledVector(sword.d, LEFT_GRIP - GRIP);
    } else if (leftMode === 'release') {
      const low = a.root.localToWorld(V(0.28, 1.02, 0.08));
      leftTarget = gripBase.clone().addScaledVector(sword.d, LEFT_GRIP - GRIP).lerp(low, smoothstep(1.0, 1.4, u));
    } else {
      leftTarget = sayaMouth;
    }
  } else if (hitAge < 0) {
    rightTarget = sword ? sword.p.clone() : s.pos.clone().addScaledVector(s.dir, GRIP);
    leftTarget = s.pos.clone().addScaledVector(s.dir, 0.235);
  } else {
    // arms fall away
    const k = smoothstep(0, 0.35, hitAge);
    const rLow = a.root.localToWorld(V(-0.32, 0.95, 0.30));
    const lLow = a.root.localToWorld(V(0.30, 0.98, 0.22));
    rightTarget = a.root.localToWorld(V(-0.20, 1.05, 0.30)).lerp(rLow, k);
    leftTarget = lLow;
    // a hand reaching toward the ground at the end
    rightTarget.lerp(a.root.localToWorld(V(-0.12, 0.42, 0.42)), smoothstep(0.3, 0.9, hitAge));
    leftTarget.lerp(a.root.localToWorld(V(0.16, 0.40, 0.34)), smoothstep(0.3, 0.9, hitAge));
  }

  // clamp reach so the IK does not hyperextend
  const reach = (sh, t, maxD = 0.555) => {
    const d = t.clone().sub(sh);
    if (d.length() > maxD) t.copy(sh).addScaledVector(d.normalize(), maxD);
    return t;
  };
  reach(rShoulder, rightTarget);
  reach(lShoulder, leftTarget);

  const back = a.forward.clone().negate();
  const rightSide = a.side.clone().negate();
  const rPole = rShoulder.clone()
    .addScaledVector(back, 0.45).addScaledVector(rightSide, 0.30).add(V(0, -0.30, 0));
  const lPole = lShoulder.clone()
    .addScaledVector(back, 0.45).addScaledVector(a.side, 0.30).add(V(0, -0.30, 0));

  if (B.RightArm) twoBoneIK(B.RightArm, B.RightForeArm, B.RightHand, rightTarget, rPole);
  if (B.LeftArm) twoBoneIK(B.LeftArm, B.LeftForeArm, B.LeftHand, leftTarget, lPole);

  // -- legs
  const frontPole = a.forward.clone().multiplyScalar(1.2).add(V(0, 0.55, 0));
  const LF = feet.L.clone(); LF.y = a.footY + (feet.L.y - a.footY);
  const RF = feet.R.clone(); RF.y = a.footY + (feet.R.y - a.footY);
  if (B.LeftUpLeg) twoBoneIK(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, LF, LF.clone().add(frontPole));
  if (B.RightUpLeg) twoBoneIK(B.RightUpLeg, B.RightLeg, B.RightFoot, RF, RF.clone().add(frontPole));
  // keep soles flat on the ground (feet stay planted, not cartoon-floppy)
  const liftL = clamp01((feet.L.y - a.footY) / 0.14);
  const liftR = clamp01((feet.R.y - a.footY) / 0.14);
  const toe = (side, bone, lift) => {
    const q = a.footQ[side].clone();
    if (lift > 0.02) {
      const axis = a.side.clone();
      const rot = new THREE.Quaternion().setFromAxisAngle(axis, -0.35 * lift);
      q.premultiply(rot);
    }
    setWorldQuat(bone, q);
  };
  if (B.LeftFoot) toe('L', B.LeftFoot, liftL);
  if (B.RightFoot) toe('R', B.RightFoot, liftR);
  a.root.updateMatrixWorld(true);

  // -- head looks at the opponent (or back over the shoulder in zanshin)
  const headBone = B.Head;
  if (headBone) {
    let lookTarget;
    if (isWinner) {
      const opp = a.isPlayer ? O : P;
      lookTarget = opp.root.localToWorld(V(0, 1.30, 0));
      if (u > 0.55) {
        // turn back toward the fallen opponent after passing
        const k = smoothstep(0.55, 1.25, u);
        lookTarget.lerp(a.root.localToWorld(V(0, 1.10, 0.22)), k);
      }
    } else {
      lookTarget = a.isPlayer ? P.root.localToWorld(V(0, 1.30, 0)) : O.root.localToWorld(V(0, 1.30, 0));
      if (hitAge > 0.4) lookTarget = a.root.localToWorld(V(0, 0.85, 0.5));
    }
    const hp = headBone.getWorldPosition(new THREE.Vector3());
    const dirW = lookTarget.sub(hp).normalize();
    const parentQ = headBone.parent.getWorldQuaternion(new THREE.Quaternion());
    const dLocal = dirW.applyQuaternion(parentQ.invert());
    let yaw = Math.atan2(dLocal.x, dLocal.z);
    yaw = Math.max(-1.05, Math.min(1.05, yaw));
    headBone.rotateY(yaw * 0.85);
    headBone.updateMatrixWorld(true);
  }

  // -- shadow
  const gy = a.root.position.y;
  a.shadow.position.set(a.root.position.x, 0.014, a.root.position.z);
  const sc = 1 + Math.max(0, -gy) * 0.55;
  a.shadow.scale.setScalar(sc);
  a.shadow.material.opacity = 0.62 * clamp01(1 + gy * 1.5);

  a.sword = sword;
  a.bp = bp;
  return { feet, sword };
}

// ============================================================================
// Game state
// ============================================================================
const G = {
  phase: 'loading', cueAt: null, animT: 0, playerMs: null, oppMs: null,
  foul: false, winner: null, cutT: null, resultShown: false, started: false,
  score: { p: 0, o: 0 }, lastTs: 0, fx: { trail: null, trailT: 999 }, cutDone: false,
  timeScale: 1,
};
function setPhase(p) { G.phase = p; }

function winnerSteps(a) {
  // big iai lunge, then the slow walk past
  return [
    { foot: 'L', t0: 0.020, t1: 0.180, dz: 1.02, lift: 0.10 },
    { foot: 'R', t0: 0.020, t1: 0.200, dz: 0.62, lift: 0.02 },
    { foot: 'L', t0: 0.780, t1: 0.980, dz: -0.16, lift: 0.07 },
    { foot: 'R', t0: 0.780, t1: 0.980, dz: -0.06, lift: 0.05 },
  ];
}

function resetMatch() {
  [P, O].forEach((a) => {
    a.react = 0.3; a.outcome = 'lose'; a.hitAt = 1e9;
    a.steps = []; a.dropFrom = null; a.droppedT = 1e9;
    a.feet.L.copy(a.feetHome.L); a.feet.R.copy(a.feetHome.R);
    a.katana.visible = true;
    a.saya.position.set(0, 0, 0);
  });
  G.animT = 0; G.playerMs = null; G.oppMs = null; G.foul = false;
  G.winner = null; G.cutT = null; G.timeScale = 1; G.resultShown = false; G.cutDone = false;
  clearTimeout(G.resultTimer);
  if (G.fx.trail) { scene.remove(G.fx.trail); G.fx.trail.geometry.dispose(); G.fx.trail = null; }
}

function startMatch() {
  resetMatch();
  ui.hide('result');
  ui.hide('title');
  ui.dim(false);
  document.querySelector('.score').style.opacity = '1';
  setPhase('ready');
  ui.showBrush('miai', true);
  ui.hint('合図が出たらタップ');
  setCam(V(0.05, 1.38, 7.6), V(0.0, 1.10, 0), 44, 0, 1.4);
  sfx.breath();
  const delay = CFG.idleReady[0] + Math.random() * (CFG.idleReady[1] - CFG.idleReady[0]);
  clearTimeout(G.cueTimer);
  G.cueTimer = setTimeout(cue, delay);
  G.started = true;
}

function cue() {
  if (G.phase !== 'ready') return;
  setPhase('cue');
  G.cueAt = performance.now();
  ui.hideBrush();
  ui.showBrush('kiru', true);
  ui.flash();
  ui.hint('');
  sfx.cue();
  cam.shake = 0.035;
  setCam(V(0.10, 1.34, 6.7), V(0.02, 1.12, 0), 42, 0, 5);
  G.animT = 0;
  G.oppMs = Math.round((0.215 + Math.random() * 0.20) * 1000);
  G.oppFoul = Math.random() < 0.05;
  clearTimeout(aTimer);
  aTimer = setTimeout(() => { if (G.phase === 'cue') resolve(null, false); }, CFG.noReact);
}

let aTimer = null;

function onTap() {
  if (G.phase === 'ready') { resolve(0, true); return; }
  if (G.phase === 'cue') { resolve(performance.now() - G.cueAt, false); return; }
}

function resolve(playerMs, foul) {
  clearTimeout(aTimer);
  if (G.phase !== 'cue' && G.phase !== 'ready') return;
  ui.hideBrush();
  G.foul = !!foul || !!G.oppFoul;
  if (foul) { G.playerMs = null; G.winner = 'o'; }
  else if (G.oppFoul) { G.playerMs = Math.round(playerMs || 0); G.winner = 'p'; }
  else if (playerMs == null) { G.playerMs = null; G.winner = 'o'; }
  else { G.playerMs = Math.round(playerMs); G.winner = G.playerMs <= G.oppMs ? 'p' : 'o'; }

  const pReact = G.playerMs != null ? Math.min(G.playerMs / 1000, 1.25) : 2.0;
  const oReact = G.oppFoul ? 2.0 : Math.min(G.oppMs / 1000, 1.25);
  P.react = pReact; O.react = oReact;
  P.outcome = G.winner === 'p' ? 'win' : 'lose';
  O.outcome = G.winner === 'o' ? 'win' : 'lose';
  const W = G.winner === 'p' ? P : O;
  const L = G.winner === 'p' ? O : P;
  buildSteps(W, winnerSteps(W));
  L.steps = [];
  const winReact = W.react;
  G.cutT = winReact + CFG.cutOffset;
  P.hitAt = G.cutT; O.hitAt = G.cutT;

  // loser's sword is dropped at the hit
  L.dropFrom = null;
  L.droppedT = 0;

  setPhase('strike');
  G.animT = Math.min(P.react, O.react) * 0.85;
  const dir = W.isPlayer ? 1 : -1;
  setCam(V(0.10 + 0.30 * dir, 1.26, 6.2), V(0.08 + 0.35 * dir, 1.12, 0), 43, -0.02 * dir, 2.6);
  ui.showTimes(G.playerMs, G.oppMs, G.foul);
  sfx.ui();
}

// ============================================================================
// UI
// ============================================================================
const $ = (id) => document.getElementById(id);
const ui = {
  hide(id) { $(id).classList.add('hidden'); },
  show(id) { $(id).classList.remove('hidden'); },
  showBrush(key, big) {
    const el = $('brush');
    el.src = `assets/brush/${key}.webp`;
    el.className = 'brush show' + (big ? ' big' : '');
  },
  hideBrush() { $('brush').className = 'brush'; },
  flash() {
    const f = $('flash');
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  },
  hint(t) { $('hint').textContent = t; },
  dim(on) { const d = $('dim'); if (d) d.classList.toggle('on', on); },
  showTimes(p, o, foul) {
    $('liveTimes').innerHTML = `
      <span class="you">YOU ${p == null ? (foul ? 'お手付き' : '—') : p + 'ms'}</span>
      <span class="vs">vs</span>
      <span class="opp">敵 ${o == null ? '—' : o + 'ms'}</span>`;
    $('liveTimes').classList.add('show');
  },
  showResult(win, p, o, foul, diff) {
    $('result').classList.remove('hidden');
    $('resTitle').textContent = win ? '一本!!' : '斬られた…';
    $('resTitle').className = 'res-title ' + (win ? 'win' : 'lose');
    $('resRows').innerHTML = `
      <div class="row"><span>あなた</span><b>${p == null ? (foul ? 'お手付き' : '未反応') : p + ' ms'}</b></div>
      <div class="row"><span>相手</span><b>${o == null ? '—' : o + ' ms'}</b></div>
      <div class="row diff"><span>差</span><b>${diff != null ? Math.abs(diff) + ' ms' : '—'}</b></div>`;
    $('resScore').textContent = `${G.score.p} - ${G.score.o}`;
  },
};

// ============================================================================
// FX
// ============================================================================
const spark = buildSparks(120);
scene.add(spark.points);
const dustRing = (() => {
  const g = new THREE.RingGeometry(0.10, 0.42, 28, 1);
  const m = new THREE.MeshBasicMaterial({ color: 0xbfc8e0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const r = new THREE.Mesh(g, m);
  r.rotation.x = -Math.PI / 2;
  r.position.y = 0.02;
  scene.add(r);
  return { mesh: r, t: 99 };
})();

function onCut() {
  const w = G.winner === 'p' ? P : O;
  const l = G.winner === 'p' ? O : P;
  sfx.cut();
  setTimeout(() => sfx.hit(), 55);
  cam.shake = 0.075;
  ui.flash();
  // impact point: the loser's chest
  const lp = l.root.localToWorld(V(0, 1.18, 0));
  burstSparks(spark, lp, w.forward.clone().negate(), 80, 1.15);
  buildTrail(w);
  // dust at the winner's feet
  dustRing.t = 0;
  dustRing.mesh.position.set(w.root.position.x, 0.02, w.root.position.z);
  clearTimeout(G.resultTimer);
  G.resultTimer = setTimeout(() => {
    if (G.resultShown) return;
    G.resultShown = true;
    ui.dim(true);
    showResultNow();
  }, 2600);
}

function showResultNow() {
  const win = G.winner === 'p';
  if (win) { G.score.p++; sfx.win(); } else { G.score.o++; sfx.lose(); }
  $('hudScore').textContent = `${G.score.p} - ${G.score.o}`;
  const diff = (G.playerMs != null && G.oppMs != null) ? G.playerMs - G.oppMs : null;
  ui.showResult(win, G.playerMs, G.oppMs, G.foul, diff);
  setPhase('result');
  const dir = (G.winner === 'p') ? 1 : -1;
  setCam(V(0.35 * dir, 1.52, 6.9), V(0.42 * dir, 0.98, 0), 44, 0, 1.2);
}

function buildTrail(a) {
  const u0 = CFG.cutEnd - 0.050;
  const u1 = CFG.cutEnd + 0.012;
  const seg = 26;
  const pos = [];
  const uvs = [];
  const idx = [];
  const save = a.root.position.clone();
  const saveQ = a.root.quaternion.clone();
  for (let i = 0; i <= seg; i++) {
    const u = lerp(u0, u1, i / seg);
    const rp = rootPosAt(a, u, 1e9);
    a.root.position.copy(rp);
    a.root.updateMatrixWorld(true);
    const s = sayaWorld(a);
    const f = swordFrame(a, u, s);
    const tip = f.p.clone().addScaledVector(f.d, 0.60);
    const rootP = tip.clone().addScaledVector(f.d, -0.085);
    pos.push(rootP.x, rootP.y, rootP.z, tip.x, tip.y, tip.z);
    uvs.push(i / seg, 0, i / seg, 1);
  }
  a.root.position.copy(save);
  a.root.quaternion.copy(saveQ);
  a.root.updateMatrixWorld(true);
  for (let i = 0; i < seg; i++) {
    const a0 = i * 2, b0 = i * 2 + 1, a1 = a0 + 2, b1 = b0 + 2;
    idx.push(a0, a1, b1, a0, b1, b0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uProgress: { value: 0 }, uOpacity: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `
      uniform float uProgress; uniform float uOpacity; varying vec2 vUv;
      void main(){
        float t = vUv.x; float e = vUv.y;
        float head = smoothstep(uProgress + 0.05, uProgress - 0.05, t);
        float tail = pow(1.0 - clamp((uProgress - t) / 0.75, 0.0, 1.0), 1.6);
        float core = pow(e, 2.2);
        vec3 col = mix(vec3(0.40,0.66,1.0), vec3(1.0,0.98,0.92), core);
        float a = (core * 1.05 + 0.04) * head * tail * uOpacity * 0.95;
        gl_FragColor = vec4(col * (1.3 + 2.2 * core), a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  scene.add(mesh);
  if (G.fx.trail) { scene.remove(G.fx.trail); G.fx.trail.geometry.dispose(); }
  G.fx.trail = mesh;
  G.fx.trailT = 0;
}

// ============================================================================
// Main loop
// ============================================================================
function frame(ts) {
  requestAnimationFrame(frame);
  if (window.__dbgPaused) return;
  const rawDt = (ts - (G.lastTs || ts - 16)) / 1000;
  const dt = Math.min(rawDt, 0.05);
  G.lastTs = ts;
  const now = ts / 1000;

  if (DBG && window.__dbgFrozen) {
    // frozen frame for screenshots
  } else if (G.phase === 'strike') {
    const targetScale = (G.animT > G.cutT - 0.055 && G.animT < G.cutT + 0.16) ? CFG.reactSlowMo : 1;
    G.timeScale += (targetScale - G.timeScale) * Math.min(1, dt * 14);
    G.animT += dt * G.timeScale;
  } else if (G.phase === 'result') {
    G.animT += dt * 0.85;
  }

  if (P && O) {
    const T = (DBG && window.__dbgT != null) ? window.__dbgT : G.animT;
    poseActor(P, DBG ? T : Math.min(T, 2.6), now);
    poseActor(O, DBG ? T : Math.min(T, 2.6), now);

    if ((G.phase === 'strike' || DBG) && G.cutT != null) {
      const Tcut = (DBG && window.__dbgT != null) ? window.__dbgT : G.animT;
      if (Tcut > G.cutT && !G.cutDone) { onCut(); G.cutDone = true; }
    }
    if (!DBG && G.phase === 'strike') {
      const dir = (G.winner === 'p') ? 1 : -1;
      if (G.animT > G.cutT + 0.10) {
        setCam(V(0.28 * dir, 1.33, 6.3), V(0.28 * dir, 1.02, 0), 44, -0.01 * dir, 1.4);
      }
      if (G.animT > G.cutT + 0.75) {
        setCam(V(0.52 * dir, 1.48, 6.9), V(0.60 * dir, 0.98, 0), 44, 0, 1.0);
      }
    }
  }

  updateSparks(spark, dt);
  if (dustRing.t < 2) {
    dustRing.t += dt;
    dustRing.mesh.material.opacity = Math.max(0, 0.28 * (1 - dustRing.t / 0.8));
    dustRing.mesh.scale.setScalar(1 + dustRing.t * 1.8);
  }
  if (G.fx.trail) {
    G.fx.trailT += dt;
    const m = G.fx.trail.material;
    m.uniforms.uProgress.value = clamp01(G.fx.trailT / 0.22);
    m.uniforms.uOpacity.value = clamp01(1 - (G.fx.trailT - 0.20) / 0.55);
    if (G.fx.trailT > 1.1) { scene.remove(G.fx.trail); G.fx.trail = null; }
  }

  world.update(now, dt);
  updateCam(Math.max(dt, Math.min(rawDt, 0.2)));
  renderer.render(scene, camera);
}

// ============================================================================
// Boot
// ============================================================================
async function boot() {
  const chars = await Promise.all([
    loadCharacter('samurai', mats),
    loadCharacter('kunoichi', mats),
  ]);
  P = makeActor(chars[0], true);
  O = makeActor(chars[1], false);
  resetMatch();
  renderer.compile(scene, camera);
  [P, O].forEach((a) => { if (a.char.bodyMesh) a.char.bodyMesh.material.needsUpdate = true; });
  renderer.compile(scene, camera);
  setPhase('title');
  $('loading').classList.add('hidden');
  $('title').classList.remove('hidden');
  document.querySelector('.score').style.opacity = '0';
  setCam(V(0, 1.62, 9.2), V(0, 1.18, 0), 43, 0, 1.0);
  cam.pos.copy(cam.goal.pos); cam.target.copy(cam.goal.target); cam.fov = cam.goal.fov;
  poseActor(P, 0, performance.now());
  poseActor(O, 0, performance.now());
  requestAnimationFrame(frame);

  if (DBG) {
    G.winner = Q.get('w') || 'p';
    P.outcome = G.winner === 'p' ? 'win' : 'lose';
    O.outcome = G.winner === 'p' ? 'lose' : 'win';
    const W = G.winner === 'p' ? P : O;
    buildSteps(W, winnerSteps(W));
    P.react = 0.20; O.react = 0.26;
    G.cutT = W.react + CFG.cutOffset;
    P.hitAt = G.cutT; O.hitAt = G.cutT;
    G.playerMs = 200; G.oppMs = 260;
    G.animT = parseFloat(Q.get('t') || '0');
    window.__dbgT = G.animT;
    window.__dbgFrozen = !Q.has('live');
    window.__dbgPaused = window.__dbgFrozen;
    setPhase('strike');
    $('title').classList.add('hidden');
    $('loading').classList.add('hidden');
    if (Q.get('dim')) ui.dim(true);
    if (Q.get('cam')) {
      const n = Q.get('cam').split(',').map(Number);
      setCam(V(n[0], n[1], n[2]), V(n[3], n[4], n[5]), n[6], n[7] || 0, 999);
      cam.pos.copy(cam.goal.pos); cam.target.copy(cam.goal.target); cam.fov = cam.goal.fov;
    }
    if (Q.get('cue')) { const n = Q.get('cue').split(',').map(Number); setCam(V(n[0], n[1], n[2]), V(n[3], n[4], n[5]), n[6], n[7] || 0, 999); cam.pos.copy(cam.goal.pos); cam.target.copy(cam.goal.target); cam.fov = cam.goal.fov; }
    renderFrozen();
    window.__ready = true; window.__loaded = true;
    return;
  }

  window.__loaded = true;
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);

// input
const app = document.getElementById('app');
app.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (!G.started) return;
  if (G.phase === 'title') return;
  if (G.phase === 'ready' || G.phase === 'cue') {
    e.preventDefault();
    onTap();
  }
}, { passive: false });

$('startBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  unlockAudio();
  startAmbience();
  startMatch();
});
$('againBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  unlockAudio();
  sfx.ui();
  startMatch();
});

boot().catch((err) => {
  console.error(err);
  const el = $('loading');
  if (el) el.innerHTML = '<div class="err">読み込みに失敗しました<br><small>' + err + '</small></div>';
});

function renderFrozen() {
  if (!P || !O) return;
  const T = window.__dbgT != null ? window.__dbgT : 0;
  poseActor(P, T, 10 + T);
  poseActor(O, T, 10 + T);
  world.update(10 + T, 0.016);
  if (DBG && Q.get('cam')) {
    const n = Q.get('cam').split(',').map(Number);
    setCam(V(n[0], n[1], n[2]), V(n[3], n[4], n[5]), n[6], n[7] || 0, 999);
    cam.pos.copy(cam.goal.pos); cam.target.copy(cam.goal.target); cam.fov = cam.goal.fov;
  }
  updateCam(0.016);
  renderer.render(scene, camera);
}
window.__renderFrozen = renderFrozen;

window.__THREE = THREE;
window.__api = {
  G, scene, camera, renderer, poseActor, resolve, startMatch, mats,
  get P() { return P; }, get O() { return O; },
  setT(t) { window.__dbgT = t; G.animT = t; renderFrozen(); },
  hold(v) { window.__dbgPaused = !!v; if (!v) G.lastTs = 0; },
  renderNow(t) {
    if (t != null) G.animT = t;
    const nowS = performance.now() / 1000;
    poseActor(P, G.animT, nowS);
    poseActor(O, G.animT, nowS);
    world.update(nowS, 0.016);
    updateCam(0.016);
    renderer.render(scene, camera);
  },
  forceCue() { clearTimeout(G.cueTimer); cue(); },
  freeze(v) { window.__dbgFrozen = v; },
  setCamNow(x, y, z, tx, ty, tz, fov, roll = 0) {
    setCam(V(x, y, z), V(tx, ty, tz), fov, roll, 999);
    cam.pos.copy(cam.goal.pos); cam.target.copy(cam.goal.target); cam.fov = cam.goal.fov; cam.roll = cam.goal.roll;
  },
  rootPosAt,
  cut() { onCut(); },
  trailAt(t) {
    if (G.fx.trail) { G.fx.trailT = t; G.fx.trail.material.uniforms.uProgress.value = clamp01(t / 0.22); G.fx.trail.material.uniforms.uOpacity.value = 1; }
    world.update(10 + window.__dbgT, 0.016);
    updateCam(0.016);
    renderer.render(scene, camera);
  },
  info() {
    const b = (a) => ({
      root: a.root.position.toArray().map(n => +n.toFixed(3)),
      kneeL: a.rig.bones.LeftLeg.getWorldPosition(new THREE.Vector3()).toArray().map(n => +n.toFixed(3)),
      kneeR: a.rig.bones.RightLeg.getWorldPosition(new THREE.Vector3()).toArray().map(n => +n.toFixed(3)),
      footL: a.rig.bones.LeftFoot.getWorldPosition(new THREE.Vector3()).toArray().map(n => +n.toFixed(3)),
      footR: a.rig.bones.RightFoot.getWorldPosition(new THREE.Vector3()).toArray().map(n => +n.toFixed(3)),
      hip: a.rig.bones.Hips.getWorldPosition(new THREE.Vector3()).toArray().map(n => +n.toFixed(3)),
      handR: a.rig.bones.RightHand.getWorldPosition(new THREE.Vector3()).toArray().map(n => +n.toFixed(3)),
      handL: a.rig.bones.LeftHand.getWorldPosition(new THREE.Vector3()).toArray().map(n => +n.toFixed(3)),
    });
    return { P: b(P), O: b(O), calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
  },
};
