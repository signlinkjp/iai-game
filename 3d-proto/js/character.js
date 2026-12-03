import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from '../vendor/addons/loaders/DRACOLoader.js';
import { buildRig } from './rig.js';

const draco = new DRACOLoader().setDecoderPath('vendor/draco/');
const loader = new GLTFLoader().setDRACOLoader(draco);

export const CHAR_CFG = {
  samurai: {
    url: 'assets/samurai.glb',
    // original sheathed sword line, measured from the mesh (rest pose, model faces +Z)
    sword: { a: [0.069, 1.102, 0.323], b: [0.321, 0.663, -0.264], cut: false, cutR: 0.032 },
    tint: null,
  },
  kunoichi: {
    url: 'assets/kunoichi.glb',
    // she has no sword at the hip: we place our own saya on her left hip
    sword: { a: [0.075, 1.02, 0.30], b: [0.315, 0.60, -0.25], cut: false },
    tint: null,
  },
};

function basisFromDir(dir, refUp = new THREE.Vector3(0, 0, 1)) {
  const y = dir.clone().normalize();
  let x = new THREE.Vector3().crossVectors(refUp, y);
  if (x.lengthSq() < 1e-6) x = new THREE.Vector3(1, 0, 0).cross(y);
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

export function loadCharacter(name, mats, opts = {}) {
  const cfg = CHAR_CFG[name];
  return new Promise((resolve, reject) => {
    loader.load(cfg.url, (gltf) => {
      const root = gltf.scene;
      root.scale.setScalar(opts.scale || 1);
      const rig = buildRig(root);
      let bodyMesh = null;
      root.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false;
          o.castShadow = false;
          o.receiveShadow = false;
          if (o.isSkinnedMesh && !bodyMesh) bodyMesh = o;
          const m = o.material;
          if (m && m.isMeshStandardMaterial) {
            m.envMap = mats.env;
            m.envMapIntensity = name === 'kunoichi' ? 0.9 : 1.0;
            m.roughness = Math.min(1, (m.roughness ?? 0.6) * 1.0);
            if (cfg.tint) m.color = new THREE.Color(cfg.tint);
          }
        }
      });
      root.updateMatrixWorld(true);

      // ---- sword placement (root-local, rest pose) ----
      const A = new THREE.Vector3(...cfg.sword.a);
      const B = new THREE.Vector3(...cfg.sword.b);
      const dir = B.clone().sub(A).normalize();
      const quat = basisFromDir(dir);

      const hips = rig.bones.Hips;
      // holder parented to the Hips bone so the saya follows the body
      const holder = new THREE.Object3D();
      hips.add(holder);
      hips.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(hips.matrixWorld).invert();
      const desired = new THREE.Matrix4().compose(A, quat, new THREE.Vector3(1, 1, 1));
      const local = new THREE.Matrix4().multiplyMatrices(inv, desired);
      local.decompose(holder.position, holder.quaternion, holder.scale);

      // ---- remove the original sheathed sword from the body mesh ----
      // The scabbard is welded into the body geometry, so we drop every triangle whose
      // rendered (skinned) rest position lies inside a thin cylinder around the sword axis.
      // Baking it into the index buffer keeps the cut correct in every pose.
      if (cfg.sword.cut && bodyMesh) {
        const geo = bodyMesh.geometry;
        const pos = geo.attributes.position;
        const ab = B.clone().sub(A);
        const len = ab.length();
        const u = ab.clone().divideScalar(len);
        const rad = cfg.sword.cutR || 0.045;
        const flag = new Uint8Array(pos.count);
        // manual skinning so the test matches exactly what the vertex shader draws
        const sk = bodyMesh.skeleton;
        const bonesMW = sk.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i]));
        const si = geo.attributes.skinIndex;
        const sw = geo.attributes.skinWeight;
        const mw = bodyMesh.matrixWorld;
        const v = new THREE.Vector3();
        const acc = new THREE.Vector3();
        const tmp = new THREE.Vector3();
        const d = new THREE.Vector3();
        const idxArr = [];
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          acc.set(0, 0, 0);
          let total = 0;
          if (si && sw) {
            for (let k = 0; k < 4; k++) {
              const w = sw.getComponent(i, k);
              if (!w) continue;
              const bi = si.getComponent(i, k);
              tmp.copy(v).applyMatrix4(bonesMW[bi]).multiplyScalar(w);
              acc.add(tmp);
              total += w;
            }
          }
          if (total < 1e-4) acc.copy(v);
          acc.applyMatrix4(mw);
          acc.sub(A);
          const t = acc.dot(u);
          if (t < -0.04 || t > len + 0.04) continue;
          d.copy(acc).addScaledVector(u, -t);
          if (d.length() < rad) flag[i] = 1;
        }
        const index = geo.index ? geo.index.array : null;
        const tri = index ? index.length / 3 : pos.count / 3;
        const keep = [];
        let dropped = 0;
        for (let i = 0; i < tri; i++) {
          const a = index ? index[i * 3] : i * 3;
          const b2 = index ? index[i * 3 + 1] : i * 3 + 1;
          const c = index ? index[i * 3 + 2] : i * 3 + 2;
          if (flag[a] || flag[b2] || flag[c]) { dropped++; continue; }
          keep.push(a, b2, c);
        }
        const IndexArray = pos.count > 65535 ? Uint32Array : Uint16Array;
        geo.setIndex(new THREE.BufferAttribute(new IndexArray(keep), 1));
        geo.computeBoundingSphere();
        console.log(`[${name}] sword cut: removed ${dropped} of ${tri} triangles`);
      }

      // ---- fake contact shadow ----
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 1.5),
        new THREE.MeshBasicMaterial({ map: mats.shadowTex, transparent: true, depthWrite: false, opacity: 0.85 }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.012;

      resolve({
        name, root, rig, bodyMesh, holder, shadow,
        swordRest: { a: A, dir, quat, len: A.distanceTo(B) },
        hipsRest: { pos: new THREE.Vector3(...[0, 0, 0]) },
      });
    }, undefined, reject);
  });
}
