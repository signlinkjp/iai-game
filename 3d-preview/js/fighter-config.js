// Character roster for the 3D stage.
// Paths are relative to 3d-proto/. A `url` of null means "no GLB yet": that
// character keeps the original 2D art and the 3D stage simply does not show it.
//
// Adding a character later is one line here:
//   ninja: { url: 'assets/ninja.glb', clothing: 'kunoichi', ... }
// `clothing` picks which source-texture colour profile the shader recolours
// (see clothing-material.js). `saya` is where our own scabbard sits (hip or back),
// measured in the model's rest pose; `scale` equalises the model heights.
//
// `hidden: true` keeps a finished character in the data (name, voice, sprites) but
// out of the picker, the CPU roster and the cast — flip the flag to bring it back.
// `stance` is the 見合い (stand-off) pose: 内脚 (the leg on the opponent's side) steps
// forward with a deep bent knee, 外脚 (the far leg) stretches back-out. All of it is
// body-local metres: `feet.inner/outer` = {a: 相手方向, b: 画面方向, yaw: つま先[度]},
// `knees` = 膝を向ける方向 [a, b], `drop` = 腰の落とし [m], `pitch`/`chestTurn`/
// `headUp` [度], `sayaGrip` = 鞘を握る左手の位置 [m, 柄尻から]. The inner/outer pair is
// resolved per seat (stage3d Actor#legRole), so the left and right seats mirror.
//
// 見合いの刀（reference 2026-12-05）: 鞘は腰の前をほぼ水平に横切り、柄は相手側
// （内側）、鞘先は外側へ低く伸びる。右手は柄、左手は鯉口。`saya.a` は柄尻、
// `saya.b` は鞘先で、どちらもモデルの rest 姿勢のメートル。座標は左（画面左）に
// 立つときの向きで、右側に立つときは x を反転して鏡像にする（character.js の
// `mirror`）。x+ = 相手側、z+ = 正面（カメラ側）。
export const FIGHTERS = {
  samurai: {
    url: 'assets/samurai.glb',
    clothing: 'samurai',
    scale: 1.0,
    saya: { a: [0.165, 1.030, 0.235], b: [-0.631, 0.745, 0.235] },
    envInt: 1.0,
    // 見合いの構え: 内脚を踏み出して膝を曲げ、外脚は斜め後ろ外へ伸ばす。上体は
    // 画面へ開きつつ相手へ35〜40°、胸を張って首と頭を水平に保つ。
    stance: {
      feet: {
        inner: { a: 0.30, b: 0.00, yaw: 46 },
        outer: { a: -0.46, b: 0.08, yaw: -86 },
      },
      knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] },
      rootShift: { a: 0.12, b: 0 },
      drop: 0.13, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05,
      handFwd: 0.02, wristTwist: 1.25, fingerCurl: 1, leftHand: 'saya',
    },
    // 2026-12-06 の追加分: 立ち構えは Great Sword Idle 2、斬撃は切れのいい Great Sword Slash 3。
    stanceClip: 'idleGreat2', slashClip: 'slashGreat3', deathClip: 'deathSword', impactClip: 'impact',
    hidden: true,
  },
  kunoichi: {
    url: 'assets/kunoichi.glb',
    clothing: 'kunoichi',
    scale: 0.99,
    saya: { a: [0.155, 0.990, 0.225], b: [-0.641, 0.705, 0.225] },
    envInt: 0.9,
    // くノ一も侍と同じ構え。より低く、より広く踏む。
    stance: {
      feet: {
        inner: { a: 0.33, b: 0.00, yaw: 50 },
        outer: { a: -0.50, b: 0.10, yaw: -88 },
      },
      knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] },
      rootShift: { a: 0.13, b: 0 },
      drop: 0.16, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05,
      handFwd: 0.02, wristTwist: 2.0, fingerCurl: 1, leftHand: 'saya',
    },
    // くノ一は低いしゃがみ構え (Sword And Shield Crouch Idle)、倒れは Sword And Shield Death 2。
    stanceClip: 'crouchShield', slashClip: 'slashShield', deathClip: 'deathShield2', impactClip: 'impact',
    hidden: true,
  },
  // Grab3D "Ninja" (CC0 1.0, the same authoring pipeline as the samurai and kunoichi).
  // His wakizashi lives in a scabbard on his back, so the stage keeps its own hip
  // scabbard hidden and starts the draw from over the right shoulder.
  ninja: {
    url: 'assets/ninja.glb',
    clothing: 'kunoichi',
    scale: 0.99,
    saya: { a: [0.155, 0.990, 0.225], b: [-0.641, 0.705, 0.225] },
    envInt: 0.9,
    // 忍者もくノ一と同じ低い構えに揃える（右手は柄、左手は鞘）。
    stance: {
      feet: {
        inner: { a: 0.33, b: 0.00, yaw: 50 },
        outer: { a: -0.50, b: 0.10, yaw: -88 },
      },
      knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] },
      rootShift: { a: 0.13, b: 0 },
      drop: 0.16, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05,
      handFwd: 0.02, wristTwist: 2.0, fingerCurl: 1, leftHand: 'saya',
    },
    // 忍者も低いしゃがみ構え (Great Sword Crouching 2)。
    stanceClip: 'crouchGreat2', slashClip: 'slashOut', deathClip: 'deathShield2', impactClip: 'impact',
    hidden: true,
  },
  // 将軍 (SHOGUN): the samurai body re-lacquered black with gold fittings (see
  // shogun.js), a taller kuwagata crest and a longer tachi. The fourth body you
  // can pick, and the one the CPU reaches for at the top difficulty.
  shogun: {
    url: 'assets/samurai.glb',
    sharesModel: 'samurai',
    clothing: 'shogun',
    variant: 'shogun',
    scale: 1.03,
    saya: { a: [0.165, 1.030, 0.235], b: [-0.631, 0.745, 0.235] },
    envInt: 1.05,
    tachi: { bladeLen: 0.720, tsukaLen: 0.250, sori: 0.042 },
    stance: {
      feet: {
        inner: { a: 0.30, b: 0.00, yaw: 46 },
        outer: { a: -0.46, b: 0.08, yaw: -86 },
      },
      knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] },
      rootShift: { a: 0.12, b: 0 },
      drop: 0.13, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05,
      handFwd: 0.02, wristTwist: 1.25, fingerCurl: 1, leftHand: 'saya',
    },
    stanceClip: 'idleGreat2', slashClip: 'slashGreat2', deathClip: 'deathBack', impactClip: 'impact',
    hidden: true,
  },
  // ---------------------------------------------------------------- 3D モードの4体
  // 上級（CPU達人）モードの3D対戦で選べる4人。どれも CC0 / パブリックドメインの
  // 体に、鬼面（CC0）と実行時生成の小物を載せて和風に仕立てています。
  // `face` = 鬼面の Head への装着位置（Head ボーンの rest 位置からの m・前が +z）、
  // `kit` = 体に足す小物（js/folk.js）。
  tengu: {
    url: 'assets/tengu.glb',
    clothing: 'tengu',
    scale: 0.99,
    saya: { a: [0.161, 1.141, 0.165], b: [-0.635, 0.856, 0.165] },
    envInt: 1.0,
    face: { kind: 'tengu', url: 'assets/oni-mask.glb', scale: 0.140, pos: [0.004, 0.066, 0.100], rot: [0, 0, 0] },
    stance: {
      feet: {
        inner: { a: 0.30, b: 0.00, yaw: 46 },
        outer: { a: -0.46, b: 0.08, yaw: -86 },
      },
      knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] },
      rootShift: { a: 0.12, b: 0 },
      drop: 0.13, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05,
      handFwd: 0.02, wristTwist: 1.25, fingerCurl: 1, leftHand: 'saya',
    },
    stanceClip: 'idleGreat2', slashClip: 'slashGreat3', deathClip: 'deathSword', impactClip: 'impact',
  },
  hannya: {
    url: 'assets/hannya.glb',
    clothing: 'hannya',
    scale: 0.96,
    saya: { a: [0.161, 1.140, 0.128], b: [-0.635, 0.855, 0.128] },
    envInt: 1.0,
    face: { kind: 'hannya', url: 'assets/oni-mask.glb', scale: 0.138, pos: [0.018, 0.072, 0.188], rot: [0, 0, 0] },
    stance: {
      feet: {
        inner: { a: 0.30, b: 0.00, yaw: 46 },
        outer: { a: -0.46, b: 0.08, yaw: -86 },
      },
      knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] },
      rootShift: { a: 0.12, b: 0 },
      drop: 0.13, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 2, sayaGrip: 0.26, hiltGrip: 0.05,
      handFwd: 0.02, wristTwist: 1.25, fingerCurl: 1, leftHand: 'saya',
    },
    stanceClip: 'idleGreat2', slashClip: 'slashGreat3', deathClip: 'deathSword', impactClip: 'impact',
  },
  villager: {
    url: 'assets/villager.glb',
    clothing: 'villager',
    scale: 1.0,
    saya: { a: [0.161, 1.071, 0.184], b: [-0.635, 0.786, 0.184] },
    envInt: 1.0,
    kit: 'villager',
    stance: {
      feet: {
        inner: { a: 0.30, b: 0.00, yaw: 46 },
        outer: { a: -0.46, b: 0.08, yaw: -86 },
      },
      knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] },
      rootShift: { a: 0.12, b: 0 },
      drop: 0.13, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05,
      handFwd: 0.02, wristTwist: 1.25, fingerCurl: 1, leftHand: 'saya',
    },
    stanceClip: 'idleGreat2', slashClip: 'slashGreat3', deathClip: 'deathSword', impactClip: 'impact',
  },
  woman: {
    url: 'assets/woman.glb',
    clothing: 'woman',
    scale: 1.02,
    saya: { a: [0.161, 1.121, 0.185], b: [-0.635, 0.836, 0.185] },
    envInt: 0.95,
    kit: 'woman',
    stance: {
      feet: {
        inner: { a: 0.28, b: 0.00, yaw: 44 },
        outer: { a: -0.42, b: 0.08, yaw: -84 },
      },
      knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] },
      rootShift: { a: 0.11, b: 0 },
      drop: 0.12, pitch: 5, yaw: 0, chestTurn: 15, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05,
      handFwd: 0.02, wristTwist: 1.6, fingerCurl: 1, leftHand: 'saya',
    },
    stanceClip: 'idleGreat2', slashClip: 'slashGreat3', deathClip: 'deathSword', impactClip: 'impact',
  },
  // Not yet modelled — these three fall back to the samurai model.
  // 浪人 (RONIN): the plain samurai — the same body with the kabuto taken off,
  // hair + chonmage + hachimaki built on the same rig (see ronin.js). Same
  // skeleton, so every Mixamo clip and all seven colours work unchanged.
  ronin: {
    url: 'assets/samurai.glb',
    sharesModel: 'samurai',
    clothing: 'samurai',
    variant: 'ronin',
    scale: 1.0,
    saya: { a: [0.165, 1.030, 0.235], b: [-0.631, 0.745, 0.235] },
    envInt: 1.0,
    // 浪人は侍と同じ体なので、見合いも同じ構え。
    stance: {
      feet: {
        inner: { a: 0.30, b: 0.00, yaw: 46 },
        outer: { a: -0.46, b: 0.08, yaw: -86 },
      },
      knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] },
      rootShift: { a: 0.12, b: 0 },
      drop: 0.13, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05,
      handFwd: 0.02, wristTwist: 1.25, fingerCurl: 1, leftHand: 'saya',
    },
    // 浪人も一閃は Great Sword Slash 3（Combo は振りかぶりが長く、切り口に間に合わない）。
    stanceClip: 'idleGreat2', slashClip: 'slashGreat3', deathClip: 'deathSword', impactClip: 'impact',
    hidden: true,
  },
  // 武将侍・殿様・おとぼけ殿: no 3D body yet (they fall back to the samurai). They
  // keep their data for later, but the picker/CPU roster pass them over.
  warlord: { url: null, clothing: 'samurai', fallback: 'samurai', scale: 1.0, saya: { a: [0.165, 1.030, 0.235], b: [-0.631, 0.745, 0.235] }, envInt: 1.0, stance: { feet: { inner: { a: 0.30, b: 0.00, yaw: 46 }, outer: { a: -0.46, b: 0.08, yaw: -86 } }, knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] }, rootShift: { a: 0.12, b: 0 }, drop: 0.13, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05, handFwd: 0.02, wristTwist: 1.25, fingerCurl: 1, leftHand: 'saya' }, stanceClip: 'idle', slashClip: 'slashGreat2', deathClip: 'deathSword', hidden: true },
  lord: { url: null, clothing: 'samurai', fallback: 'samurai', scale: 1.0, saya: { a: [0.165, 1.030, 0.235], b: [-0.631, 0.745, 0.235] }, envInt: 1.0, stance: { feet: { inner: { a: 0.30, b: 0.00, yaw: 46 }, outer: { a: -0.46, b: 0.08, yaw: -86 } }, knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] }, rootShift: { a: 0.12, b: 0 }, drop: 0.13, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05, handFwd: 0.02, wristTwist: 1.25, fingerCurl: 1, leftHand: 'saya' }, stanceClip: 'idle', slashClip: 'slashGreat2', deathClip: 'deathSword', hidden: true },
  jester: { url: null, clothing: 'samurai', fallback: 'samurai', scale: 1.0, saya: { a: [0.165, 1.030, 0.235], b: [-0.631, 0.745, 0.235] }, envInt: 1.0, stance: { feet: { inner: { a: 0.30, b: 0.00, yaw: 46 }, outer: { a: -0.46, b: 0.08, yaw: -86 } }, knees: { inner: [0.15, 1.0], outer: [-0.40, 0.92] }, rootShift: { a: 0.12, b: 0 }, drop: 0.13, pitch: 5, yaw: 0, chestTurn: 16, headUp: -2, facePitch: 7, sayaGrip: 0.26, hiltGrip: 0.05, handFwd: 0.02, wristTwist: 1.25, fingerCurl: 1, leftHand: 'saya' }, stanceClip: 'idle', slashClip: 'slashGreat2', deathClip: 'deathSword', hidden: true },
};

/** The four bodies you can pick (the models with a 3D body of their own). */
export const ROSTER = Object.keys(FIGHTERS).filter((id) => FIGHTERS[id].url && !FIGHTERS[id].hidden);

export function isVisible(id) {
  return ROSTER.indexOf(id) >= 0;
}

// The seven outfit colours of the app (blue, red, black, white, green, gold, purple).
// `main` recolours the armour / cloth, `accent` the trim (gold lacquer, crimson cord).
export const PALETTE = {
  blue: { main: '#356eb4', accent: '#bed5eb' },
  red: { main: '#b82d3d', accent: '#d6ab58' },
  black: { main: '#2b2f39', accent: '#9aa0ae' },
  white: { main: '#e6e2d6', accent: '#b98f52' },
  green: { main: '#2f8360', accent: '#c9bd76' },
  gold: { main: '#c79f45', accent: '#fff0b4' },
  purple: { main: '#7f54a1', accent: '#dbc0e9' },
};

export function normalizeFighter(id) {
  const cfg = FIGHTERS[id];
  if (cfg && cfg.url) return id;
  if (cfg && cfg.fallback) return cfg.fallback;
  return 'samurai';
}

/** A fighter the player may actually pick: a hidden one falls back to the samurai. */
export function normalizePick(id) {
  return isVisible(id) ? id : (ROSTER[0] || 'samurai');
}

export function normalizeColor(id) {
  return PALETTE[id] ? id : 'blue';
}

/** Read {fighter, armor} from an original sprite path (assets/fighters/<id>/<color>-<pose>.webp). */
export function profileFromSource(src) {
  const m = String(src || '').match(/fighters\/([^/]+)\/([a-z]+)-\d+\.webp/);
  if (m) return { fighter: m[1], armor: m[2] };
  const r = String(src || '').match(/samurai-(blue|red)\.webp/);
  if (r) return { fighter: 'samurai', armor: r[1] };
  return null;
}

/** Loader-style url for a fighter, or null when the character has no 3D model. */
export function modelUrl(id) {
  const cfg = FIGHTERS[id];
  return cfg && cfg.url ? cfg.url : null;
}
