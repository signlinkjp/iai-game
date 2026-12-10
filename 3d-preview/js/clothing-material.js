import * as THREE from '../vendor/three.module.js';
import { PALETTE } from './fighter-config.js';

// The characters pack skin, hair, cloth and metal into a single textured
// material, so a costume colour cannot be swapped by material.color.
// This shader recolours only the pixels that belong to the outfit and leaves
// skin, hair and the white linen alone:
//
//   samurai   … red lacquer armour  -> main,  gold fittings -> accent
//   kunoichi  … indigo cloth        -> main,  crimson cord  -> accent
//   shogun    … black lacquer       -> main,  gold fittings -> accent (gold fixed)
//   tengu     … the rogue's black coat and hood       -> main, green scarf -> accent
//   hannya    … the warrior's leather armour          -> main, steel studs -> accent
//   villager  … the tunic and trousers below the neck -> main, green cape -> accent
//   woman     … the terracotta jacket                 -> main, navy trousers -> accent
//
// The four clothing bodies are told apart by three things: channel ratios (which
// colour family), brightness/saturation (skin is bright, linen is white and
// flat, steel is grey), and the vertex's own height `iaiY` — the head sits above
// `iaiNeck`, so hair and faces are never recoloured. `iaiLift` brightens the
// painted shading first; the tengu's coat is almost black, so it needs a big
// lift to read as a cloth robe at all.

// The height varying only exists for the four clothing bodies; the legacy
// profiles must not declare it, or the two stages disagree and the program
// fails validation on strict drivers (SwiftShader).
const UNIFORMS = 'uniform vec3 iaiMain;\nuniform vec3 iaiAccent;\nuniform float iaiKunoichi;\nuniform float iaiLift;\nuniform float iaiNeck;\nuniform float iaiMetal;\n';
const VERT_HEAD = UNIFORMS;
const VERT_HEAD_Y = UNIFORMS + 'varying float iaiY;\n';

const MASK_LEGACY = /* glsl */`
  float rg = src.r / max(src.g, 0.004);
  float rb = src.r / max(src.b, 0.004);
  float bg = src.b / max(src.g, 0.004);
  float redMask = smoothstep(2.35, 3.60, rg) * smoothstep(1.30, 1.95, rb);
  float blueMask = smoothstep(1.14, 1.52, bg) * smoothstep(1.05, 1.35, bg * (src.g / max(src.r, 0.004)));
  float goldMask = smoothstep(1.70, 3.20, src.g / max(src.b, 0.004))
                 * smoothstep(0.30, 0.58, src.g / max(src.r, 0.004))
                 * smoothstep(0.10, 0.28, max(max(src.r, src.g), src.b));
  float mainMask = mix(redMask, blueMask, iaiKunoichi);
  float accentMask = mix(goldMask * (1.0 - redMask), redMask * (1.0 - blueMask), iaiKunoichi);
`;

/**
 * The shared "what is cloth" test for the four new bodies: everything below the
 * neck that is neither skin (bright and pink) nor white linen nor steel studs.
 * Each profile then adds its own family test on top.
 */
const CLOTH_BASE = /* glsl */`
  float bright = max(max(src.r, src.g), src.b);
  float sat = (bright - min(min(src.r, src.g), src.b)) / max(bright, 0.004);
  float rg = src.r / max(src.g, 0.004);
  float rb = src.r / max(src.b, 0.004);
  // skin keeps a blue component (b/r 0.18-0.45) while every cloth family here
  // is a red/olive tone with almost no blue (b/r < 0.10) — that single ratio
  // separates hands and face from the garments, shadows included
  float br = src.b / max(src.r, 0.004);
  float skin = smoothstep(0.055, 0.13, br) * (1.0 - smoothstep(0.45, 0.62, br));
  float linen = (1.0 - smoothstep(0.28, 0.52, sat)) * smoothstep(0.42, 0.68, bright);
  float headGate = smoothstep(iaiNeck - 0.035, iaiNeck + 0.035, iaiY);
  float cloth = (1.0 - skin) * (1.0 - headGate) * (1.0 - linen);
  float steel = (1.0 - smoothstep(0.16, 0.34, sat)) * smoothstep(0.12, 0.34, bright) * iaiMetal;
`;

// 天狗: the coat, trousers and hood take the costume colour; the green scarf is
// the trim. The hood sits above the neck, so this one does not gate on height.
const MASK_TENGU = /* glsl */`
  float green = smoothstep(1.06, 1.30, src.g / max(src.r, 0.004)) * smoothstep(1.08, 1.40, src.g / max(src.b, 0.004));
  float mainMask = cloth * (1.0 - green);
  float accentMask = green * (1.0 - skin) * (1.0 - linen);
`;

// 般若: leather armour below the neck is the armour colour, the steel studs are
// the fittings.
const MASK_HANNYA = /* glsl */`
  float mainMask = cloth * (1.0 - steel);
  float accentMask = steel * (1.0 - headGate);
`;

// 村人: the tunic and trousers are the kimono colour, the green shoulder cape
// the trim; the unbleached sleeves and the apron stay as they are.
const MASK_VILLAGER = /* glsl */`
  float cape = smoothstep(1.04, 1.28, src.g / max(src.r, 0.004)) * smoothstep(1.08, 1.40, src.g / max(src.b, 0.004));
  float mainMask = cloth * (1.0 - cape);
  float accentMask = cape * (1.0 - linen);
`;

// 女剣士: the terracotta jacket takes the costume colour, the navy trousers a
// darker shade of it (the added hakama covers most of them).
const MASK_WOMAN = /* glsl */`
  float navy = smoothstep(1.20, 1.55, src.b / max(src.r, 0.004)) * smoothstep(1.10, 1.40, src.b / max(src.g, 0.004));
  float mainMask = cloth * navy * 0.0 + cloth * (1.0 - navy * 0.0);
  float accentMask = cloth * navy;
`;

const MASKS = {
  tengu: MASK_TENGU, hannya: MASK_HANNYA, villager: MASK_VILLAGER, woman: MASK_WOMAN,
};

const RECOLOR_TAIL = /* glsl */`
    // keep the painted shading, lift it so coloured cloth keeps its punch
    float detail = clamp(pow(max(max(src.r, src.g), src.b), 0.82) * 1.28 * iaiLift, 0.02, 1.7);
    diffuseColor.rgb = mix(src, iaiMain * detail, clamp(mainMask, 0.0, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, iaiAccent * detail, clamp(accentMask, 0.0, 1.0));
    #ifdef IAI_NAVY
    // the navy trousers under the hakama: a darker shade of the same costume
    diffuseColor.rgb = mix(diffuseColor.rgb, iaiMain * detail * 0.45, clamp(accentMask, 0.0, 1.0));
    #endif
  }
`;

const LIFT = { samurai: 1.0, kunoichi: 1.0, shogun: 1.12, tengu: 2.05, hannya: 1.0, villager: 1.05, woman: 1.0 };
// tengu: the hood is part of the outfit, so its gate sits above the model
const NECK = { tengu: 2.40, hannya: 1.50, villager: 1.47, woman: 1.47 };
const METAL = { hannya: 1, tengu: 0, villager: 0, woman: 0 };

/**
 * Clone a source material and return a costume-tinted copy.
 * @param {THREE.Material} original source material of the GLB
 * @param {string} profile which colour family to recolour
 * @param {string} color one of the PALETTE keys
 */
export function clothingMaterial(original, profile = 'samurai', color = 'blue') {
  const material = original.clone();
  const p = PALETTE[color] || PALETTE.blue;
  let main = new THREE.Color(p.main);
  let accent = new THREE.Color(p.accent);
  // the shogun wears black lacquer with gold fittings: the seven colours only
  // tint the lacquer, and the trim is always gold
  if (profile === 'shogun') {
    main = main.clone().multiplyScalar(0.42).lerp(new THREE.Color(0x14100f), 0.45);
    accent = new THREE.Color(0xffc95e);
  }
  if (profile === 'woman') accent = main.clone();
  const kunoichi = profile === 'kunoichi' ? 1 : 0;
  const masks = MASKS[profile];
  material.onBeforeCompile = (shader) => {
    shader.uniforms.iaiMain = { value: main };
    shader.uniforms.iaiAccent = { value: accent };
    shader.uniforms.iaiKunoichi = { value: kunoichi };
    shader.uniforms.iaiLift = { value: LIFT[profile] || 1.0 };
    shader.uniforms.iaiNeck = { value: NECK[profile] ?? 99 };
    shader.uniforms.iaiMetal = { value: METAL[profile] || 0 };
    if (masks) {
      shader.vertexShader = VERT_HEAD_Y + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  iaiY = position.y;',
      );
    } else {
      shader.vertexShader = VERT_HEAD + shader.vertexShader;
    }
    shader.fragmentShader = (masks ? VERT_HEAD_Y : VERT_HEAD) + shader.fragmentShader.replace('#include <map_fragment>', () => (
      '#include <map_fragment>\n{\n  vec3 src = diffuseColor.rgb;\n'
      + (masks ? (CLOTH_BASE + masks) : MASK_LEGACY) + RECOLOR_TAIL
    ));
  };
  material.customProgramCacheKey = () => 'iai-clothes-v4-' + profile;
  if (profile === 'woman') {
    material.defines = Object.assign({}, material.defines, { IAI_NAVY: '' });
  }
  return material;
}
