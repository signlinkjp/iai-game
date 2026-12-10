// ============================================================================
// 鬼面（般若・天狗）— the CC0 oni mask, fitted to a body's Head bone.
//
// `assets/oni-mask.glb` is mint.gg「Japanese Oni Mask」(CC0 1.0, AI-assisted) —
// a red lacquer demon mask with gold eyes, fangs and two horns, 19.7k tris,
// ~1.4 MB after Draco + 1K textures. It carries no rig, so it simply rides the
// Head bone: the same mesh serves 般若 (as it is) and 天狗 (with a long nose,
// white brows and a beard grown out of it).
//
// All the added parts (nose, brows, beard, beads) are generated at runtime from
// small tapered tubes, so the download does not grow.
// ============================================================================
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from '../vendor/addons/loaders/DRACOLoader.js';

const BASE = new URL('../', import.meta.url);
const draco = new DRACOLoader().setDecoderPath(new URL('vendor/draco/', BASE).href);
const loader = new GLTFLoader().setDRACOLoader(draco);

let maskPromise = null;

/** Load the shared mask once (every character clones it). */
export function loadMask(url = 'assets/oni-mask.glb') {
  if (!maskPromise) {
    maskPromise = loader.loadAsync(new URL(url, BASE).href).then((gltf) => {
      const root = gltf.scene;
      root.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false;
          o.castShadow = false;
          o.receiveShadow = false;
        }
      });
      return root;
    });
  }
  return maskPromise;
}

/**
 * Put `obj` at a world-space transform, but parented to a bone so it follows
 * the animation. Used for the mask (Head) and the ornaments.
 */
export function mountWorld(boneName, obj, rig, pos, quat = null, scale = 1, name = 'iai-kit') {
  const bone = rig.bones[boneName];
  if (!bone) return null;
  const holder = new THREE.Object3D();
  holder.name = name;
  bone.add(holder);
  bone.updateMatrixWorld(true);
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  const desired = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    quat || new THREE.Quaternion(),
    s,
  );
  const inv = new THREE.Matrix4().copy(bone.matrixWorld).invert();
  const local = new THREE.Matrix4().multiplyMatrices(inv, desired);
  local.decompose(holder.position, holder.quaternion, holder.scale);
  holder.add(obj);
  holder.updateMatrixWorld(true);
  return holder;
}

/** head bone rest position (metres, rest pose) */
export function headPos(rig) {
  const b = rig.bones.Head;
  return b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.5, 0);
}

// ---------------------------------------------------------------- geometry
/**
 * A tapered, curved tube through `pts` (metres), radius `r0` -> `r1`.
 * Closed at both ends, so it reads as a solid nose / tuft of hair.
 */
export function taperedTube(pts, r0, r1, radial = 12, curve = null) {
  const path = curve || new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const SEG = Math.max(6, Math.round(radial * 1.6));
  const frames = path.computeFrenetFrames(SEG, false);
  const pos = [];
  const idx = [];
  const P = new THREE.Vector3();
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    path.getPointAt(t, P);
    const r = r0 + (r1 - r0) * Math.pow(t, 0.85);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const cx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      pos.push(
        P.x + N.x * cx + B.x * sy,
        P.y + N.y * cx + B.y * sy,
        P.z + N.z * cx + B.z * sy,
      );
    }
  }
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + ((j + 1) % radial);
      idx.push(a, c, b, b, c, d);
    }
  }
  // caps
  const first = pos.length / 3;
  path.getPointAt(0, P);
  pos.push(P.x, P.y, P.z);
  const last = first + 1;
  path.getPointAt(1, P);
  pos.push(P.x, P.y, P.z);
  for (let j = 0; j < radial; j++) {
    idx.push(first, j, (j + 1) % radial);
    const base = SEG * radial;
    idx.push(last, base + ((j + 1) % radial), base + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function cloth(points, color, env, { rough = 0.85, metal = 0.0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: THREE.DoubleSide });
  if (env) { m.envMap = env; m.envMapIntensity = 0.8; }
  const mesh = new THREE.Mesh(points, m);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- 天狗
/**
 * 天狗: the oni mask grown into a tengu — a long red nose running forward and
 * down, white brows over the lacquer brows and a white beard under the chin.
 * Everything is in metres relative to the Head bone rest position, forward = +z.
 */
export function addTenguFace({ rig, env, mask }) {
  const hp = headPos(rig);
  const group = new THREE.Group();
  const red = 0xa62f28;
  const white = 0xe8e3d6;
  // すべて鬼面の中心からの相対メートル（前 = +z、上 = +y）。鬼面の鼻筋は
  // 中心の +0.01 前後、口は -0.06、顎は -0.13 あたり。
  const nose = taperedTube([
    [0.000, 0.020, 0.026],
    [0.000, 0.008, 0.090],
    [0.000, -0.014, 0.165],
    [0.000, -0.048, 0.232],
  ], 0.024, 0.007, 14);
  group.add(cloth(nose, red, env, { rough: 0.48 }));

  // 白い眉: 鬼面の眉の上に、外へ跳ねる短い房を2本
  for (const side of [-1, 1]) {
    const brow = taperedTube([
      [side * 0.012, 0.056, 0.042],
      [side * 0.034, 0.064, 0.040],
      [side * 0.052, 0.061, 0.026],
    ], 0.011, 0.006, 8);
    group.add(cloth(brow, white, env));
  }

  group.name = 'tengu-face';
  const f = mask.cfg;
  const holder = mountWorld('Head', group, rig, [hp.x + f.pos[0], hp.y + f.pos[1], hp.z + f.pos[2]], null, 1, 'tengu-face');
  // the mask itself (mask.scene is a template: clone per fighter)
  const shell = mask.scene.clone(true);
  shell.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.side = THREE.DoubleSide;
    if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
    if (env) { o.material.envMap = env; o.material.envMapIntensity = 0.9; }
  });
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(f.rot[0], f.rot[1], f.rot[2], 'YXZ'));
  mountWorld('Head', shell, rig, [hp.x + f.pos[0], hp.y + f.pos[1], hp.z + f.pos[2]], q, f.scale, 'oni-mask');
  return holder;
}

// ---------------------------------------------------------------- 般若
export function addHannyaFace({ rig, env, mask }) {
  const hp = headPos(rig);
  const f = mask.cfg;
  const shell = mask.scene.clone(true);
  shell.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.side = THREE.DoubleSide;
    if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
    if (env) { o.material.envMap = env; o.material.envMapIntensity = 0.9; }
  });
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(f.rot[0], f.rot[1], f.rot[2], 'YXZ'));
  mountWorld('Head', shell, rig, [hp.x + f.pos[0], hp.y + f.pos[1], hp.z + f.pos[2]], q, f.scale, 'oni-mask');

  // 数珠: a ring of dark wooden beads resting on the collarbones
  const group = new THREE.Group();
  const beadGeo = new THREE.SphereGeometry(0.017, 10, 8);
  const beadMat = new THREE.MeshStandardMaterial({ color: 0x2a1c16, roughness: 0.55, metalness: 0.05 });
  if (env) { beadMat.envMap = env; beadMat.envMapIntensity = 0.7; }
  const N = 22;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const bead = new THREE.Mesh(beadGeo, beadMat);
    bead.position.set(Math.sin(a) * 0.115, -0.315 - Math.cos(a) * 0.055, 0.055 + Math.cos(a) * 0.02);
    bead.frustumCulled = false;
    group.add(bead);
  }
  group.name = 'hannya-beads';
  return mountWorld('Head', group, rig, [hp.x, hp.y, hp.z], null, 1, 'hannya-beads');
}
