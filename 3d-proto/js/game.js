import * as THREE from '../vendor/three.module.js';
import { createRenderer, buildWorld } from './scene.js';
import { loadCharacter } from './character.js';
import { makeMaterials, buildKatana, buildSaya, buildSparks, burstSparks, updateSparks } from './props.js';
import { resetPose, addPose, twoBoneIK, setWorldQuat, EASE, clamp01, lerp, smoothstep } from './rig.js';
import { initAudio, unlockAudio, sfx } from './audio.js';

const Q = new URLSearchParams(location.search);
const DBG = Q.has('dbg');

// ------------------------------------------------------------------ tuning
const CFG = {
  gap: 0.98,          // each fighter stands this far from centre
  cutOffset: 0.34,    // winner's cut moment (s after their reaction)
  drawStart: 0.07,
  drawEnd: 0.24,
  raiseEnd: 0.28,
  cutEnd: 0.36,
  followEnd: 0.72,
  idleReady: [1300, 4200],
  noReact: 1600,
  lunge: 0.92,
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// ------------------------------------------------------------------ three setup
const canvas = document.getElementById('gl');
const renderer = createRenderer(canvas);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.05, 120);
const world = buildWorld(scene);

const mats = makeMaterials(world.env);
mats.shadowTex = world.shadowTex;

let katanaProto = buildKatana(mats);
let sayaProto = buildSaya(mats);

// ------------------------------------------------------------------ camera rig
const cam = {
  pos: V(2.6, 1.95, 4.4), target: V(0, 1.2, 0), fov: 42, roll: 0,
  goal: { pos: V(2.6, 1.95, 4.4), target: V(0, 1.2, 0), fov: 42, roll: 0 },
  speed: 2.2,
  shake: 0,
};
function setCam(pos, target, fov, roll = 0) {
  cam.goal.pos.copy(pos); cam.goal.target.copy(target); cam.goal.fov = fov; cam.goal.roll = roll;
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
  cam.shake *= Math.exp(-dt * 9);
}

// ------------------------------------------------------------------ actors
function makeActor(char, isPlayer) {
  const a = {
    char, isPlayer, root: char.root, rig: char.rig,
    yaw: isPlayer ? Math.PI : 0,
    base: V(0, 0, isPlayer ? CFG.gap : -CFG.gap),
    forward: isPlayer ? V(0, 0, -1) : V(0, 0, 1),
    react: 0.3, outcome: 'lose', hitT: 1e9,
    feet: { L: V(), R: V() },
    footY: 0.118,
    lungeOffset: 0, stagger: 0,
    katana: katanaProto.clone(),
    saya: sayaProto.clone(),
    breathPhase: Math.random() * 6.28,
    fallDir: isPlayer ? 1 : 1,
  };
  // plant feet for the idle stance (world space)
  a.root.position.copy(a.base);
  a.root.rotation.y = a.yaw;
  a.root.updateMatrixWorld(true);
  const local = { L: V(0.17, 0, 0.16), R: V(-0.18, 0, -0.19) };
  a.feet.L.copy(a.root.localToWorld(local.L.clone()));
  a.feet.R.copy(a.root.localToWorld(local.R.clone()));
  a.feet.L.y = a.footY; a.feet.R.y = a.footY;

  scene.add(a.root);
  a.saya.position.set(0, 0, 0);
  char.holder.add(a.saya);
  scene.add(a.katana);
  a.katana.visible = true;

  a.shadow = char.shadow;
  scene.add(a.shadow);
  return a;
}

let P = null, O = null;

// ------------------------------------------------------------------ poses (torso / head only, limbs are IK)
const POSE = {
  stance: { Hips: [0, -16, 0], Spine: [3, 4, 0], Spine01: [2, 2, 0], neck: [2, -10, 0], Head: [-3, -6, 0], __hips: [0, -0.045, 0] },
  tense: { Hips: [0, -14, 0], Spine: [7, 6, 0], Spine01: [5, 3, 0], neck: [3, -8, 0], Head: [-6, -6, 0], __hips: [0, -0.10, 0] },
  draw: { Hips: [0, -20, 0], Spine: [6, -6, 0], Spine01: [4, -4, 0], neck: [2, 12, 0], Head: [-2, 14, 0], __hips: [0, -0.11, 0] },
  raise: { Hips: [0, -26, 0], Spine: [2, -16, 0], Spine01: [2, -10, 0], neck: [0, 26, 0], Head: [-4, 24, 0], __hips: [0, -0.13, 0] },
  cut: { Hips: [0, 6, 0], Spine: [16, 22, 0], Spine01: [10, 14, 0], neck: [-2, -18, 0], Head: [-8, -16, 0], __hips: [0, -0.17, 0] },
  follow: { Hips: [0, 12, 0], Spine: [20, 16, 0], Spine01: [12, 10, 0], neck: [0, -14, 0], Head: [-6, -12, 0], __hips: [0, -0.19, 0] },
  zanshin: { Hips: [0, -8, 0], Spine: [4, 6, 0], Spine01: [2, 4, 0], neck: [0, -4, 0], Head: [-4, -4, 0], __hips: [0, -0.06, 0] },
  hit: { Hips: [0, -6, 0], Spine: [-16, -10, 0], Spine01: [-12, -6, 0], neck: [-6, 6, 0], Head: [12, 6, 0], __hips: [0, -0.06, 0] },
  kneel: { Hips: [8, -6, 0], Spine: [26, -6, 0], Spine01: [18, -4, 0], neck: [10, 4, 0], Head: [16, 4, 0], __hips: [0, -0.42, -0.06] },
  fallen: { Hips: [14, -4, 0], Spine: [34, -4, 0], Spine01: [24, -2, 0], neck: [12, 0, 0], Head: [18, 0, 0], __hips: [0, -0.62, -0.10] },
};
function blend(a, b, t) {
  const out = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.forEach((k) => {
    const va = a[k] || [0, 0, 0], vb = b[k] || [0, 0, 0];
    out[k] = [va[0] + (vb[0] - va[0]) * t, va[1] + (vb[1] - va[1]) * t, va[2] + (vb[2] - va[2]) * t];
  });
  return out;
}
function addBreath(pose, t, amp = 1) {
  const s = Math.sin(t * 1.7) * amp;
  const out = {};
  for (const k in pose) out[k] = pose[k].slice();
  out.Spine = [(pose.Spine?.[0] || 0) + s * 0.9, (pose.Spine?.[1] || 0), (pose.Spine?.[2] || 0)];
  out.Spine01 = [(pose.Spine01?.[0] || 0) + s * 0.6, (pose.Spine01?.[1] || 0), (pose.Spine01?.[2] || 0)];
  const h = pose.__hips || [0, 0, 0];
  out.__hips = [h[0], h[1] + s * 0.004, h[2]];
  return out;
}

// ------------------------------------------------------------------ sword frames (root-local)
function basisQuat(dir, refUp = V(0, 0, 1)) {
  const y = dir.clone().normalize();
  let x = new THREE.Vector3().crossVectors(refUp, y);
  if (x.lengthSq() < 1e-6) x = new THREE.Vector3(1, 0, 0).cross(y);
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

const GRIP_T = 0.125;

function swordSheathedLocal(a) {
  // current saya transform in root-local space
  const wp = a.char.holder.getWorldPosition(new THREE.Vector3());
  const wq = a.char.holder.getWorldQuaternion(new THREE.Quaternion());
  const lp = a.root.worldToLocal(wp.clone());
  const lq = a.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq);
  return { pos: lp, quat: lq, dir: V(0, 1, 0).applyQuaternion(lq) };
}

const SW = {
  raised: { pos: V(-0.16, 1.20, 0.20), dir: V(-0.52, 0.82, -0.24).normalize() },
  cut: { pos: V(0.02, 1.02, 0.46), dir: V(0.34, -0.26, 0.90).normalize() },
  follow: { pos: V(0.19, 0.86, 0.30), dir: V(0.62, -0.62, 0.48).normalize() },
  zanshin: { pos: V(0.06, 0.92, 0.16), dir: V(0.42, -0.86, 0.28).normalize() },
};

function frameLerp(a, b, t) {
  return {
    pos: a.pos.clone().lerp(b.pos, t),
    quat: a.quat.clone().slerp(b.quat, t),
  };
}

// ------------------------------------------------------------------ per-actor animation
function animate(a, T, now) {
  const root = a.root;
  const isWinner = a.outcome === 'win';
  const hitT = a.hitT;          // anim time of the cut (set on resolve)
  const u = T - a.react;        // time since this fighter's reaction

  let pose = POSE.stance;
  let rootOffset = 0;           // forward metres
  let rootYaw = 0;
  let rootTiltX = 0, rootTiltZ = 0;
  let rootY = 0;
  let swordFrame = null;        // root-local {pos, quat}
  let guardActive = false;

  const sheathed = swordSheathedLocal(a);

  // ---------- not reacted yet: stand in 見合い
  if (u < 0 && T < hitT) {
    const tension = smoothstep(0.35, 0.02, -u);
    pose = blend(POSE.stance, POSE.tense, tension * 0.85);
    pose = addBreath(pose, now * 1.0 + a.breathPhase, 1 - tension * 0.7);
    swordFrame = { pos: sheathed.pos.clone(), quat: sheathed.quat.clone() };
  } else if (isWinner) {
    // ---------- winner timeline
    if (u < CFG.drawStart) {
      const k = EASE.inQuad(clamp01(u / CFG.drawStart));
      pose = blend(POSE.tense, POSE.draw, k);
      swordFrame = { pos: sheathed.pos.clone(), quat: sheathed.quat.clone() };
    } else if (u < CFG.drawEnd) {
      const k = EASE.outCubic(clamp01((u - CFG.drawStart) / (CFG.drawEnd - CFG.drawStart)));
      pose = POSE.draw;
      const slide = 0.60 * k;
      swordFrame = {
        pos: sheathed.pos.clone().addScaledVector(sheathed.dir, slide),
        quat: sheathed.quat.clone(),
      };
      if (k > 0.05 && !a.didDraw) { a.didDraw = true; sfx.draw(); }
    } else if (u < CFG.raiseEnd) {
      const k = EASE.outQuad(clamp01((u - CFG.drawEnd) / (CFG.raiseEnd - CFG.drawEnd)));
      pose = blend(POSE.draw, POSE.raise, k);
      const from = { pos: sheathed.pos.clone().addScaledVector(sheathed.dir, 0.60), quat: sheathed.quat.clone() };
      const to = { pos: SW.raised.pos, quat: basisQuat(SW.raised.dir) };
      swordFrame = frameLerp(from, to, k);
    } else if (u < CFG.cutEnd) {
      const k = EASE.inCubic(clamp01((u - CFG.raiseEnd) / (CFG.cutEnd - CFG.raiseEnd)));
      pose = blend(POSE.raise, POSE.cut, EASE.outQuad(clamp01((u - CFG.raiseEnd) / (CFG.cutEnd - CFG.raiseEnd)) * 1.15));
      const from = { pos: SW.raised.pos, quat: basisQuat(SW.raised.dir) };
      const to = { pos: SW.cut.pos, quat: basisQuat(SW.cut.dir) };
      swordFrame = frameLerp(from, to, k);
      rootOffset = CFG.lunge * EASE.inOutQuad(clamp01((u - CFG.raiseEnd + 0.02) / 0.16));
      if (u > CFG.raiseEnd + 0.02) sfx.swing();
    } else if (u < CFG.followEnd) {
      const k = EASE.outQuad(clamp01((u - CFG.cutEnd) / (CFG.followEnd - CFG.cutEnd)));
      pose = blend(POSE.cut, POSE.follow, k);
      const from = { pos: SW.cut.pos, quat: basisQuat(SW.cut.dir) };
      const to = { pos: SW.follow.pos, quat: basisQuat(SW.follow.dir) };
      swordFrame = frameLerp(from, to, k);
      rootOffset = CFG.lunge;
    } else {
      const k = EASE.outCubic(clamp01((u - CFG.followEnd) / 0.7));
      pose = blend(POSE.follow, POSE.zanshin, k);
      const from = { pos: SW.follow.pos, quat: basisQuat(SW.follow.dir) };
      const to = { pos: SW.zanshin.pos, quat: basisQuat(SW.zanshin.dir) };
      swordFrame = frameLerp(from, to, k);
      rootOffset = CFG.lunge;
    }
  } else {
    // ---------- loser timeline
    const hitAge = T - hitT;
    if (hitAge < -0.02) {
      // still waiting / starting their own draw, but slower than the cut
      if (u < CFG.drawStart) pose = POSE.tense;
      else {
        const k = clamp01((u - CFG.drawStart) / (CFG.drawEnd - CFG.drawStart));
        pose = blend(POSE.tense, POSE.draw, k);
      }
      const slide = 0.35 * clamp01((u - CFG.drawStart) / (CFG.drawEnd - CFG.drawStart));
      swordFrame = { pos: sheathed.pos.clone().addScaledVector(sheathed.dir, Math.max(0, slide)), quat: sheathed.quat.clone() };
    } else if (hitAge < 0.16) {
      const k = EASE.outQuad(clamp01(hitAge / 0.16));
      pose = blend(POSE.tense, POSE.hit, k);
      swordFrame = { pos: sheathed.pos.clone(), quat: sheathed.quat.clone() };
      rootOffset = -0.12 * k;
    } else if (hitAge < 1.0) {
      const k = EASE.inOutCubic(clamp01((hitAge - 0.16) / 0.84));
      pose = blend(POSE.hit, POSE.kneel, k);
      swordFrame = { pos: sheathed.pos.clone(), quat: sheathed.quat.clone() };
      rootOffset = -0.16 - 0.10 * k;
      if (k > 0.55 && !a.didFall) { a.didFall = true; sfx.fall(); }
    } else {
      const k = EASE.outCubic(clamp01((hitAge - 1.0) / 0.9));
      pose = blend(POSE.kneel, POSE.fallen, k);
      swordFrame = { pos: sheathed.pos.clone(), quat: sheathed.quat.clone() };
      rootOffset = -0.26;
      rootTiltX = 46 * k;
      rootY = -0.06 * k;
    }
  }

  // ---------- root transform
  a.lungeOffset = rootOffset;
  const wobble = (a.outcome === 'lose' && T > hitT) ? Math.sin((T - hitT) * 22) * Math.exp(-(T - hitT) * 3) * 0.02 : 0;
  root.position.copy(a.base).addScaledVector(a.forward, rootOffset + wobble);
  root.position.y = rootY;
  root.rotation.set(rootTiltX * Math.PI / 180, a.yaw, rootTiltZ);
  root.updateMatrixWorld(true);

  // ---------- torso pose
  resetPose(a.rig);
  if (!window.__nopose) addPose(a.rig, pose);
  root.updateMatrixWorld(true);

  // ---------- sword
  if (swordFrame) {
    const wp = root.localToWorld(swordFrame.pos.clone());
    const rq = root.getWorldQuaternion(new THREE.Quaternion());
    const wq = rq.multiply(swordFrame.quat.clone());
    a.katana.position.copy(wp);
    a.katana.quaternion.copy(wq);
  }

  // ---------- arms
  const bones = a.rig.bones;
  const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
  const gripLocal = swordFrame.pos.clone().addScaledVector(V(0, 1, 0).applyQuaternion(swordFrame.quat), GRIP_T);
  const gripWorld = root.localToWorld(gripLocal.clone());

  // left hand: holds the saya mouth in stance, pulls away during the cut
  const sayaMouthLocal = sheathed.pos.clone().addScaledVector(sheathed.dir, 0.30);
  const leftTargetLocal = sayaMouthLocal.clone();
  if (isWinner) {
    if (u > CFG.raiseEnd) leftTargetLocal.add(V(-0.16, 0.12, -0.16));
  } else if (T > hitT) {
    leftTargetLocal.add(V(-0.1, 0.05, -0.12));
  }
  const leftWorld = root.localToWorld(leftTargetLocal.clone());
  const leftPole = root.localToWorld(V(0.55, 1.0, -0.35));

  // right hand holds the grip
  const rightWorld = gripWorld;
  const rightPole = root.localToWorld(V(-0.55, 1.0, -0.25));

  if (window.__nopose) { root.updateMatrixWorld(true); return; }
  if (bones.RightArm) twoBoneIK(bones.RightArm, bones.RightForeArm, bones.RightHand, rightWorld, rightPole);
  if (bones.LeftArm) twoBoneIK(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, leftWorld, leftPole);
  a.ikInfo = {
    rT: rightWorld.toArray().map((v) => +v.toFixed(3)),
    rH: bones.RightHand ? bones.RightHand.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3)) : null,
    lT: leftWorld.toArray().map((v) => +v.toFixed(3)),
    lH: bones.LeftHand ? bones.LeftHand.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3)) : null,
    kat: a.katana.position.toArray().map((v) => +v.toFixed(3)),
    hip: root.position.toArray().map((v) => +v.toFixed(3)),
  };

  // ---------- legs
  const poleL = root.localToWorld(V(0, 0.9, 1.2));
  const poleR = root.localToWorld(V(0, 0.9, 1.2));
  if (bones.LeftUpLeg) twoBoneIK(bones.LeftUpLeg, bones.LeftLeg, bones.LeftFoot, a.feet.L, poleL);
  if (bones.RightUpLeg) twoBoneIK(bones.RightUpLeg, bones.RightLeg, bones.RightFoot, a.feet.R, poleR);

  // ---------- look at the opponent (yaw only, so the head never tips over)
  const headBone = bones.Head;
  if (headBone) {
    const opp = a.isPlayer ? O : P;
    const lookAt = opp.root.localToWorld(V(0, 1.45, 0));
    const hp = headBone.getWorldPosition(new THREE.Vector3());
    const dirWorld = lookAt.sub(hp).normalize();
    const parentQ = headBone.parent.getWorldQuaternion(new THREE.Quaternion());
    const dLocal = dirWorld.applyQuaternion(parentQ.clone().invert());
    let yaw = Math.atan2(dLocal.x, dLocal.z);
    yaw = Math.max(-0.75, Math.min(0.75, yaw));
    headBone.rotateY(yaw);
    headBone.updateMatrixWorld(true);
  }

  // shadow follows
  a.shadow.position.set(root.position.x, 0.012, root.position.z);
  const sc = 1 + (root.position.y < 0 ? -root.position.y : 0);
  a.shadow.scale.setScalar(sc);
}

// ------------------------------------------------------------------ game state
const G = {
  phase: 'loading',
  cueAt: null,
  animT: 0,
  playerMs: null,
  oppMs: null,
  foul: false,
  winner: null,
  cutT: null,
  timeScale: 1,
  resultShown: false,
  started: false,
  score: { p: 0, o: 0 },
  lastTs: 0,
  fx: { trail: null, trailT: 999 },
};

function setPhase(p) { G.phase = p; }

function resetMatch() {
  [P, O].forEach((a) => {
    a.react = 0.3; a.outcome = 'lose'; a.didDraw = false; a.didFall = false; a.hitT = 1e9;
    a.katana.visible = true;
  });
  G.animT = 0; G.playerMs = null; G.oppMs = null; G.foul = false;
  G.winner = null; G.cutT = null; G.timeScale = 1; G.resultShown = false; G.cutDone = false;
  clearTimeout(G.resultTimer);
  if (G.fx.trail) { scene.remove(G.fx.trail); G.fx.trail.geometry.dispose(); G.fx.trail = null; }
  // reset feet
  [P, O].forEach((a) => {
    const local = { L: V(0.17, 0, 0.16), R: V(-0.18, 0, -0.19) };
    a.root.position.copy(a.base); a.root.rotation.set(0, a.yaw, 0); a.root.updateMatrixWorld(true);
    a.feet.L.copy(a.root.localToWorld(local.L.clone())); a.feet.L.y = a.footY;
    a.feet.R.copy(a.root.localToWorld(local.R.clone())); a.feet.R.y = a.footY;
  });
}

function startMatch() {
  resetMatch();
  ui.hide('result');
  ui.hide('title');
  document.querySelector('.score').style.opacity = '1';
  setPhase('ready');
  ui.showBrush('miai', true);
  ui.hint('合図が出たらタップ');
  setCam(V(0.92, 1.58, 2.85), V(0.0, 1.26, -0.30), 42, 0);
  cam.speed = 1.5;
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
  cam.shake = 0.05;
  setCam(V(0.78, 1.62, 2.35), V(0.0, 1.22, -0.40), 36, 0);
  cam.speed = 6;
  G.animT = 0;
  // opponent reaction
  const skill = 0.22 + Math.random() * 0.20;      // 220-420 ms
  const foulChance = 0.06;
  G.oppMs = Math.round(skill * 1000);
  G.oppFoul = Math.random() < foulChance;
  aTimer = setTimeout(() => { if (G.phase === 'cue') resolve(null, false); }, CFG.noReact);
}

let aTimer = null;

function onTap() {
  if (G.phase === 'ready') { resolve(performance.now() - 0, true); return; }
  if (G.phase === 'cue') { resolve(performance.now() - G.cueAt, false); return; }
}

function resolve(playerMs, foul) {
  clearTimeout(aTimer);
  if (G.phase !== 'cue' && G.phase !== 'ready') return;
  ui.hideBrush();
  G.foul = !!foul || !!G.oppFoul;
  if (foul) {
    G.playerMs = null;
    G.winner = 'o';
  } else if (G.oppFoul) {
    G.playerMs = Math.round(playerMs || 0);
    G.winner = 'p';
  } else if (playerMs == null) {
    G.playerMs = null; G.winner = 'o';
  } else {
    G.playerMs = Math.round(playerMs);
    G.winner = G.playerMs <= G.oppMs ? 'p' : 'o';
  }
  // reaction times in animation seconds
  const pReact = G.playerMs != null ? Math.min(G.playerMs / 1000, 1.2) : 2.0;
  const oReact = G.oppFoul ? 2.0 : Math.min(G.oppMs / 1000, 1.2);
  P.react = pReact;
  O.react = oReact;
  P.outcome = G.winner === 'p' ? 'win' : 'lose';
  O.outcome = G.winner === 'o' ? 'win' : 'lose';
  const winReact = G.winner === 'p' ? P.react : O.react;
  G.cutT = winReact + CFG.cutOffset;
  P.hitT = G.cutT; O.hitT = G.cutT;

  setPhase('strike');
  G.animT = Math.min(P.react, O.react) * 0.9;
  setCam(V(1.75, 1.52, 2.75), V(0.0, 1.05, -0.45), 46, -0.03);
  cam.speed = 2.6;
  ui.showTimes(G.playerMs, G.oppMs, G.foul);
}

// ------------------------------------------------------------------ UI bridge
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
  showTimes(p, o, foul) {
    $('liveTimes').innerHTML = `
      <span class="you">YOU ${p == null ? (foul ? 'お手付き' : '—') : p + 'ms'}</span>
      <span class="vs">vs</span>
      <span class="opp">敵 ${o}ms</span>`;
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

// ------------------------------------------------------------------ loop
function frame(ts) {
  requestAnimationFrame(frame);
  const rawDt = (ts - (G.lastTs || ts - 16)) / 1000;
  const dt = Math.min(rawDt, 0.05);
  G.lastTs = ts;
  const now = ts / 1000;

  if (DBG && window.__dbg) {
    // frozen debug frame
  } else if (G.phase === 'strike') {
    // slow motion around the cut
    const targetScale = (G.animT > G.cutT - 0.03 && G.animT < G.cutT + 0.22) ? 0.32 : 1;
    G.timeScale += (targetScale - G.timeScale) * Math.min(1, dt * 12);
    G.animT += dt * G.timeScale;
  } else if (G.phase === 'result') {
    G.animT += dt;
  }

  if (P && O) {
    const T = DBG && window.__dbgT != null ? window.__dbgT : G.animT;
    animate(P, T, now);
    animate(O, T, now);
    if (G.phase === 'strike' && G.cutT != null) {
      if (T > G.cutT && !G.cutDone) { onCut(); G.cutDone = true; }

      if (!DBG && T > G.cutT + 0.1) {
        // camera drifts down to the fallen fighter
        setCam(V(1.95, 1.72, 3.05), V(0.0, 0.85, -0.50), 46, -0.012);
        cam.speed = 1.2;
      }
    }
  }
  updateSparks(spark, dt);
  if (G.fx.trail) {
    G.fx.trailT += dt;
    const m = G.fx.trail.material;
    if (DBG) { m.uniforms.uProgress.value = 1; m.uniforms.uOpacity.value = 0.8; }
    else {
      m.uniforms.uProgress.value = clamp01(G.fx.trailT / 0.11);
      m.uniforms.uOpacity.value = clamp01(1 - (G.fx.trailT - 0.09) / 0.45);
    }
    if (!DBG && G.fx.trailT > 0.9) { scene.remove(G.fx.trail); G.fx.trail = null; }
  }
  world.update(now);
  updateCam(Math.max(dt, Math.min(rawDt, 0.2)));
  renderer.render(scene, camera);
}

function showResultNow() {
  const win = G.winner === 'p';
  if (win) { G.score.p++; sfx.win(); } else { G.score.o++; sfx.lose(); }
  $('hudScore').textContent = `${G.score.p} - ${G.score.o}`;
  const diff = (G.playerMs != null && G.oppMs != null) ? G.playerMs - G.oppMs : null;
  ui.showResult(win, G.playerMs, G.oppMs, G.foul, diff);
  setPhase('result');
  setCam(V(1.95, 1.78, 3.2), V(0.0, 0.92, -0.45), 46, 0);
  cam.speed = 1.4;
}

const spark = buildSparks(110);
scene.add(spark.points);

let trailBuilder = null;

function onCut() {
  const w = G.winner === 'p' ? P : O;
  const l = G.winner === 'p' ? O : P;
  sfx.cut();
  setTimeout(() => sfx.hit(), 60);
  // real-time (not animation-clock) so slow devices still reach the result
  clearTimeout(G.resultTimer);
  G.resultTimer = setTimeout(() => { if (!G.resultShown) { G.resultShown = true; showResultNow(); } }, 1900);
  cam.shake = 0.09;
  // impact point: the loser's chest
  const lp = l.root.localToWorld(V(0, 1.25, 0));
  burstSparks(spark, lp, w.forward.clone().negate(), 70, 1.1);
  buildTrail(w);
}

function buildTrail(a) {
  const seg = 30;
  const originLocal = SW.raised.pos;
  const q0 = basisQuat(SW.raised.dir);
  const q1 = basisQuat(SW.cut.dir);
  const origin = a.root.localToWorld(originLocal.clone());
  const rootQ = a.root.getWorldQuaternion(new THREE.Quaternion());
  const pos = [];
  const uvs = [];
  const idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const q = q0.clone().slerp(q1, t);
    const dir = V(0, 1, 0).applyQuaternion(q).applyQuaternion(rootQ);
    const r0 = 0.22, r1 = 0.78 + 0.1 * t;
    const pIn = origin.clone().addScaledVector(dir, r0);
    const pOut = origin.clone().addScaledVector(dir, r1);
    pos.push(pIn.x, pIn.y, pIn.z, pOut.x, pOut.y, pOut.z);
    uvs.push(t, 0, t, 1);
  }
  for (let i = 0; i < seg; i++) {
    const a0 = i * 2, b0 = i * 2 + 1, a1 = a0 + 2, b1 = b0 + 2;
    idx.push(a0, a1, b1, a0, b1, b0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uProgress: { value: 0 }, uOpacity: { value: 1 }, uTime: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `
      uniform float uProgress; uniform float uOpacity; varying vec2 vUv;
      void main(){
        float t = vUv.x; float e = vUv.y;
        float head = smoothstep(uProgress + 0.06, uProgress - 0.10, t);
        float tail = pow(1.0 - clamp((uProgress - t) / 0.75, 0.0, 1.0), 1.6);
        float core = pow(e, 3.0);
        float glow = pow(1.0 - abs(e - 0.8), 8.0);
        vec3 col = mix(vec3(0.4,0.62,1.0), vec3(1.0,0.98,0.9), core);
        float a = (core * 1.4 + glow * 0.9 + 0.12) * head * tail * uOpacity;
        gl_FragColor = vec4(col * (1.2 + 2.0 * core), a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  scene.add(mesh);
  G.fx.trail = mesh;
  G.fx.trailT = 0;
}

// ------------------------------------------------------------------ boot
async function boot() {
  const chars = await Promise.all([
    loadCharacter('samurai', mats),
    loadCharacter('kunoichi', mats),
  ]);
  P = makeActor(chars[0], true);
  O = makeActor(chars[1], false);
  O.root.scale.setScalar(0.97);
  resetMatch();
  // force shader compilation (and the sword-cut hook) before the first visible frame
  renderer.compile(scene, camera);
  [P, O].forEach((a) => { if (a.char.bodyMesh) a.char.bodyMesh.material.needsUpdate = true; });
  renderer.compile(scene, camera);
  setPhase('title');
  $('loading').classList.add('hidden');
  $('title').classList.remove('hidden');
  document.querySelector('.score').style.opacity = '0';
  setCam(V(2.35, 1.85, 4.2), V(0, 1.15, -0.05), 42, 0);
  cam.speed = 1.2;
  // pre-warm one frame so the first tap is instant
  animate(P, 0, 0); animate(O, 0, 0);
  requestAnimationFrame(frame);
  if (DBG) {
    G.winner = Q.get('w') || 'p';
    P.outcome = G.winner === 'p' ? 'win' : 'lose';
    O.outcome = G.winner === 'p' ? 'lose' : 'win';
    P.react = 0.22; O.react = 0.30;
    G.cutT = 0.56; P.hitT = 0.56; O.hitT = 0.56;
    G.playerMs = 220; G.oppMs = 300;
    setPhase('strike');
    G.resultShown = true; G.cutDone = true;
    $('title').classList.add('hidden');
    $('loading').classList.add('hidden');
    window.__dbgT = 0;
    if (Q.get('cam')) {
      const n = Q.get('cam').split(',').map(Number);
      setCam(V(n[0], n[1], n[2]), V(n[3], n[4], n[5]), n[6], n[7] || 0);
      cam.pos.copy(cam.goal.pos); cam.target.copy(cam.goal.target); cam.fov = cam.goal.fov;
    }
    if (Q.get('fx')) { setTimeout(() => { onCut(); }, 300); }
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

window.__THREE = THREE;
window.__api = {
  G, scene, camera, renderer, animate, resolve, startMatch, mats,
  get P() { return P; }, get O() { return O; },
  setT(t) { window.__dbgT = t; },
  setCamNow(x, y, z, tx, ty, tz, fov, roll = 0) {
    setCam(V(x, y, z), V(tx, ty, tz), fov, roll);
    cam.pos.copy(cam.goal.pos); cam.target.copy(cam.goal.target); cam.fov = cam.goal.fov; cam.roll = cam.goal.roll;
  },
  setCamGoal(x, y, z, tx, ty, tz, fov, roll = 0) { setCam(V(x, y, z), V(tx, ty, tz), fov, roll); },
  setWinner(w) {
    G.winner = w;
    P.outcome = w === 'p' ? 'win' : 'lose';
    O.outcome = w === 'p' ? 'lose' : 'win';
    P.hitT = 0.56; O.hitT = 0.56;
  },
  fire() { onCut(); },
};
