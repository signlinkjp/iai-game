import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from '../vendor/addons/loaders/DRACOLoader.js';
import { clone as cloneSkinned } from '../vendor/addons/utils/SkeletonUtils.js';
import { FIGHTERS } from './fighter-config.js';
import { clothingMaterial } from './clothing-material.js';
import { buildRig } from './rig.js';
import { addShogunOrnaments } from './shogun.js';
import { stripKabuto, addRoninHair } from './ronin.js';
import { loadMask, addTenguFace, addHannyaFace } from './oni.js';
import { addVillagerKit, addSwordswomanKit } from './folk.js';

const BASE = new URL('../', import.meta.url);
const draco = new DRACOLoader().setDecoderPath(new URL('vendor/draco/', BASE).href);
const loader = new GLTFLoader().setDRACOLoader(draco);

const templates = new Map(); // fighter id -> Promise<THREE.Group> (raw gltf scene)

export function hasModel(id) {
  return !!(FIGHTERS[id] && FIGHTERS[id].url);
}

function loadTemplate(id) {
  const cfg = FIGHTERS[id];
  if (!cfg || !cfg.url) return Promise.resolve(null);
  // a re-dressed body (将軍) reuses the body it is built from — one copy in memory
  if (cfg.sharesModel) return loadTemplate(cfg.sharesModel);
  if (!templates.has(id)) {
    templates.set(id, loader.loadAsync(new URL(cfg.url, BASE).href).then((gltf) => {
      const root = gltf.scene;
      root.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false;
          o.castShadow = false;
          o.receiveShadow = false;
        }
      });
      return root;
    }));
  }
  return templates.get(id);
}

function basisFromDir(dir, refUp = new THREE.Vector3(0, 1, 0)) {
  const y = dir.clone().normalize();
  let x = new THREE.Vector3().crossVectors(refUp, y);
  if (x.lengthSq() < 1e-6) x = new THREE.Vector3(1, 0, 0).cross(y);
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** Preload one or more characters (used while the title screen is showing). */
export async function preload(id) {
  await loadTemplate(id);
}

/**
 * Build a fresh, independently-posable fighter for the stage.
 * The GLB is parsed once per character; every call gets its own skeleton,
 * materials (with the chosen costume colour) and scabbard holder.
 */
export async function createFighter(id, color, opts) {
  const cfg = FIGHTERS[id];
  if (!cfg || !cfg.url) return null;
  const template = await loadTemplate(id);
  if (!template) return null;
  const root = cloneSkinned(template);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const tint = (m) => {
      if (!m) return m;
      const next = clothingMaterial(m, cfg.clothing, color);
      if (next.map) next.map.anisotropy = 4;
      return next;
    };
    o.material = Array.isArray(o.material) ? o.material.map(tint) : tint(o.material);
    if (o.isMesh) o.frustumCulled = false;
  });
  root.updateMatrixWorld(true);
  const rig = buildRig(root);

  // our own scabbard: on the hip, worn across the front of the waist (see
  // fighter-config `saya`). The right-hand seat gets the mirror image so both
  // fighters hold the hilt inwards and let the tip run outwards.
  const mirror = !!opts.mirror;
  const A = new THREE.Vector3(...cfg.saya.a);
  const B = new THREE.Vector3(...cfg.saya.b);
  if (mirror) { A.x = -A.x; B.x = -B.x; }
  const dir = B.clone().sub(A).normalize();
  const quat = basisFromDir(dir);
  const hips = rig.bones[cfg.sayaBone] || rig.bones.Hips;
  const holder = new THREE.Object3D();
  holder.name = 'iai-saya';
  hips.add(holder);
  hips.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(hips.matrixWorld).invert();
  const desired = new THREE.Matrix4().compose(A, quat, new THREE.Vector3(1, 1, 1));
  const local = new THREE.Matrix4().multiplyMatrices(inv, desired);
  local.decompose(holder.position, holder.quaternion, holder.scale);
  holder.updateMatrixWorld(true);

  const saya = ((cfg.tachi && opts.sayaLongProto) ? opts.sayaLongProto : opts.sayaProto).clone();
  saya.visible = cfg.showSaya !== false;
  holder.add(saya);

  const katana = ((cfg.tachi && opts.katanaLongProto) ? opts.katanaLongProto : opts.katanaProto).clone();
  katana.visible = !cfg.hideSwordAtRest;

  const env = opts.env;
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m && m.isMeshStandardMaterial) {
        m.envMap = env;
        m.envMapIntensity = cfg.envInt || 1;
      }
    }
  });

  // 将軍: the black-lacquer kit rides on the same rig (crest, sode, mon, obi)
  if (cfg.variant === 'shogun') addShogunOrnaments({ rig, color, env });

  // 浪人: the kabuto comes off and hair, chonmage and hachimaki go on
  if (cfg.variant === 'ronin') {
    stripKabuto(root);
    addRoninHair({ rig, color, env });
  }

  // 鬼面: 般若 (the oni mask as it is) and 天狗 (the same mask grown a long nose,
  // white brows and a beard). The mask rides the Head bone, so it is cloned here.
  if (cfg.face) {
    const maskScene = await loadMask(cfg.face.url);
    const mask = { scene: maskScene, cfg: cfg.face };
    if (cfg.face.kind === 'tengu') addTenguFace({ rig, env, mask });
    else addHannyaFace({ rig, env, mask });
  }

  // 村人・女剣士: the era pieces (tenugui, obi, apron / obi, hakama, collar)
  if (cfg.kit === 'villager') addVillagerKit({ rig, env, color });
  if (cfg.kit === 'woman') addSwordswomanKit({ rig, env, color });

  return {
    fighter: id,
    color,
    root,
    rig,
    holder,
    saya,
    katana,
    showSaya: cfg.showSaya !== false,
    hideSwordAtRest: !!cfg.hideSwordAtRest,
    dispose() {
      root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (m) m.dispose();
        }
      });
    },
  };
}

/** Free the parsed templates (only used when the stage is torn down). */
export function clearTemplates() {
  templates.clear();
}

export { THREE };
