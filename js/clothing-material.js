import * as THREE from '../vendor/three.module.js';
import { PALETTE } from './fighter-config.js';

// The Samurai and Kunoichi GLBs pack skin, hair, cloth and metal into a single
// textured material, so a costume colour cannot be swapped by material.color.
// This shader recolours only the pixels of the source colour families that
// belong to the outfit, judged by channel ratios (scale invariant, so shading
// detail is preserved), and leaves skin and hair untouched:
//   samurai  … red lacquer armour  -> main,  gold fittings -> accent
//   kunoichi … indigo cloth        -> main,  crimson cord  -> accent
const VERT_HEAD = 'uniform vec3 iaiMain;\nuniform vec3 iaiAccent;\nuniform float iaiKunoichi;\n';

const RECOLOR = /* glsl */`
  #include <map_fragment>
  {
    vec3 src = diffuseColor.rgb;
    float rg = src.r / max(src.g, 0.004);
    float rb = src.r / max(src.b, 0.004);
    float bg = src.b / max(src.g, 0.004);
    // red lacquer / crimson cord
    float redMask = smoothstep(2.35, 3.60, rg) * smoothstep(1.30, 1.95, rb);
    // indigo cloth
    float blueMask = smoothstep(1.14, 1.52, bg) * smoothstep(1.05, 1.35, bg * (src.g / max(src.r, 0.004)));
    // gold fittings (bright, green above blue)
    float goldMask = smoothstep(1.70, 3.20, src.g / max(src.b, 0.004))
                   * smoothstep(0.30, 0.58, src.g / max(src.r, 0.004))
                   * smoothstep(0.10, 0.28, max(max(src.r, src.g), src.b));
    float mainMask = mix(redMask, blueMask, iaiKunoichi);
    float accentMask = mix(goldMask * (1.0 - redMask), redMask * (1.0 - blueMask), iaiKunoichi);
    // keep the painted shading, lift it a little so coloured cloth keeps its punch
    float detail = clamp(pow(max(max(src.r, src.g), src.b), 0.82) * 1.28, 0.02, 1.0);
    diffuseColor.rgb = mix(src, iaiMain * detail, mainMask);
    diffuseColor.rgb = mix(diffuseColor.rgb, iaiAccent * detail, accentMask);
  }
`;

/**
 * Clone a source material and return a costume-tinted copy.
 * @param {THREE.Material} original source material of the GLB
 * @param {'samurai'|'kunoichi'} profile which colour family to recolour
 * @param {string} color one of the PALETTE keys
 */
export function clothingMaterial(original, profile = 'samurai', color = 'blue') {
  const material = original.clone();
  const p = PALETTE[color] || PALETTE.blue;
  let main = new THREE.Color(p.main);
  // the shogun wears black lacquer with gold fittings: the seven colours only
  // tint the lacquer, and the trim is always gold
  let accent = new THREE.Color(p.accent);
  if (profile === 'shogun') {
    main = main.clone().multiplyScalar(0.42).lerp(new THREE.Color(0x14100f), 0.45);
    accent = new THREE.Color(0xffc95e);
  }
  const kunoichi = profile === 'kunoichi' ? 1 : 0;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.iaiMain = { value: main };
    shader.uniforms.iaiAccent = { value: accent };
    shader.uniforms.iaiKunoichi = { value: kunoichi };
    shader.fragmentShader = VERT_HEAD + shader.fragmentShader.replace('#include <map_fragment>', () => RECOLOR);
  };
  material.customProgramCacheKey = () => 'iai-clothes-v2';
  return material;
}
