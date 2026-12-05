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
// `stance` is the 見合い (stand-off) pose: feet width/front, hip drop in metres,
// torso pitch/yaw in degrees, how far the knees splay out (`kneeOut`) and where
// the left hand rests (`saya` = on the scabbard mouth).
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
    saya: { a: [0.165, 1.100, 0.215], b: [-0.631, 0.829, 0.215] },
    envInt: 1.0,
    // 見合いの構え: 足を大きく開いた低い四股立ち。上体は起こして胸を画面へ、
    // 顔だけ相手へ向ける。右手は柄、左手は鯉口で抜刀の合図を待つ。
    stance: {
      width: 0.30, front: 0.06, drop: 0.18, pitch: 2, yaw: 0, toe: 40, kneeOut: 0.60,
      chestTurn: 14, headUp: -12, leftHand: 'saya',
    },
    stanceClip: 'idle', slashClip: 'slashGreat', deathClip: 'deathSword',
  },
  kunoichi: {
    url: 'assets/kunoichi.glb',
    clothing: 'kunoichi',
    scale: 0.99,
    saya: { a: [0.155, 1.060, 0.200], b: [-0.641, 0.789, 0.200] },
    envInt: 0.9,
    // くノ一も侍と同じ腰の構え: 鞘を腰の前に横たえ、右手は柄・左手は鯉口。
    stance: {
      width: 0.34, front: 0.05, drop: 0.22, pitch: 2, yaw: 0, toe: 42, kneeOut: 0.65,
      chestTurn: 14, headUp: 2, leftHand: 'saya',
    },
    stanceClip: 'idle', slashClip: 'slashShield', deathClip: 'deathKneel',
  },
  // Grab3D "Ninja" (CC0 1.0, the same authoring pipeline as the samurai and kunoichi).
  // His wakizashi lives in a scabbard on his back, so the stage keeps its own hip
  // scabbard hidden and starts the draw from over the right shoulder.
  ninja: {
    url: 'assets/ninja.glb',
    clothing: 'kunoichi',
    scale: 0.99,
    saya: { a: [0.155, 1.060, 0.200], b: [-0.641, 0.789, 0.200] },
    envInt: 0.9,
    // 忍者も腰の構えに揃える（右手は柄、左手は鯉口）。
    stance: {
      width: 0.34, front: 0.05, drop: 0.24, pitch: 2, yaw: 0, toe: 42, kneeOut: 0.65,
      chestTurn: 14, headUp: 2, leftHand: 'saya',
    },
    stanceClip: 'idle', slashClip: 'slashOut', deathClip: 'deathSword',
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
    saya: { a: [0.165, 1.100, 0.215], b: [-0.631, 0.829, 0.215] },
    envInt: 1.05,
    tachi: { bladeLen: 0.720, tsukaLen: 0.250, sori: 0.042 },
    stance: {
      width: 0.30, front: 0.06, drop: 0.17, pitch: 2, yaw: 0, toe: 38, kneeOut: 0.60,
      chestTurn: 14, headUp: -12, leftHand: 'saya',
    },
    stanceClip: 'idle', slashClip: 'slashGreat2', deathClip: 'deathBack',
    hidden: true,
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
    saya: { a: [0.165, 1.100, 0.215], b: [-0.631, 0.829, 0.215] },
    envInt: 1.0,
    // 浪人は侍と同じ体なので、見合いも同じ構え。
    stance: {
      width: 0.30, front: 0.06, drop: 0.18, pitch: 2, yaw: 0, toe: 40, kneeOut: 0.60,
      chestTurn: 14, headUp: -12, leftHand: 'saya',
    },
    stanceClip: 'idle', slashClip: 'slashGreat2', deathClip: 'deathSword',
  },
  // 武将侍・殿様・おとぼけ殿: no 3D body yet (they fall back to the samurai). They
  // keep their data for later, but the picker/CPU roster pass them over.
  warlord: { url: null, clothing: 'samurai', fallback: 'samurai', scale: 1.0, saya: { a: [0.165, 1.100, 0.215], b: [-0.631, 0.829, 0.215] }, envInt: 1.0, stance: { width: 0.30, front: 0.06, drop: 0.18, pitch: 2, yaw: 0, toe: 40, kneeOut: 0.60, chestTurn: 14, headUp: -12, leftHand: 'saya' }, stanceClip: 'idle', slashClip: 'slashGreat', deathClip: 'deathSword', hidden: true },
  lord: { url: null, clothing: 'samurai', fallback: 'samurai', scale: 1.0, saya: { a: [0.165, 1.100, 0.215], b: [-0.631, 0.829, 0.215] }, envInt: 1.0, stance: { width: 0.30, front: 0.06, drop: 0.18, pitch: 2, yaw: 0, toe: 40, kneeOut: 0.60, chestTurn: 14, headUp: -12, leftHand: 'saya' }, stanceClip: 'idle', slashClip: 'slashGreat', deathClip: 'deathSword', hidden: true },
  jester: { url: null, clothing: 'samurai', fallback: 'samurai', scale: 1.0, saya: { a: [0.165, 1.100, 0.215], b: [-0.631, 0.829, 0.215] }, envInt: 1.0, stance: { width: 0.30, front: 0.06, drop: 0.18, pitch: 2, yaw: 0, toe: 40, kneeOut: 0.60, chestTurn: 14, headUp: -12, leftHand: 'saya' }, stanceClip: 'idle', slashClip: 'slashGreat', deathClip: 'deathSword', hidden: true },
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
  return isVisible(id) ? id : 'samurai';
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
