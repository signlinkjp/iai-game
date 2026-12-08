import * as THREE from '../vendor/three.module.js';
import { createRenderer, buildWorld, STAGES } from './scene.js';
import { makeMaterials, buildKatana, buildSaya, buildSparks, burstSparks, updateSparks } from './props.js';
import { createFighter, preload as preloadFighter, hasModel } from './character.js';
import { FIGHTERS, normalizeFighter, normalizeColor } from './fighter-config.js';
import { resetPose, twoBoneIK, setWorldQuat, EASE, clamp01, lerp, smoothstep } from './rig.js';
import { applyClip, loadClips, restWorld } from './mixamo.js';

// ============================================================================
// IAI!! 3D stage
//
// The app (index.html) owns every rule, timer, sound, language and the online
// transport. This module only *shows* them: it listens to the game through the
// small API at the bottom (show / idle / cue / round / result / hide) and plays
// the moonlit duel. Reaction times come from the app, so the verdict timing is
// never decided here.
// ============================================================================

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;

/** 撮影・E2E用の舞台固定: ?stage=snow / window.IAI_STAGE_THEME */
function resolveStageLock() {
  try {
    const q = new URLSearchParams(location.search).get('stage');
    const pick = [q, window.IAI_STAGE_THEME].find((s) => STAGES.includes(s));
    return pick || null;
  } catch (err) {
    return null;
  }
}

const CFG = {
  gap: 0.86,              // each fighter stands this far either side of centre
  // 見合いの構図: 体は正面寄りに開き（真横π/2より正面0.34rad側＝約20°）、胸を
  // 画面へ向けつつ相手へ35〜40°（standOpen + stance.chestTurn）。顔と首だけが
  // 相手を向いて睨み合う。
  standOpen: 0.34,
  neckShare: 0.42,        // 相手を見るヨー回転のうち首が受け持つ割合
  lookClamp: 1.32,        // 首＋頭で曲げる上限（rad, 約76°）
  reactSlowMo: 0.34,
  drawStart: 0.055,
  drawEnd: 0.185,
  raiseEnd: 0.252,
  cutEnd: 0.322,
  followEnd: 0.46,
  idleBreath: 1.0,
  trailLife: 1.1,
};

// 被弾の仰け反り (Great Sword Impact, 0.67s) を、倒れと、かわす側の反射にどう重ねるか。
// 倒れ(Great Sword Death 系)の0秒目はまだ立ち姿なので、切り口の瞬間に仰け反りだけを
// 0.46秒かけて薄く重ね、脚が崩れ始めるまでに抜く（足が床にめりこまないように）。
const RECOIL = { out: 0.46, weight: 0.85, flinch: 0.55 };

// keyframe helper ------------------------------------------------------------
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

// ============================================================================
// Pose curves (degrees, additive on the rest pose)
// ============================================================================

/**
 * 右側（P2/CPU）の見合いの構え: Build 17 の踏み込み（`feet` / `rootShift` /
 * 内脚・外脚の膝）を使わず、モデル本来の足の間隔で自然に立つ。上体の開き・
 * 胸の向き・相手を睨む首と顔・腰の鞘に添える手は左側と同じに保つ。
 * 左側（P1）は `FIGHTERS[...].stance` の非対称の踏み込みをそのまま使う。
 */
function plainStand(st) {
  return Object.assign({}, st, {
    feet: null, knees: null, rootShift: null,
    drop: 0, pitch: 0, yaw: 0, toe: 0, kneeOut: 0,
  });
}

function baseBody() {
  return {
    hipDrop: -0.045, hipPitch: 2, hipYaw: 0, hipRoll: 0,
    s2P: 2, s2Y: 0, s1P: 1, s1Y: 0, sP: 1, sY: 0, sR: 0,
    chestP: 0, chestY: 0, neckP: 0, neckY: 0, headP: 0, headY: 0,
    shL: 0, shR: 0, breath: 1, sway: 0,
  };
}

function winnerBody(u) {
  const b = baseBody();
  b.hipDrop = kf(u, [
    [-3, -0.06], [0.0, -0.06], [0.055, -0.10], [0.185, -0.075], [0.252, -0.035],
    [0.322, -0.155], [0.46, -0.185], [0.62, -0.09], [0.95, -0.06], [2.6, -0.055],
  ]);
  b.hipPitch = kf(u, [[-3, 2], [0.0, 2], [0.055, 6], [0.185, 3], [0.252, -2], [0.322, 13], [0.46, 18], [0.72, 8], [1.1, 4], [2.6, 3]]);
  b.hipYaw = kf(u, [[-3, 0], [0.0, 0], [0.055, 9], [0.185, 5], [0.252, -2], [0.322, -18], [0.46, -24], [0.75, -9], [1.2, -3], [2.6, -2]]);
  b.hipRoll = kf(u, [[-3, 0], [0.055, -2.5], [0.252, 1], [0.322, 3], [0.46, 4], [0.9, 0], [2.6, 0]]);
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
  b.breath = kf(u, [[-3, 1], [0.0, 1], [0.055, 0], [0.6, 0], [2.6, 0.9]]);
  return b;
}

function loserBody(u, hitAge, flinch = 1) {
  const b = baseBody();
  if (hitAge < 0) {
    // waiting, and flinching when the cue comes
    const k = clamp01(u / 0.3);
    const startle = smoothstep(0, 0.05, u) * (1 - smoothstep(0.09, 0.24, u)) * flinch;
    b.hipDrop = -0.075 - 0.025 * k - 0.014 * startle;
    b.hipPitch = 3 + 2 * k + 1.5 * startle;
    b.hipYaw = 5 * k;
    b.s2Y = 2 * k; b.s1Y = 2 * k; b.sY = 3 * k;
    b.headP = -2.5 * startle;
    return b;
  }
  const h = smoothstep(0, 0.12, hitAge);
  const k = smoothstep(0.08, 0.62, hitAge);
  // 斬られた後は腰から崩れ落ち、膝が折れて床に沈む（足だけが立って残らない）
  b.hipDrop = -0.075 - 0.03 * h - 0.575 * k;
  b.hipPitch = 2 - 12 * h + 32 * k;
  b.hipYaw = 4 - 22 * h + 30 * k;
  b.hipRoll = 3 * h - 8 * k;
  b.s2P = 1 - 7 * h + 11 * k;
  b.s2Y = 2 - 7 * h + 9 * k;
  b.s1P = 1 - 9 * h + 13 * k;
  b.s1Y = 2 - 7 * h + 10 * k;
  b.sP = 0 - 10 * h + 15 * k;
  b.sY = 0 - 8 * h + 11 * k;
  b.sR = 3 * h - 6 * k;
  b.chestP = -9 * h + 13 * k;
  b.chestY = -4 * h + 5 * k;
  b.neckP = 9 * h + 14 * k;
  b.headP = 11 * h + 16 * k;
  b.shL = 3 * h;
  b.shR = -5 * h;
  b.breath = 1 - h;
  return b;
}

// ============================================================================
// Sword frames (root-local)
// ============================================================================
const SW = {
  raised: { p: V(-0.20, 1.60, -0.20), d: V(-0.38, 0.80, -0.46) },
  cut: { p: V(0.00, 1.12, 0.42), d: V(0.18, -0.20, 0.945) },
  follow: { p: V(0.13, 1.06, 0.30), d: V(0.60, -0.28, 0.75) },
  zan: { p: V(0.08, 0.99, 0.215), d: V(0.52, -0.76, 0.38) },
};
const GRIP = 0.130;
const LEFT_GRIP = 0.075;
const CAM_REF = V(0, 0, 1);
const UP = V(0, 1, 0);

function qFromDir(d, ref = CAM_REF) {
  const y = d.clone().normalize();
  let x = ref.clone().addScaledVector(y, -ref.dot(y));
  if (x.lengthSq() < 1e-5) x = V(1, 0, 0);
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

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

function swordFrame(a, u, s) {
  if (a.weaponMount === 'back') return backSwordFrame(a, u, s);
  if (a.noDraw) {
    // foul round: the sword never leaves the scabbard
    return { p: s.pos.clone().addScaledVector(s.dir, GRIP), d: s.dir.clone(), slide: 0, fromSaya: true };
  }
  if (u <= CFG.drawStart) {
    return { p: s.pos.clone().addScaledVector(s.dir, GRIP), d: s.dir.clone(), slide: 0, fromSaya: true };
  }
  if (u < CFG.drawEnd) {
    const k = EASE.outCubic(clamp01((u - CFG.drawStart) / (CFG.drawEnd - CFG.drawStart)));
    const slide = 0.62 * k;
    const p = s.pos.clone().addScaledVector(s.dir, GRIP - slide);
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

// Back-mounted short sword. Remain on sheath axis until blade is clear.
function backSwordFrame(a, u, s) {
  const travel = a.drawLength || 0.38;
  const slide = a.noDraw ? 0 : travel * smoothstep(CFG.drawStart, CFG.drawEnd, u);
  const pulled = s.pos.clone().addScaledVector(s.dir, GRIP - slide);
  if (a.noDraw || u <= CFG.drawEnd) return { p: pulled, d: s.dir.clone(), slide, fromSaya: true };
  if (u <= CFG.raiseEnd) {
    const k = smoothstep(CFG.drawEnd, CFG.raiseEnd, u);
    const q = s.quat.clone().slerp(qFromDir(localToWorldDir(a, SW.raised.d)), k);
    return { p: pulled.lerp(a.root.localToWorld(SW.raised.p.clone()), k), d: V(0, 1, 0).applyQuaternion(q), slide: travel, fromSaya: false };
  }
  for (const [t0,A,t1,B] of [[CFG.raiseEnd,SW.raised,CFG.cutEnd,SW.cut],[CFG.cutEnd,SW.cut,CFG.followEnd,SW.follow],[CFG.followEnd,SW.follow,0.9,SW.zan]]) {
    if (u > t1) continue;
    const k = smoothstep(t0,t1,u);
    const q = qFromDir(localToWorldDir(a,A.d)).slerp(qFromDir(localToWorldDir(a,B.d)),k);
    return { p: a.root.localToWorld(A.p.clone().lerp(B.p,k)), d: V(0,1,0).applyQuaternion(q), slide:travel, fromSaya:false };
  }
  return { p:a.root.localToWorld(SW.zan.p.clone()), d:localToWorldDir(a,SW.zan.d), slide:travel, fromSaya:false };
}

// ============================================================================
// Actor
// ============================================================================
class Actor {
  constructor(model, opts) {
    const { seat, left, gap, depth, scale } = opts;
    this.seat = seat;
    this.left = left;
    this.model = model;
    this.char = model;
    this.fighter = model.fighter;
    this.root = model.root;
    this.rig = model.rig;
    this.yaw = left ? Math.PI / 2 : -Math.PI / 2;
    // 見合いでは体を画面側へ開く。斬撃・踏み込みの軸 (yaw) は相手方向のまま。
    this.standYaw = (left ? 1 : -1) * CFG.standOpen;
    this.bodyYaw = this.standYaw;
    this.base = V(left ? -gap : gap, 0, depth || 0);
    this.forward = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
    this.side = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
    this.standForward = V(Math.sin(this.standYaw), 0, Math.cos(this.standYaw)).normalize();
    this.standSide = V(Math.cos(this.standYaw), 0, -Math.sin(this.standYaw)).normalize();

    this.root.position.copy(this.base);
    this.root.rotation.set(0, this.standYaw, 0);
    this.root.scale.setScalar((scale || 1) * (FIGHTERS[this.fighter]?.scale || 1));
    this.root.updateMatrixWorld(true);

    // hips height in the model's own metres (the GLB armature carries a 0.01
    // scale, so bone-local numbers are centimetres): used to land a Mixamo fall
    const hipsW = this.rig.bones.Hips.getWorldPosition(new THREE.Vector3());
    this.hipsY = hipsW.y - this.root.position.y;

    const fL = this.root.worldToLocal(this.rig.bones.LeftFoot.getWorldPosition(new THREE.Vector3()));
    const fR = this.root.worldToLocal(this.rig.bones.RightFoot.getWorldPosition(new THREE.Vector3()));
    this.footQ = {
      L: this.rig.bones.LeftFoot.getWorldQuaternion(new THREE.Quaternion()),
      R: this.rig.bones.RightFoot.getWorldQuaternion(new THREE.Quaternion()),
    };
    this.footY = fL.y;
    const feetLocal = { L: V(fL.x, this.footY, fL.z), R: V(fR.x, this.footY, fR.z) };
    this.feetLocal = feetLocal;
    this.feetHome = {
      L: this.root.localToWorld(feetLocal.L.clone()),
      R: this.root.localToWorld(feetLocal.R.clone()),
    };
    // 構えを引き算で作り直せるよう、素の立ち位置を控えておく
    this.feetRest = { L: this.feetHome.L.clone(), R: this.feetHome.R.clone() };
    // 見合いの構えは「内脚＝相手側／外脚＝外側」で決める。どちらの脚が内側かは
    // 体の向きから一度だけ判定する（左右どちらの席でも鏡像になる）。
    const sideOf = (p) => p.clone().sub(this.base).dot(this.standSide);
    this.innerSide = sideOf(this.feetRest.L) >= sideOf(this.feetRest.R) ? 'L' : 'R';
    this.legRole = { L: this.innerSide === 'L' ? 'inner' : 'outer', R: this.innerSide === 'R' ? 'inner' : 'outer' };
    this.footQRest = { L: this.footQ.L.clone(), R: this.footQ.R.clone() };
    this.toeRest = {};
    for (const side of ['L', 'R']) {
      const toeB = this.rig.bones[side + 'ToeBase'];   // 足先の向き（素の姿勢）
      if (!toeB) { this.toeRest[side] = null; continue; }
      toeB.updateMatrixWorld(true);
      const d = toeB.getWorldPosition(new THREE.Vector3()).sub(this.feetRest[side]);
      d.y = 0;
      this.toeRest[side] = d.lengthSq() > 1e-6 ? d.normalize() : null;
    }
    // 見合いの構え: 左（P1）は Build 17 の非対称の踏み込み、右（P2/CPU）は
    // 素の足の間隔で自然に立つ立ち姿（足元だけ元に戻し、上体と手元は共通）。
    const baseStance = (FIGHTERS[this.fighter] && FIGHTERS[this.fighter].stance)
      || { drop: 0, pitch: 0, yaw: 0, leftHand: 'saya' };
    this.stance = left ? baseStance : plainStand(baseStance);
    // 足の向きは体の向きに付いていく（見合い→斬撃で体が回るため）: 構えの足は
    // applyStanceFeet が体ローカルに焼き込む。
    this.applyStanceFeet();
    this.feet = { L: this.feetHome.L.clone(), R: this.feetHome.R.clone() };

    this.saya = model.saya;
    this.saya.visible = !!model.showSaya;
    this.katana = model.katana;
    this.katana.visible = !model.hideSwordAtRest;
    this.hideSwordAtRest = !!model.hideSwordAtRest;

    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 1.06),
      new THREE.MeshBasicMaterial({ map: opts.shadowTex, transparent: true, depthWrite: false, opacity: 0.62 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.014;
    this.shadow.renderOrder = 2;

    this.steps = [];
    this.mode = 'idle';
    this.react = 1e9;
    this.hitAt = 1e9;
    this.foe = null;
    this.breathPhase = left ? 0.6 : 2.3;
    this.lunge = 1;
    this.noDraw = false;
    this.dropFrom = null;
    this.sword = null;
    this.outcome = 'lose';
    const fcfg = FIGHTERS[this.fighter] || {};
    this.weaponMount = fcfg.weaponMount || 'hip';
    this.drawLength = fcfg.shortBlade ? fcfg.shortBlade.bladeLen + 0.04 : 0.62;
    this.stanceClip = fcfg.stanceClip || 'idle';
    this.slashClip = fcfg.slashClip || 'slashGreat';
    this.deathClip = fcfg.deathClip || 'deathBack';
    this.impactClip = fcfg.impactClip || 'impact';
    this.sheathStart = null;
  }

  /** 構えの数字を外部（確認撮影のプローブ）から差し替えられるようにする */
  setStance(st) {
    this.stance = Object.assign({}, this.stance, st || {});
    this.applyStanceFeet();
    this.feet.L.copy(this.feetHome.L);
    this.feet.R.copy(this.feetHome.R);
  }

  /**
   * 見合いの足: 内脚（相手側）を前へ踏み出し、外脚は斜め後ろ外へ長く伸ばす。
   * 何度呼んでも同じ結果になる（足は素の立ち位置 rather than 前回の値から作る）。
   * 数字は体ローカルのメートル: `a` = 相手方向、`b` = 画面（カメラ）方向、`yaw` = つま先の向き[度]。
   */
  applyStanceFeet() {
    const st = this.stance || {};
    const feet = st.feet || null;
    const inw = this.standSide.clone().multiplyScalar(this.left ? 1 : -1);
    const cam = this.standForward.clone();
    const place = { L: null, R: null };
    for (const side of ['L', 'R']) {
      const d = feet && feet[this.legRole ? this.legRole[side] : (side === 'L' ? 'inner' : 'outer')];
      const rest = this.feetRest ? this.feetRest[side] : this.feetHome[side];
      if (d) {
        place[side] = V(this.base.x, this.footY, this.base.z)
          .addScaledVector(inw, d.a || 0).addScaledVector(cam, d.b || 0);
      } else {
        place[side] = rest.clone();
      }
      place[side].y = this.footY;
    }
    this.stanceFeet = place;
    this.feetHome.L.copy(place.L);
    this.feetHome.R.copy(place.R);

    // つま先の向き: 素の足の向きから、指定した heading へ水平に回す
    const quatBy = new THREE.Quaternion().setFromAxisAngle(UP, this.standYaw);
    const invStand = quatBy.clone().invert();
    this.footQLocal = this.footQLocal || {};
    for (const side of ['L', 'R']) {
      const role = this.legRole ? this.legRole[side] : 'inner';
      const d = feet && feet[role];
      const q0 = (this.footQRest ? this.footQRest[side] : this.footQ[side]).clone();
      const toe0 = this.toeRest && this.toeRest[side];
      if (d && typeof d.yaw === 'number' && toe0) {
        const yaw = d.yaw * DEG;
        const want = cam.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(inw, Math.sin(yaw)).normalize();
        const from = Math.atan2(toe0.x, toe0.z);
        const to = Math.atan2(want.x, want.z);
        let delta = to - from;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        q0.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, delta));
      }
      this.footQ[side] = q0;
      this.footQLocal[side] = invStand.clone().multiply(q0);
    }
  }

  bond(foe) { this.foe = foe; }

  home() {
    this.mode = 'idle';
    this.react = 1e9;
    this.hitAt = 1e9;
    this.outcome = 'lose';
    this.noDraw = false;
    this.steps = [];
    this.feet.L.copy(this.feetHome.L);
    this.feet.R.copy(this.feetHome.R);
    this.katana.visible = !this.hideSwordAtRest;
    this.katana.position.set(0, 0, 0);
    this.dropFrom = null;
    this.sheathStart = null;
    this.gripLocal = null;
    this.root.position.copy(this.base);
    this.bodyYaw = this.standYaw;
    this.root.rotation.set(0, this.standYaw, 0);
  }

  dispose() {
    if (this.char && this.char.dispose) this.char.dispose();
    if (this.shadow) {
      this.shadow.geometry.dispose();
      this.shadow.material.dispose();
    }
    if (this.katana) {
      if (this.katana.parent) this.katana.parent.remove(this.katana);
    }
  }
}

// ============================================================================
// Stage
// ============================================================================
export class Stage3D {
  constructor(opts = {}) {
    this.canvas = opts.canvas || document.getElementById('stage3d');
    this.stageEl = opts.stageEl || document.querySelector('.samurai-stage');
    this.ready = false;
    this.active = false;
    this.phase = 'idle';
    this.mode = 'battle';      // 'battle' | 'title' (title + opening share the stage)
    this.titleT = 0;
    this.lastTitleAt = 0;
    this.actors = [];
    this.cast = [];
    this.T = 0;
    this.timeScale = 1;
    this.cutDone = false;
    this.cutAt = null;
    this.final = false;
    this.fx = { trail: null, trailT: 0 };
    this.quality = opts.quality || 'auto';
    this.stageId = null;
    this.stageLock = null;
    this.lastTs = 0;
    this.rafId = 0;
    this.paused = false;
    this.onError = opts.onError || (() => {});
  }

  // ---------------------------------------------------------------- setup
  async load(onProgress) {
    if (!this.canvas) throw new Error('stage3d canvas missing');
    try {
      this.renderer = createRenderer(this.canvas);
    } catch (err) {
      throw new Error('WebGL unavailable: ' + err.message);
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.05, 160);
    this.world = buildWorld(this.scene, this.renderer);
    this.stageLock = resolveStageLock();
    this.stageId = this.stageLock || 'moon';
    this.world.setTheme(this.stageId);
    this.mats = makeMaterials(this.world.env);
    this.mats.shadowTex = this.world.shadowTex;
    // the night env is dim: let the blade keep a cold gleam at phone size
    this.mats.steel.emissiveIntensity = 1.5;
    this.mats.steel.color.set(0xf2f7ff);
    this.katanaProto = buildKatana(this.mats);
    this.sayaProto = buildSaya(this.mats);
    // the shogun carries a longer tachi (fighter-config `tachi`)
    this.katanaLongProto = buildKatana(this.mats, { bladeLen: 0.720, tsukaLen: 0.250, sori: 0.042 });
    this.sayaLongProto = buildSaya(this.mats, { bladeLen: 0.720, tsukaLen: 0.250, sori: 0.042 });
    this.katanaShortProto = buildKatana(this.mats, FIGHTERS.ninja.shortBlade);
    this.sayaShortProto = buildSaya(this.mats, FIGHTERS.ninja.shortBlade);
    this.sparks = buildSparks(120);
    this.scene.add(this.sparks.points);
    this.dustRing = (() => {
      const g = new THREE.RingGeometry(0.10, 0.42, 28, 1);
      const m = new THREE.MeshBasicMaterial({
        color: 0xbfc8e0, transparent: true, opacity: 0, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const r = new THREE.Mesh(g, m);
      r.rotation.x = -Math.PI / 2;
      r.position.y = 0.02;
      this.scene.add(r);
      return { mesh: r, t: 99 };
    })();
    this.cam = {
      pos: V(0, 1.4, 8.4), target: V(0, 1.1, 0), fov: 42, roll: 0,
      goal: { pos: V(0, 1.4, 8.4), target: V(0, 1.1, 0), fov: 42, roll: 0 },
      speed: 1.6, shake: 0,
    };
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.stageEl || this.canvas);
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.onError(new Error('webglcontextlost'));
    }, false);
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.lastTs = 0;
      try {
        this.resize(true);
        this.pose(this.phase === 'round' ? Math.max(0, this.T) : 0.001);
        this.renderer.render(this.scene, this.camera);
      } catch (err) { this.onError(err); }
    }, false);
    this.resize();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);

    // the Mixamo sword clips (見合い・斬り・やられ・納刀) — a fetch failure only
    // costs the extra motion, the procedural duel still plays
    this.clips = null;
    try {
      this.clips = await loadClips(new URL('../assets/mixamo/clips.json', import.meta.url).href);
    } catch (err) {
      this.onError(err);
    }

    // preload every character that has a GLB
    const ids = Object.keys(FIGHTERS).filter((id) => hasModel(id));
    let done = 0;
    await Promise.all(ids.map((id) => preloadFighter(id).then(() => {
      done++;
      if (onProgress) onProgress(done / ids.length);
    }).catch((e) => {
      done++;
      if (onProgress) onProgress(done / ids.length);
      this.onError(e);
    })));
    this.ready = true;
    this.renderTitleShot();
    return this;
  }

  renderTitleShot() {
    // warm the shaders once so the first duel does not hitch
    this.pose(0.001);
    try { this.renderer.compile(this.scene, this.camera); } catch (e) { /* shader prewarm is best effort */ }
  }

  /** The element the canvas fills: the arena in a duel, the whole app on the title. */
  sizeTarget() {
    if (this.mode === 'title') return this.layer || this.canvas;
    return this.stageEl || this.canvas;
  }

  resize(force) {
    const el = this.sizeTarget() || this.canvas;
    const r = el.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    if (!force && this.size && this.size.w === w && this.size.h === h) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- cast
  /** Build the actors. cast: [{fighter, armor}, ...] left first. */
  async castActors(cast) {
    const list = cast.slice(0, 4);
    // a second cast can start while the models are still loading: only the
    // newest one may add its actors, or two bodies end up stacked on the stage
    const token = (this.castToken || 0);
    for (const a of this.actors) {
      this.scene.remove(a.root);
      this.scene.remove(a.shadow);
      if (a.katana) this.scene.remove(a.katana);
      a.dispose();
    }
    this.actors = [];
    const n = list.length;
    const layout = [];
    if (n <= 2) {
      layout.push({ left: true, gap: CFG.gap, depth: 0 });
      layout.push({ left: false, gap: CFG.gap, depth: 0 });
    } else {
      // two per side, staggered in depth so all four read from the side camera
      layout.push({ left: true, gap: CFG.gap - 0.02, depth: 0.42 });
      layout.push({ left: true, gap: CFG.gap + 0.42, depth: -0.52 });
      layout.push({ left: false, gap: CFG.gap - 0.02, depth: -0.42 });
      layout.push({ left: false, gap: CFG.gap + 0.42, depth: 0.52 });
    }
    const built = await Promise.all(list.map((p, i) => createFighter(
      normalizeFighter(p.fighter), normalizeColor(p.armor),
      {
        sayaProto: this.sayaProto, katanaProto: this.katanaProto,
        sayaLongProto: this.sayaLongProto, katanaLongProto: this.katanaLongProto,
        sayaShortProto: this.sayaShortProto, katanaShortProto: this.katanaShortProto,
        env: this.world.env,
        // 右側に立つ体は鞘と柄を鏡像に（柄が内側・鞘先が外側へ伸びる）
        mirror: !layout[i].left,
      },
    ).catch((e) => { this.onError(e); return null; })));
    if (token !== (this.castToken || 0)) {
      built.forEach((m) => { if (m) m.dispose(); });
      return;
    }
    built.forEach((model, i) => {
      if (!model) return;
      const actor = new Actor(model, { seat: i, shadowTex: this.world.shadowTex, ...layout[i] });
      this.scene.add(actor.root);
      this.scene.add(actor.shadow);
      this.scene.add(actor.katana);
      this.actors.push(actor);
    });
    this.actors.forEach((a) => a.bond(this.closestFoe(a)));
    this.cast = list;
    this.resetFx();
    this.idle();
    if (this.mode !== 'title') this.setCamForCount();
  }

  closestFoe(a) {
    const others = this.actors.filter((b) => b !== a);
    if (!others.length) return null;
    return others.reduce((best, b) => (Math.abs(b.base.x - a.base.x) < Math.abs(best.base.x - a.base.x) ? b : best), others[0]);
  }

  // ---------------------------------------------------------------- camera
  fitScale() {
    const aspect = this.size ? this.size.w / this.size.h : 0.6;
    return Math.max(1, Math.min(1.4, 0.55 / aspect));
  }

  setCam(pos, target, fov, roll = 0, speed = 1.6) {
    const k = this.fitScale();
    this.cam.goal.pos.set(pos.x * k, pos.y * (0.55 + 0.45 * k), pos.z * k);
    this.cam.goal.target.copy(target);
    this.cam.goal.fov = fov;
    this.cam.goal.roll = roll;
    this.cam.speed = speed;
  }

  /** The neutral stand-off shot: both fighters, symmetrical, centred. */
  setCamForCount(speed = 1.4) {
    const n = this.actors.length;
    // 見合いでは腰の鞘が左右へ伸びる分、少し引きで両者の刀先まで入れる
    if (n > 2) this.setCam(V(0.2, 1.66, 7.8), V(0, 1.08, 0), 45, 0, speed);
    else this.setCam(V(0.05, 1.30, 6.55), V(0.0, 1.10, 0), 45, 0, speed);
  }

  updateCam(dt) {
    const k = 1 - Math.exp(-this.cam.speed * dt);
    this.cam.pos.lerp(this.cam.goal.pos, k);
    this.cam.target.lerp(this.cam.goal.target, k);
    this.cam.fov += (this.cam.goal.fov - this.cam.fov) * k;
    this.cam.roll += (this.cam.goal.roll - this.cam.roll) * k;
    const s = this.cam.shake;
    this.camera.position.copy(this.cam.pos).add(V(
      (Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s,
    ));
    this.camera.fov = this.cam.fov;
    this.camera.lookAt(this.cam.target);
    this.camera.rotation.z += this.cam.roll;
    this.camera.updateProjectionMatrix();
    this.cam.shake *= Math.exp(-dt * 8);
  }

  // ---------------------------------------------------------------- state
  show(cast) {
    if (!this.ready) return false;
    // 1試合ごとに4つの舞台からランダムに1つ（UIには出さない）
    this.pickStage();
    document.body.classList.remove('iai3d-opening');
    if (this.mode === 'title') this.leaveTitle();
    this.active = true;
    document.body.classList.add('iai3d');
    this.phase = 'idle';
    const token = (this.castToken || 0) + 1;
    this.castToken = token;
    this.castActors(cast).then(() => {
      if (token !== this.castToken) return;
      this.resize();
      const pending = this.pendingRound;
      this.pendingRound = null;
      if (pending) this.round(pending);
    });
    return true;
  }

  hide() {
    this.active = false;
    document.body.classList.remove('iai3d-opening');
    this.leaveTitle();
    document.body.classList.remove('iai3d');
    this.clearTrail();
  }

  /** 舞台を固定する（確認撮影用。ふだんはランダム） */
  setStage(id) {
    if (!STAGES.includes(id)) return false;
    this.stageId = id;
    if (this.world) {
      const t = this.world.setTheme(id);
      // 雪・暁は刀身の光を少し強めて、白い背景でも刃を見せる
      if (this.mats && t && t.blade) this.mats.steel.emissiveIntensity = t.blade;
    }
    return true;
  }

  /** 1試合ごとに4つの舞台から抽選。前の試合と同じものは避ける。 */
  pickStage() {
    if (this.stageLock) {
      this.setStage(this.stageLock);
      return this.stageId;
    }
    const pool = STAGES.filter((s) => s !== this.stageId);
    const id = pool[Math.floor(Math.random() * pool.length)] || STAGES[0];
    this.setStage(id);
    return id;
  }

  // ---------------------------------------------------------------- title / opening
  /**
   * The title and the opening are the same moonlit ground: the two fighters wait
   * in kamae while the camera drifts slowly. The app keeps drawing its own title
   * text and buttons on top; this only replaces the still background.
   */
  async title(cast) {
    if (!this.ready) return false;
    // タイトルは看板の構図なので、月夜の杜を基本にする（テスト用の固定指定だけ従う）
    this.world.setTheme(this.stageLock || 'moon');
    this.stageId = this.stageLock || 'moon';
    const list = (cast && cast.length) ? cast.slice(0, 4) : [
      { fighter: 'samurai', armor: 'blue' }, { fighter: 'samurai', armor: 'red' },
    ];
    this.mode = 'title';
    this.active = true;
    this.phase = 'title';
    this.titleT = 0;
    this.lastTitleAt = 0;
    document.body.classList.remove('iai3d-opening');
    document.body.classList.add('iai3d-title');
    this.placeCanvas('title');
    this.resize(true);
    const token = (this.castToken || 0) + 1;
    this.castToken = token;
    if (!this.sameCast(list)) {
      await this.castActors(list);
      if (token !== this.castToken) return false;
    } else {
      this.idle();
    }
    this.resize(true);
    this.titleCam(true);
    return true;
  }

  /** Replay the opening: the title scene from its first frame. */
  opening(cast) {
    this.titleT = 0;
    const p = this.title(cast);
    // the stage sits above the title screen until the logo finishes
    document.body.classList.add('iai3d-opening');
    return p;
  }

  /**
   * The opening's 斬: the same draw the duel uses, played on the title stage so
   * the blades cross when the logo's flash lands.
   */
  clash() {
    if (!this.active || this.mode !== 'title' || !this.actors.length) return false;
    this.round({ winner: 0, times: [0.085, 0.135], foulBy: -1, final: false });
    return true;
  }

  sameCast(list) {
    if (!this.actors.length || !this.cast || this.cast.length !== list.length) return false;
    return list.every((p, i) => (
      normalizeFighter(p.fighter) === normalizeFighter(this.cast[i].fighter)
      && normalizeColor(p.armor) === normalizeColor(this.cast[i].armor)
    ));
  }

  ensureLayer() {
    if (this.layer && this.layer.isConnected) return this.layer;
    const app = document.getElementById('app') || document.body;
    let layer = document.getElementById('stage3dLayer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'stage3dLayer';
      layer.setAttribute('aria-hidden', 'true');
      app.insertBefore(layer, app.firstChild);
    }
    this.layer = layer;
    if (this.resizeObserver) this.resizeObserver.observe(layer);
    return layer;
  }

  /** The one canvas follows the screen it is needed on. */
  placeCanvas(where) {
    if (!this.canvas) return;
    if (where === 'title') {
      const layer = this.ensureLayer();
      if (this.canvas.parentElement !== layer) layer.appendChild(this.canvas);
      return;
    }
    const arena = document.getElementById('arena');
    if (arena && this.canvas.parentElement !== arena) arena.insertBefore(this.canvas, arena.firstChild);
  }

  leaveTitle() {
    if (this.mode !== 'title') return;
    this.mode = 'battle';
    document.body.classList.remove('iai3d-title');
    this.placeCanvas('battle');
    this.resize(true);
  }

  /** Slow, endless crane on the stand-off — never still, never busy. */
  titleCam(instant) {
    if (!this.cam) return;
    const t = this.titleT;
    const sway = Math.sin(t * 0.16) * 0.42;
    const push = Math.sin(t * 0.11 + 1.1) * 0.30;
    const rise = Math.sin(t * 0.075 + 0.4) * 0.045;
    this.setCam(V(sway, 1.34 + rise, 6.6 + push), V(0, 0.98, 0), 38, Math.sin(t * 0.06) * 0.006, 0.7);
    if (instant) {
      this.cam.pos.copy(this.cam.goal.pos);
      this.cam.target.copy(this.cam.goal.target);
      this.cam.fov = this.cam.goal.fov;
      this.cam.roll = this.cam.goal.roll;
    }
  }

  idle() {
    if (this.debugLock) return;
    this.phase = 'idle';
    this.holdAt = null;
    this.T = 0;
    this.timeScale = 1;
    this.cutDone = false;
    this.cutAt = null;
    this.final = false;
    this.actors.forEach((a) => a.home());
    this.clearTrail();
    this.dustRing.t = 99;
    this.dustRing.mesh.material.opacity = 0;
    // Every round opens on the same symmetric stand-off: the winner close-up of
    // the previous round must never survive into "見合い…" of the next one.
    if (this.mode === 'title') this.titleCam(false);
    else this.setCamForCount(3.4);
  }

  cue() {
    if (!this.active) return;
    // restraint beat: a tiny camera push, the fighters stay still
    const n = this.actors.length;
    if (n > 2) this.setCam(V(0.25, 1.60, 7.4), V(0.02, 1.10, 0), 44, 0, 5);
    else this.setCam(V(0.10, 1.26, 5.5), V(0.02, 1.14, 0), 40, 0, 5);
  }

  /**
   * Play one round.
   * @param {object} p
   *  winner:   index of the winning actor, or -1 for "no point"
   *  times:    array of ms | 'FOUL' | null, one per actor
   *  foulBy:   index of the fouling actor or -1
   *  final:    true when the match is decided
   */
  round(p) {
    if (!this.active) return;
    if (!this.actors.length) { this.pendingRound = p; return; }
    this.lastRound = p;
    const times = p.times || [];
    const win = typeof p.winner === 'number' ? p.winner : -1;
    const foulBy = typeof p.foulBy === 'number' ? p.foulBy : -1;
    const num = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);
    this.phase = 'round';
    this.T = -0.05;
    this.cutDone = false;
    this.final = !!p.final;
    this.timeScale = 1;

    const winMs = win >= 0 ? num(times[win]) : null;
    // who the winner cuts: the quickest other valid reaction, else the nearest foe
    let target = -1;
    if (win >= 0) {
      const winActor = this.actors[win];
      let best = Infinity;
      this.actors.forEach((a, i) => {
        if (i === win) return;
        const t = num(times[i]);
        if (t != null && t < best) { best = t; target = i; }
      });
      if (target < 0) target = this.actors.indexOf(winActor.foe);
    }
    this.cutAt = null;

    this.actors.forEach((a, i) => {
      const t = num(times[i]);
      a.steps = [];
      a.dropFrom = null;
      a.katana.visible = !a.hideSwordAtRest;
      a.feet.L.copy(a.feetHome.L);
      a.feet.R.copy(a.feetHome.R);
      a.noDraw = false;
      a.outcome = 'lose';
      a.hitAt = 1e9;
      if (i === win) {
        a.mode = 'winner';
        a.outcome = 'win';
        a.react = 0.0;
      } else if (foulBy === i || (win < 0 && p.allFoul)) {
        a.mode = 'fouler';
        a.outcome = 'lose';
        a.react = 0.10 + i * 0.02;
      } else if (i === target) {
        a.mode = 'target';
        a.react = t != null && winMs != null ? clamp01((t - winMs) / 1000 * 0.8, 0.05, 0.45) : 0.24;
      } else {
        a.mode = 'flinch';
        a.react = t != null && winMs != null ? clamp01((t - winMs) / 1000 * 0.8, 0.08, 0.5) : 0.30;
      }
    });

    if (win >= 0 && foulBy < 0) {
      const W = this.actors[win];
      // the cut lands this long after the winner's own reaction
      this.cutAt = W.react + CFG.cutEnd;
      if (target >= 0) this.actors[target].hitAt = this.cutAt;
      W.steps = buildSteps(W, winnerSteps());
    } else if (win >= 0) {
      // foul: the winner sheathes and gives a small acknowledging nod
      this.actors[win].noDraw = true;
    }
    if (win >= 0 && foulBy < 0 && this.clips) {
      // 決着後: after the follow-through the winner sheathes the tachi (Mixamo)
      if (this.actors[win].weaponMount !== 'back') this.actors[win].sheathStart = 0.58;
    }

    const dir = win >= 0 && this.actors[win].left ? 1 : -1;
    const n = this.actors.length;
    if (n > 2) this.setCam(V(0.35 * dir, 1.60, 7.5), V(0.20 * dir, 1.06, 0), 44, -0.015 * dir, 2.6);
    else this.setCam(V(0.10 + 0.24 * dir, 1.22, 5.7), V(0.08 + 0.28 * dir, 1.12, 0), 41, -0.02 * dir, 2.6);
  }

  clearTrail() {
    if (this.fx.trail) {
      this.scene.remove(this.fx.trail);
      this.fx.trail.geometry.dispose();
      this.fx.trail = null;
    }
  }

  resetFx() {
    this.clearTrail();
    this.dustRing.t = 99;
    this.dustRing.mesh.material.opacity = 0;
  }

  // ---------------------------------------------------------------- posing
  pose(T) {
    const now = performance.now() / 1000;
    for (const a of this.actors) this.poseActor(a, Math.min(T, 2.6), now);
  }

  /** Which Mixamo clip (if any) drives this actor at this instant. */
  clipPlan(a, u, hitAge, isWinner, nowS) {
    const clips = this.clips;
    if (!clips) return null;
    if (a.mode === 'target' && hitAge > 0) {
      const clip = clips[a.deathClip] || clips.deathBack;
      if (!clip) return null;
      // 被弾: the cut lands, the body snaps back off the blade (Great Sword
      // Impact) before the legs give way, then the fall carries it to the floor.
      const recoil = clips[a.impactClip];
      const accent = recoil && hitAge < RECOIL.out
        ? { clip: recoil, t: hitAge, weight: RECOIL.weight * smoothstep(0, 0.06, hitAge) * (1 - smoothstep(RECOIL.out - 0.16, RECOIL.out, hitAge)) }
        : null;
      return { clip, t: hitAge, weight: smoothstep(0, 0.13, hitAge), full: true, accent, hipScale: this.hipScale(a, clip) };
    }
    if (isWinner && a.sheathStart != null && u >= a.sheathStart) {
      const sheath = clips.sheath;
      if (!sheath) return null;
      const ts = u - a.sheathStart;
      // 納刀 -> 勝ち名乗り: once the blade is away, the winner holds a victory pose
      if (ts > sheath.duration + 0.04) {
        const vclip = clips.victory || sheath;
        const t = Math.min((ts - sheath.duration - 0.04), vclip.duration - 0.02);
        return { clip: vclip, t, weight: 1, full: true, kind: 'victory', hipScale: this.hipScale(a, vclip) };
      }
      return { clip: sheath, t: ts, weight: smoothstep(0, 0.22, ts), full: true, kind: 'sheath', hipScale: this.hipScale(a, sheath) };
    }
    if (isWinner) {
      const clip = clips[a.slashClip] || clips.slashGreat;
      if (!clip) return null;
      const w = smoothstep(0.02, 0.11, u) * (1 - smoothstep(0.58, 0.92, u));
      if (w <= 0.002 || a.noDraw) return null;
      return { clip, t: Math.max(0, u - 0.02), weight: w, groups: { torso: 1, head: 0.9, arms: 0, legs: 0 } };
    }
    if (a.mode === 'fouler') return null;
    // かわす側: 刃が近づいた瞬間、上体だけが反射で仰け反る（脚と構えは手続きのまま）
    if (a.mode === 'flinch') {
      const recoil = clips[a.impactClip];
      if (recoil) {
        const w = RECOIL.flinch * smoothstep(0.0, 0.07, u) * (1 - smoothstep(0.50, 0.95, u));
        if (w > 0.002) {
          return { clip: recoil, t: Math.max(0, u - 0.02), weight: w, groups: { torso: 1, head: 1, arms: 0.45, legs: 0 } };
        }
      }
    }
    // 見合い: the stance loop breathes through the torso; feet and hands stay procedural
    const clip = clips[a.stanceClip] || clips.idle;
    if (!clip) return null;
    const t = ((nowS || 0) * 0.85) % Math.max(0.2, clip.duration - 0.02);
    // 上体は起したまま: クリップの前傾を薄めて構えの姿勢を優先する
    return { clip, t, weight: 0.38, groups: { torso: 1, head: 1, arms: 0, legs: 0 } };
  }

  /** Our hips height / the clip's, so a fall lands our body on the floor. */
  hipScale(a, clip) {
    return (a.hipsY || 0.9) / (clip.hipsRest || 1.04);
  }

  /** The tachi in a full-clip beat: drops from a cut hand, or sheathes in the grip. */
  clipBlade(a, plan, hitAge) {
    if (a.weaponMount === 'back' && a.mode === 'target') {
      const s = sayaWorld(a);
      a.katana.visible = true;
      a.katana.position.copy(s.pos);
      a.katana.quaternion.copy(s.quat);
      return;
    }
    if (plan && plan.kind === 'victory') {
      // 納刀のあと: 刀は抜かずに鞘に収まったまま（鞘だけになって柄が消えない）
      const s = sayaWorld(a);
      a.katana.visible = true;
      a.katana.position.copy(s.pos);
      a.katana.quaternion.copy(s.quat);
      return;
    }
    if (a.mode === 'target') {
      if (!a.dropFrom) a.dropFrom = { p: a.katana.position.clone(), q: a.katana.quaternion.clone() };
      const t = Math.max(0, hitAge);
      const p0 = a.dropFrom.p;
      const tgt = a.root.localToWorld(V(0.50, 0.03, 0.18));
      const fall = Math.min(1, t / 0.62);
      const e = fall * fall;
      a.katana.visible = true;
      a.katana.position.set(lerp(p0.x, tgt.x, e), lerp(p0.y, 0.03, e), lerp(p0.z, tgt.z, e));
      const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, a.yaw + 0.5, 0.25));
      a.katana.quaternion.copy(a.dropFrom.q).slerp(q1, smoothstep(0, 1, fall));
      return;
    }
    // 納刀: 刀身は右手に乗せ、鞘口へ来たら鞘の軸へ渡して滑り込ませる。
    // 右手は sheatheHome() が柄へ寄せるので、手・柄・鞘が同じ場所で揃い、
    // 刀身が鞘を貫通しない（最後まで visible のまま鞘に残る）。
    const hand = a.rig.bones.RightHand;
    if (!hand) return;
    hand.updateMatrixWorld(true);
    const handP = hand.getWorldPosition(new THREE.Vector3());
    const handQ = hand.getWorldQuaternion(new THREE.Quaternion());
    // a fixed grip: the fist sits one grip-length up the tsuka, blade along the
    // hand's own axis — no state carried from the cut, so a seeked frame is true
    a.katana.visible = true;
    a.katana.position.copy(handP).add(new THREE.Vector3(0, -GRIP, 0.02).applyQuaternion(handQ));
    a.katana.quaternion.copy(handQ);
    if (plan.home) {
      const w = smoothstep(0, 0.6, plan.home.h);
      const inSaya = plan.home.s.pos.clone().addScaledVector(plan.home.s.dir, -plan.home.slide);
      a.katana.position.lerp(inSaya, w);
      a.katana.quaternion.slerp(plan.home.s.quat, w);
    }
  }

  /**
   * 納刀の終わり: クリップが右手を腰へ下ろしてきたら、柄を握ったまま鞘口へ
   * 寄せ（2ボーンIKを重み付きで重ねる）、刀身を鞘の軸へ渡す。重みはクリップの
   * 時間だけで決まるので、途中のフレームへ飛んでも同じ絵になる。
   */
  sheatheHome(a, plan) {
    const dur = plan.clip.duration;
    const h = smoothstep(dur - 0.70, dur - 0.22, plan.t);
    if (h <= 0.001) return null;
    const s = sayaWorld(a);
    const slide = (1 - h) * 0.30;                     // 0 = 鞘に完全に収まった
    const B = a.rig.bones;
    const arm = B.RightArm;
    const fore = B.RightForeArm;
    const hand = B.RightHand;
    if (arm && fore && hand) {
      const q0 = [arm.quaternion.clone(), fore.quaternion.clone(), hand.quaternion.clone()];
      const sh = arm.getWorldPosition(new THREE.Vector3());
      const grip = s.pos.clone().addScaledVector(s.dir, GRIP - slide);
      const d = grip.clone().sub(sh);
      const maxD = 0.545;
      if (d.length() > maxD) grip.copy(sh).addScaledVector(d.normalize(), maxD);
      const by = a.bodyYaw || 0;
      const back = V(Math.sin(by), 0, Math.cos(by)).negate();
      const rightSide = V(Math.cos(by), 0, -Math.sin(by)).negate();
      const pole = sh.clone().addScaledVector(back, 0.42).addScaledVector(rightSide, 0.34).add(V(0, -0.28, 0));
      twoBoneIK(arm, fore, hand, grip, pole);
      // クリップの腕 → IKの腕 を h で混ぜる（急に掴み替えない）
      [arm, fore, hand].forEach((bone, i) => {
        bone.quaternion.copy(q0[i]).slerp(bone.quaternion, h);
      });
      a.rig.root.updateMatrixWorld(true);
    }
    return { s, slide, h };
  }

  poseActor(a, T, nowS) {
    const u = T - a.react;
    const hitAge = T - a.hitAt;
    const isWinner = a.mode === 'winner';
    const B = a.rig.bones;
    const b = baseBody();
    // 見合い＝体は画面側へ開いた斜め正面、斬り込み＝相手へ向き直る
    const by = bodyYawAt(a, u, isWinner);
    a.bodyYaw = by;
    const fwd = V(Math.sin(by), 0, Math.cos(by));
    const sd = V(Math.cos(by), 0, -Math.sin(by));

    if (isWinner) {
      Object.assign(b, winnerBody(u));
      a.feet.L = footAt(a, 'L', u);
      a.feet.R = footAt(a, 'R', u);
    } else if (a.mode === 'fouler') {
      Object.assign(b, loserBody(u, -1, 1.35));
      if (u > 0.45) {
        const k = smoothstep(0.45, 1.0, u);
        b.neckP += 10 * k;
        b.headP += 12 * k;
        b.chestP += 4 * k;
      }
    } else if (a.mode === 'target') {
      Object.assign(b, loserBody(u, hitAge));
      if (hitAge > 0.03) {
        const f = collapseFeet(a, hitAge);
        a.feet.L.copy(f.L);
        a.feet.R.copy(f.R);
      }
    } else if (a.mode === 'flinch') {
      Object.assign(b, loserBody(u, -1, 1.0));
      if (u > 0.5) {
        // guard step back as the blade passes
        const k = smoothstep(0.5, 1.3, u);
        b.hipDrop -= 0.05 * k;
        b.hipPitch += 6 * k;
        b.chestY += 6 * k;
        a.feet.R.addScaledVector(fwd, -0.18 * k);
      }
    } else {
      Object.assign(b, loserBody(u, -1, 0.6));
    }

    // The stand-off is a sword stance: feet apart, hips low, body bladed.
    const st = a.stance || {};
    const settled = isWinner ? (1 - smoothstep(0.0, 0.12, u)) : (1 - smoothstep(0.02, 0.16, u));
    if (settled > 0.001) {
      const turn = a.left ? 1 : -1;
      b.hipDrop -= (st.drop || 0) * settled;
      b.hipPitch += (st.pitch || 0) * settled;
      b.hipYaw += (st.yaw || 0) * turn * settled;
      b.s2P += (st.pitch || 0) * 0.30 * settled;
      b.chestP += (st.pitch || 0) * 0.15 * settled;
      // 胸は相手へ少しだけ開く（首のねじれを減らし、顔を水平に保つ）
      b.s2Y += (st.chestTurn || 0) * turn * settled;
      b.s1Y += (st.chestTurn || 0) * 0.45 * turn * settled;
      // 腰を落としても視線は相手の目へ: 前傾した分だけ首と頭を起こす
      b.neckP -= (st.pitch || 0) * 0.55 * settled;
      b.headP -= (st.pitch || 0) * 0.45 * settled;
      // 上体を起こしても顎が下がらないよう、首と顔をわずかに上向けにする
      b.neckP -= (st.headUp || 0) * 0.5 * settled;
      b.headP -= (st.headUp || 0) * 0.7 * settled;
    }

    // breathing overlay while calm
    const br = b.breath;
    if (br > 0.01) {
      const breath = Math.sin(nowS * 1.55 + a.breathPhase);
      const sway = Math.sin(nowS * 0.62 + a.breathPhase * 0.7);
      b.hipDrop += br * (0.007 * breath);
      b.hipRoll += br * (1.5 * sway);
      b.hipYaw += br * (1.6 * sway);
      b.s2P += br * (1.1 * breath);
    }

    // ---------------------------------------------------------------- Mixamo clips
    // 見合い (stance loop) on the torso and head, the shogun's sheathe after a
    // won point (whole body), and the loser's death (whole body, hips included).
    const plan = this.clipPlan(a, u, hitAge, isWinner, nowS);
    if (plan && plan.full) {
      resetPose(a.rig);
      const hips = applyClip(a.rig, plan.clip, plan.t, {
        groups: { torso: 1, head: 1, arms: 1, legs: 1 },
        weight: plan.weight, hips: true, mode: 'swingOnly',
      });
      // 被弾の仰け反りは、倒れ始めの姿勢へ重ねて乗せる（骨は今の姿勢から混ざる）
      if (plan.accent && plan.accent.weight > 0.002) {
        applyClip(a.rig, plan.accent.clip, plan.accent.t, {
          groups: { torso: 1, head: 1, arms: 0, legs: 0.35 },
          weight: plan.accent.weight, mode: 'swingOnly',
        });
      }
      const off = hips || new THREE.Vector3();
      off.applyAxisAngle(UP, a.yaw);
      const drop = (off.y || 0) * plan.hipScale;
      a.root.position.set(a.base.x + off.x * plan.hipScale, drop, a.base.z + off.z * plan.hipScale);
      a.root.rotation.set(0, by, 0);
      a.root.updateMatrixWorld(true);
      // 納刀の終わりだけ、右手を鞘口へ寄せる（クリップの腕に重ねて）。
      // 鞘の位置は腰の骨に付いているので、このフレームの姿勢を組んでから測る。
      plan.home = plan.kind === 'sheath' ? this.sheatheHome(a, plan) : null;
      this.clipBlade(a, plan, hitAge);
      a.shadow.position.set(a.root.position.x, 0.014, a.root.position.z);
      a.shadow.scale.setScalar(1.25);
      a.shadow.material.opacity = 0.5;
      return;
    }

    // root from planted feet
    const rp = rootPosAt(a, u, hitAge, b);
    // 見合いの重心: 腰を前脚（相手側）へ寄せる。前膝が深く曲がり、後脚は長く伸びる。
    const rs = st.rootShift;
    if (rs && settled > 0.001) {
      const inwR = sd.clone().multiplyScalar(a.left ? 1 : -1);
      rp.x += (inwR.x * (rs.a || 0) + fwd.x * (rs.b || 0)) * settled;
      rp.z += (inwR.z * (rs.a || 0) + fwd.z * (rs.b || 0)) * settled;
    }
    a.root.position.set(rp.x, b.hipDrop, rp.z);
    a.root.rotation.set(0, by, 0);
    a.root.updateMatrixWorld(true);

    applyBody(a, b, plan);
    a.root.updateMatrixWorld(true);

    const s = sayaWorld(a);
    const sayaPull = isWinner && a.weaponMount !== 'back'
      ? kf(u, [[0, 0], [0.06, 0], [0.11, 0.10], [0.20, 0.07], [0.30, 0], [2.6, 0]])
      : 0;
    a.saya.position.set(0, sayaPull, 0);
    s.pos.addScaledVector(s.dir, sayaPull);
    a.saya.updateMatrixWorld(true);

    // sword
    let sword = null;
    let leftMode = 'saya';
    if (isWinner) {
      sword = swordFrame(a, u, s);
      if (u > CFG.raiseEnd && !a.noDraw) leftMode = 'grip';
      if (u > 1.0) leftMode = 'release';
    } else if (a.mode === 'target' && hitAge > 0 && a.weaponMount !== 'back') {
      if (!a.dropFrom) a.dropFrom = { p: a.katana.position.clone(), q: a.katana.quaternion.clone() };
      const t = hitAge;
      const p0 = a.dropFrom.p;
      const q0 = a.dropFrom.q;
      const tgt = a.root.localToWorld(V(0.50, 0.03, 0.18));
      const fall = Math.min(1, t / 0.62);
      const e = fall * fall;
      a.katana.position.set(lerp(p0.x, tgt.x, e), lerp(p0.y, 0.03, e), lerp(p0.z, tgt.z, e));
      const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, by + 0.5, 0.25));
      a.katana.quaternion.copy(q0).slerp(q1, smoothstep(0, 1, fall));
      sword = null;
    } else {
      // still in the scabbard: a hand resting on the hilt
      const k = a.mode === 'idle' ? 0 : clamp01(Math.max(0, u) / 0.26);
      const slide = a.weaponMount === 'back' ? 0 : 0.30 * EASE.outCubic(k) * (a.mode === 'idle' ? 0 : 1);
      sword = { p: s.pos.clone().addScaledVector(s.dir, GRIP - slide), d: s.dir.clone(), slide, fromSaya: true };
    }

    if (sword) {
      const origin = sword.p.clone().addScaledVector(sword.d, -GRIP);
      a.katana.position.copy(origin);
      // 鞘に収まっている間は、鞘と同じ向き（反りの向きまで）にする。
      // qFromDir の基準軸は鞘の basisFromDir と違うので、そのままだと
      // 反りが鞘の外へ突き出して白い刀身が見えてしまう。
      if (sword.fromSaya && (a.weaponMount === 'back' || sword.slide < 1e-4)) a.katana.quaternion.copy(s.quat);
      else a.katana.quaternion.copy(qFromDir(sword.d));
      if (a.hideSwordAtRest && sword.fromSaya && !isWinner && a.mode !== 'target') {
        a.katana.visible = false;
      } else if (isWinner && a.noDraw && a.weaponMount !== 'back') {
        a.katana.visible = false;
      } else {
        a.katana.visible = true;
      }
    }
    a.sword = sword;

    // arms
    const rShoulder = B.RightArm.getWorldPosition(new THREE.Vector3());
    const lShoulder = B.LeftArm.getWorldPosition(new THREE.Vector3());
    let rightTarget;
    let leftTarget;
    // 左手は柄（内側）・右手は鞘（外側）を握る。見合いでは両手を 18〜24cm 離し、
    // その間に金色の鍔が見えるようにする（肩から手への腕が交差しない組み合わせ）。
    const sayaMouth = s.pos.clone().addScaledVector(s.dir, 0.255);
    const sayaGrip = s.pos.clone().addScaledVector(s.dir, st.sayaGrip || 0.255);
    const hiltGrip = s.pos.clone().addScaledVector(s.dir, st.hiltGrip || 0.06);
    // 手を刀の軸から画面側へ少しだけ離す（鎧の草摺に手が埋まらないように）
    const handFwd = fwd.clone().multiplyScalar(st.handFwd || 0);

    if (isWinner) {
      if (a.noDraw) {
        // hand on the hilt, calm
        rightTarget = s.pos.clone().addScaledVector(s.dir, GRIP + 0.02);
        leftTarget = sayaMouth;
      } else {
        rightTarget = sword.p.clone();
        if (leftMode === 'grip') leftTarget = sword.p.clone().addScaledVector(sword.d, LEFT_GRIP - GRIP);
        else if (leftMode === 'release') {
          const low = a.root.localToWorld(V(0.28, 1.02, 0.08));
          leftTarget = sword.p.clone().addScaledVector(sword.d, LEFT_GRIP - GRIP).lerp(low, smoothstep(1.0, 1.4, u));
        } else leftTarget = sayaMouth;
      }
    } else if (a.mode === 'target' && hitAge > 0) {
      const k = smoothstep(0, 0.35, hitAge);
      const rLow = a.root.localToWorld(V(-0.32, 0.95, 0.30));
      const lLow = a.root.localToWorld(V(0.30, 0.98, 0.22));
      rightTarget = a.root.localToWorld(V(-0.20, 1.05, 0.30)).lerp(rLow, k);
      leftTarget = lLow;
      rightTarget.lerp(a.root.localToWorld(V(-0.12, 0.42, 0.42)), smoothstep(0.3, 0.9, hitAge));
      leftTarget.lerp(a.root.localToWorld(V(0.16, 0.40, 0.34)), smoothstep(0.3, 0.9, hitAge));
    } else {
      // 相手側（内側）の手で柄を、外側の手で鞘を握る。左右どちらの席でも
      // 体の内側の手が柄を持つので、構えは鏡像になり腕が胸の前で交差しない。
      if (a.left) { leftTarget = hiltGrip.clone(); rightTarget = sayaGrip.clone(); }
      else { rightTarget = hiltGrip.clone(); leftTarget = sayaGrip.clone(); }
    }

    // Do not swap the ninja's grip with the camera seat.
    if (a.weaponMount === 'back' && !(a.mode === 'target' && hitAge > 0)) {
      const neutral = a.root.localToWorld(V(-0.22, 1.08, 0.27));
      const grip = s.pos.clone().addScaledVector(s.dir, GRIP);
      rightTarget = isWinner && !a.noDraw && sword
        ? (u < CFG.drawStart ? neutral.clone().lerp(grip, smoothstep(0, CFG.drawStart, u)) : sword.p.clone())
        : neutral;
      leftTarget = a.root.localToWorld(V(0.23, 1.08, 0.28));
    }
    const reach = (sh, t, maxD = 0.555) => {
      const d = t.clone().sub(sh);
      if (d.length() > maxD) t.copy(sh).addScaledVector(d.normalize(), maxD);
      return t;
    };
    reach(rShoulder, rightTarget);
    reach(lShoulder, leftTarget);
    if (a.weaponMount !== 'back' && handFwd.lengthSq() > 0) {
      rightTarget.add(handFwd);
      leftTarget.add(handFwd);
    }
    // IKは手首の骨をターゲットに置く。手のひらが刀に当たるよう、手首は少し手前へ。
    if (settled > 0.01 && a.weaponMount !== 'back') {
      const palm = 0.045 * settled;
      rightTarget.addScaledVector(rightTarget.clone().sub(rShoulder).normalize(), -palm);
      leftTarget.addScaledVector(leftTarget.clone().sub(lShoulder).normalize(), -palm);
    }

    const back = fwd.clone().negate();
    const rightSide = sd.clone().negate();
    // 肘は軽く外へ張る（見合いの構えは脇を締めず、両肘が左右に開く）
    const elbowOut = 0.36 + 0.20 * settled;
    const rPole = rShoulder.clone().addScaledVector(back, 0.45 - 0.06 * settled).addScaledVector(rightSide, elbowOut).add(V(0, -0.30, 0));
    const lPole = lShoulder.clone().addScaledVector(back, 0.45 - 0.06 * settled).addScaledVector(sd, elbowOut).add(V(0, -0.30, 0));
    if (B.RightArm) twoBoneIK(B.RightArm, B.RightForeArm, B.RightHand, rightTarget, rPole);
    if (B.LeftArm) twoBoneIK(B.LeftArm, B.LeftForeArm, B.LeftHand, leftTarget, lPole);

    // 見合いで刀を握る手: 手のひらが上を向いたままになるので、前腕の軸まわりに
    // 手首をひねって柄・鞘を包む形にし、指も握り込む（構えの強さに合わせて薄める）。
    const grip = (isWinner ? 0 : settled) * (a.mode === 'target' && hitAge > 0 ? 0 : 1);
    if (grip > 0.01) {
      for (const side of ['Left', 'Right']) {
        const hand = B[side + 'Hand'];
        const fore = B[side + 'ForeArm'];
        if (!hand || !fore) continue;
        hand.updateMatrixWorld(true);
        const hp = hand.getWorldPosition(new THREE.Vector3());
        const fp = fore.getWorldPosition(new THREE.Vector3());
        const axisW = hp.sub(fp).normalize();
        const pump = fore.getWorldQuaternion(new THREE.Quaternion());
        const axisL = axisW.applyQuaternion(pump.invert());
        hand.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axisL, (st.wristTwist ?? 1.5708) * grip));
        hand.updateMatrixWorld(true);
      }
      const curl = (st.fingerCurl ?? 0) * grip;
      if (curl > 0.01) {
        const axis = (st.fingerAxis || 'x').toLowerCase() === 'z' ? 'Z' : 'X';
        const a1 = (st.fingerCurl1 ?? -55) * DEG * curl;
        const a2 = (st.fingerCurl2 ?? -70) * DEG * curl;
        const a3 = (st.fingerCurl3 ?? -45) * DEG * curl;
        const rot = (bone, ang) => {
          if (!bone) return;
          bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis === 'X' ? V(1, 0, 0) : V(0, 0, 1), ang));
        };
        for (const side of ['Left', 'Right']) {
          for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
            rot(B[side + 'Hand' + f + '1'], a1);
            rot(B[side + 'Hand' + f + '2'], a2);
            rot(B[side + 'Hand' + f + '3'], a3);
          }
          rot(B[side + 'HandThumb1'], a1 * 0.45);
          rot(B[side + 'HandThumb2'], a2 * 0.5);
          rot(B[side + 'HandThumb3'], a3 * 0.4);
        }
      }
    }

    // legs
    // 見合いは内脚の膝を相手・画面側へ深く曲げ、外脚は膝を外へ開いて長く伸ばす。
    // 斬撃に入ると普通の踏み込みの膝（前向き・左右対称）へ戻る。
    const frontPole = fwd.clone().multiplyScalar(1.2).add(V(0, 0.55, 0));
    const kneeOut = (st.kneeOut || 0) * settled;
    const inwK = sd.clone().multiplyScalar(a.left ? 1 : -1);
    const kneeFor = (side) => {
      const generic = frontPole.clone().addScaledVector(sd, side === 'L' ? kneeOut : -kneeOut);
      const kn = st.knees && st.knees[a.legRole ? a.legRole[side] : (side === 'L' ? 'inner' : 'outer')];
      if (!kn || settled < 0.001) return generic;
      const stancePole = inwK.clone().multiplyScalar(kn[0]).addScaledVector(fwd, kn[1]).normalize().multiplyScalar(1.05).add(V(0, 0.55, 0));
      return generic.lerp(stancePole, Math.min(1, settled));
    };
    if (B.LeftUpLeg) twoBoneIK(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, a.feet.L.clone(), a.feet.L.clone().add(kneeFor('L')));
    if (B.RightUpLeg) twoBoneIK(B.RightUpLeg, B.RightLeg, B.RightFoot, a.feet.R.clone(), a.feet.R.clone().add(kneeFor('R')));
    const liftL = clamp01((a.feet.L.y - a.footY) / 0.14);
    const liftR = clamp01((a.feet.R.y - a.footY) / 0.14);
    // a fallen body no longer stands on flat feet: the heels lift as it crumples
    const fallF = a.mode === 'target' && hitAge > 0 ? smoothstep(0.06, 0.55, hitAge) : 0;
    const toe = (side, bone, lift) => {
      // 足の向きは今の体の向きに追従する（見合いの開いた足が斬撃で踏み変わる）
      const q = new THREE.Quaternion().setFromAxisAngle(UP, by).multiply(a.footQLocal[side]);
      if (lift > 0.02) {
        const rot = new THREE.Quaternion().setFromAxisAngle(sd, -0.35 * lift);
        q.premultiply(rot);
      }
      if (fallF > 0.01) {
        const rot = new THREE.Quaternion().setFromAxisAngle(sd, (side === 'L' ? -1 : 1) * 0.85 * fallF);
        q.premultiply(rot);
      }
      setWorldQuat(bone, q);
    };
    if (B.LeftFoot) toe('L', B.LeftFoot, liftL);
    if (B.RightFoot) toe('R', B.RightFoot, liftR);
    a.root.updateMatrixWorld(true);

    // head: look at the opponent (or back over the shoulder in zanshin)
    const headBone = B.Head;
    if (headBone && a.foe) {
      // 相手の「目」の高さ（しゃがむ忍者でも目線が合う）
      const foeEye = () => {
        const hb = a.foe.rig && a.foe.rig.bones.Head;
        if (!hb) return a.foe.root.localToWorld(V(0, 1.30, 0));
        hb.updateMatrixWorld(true);
        return hb.getWorldPosition(new THREE.Vector3()).add(V(0, 0.17, 0));
      };
      let lookTarget;
      if (isWinner) {
        lookTarget = foeEye();
        if (u > 0.55) {
          const k = smoothstep(0.55, 1.25, u);
          lookTarget.lerp(a.root.localToWorld(V(0, 1.10, 0.22)), k);
        }
      } else if (a.mode === 'fouler') {
        lookTarget = a.root.localToWorld(V(0, 0.9, 0.4)).lerp(foeEye(), smoothstep(0, 0.4, u));
      } else {
        lookTarget = foeEye();
        if (a.mode === 'target' && hitAge > 0.4) lookTarget = a.root.localToWorld(V(0, 0.85, 0.5));
      }
      // 体は画面を向いたまま、首と頭だけで相手を睨む。
      // ねじれが片方の骨に集中しないよう、首が4割・頭が残りを受け持つ。
      const neckBone = B.neck;
      const aimYaw = (bone) => {
        const hp = bone.getWorldPosition(new THREE.Vector3());
        const dirW = lookTarget.clone().sub(hp).normalize();
        const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        const dLocal = dirW.applyQuaternion(parentQ);
        return Math.max(-CFG.lookClamp, Math.min(CFG.lookClamp, Math.atan2(dLocal.x, dLocal.z)));
      };
      if (neckBone) {
        neckBone.rotateY(aimYaw(neckBone) * CFG.neckShare);
        neckBone.updateMatrixWorld(true);
      }
      headBone.rotateY(aimYaw(headBone) * 0.96);
      headBone.updateMatrixWorld(true);
      // 見合いの顔は水平に: 首の骨が傾いていても、頭のロールだけを真っ直ぐに
      // 直して、顎の上がった/傾いた顔にならないようにする（斬撃中は触らない）。
      if (settled > 0.4) {
        const hq = headBone.getWorldQuaternion(new THREE.Quaternion());
        const face = V(0, 0, 1).applyQuaternion(hq);
        // 目線は水平に保ち、`facePitch` の分だけ顎を引く（見合いは見下ろさない）
        const flat = V(face.x, 0, face.z);
        if (flat.lengthSq() > 1e-5) {
          flat.normalize();
          const p = (st.facePitch || 0) * DEG;
          const faceFinal = flat.multiplyScalar(Math.cos(p)).add(V(0, -Math.sin(p), 0)).normalize();
          const up0 = V(0, 1, 0);
          up0.addScaledVector(faceFinal, -up0.dot(faceFinal));
          if (up0.lengthSq() > 1e-5) {
            up0.normalize();
            const right = new THREE.Vector3().crossVectors(up0, faceFinal).normalize();
            const upper = new THREE.Vector3().crossVectors(faceFinal, right).normalize();
            setWorldQuat(headBone, new THREE.Quaternion().setFromRotationMatrix(
              new THREE.Matrix4().makeBasis(right, upper, faceFinal)));
            headBone.updateMatrixWorld(true);
          }
        }
      }
    }

    // contact shadow
    const gy = a.root.position.y;
    a.shadow.position.set(a.root.position.x, 0.014, a.root.position.z);
    a.shadow.scale.setScalar(1 + Math.max(0, -gy) * 0.55);
    a.shadow.material.opacity = 0.62 * clamp01(1 + gy * 1.5);
  }

  // ---------------------------------------------------------------- fx
  onCut() {
    const win = this.actors.find((a) => a.mode === 'winner');
    const target = this.actors.find((a) => a.mode === 'target');
    this.cam.shake = 0.075;
    if (target && win) {
      const lp = target.root.localToWorld(V(0, 1.18, 0));
      burstSparks(this.sparks, lp, win.forward.clone().negate(), 80, 1.15);
      this.buildTrail(win);
    }
    if (win) {
      this.dustRing.t = 0;
      this.dustRing.mesh.position.set(win.root.position.x, 0.02, win.root.position.z);
    }
    const dir = win && win.left ? 1 : -1;
    const n = this.actors.length;
    if (n <= 2) this.setCam(V(0.28 * dir, 1.26, 5.3), V(0.28 * dir, 1.02, 0), 42, -0.01 * dir, 1.4);
  }

  buildTrail(a) {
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
      const rp = rootPosAt(a, u, 1e9, winnerBody(u));
      a.root.position.copy(rp);
      a.root.updateMatrixWorld(true);
      const s = sayaWorld(a);
      const f = swordFrame(a, u, s);
      const tip = f.p.clone().addScaledVector(f.d, a.weaponMount === 'back' ? 0.39 : 0.60);
      const rootP = tip.clone().addScaledVector(f.d, -0.085);
      pos.push(rootP.x, rootP.y, rootP.z, tip.x, tip.y, tip.z);
      uvs.push(i / seg, 0, i / seg, 1);
    }
    a.root.position.copy(save);
    a.root.quaternion.copy(saveQ);
    a.root.updateMatrixWorld(true);
    for (let i = 0; i < seg; i++) {
      const a0 = i * 2; const b0 = i * 2 + 1; const a1 = a0 + 2; const b1 = b0 + 2;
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
    this.scene.add(mesh);
    this.clearTrail();
    this.fx.trail = mesh;
    this.fx.trailT = 0;
  }

  // ---------------------------------------------------------------- loop
  loop(ts) {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (ts - (this.lastTs || ts - 16)) / 1000;
    const dt = Math.min(rawDt, 0.05);
    this.lastTs = ts;
    this.frameNo = (this.frameNo || 0) + 1;
    if (!this.active) return;
    if (document.hidden || this.paused || this.contextLost) return;
    const now = ts / 1000;

    if (this.phase === 'title') {
      // The title only drifts, so 30 fps is plenty and kinder to the battery.
      if (this.lastTitleAt && ts - this.lastTitleAt < 30) return;
      this.lastTitleAt = ts;
      this.titleT += Math.min(rawDt, 0.1);
      this.titleCam(false);
    }

    if (this.phase === 'round') {
      if (this.holdAt != null) {
        this.T = this.holdAt;
      } else {
        const target = this.cutAt != null && this.T > this.cutAt - 0.055 && this.T < this.cutAt + 0.16 ? CFG.reactSlowMo : 1;
        this.timeScale += (target - this.timeScale) * Math.min(1, dt * 14);
        this.T += dt * this.timeScale;
      }
      if (this.cutAt != null && this.T > this.cutAt && !this.cutDone) {
        this.cutDone = true;
        this.onCut();
      }
      if (this.cutDone && this.actors.length <= 2) {
        const dir = this.actors.find((a) => a.mode === 'winner')?.left ? 1 : -1;
        if (this.T > (this.cutAt || 0) + 0.75) {
          this.setCam(V(0.50 * dir, 1.40, 5.9), V(0.58 * dir, 0.98, 0), 43, 0, 1.0);
        }
      }
    }

    this.pose(this.phase === 'round' ? this.T : 0.001);
    updateSparks(this.sparks, dt);
    if (this.dustRing.t < 2) {
      this.dustRing.t += dt;
      this.dustRing.mesh.material.opacity = Math.max(0, 0.28 * (1 - this.dustRing.t / 0.8));
      this.dustRing.mesh.scale.setScalar(1 + this.dustRing.t * 1.8);
    }
    if (this.fx.trail) {
      this.fx.trailT += dt;
      const m = this.fx.trail.material;
      m.uniforms.uProgress.value = clamp01(this.fx.trailT / 0.22);
      m.uniforms.uOpacity.value = clamp01(1 - (this.fx.trailT - 0.20) / 0.55);
      if (this.fx.trailT > CFG.trailLife) this.clearTrail();
    }
    this.world.update(now, dt);
    this.updateCam(Math.max(dt, Math.min(rawDt, 0.2)));
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.rafId);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    this.hide();
    this.renderer.dispose();
  }

  /** Freeze-frame helper for screenshots and automated checks (?dbg / E2E). */
  debugAt(t) {
    if (!this.active) return false;
    this.paused = true;
    this.T = Math.max(0, t);
    this.pose(this.T);
    this.world.update(performance.now() / 1000, 0.016);
    this.updateCam(0.016);
    this.renderer.render(this.scene, this.camera);
    return true;
  }

  /** Replay the last round and hold it at `t` seconds (with the cut fx). */
  debugReplay(t) {
    if (!this.active || !this.lastRound) return false;
    this.debugLock = true;
    this.round(this.lastRound);
    this.paused = false;
    this.lastTs = 0;
    this.holdAt = Math.max(0, t);
    this.cutDone = false;
    this.T = this.holdAt;
    return true;
  }

  debugRelease() { this.holdAt = null; this.cutDone = false; this.debugLock = false; }

  resume() { this.paused = false; this.lastTs = 0; }

  /** Wardrobe preview: the chosen character and colour, turning slowly. */
  preview(profile) {
    if (!this.ready) return false;
    if (!this.portrait) this.portrait = new PortraitStage(this);
    this.portrait.show(profile);
    return true;
  }

  hidePreview() {
    if (this.portrait) this.portrait.hide();
  }

  /** Instant camera for inspection shots. */
  debugCam(x, y, z, tx, ty, tz, fov = 40) {
    this.cam.goal.pos.set(x, y, z);
    this.cam.goal.target.set(tx, ty, tz);
    this.cam.goal.fov = fov;
    this.cam.pos.copy(this.cam.goal.pos);
    this.cam.target.copy(this.cam.goal.target);
    this.cam.fov = fov;
    this.cam.speed = 999;
    this.updateCam(0.016);
    this.renderer.render(this.scene, this.camera);
  }
}

// ============================================================================
// helpers (foot stepping, root position, body apply)
// ============================================================================
function winnerSteps() {
  return [
    { foot: 'L', t0: 0.020, t1: 0.180, dz: 1.02, lift: 0.10 },
    { foot: 'R', t0: 0.020, t1: 0.200, dz: 0.62, lift: 0.02 },
    { foot: 'L', t0: 0.780, t1: 0.980, dz: -0.16, lift: 0.07 },
    { foot: 'R', t0: 0.780, t1: 0.980, dz: -0.06, lift: 0.05 },
  ];
}

function buildSteps(a, plan) {
  const cur = { L: a.feetHome.L.clone(), R: a.feetHome.R.clone() };
  return plan.map((p) => {
    const from = cur[p.foot].clone();
    const to = from.clone().addScaledVector(a.forward, p.dz);
    const s = Object.assign({}, p, { from, to });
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

/** Where the feet end up when the loser crumples: under and behind the body. */
function collapseFeet(a, hitAge) {
  const fall = smoothstep(0.06, 0.55, hitAge);
  const back = a.forward.clone().negate();
  const anchor = V(a.base.x, a.footY, a.base.z);
  const L = anchor.clone().addScaledVector(back, 0.30).addScaledVector(a.side, -0.07);
  const R = anchor.clone().addScaledVector(back, 0.46).addScaledVector(a.side, 0.06);
  return {
    L: a.feetHome.L.clone().lerp(L, fall),
    R: a.feetHome.R.clone().lerp(R, fall),
  };
}

function rootPosAt(a, u, hitAge, bp) {
  let feet = { L: a.feetHome.L.clone(), R: a.feetHome.R.clone() };
  if (a.mode === 'winner') {
    feet.L = footAt(a, 'L', u);
    feet.R = footAt(a, 'R', u);
  } else if (a.mode === 'target' && hitAge > 0.03) {
    const f = collapseFeet(a, hitAge);
    feet.L.copy(f.L);
    feet.R.copy(f.R);
  }
  const mid = feet.L.clone().add(feet.R).multiplyScalar(0.5);
  let lean = 0;
  if (a.mode === 'winner') lean = kf(u, [[0, 0], [0.055, 0.02], [0.252, 0.02], [0.322, 0.06], [0.46, 0.05], [0.9, 0.02], [2.6, 0]]);
  return feet.L.clone().add(feet.R).multiplyScalar(0.5).set(
    mid.x + a.forward.x * lean,
    bp ? bp.hipDrop : -0.05,
    mid.z + a.forward.z * lean,
  );
}

const _q = new THREE.Quaternion();

/**
 * 体の向き: 見合いでは画面側へ開いた斜め正面（standYaw）。
 * 合図からの一閃では相手方向（yaw）へ向き直り、踏み込みながら斬り抜ける。
 */
function bodyYawAt(a, u, isWinner) {
  const stand = a.standYaw;
  const atk = a.yaw;
  if (a.mode === 'idle') return stand;
  if (isWinner) {
    // 0.02s で踏み込みが始まるので、それに遅れずに相手側へ振り向く
    return stand + (atk - stand) * kf(u, [[-0.02, 0], [0.02, 0], [0.14, 1], [2.6, 1]]);
  }
  if (a.mode === 'fouler') {
    // フライングした側は体を開いたまま（あとで恥じる）
    return stand;
  }
  // 斬られる側・かわす側: 刃が迫るのに合わせて相手へ向き直る
  return stand + (atk - stand) * kf(u, [[0.0, 0], [0.17, 1], [2.6, 1]]);
}
function applyBody(a, bp, plan) {
  resetPose(a.rig);
  if (plan && plan.clip) {
    applyClip(a.rig, plan.clip, plan.t, {
      groups: plan.groups, weight: plan.weight, mode: 'swingOnly',
    });
  }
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

export const testables = { kf, winnerBody, loserBody, buildSteps, footAt, CFG };

// ============================================================================
// Wardrobe portrait: its own tiny WebGL view so the sheet can show the 3D
// character (and the seven colours) while the duel stage sits idle.
// ============================================================================
class PortraitStage {
  constructor(stage) {
    this.stage = stage;
    this.host = document.querySelector('.wardrobe-preview');
    this.img = document.getElementById('wardrobeImage');
    this.token = 0;
    this.actor = null;
  }

  mount() {
    if (this.renderer || !this.host) return !!this.renderer;
    const canvas = document.createElement('canvas');
    canvas.className = 'iai-portrait-3d';
    canvas.setAttribute('aria-hidden', 'true');
    this.host.appendChild(canvas);
    this.canvas = canvas;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch (e) {
      this.stage.onError(e);
      return false;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.scene = new THREE.Scene();
    this.scene.environment = this.stage.world.env;
    this.scene.add(new THREE.HemisphereLight(0xe8eeff, 0x40342a, 2.1));
    const key = new THREE.DirectionalLight(0xffe8c6, 3.6);
    key.position.set(-2.4, 3.4, 3.2);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9dc0ff, 3.0);
    rim.position.set(2.2, 2.4, -2.6);
    this.scene.add(rim);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    this.camera.position.set(0, 1.06, 3.0);
    this.camera.lookAt(0, 0.92, 0);
    this.clock = 0;
    this.tick = this.tick.bind(this);
    this.rafId = requestAnimationFrame(this.tick);
    return true;
  }

  async show(profile) {
    if (!this.mount()) return;
    const key = normalizeFighter(profile.fighter) + ':' + normalizeColor(profile.armor);
    if (key === this.key && this.actor) return;
    this.key = key;
    const token = ++this.token;
    const model = await createFighter(
      normalizeFighter(profile.fighter), normalizeColor(profile.armor),
      {
        sayaProto: this.stage.sayaProto, katanaProto: this.stage.katanaProto,
        sayaLongProto: this.stage.sayaLongProto, katanaLongProto: this.stage.katanaLongProto,
        sayaShortProto: this.stage.sayaShortProto, katanaShortProto: this.stage.katanaShortProto,
        env: this.stage.world.env,
      },
    ).catch((e) => { this.stage.onError(e); return null; });
    if (token !== this.token) { if (model) model.dispose(); return; }
    if (this.actor) {
      this.scene.remove(this.actor.root);
      this.actor.dispose();
    }
    this.actor = model;
    if (!model) return;
    model.saya.visible = false;
    model.katana.visible = false;
    model.root.position.set(0, 0, 0);
    model.root.rotation.set(0, -0.42, 0);
    this.scene.add(model.root);
    if (this.img) this.img.style.visibility = 'hidden';
    this.canvas.style.display = 'block';
    this.resize();
  }

  hide() {
    if (this.canvas) this.canvas.style.display = 'none';
    if (this.img) this.img.style.visibility = '';
  }

  resize() {
    if (!this.renderer) return;
    const r = (this.host || this.canvas).getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  tick(ts) {
    this.rafId = requestAnimationFrame(this.tick);
    if (!this.canvas || this.canvas.style.display === 'none' || document.hidden) return;
    const visible = this.host && this.host.offsetParent !== null;
    if (!visible) return;
    this.clock += 0.016;
    if (this.actor) {
      this.actor.root.rotation.y = -0.42 + Math.sin(this.clock * 0.55) * 0.38;
      this.actor.root.position.y = Math.sin(this.clock * 1.1) * 0.006;
    }
    this.renderer.render(this.scene, this.camera);
  }
}
