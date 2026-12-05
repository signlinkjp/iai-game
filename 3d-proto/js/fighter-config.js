// Character roster for the 3D stage.
// Paths are relative to 3d-proto/. A `url` of null means "no GLB yet": that
// character keeps the original 2D art and the 3D stage simply does not show it.
//
// Adding a character later is one line here:
//   ninja: { url: 'assets/ninja.glb', clothing: 'kunoichi', ... }
// `clothing` picks which source-texture colour profile the shader recolours
// (see clothing-material.js). `saya` is where our own scabbard sits on the hip,
// measured in the model's rest pose; `scale` equalises the model heights.
export const FIGHTERS = {
  samurai: {
    url: 'assets/samurai.glb',
    clothing: 'samurai',
    scale: 1.0,
    saya: { a: [0.085, 1.075, 0.315], b: [0.315, 0.625, -0.285] },
    envInt: 1.0,
    // 見合いの構え: 左足を前に踏み出し、腰を落として左手は鞘、右手は柄。
    stance: { width: 0.13, front: 0.22, drop: 0.055, pitch: 5, yaw: 10, leftHand: 'saya' },
    stanceClip: 'idle', slashClip: 'slashGreat', deathClip: 'deathSword',
  },
  kunoichi: {
    url: 'assets/kunoichi.glb',
    clothing: 'kunoichi',
    scale: 0.99,
    saya: { a: [0.085, 1.040, 0.300], b: [0.305, 0.600, -0.270] },
    envInt: 0.9,
    // くノ一: 侍より低く前傾した忍びの構え。
    stance: { width: 0.15, front: 0.19, drop: 0.085, pitch: 10, yaw: 16, leftHand: 'saya' },
    stanceClip: 'crouch', slashClip: 'slashShield', deathClip: 'deathKneel',
  },
  // Grab3D "Ninja" (CC0 1.0, the same authoring pipeline as the samurai and kunoichi).
  // His wakizashi lives in a scabbard on his back, so the stage keeps its own hip
  // scabbard hidden and starts the draw from over the right shoulder.
  ninja: {
    url: 'assets/ninja.glb',
    clothing: 'kunoichi',
    scale: 0.99,
    saya: { a: [-0.20, 1.52, -0.16], b: [0.26, 0.95, -0.30] },
    showSaya: false,
    hideSwordAtRest: true,
    envInt: 0.9,
    // 忍者: 背中の柄に右手を添え、左手は前へ添える半身の低い構え。
    stance: { width: 0.16, front: 0.16, drop: 0.10, pitch: 12, yaw: 6, leftHand: 'guard' },
    stanceClip: 'crouch', slashClip: 'slashOut', deathClip: 'deathSword',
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
    saya: { a: [0.085, 1.070, 0.315], b: [0.335, 0.590, -0.305] },
    envInt: 1.05,
    tachi: { bladeLen: 0.720, tsukaLen: 0.250, sori: 0.042 },
    stance: { width: 0.165, front: 0.235, drop: 0.050, pitch: 4, yaw: 12, leftHand: 'saya' },
    stanceClip: 'idle', slashClip: 'slashGreat2', deathClip: 'deathBack',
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
    saya: { a: [0.085, 1.075, 0.315], b: [0.315, 0.625, -0.285] },
    envInt: 1.0,
    stance: { width: 0.13, front: 0.22, drop: 0.055, pitch: 5, yaw: 10, leftHand: 'saya' },
    stanceClip: 'idle', slashClip: 'slashGreat2', deathClip: 'deathSword',
  },
  warlord: { url: null, clothing: 'samurai', fallback: 'samurai', scale: 1.0, saya: { a: [0.085, 1.075, 0.315], b: [0.315, 0.625, -0.285] }, envInt: 1.0, stance: { width: 0.13, front: 0.22, drop: 0.055, pitch: 5, yaw: 10, leftHand: 'saya' }, stanceClip: 'idle', slashClip: 'slashGreat', deathClip: 'deathSword' },
  lord: { url: null, clothing: 'samurai', fallback: 'samurai', scale: 1.0, saya: { a: [0.085, 1.075, 0.315], b: [0.315, 0.625, -0.285] }, envInt: 1.0, stance: { width: 0.13, front: 0.22, drop: 0.055, pitch: 5, yaw: 10, leftHand: 'saya' }, stanceClip: 'idle', slashClip: 'slashGreat', deathClip: 'deathSword' },
  jester: { url: null, clothing: 'samurai', fallback: 'samurai', scale: 1.0, saya: { a: [0.085, 1.075, 0.315], b: [0.315, 0.625, -0.285] }, envInt: 1.0, stance: { width: 0.13, front: 0.22, drop: 0.055, pitch: 5, yaw: 10, leftHand: 'saya' }, stanceClip: 'idle', slashClip: 'slashGreat', deathClip: 'deathSword' },
};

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
