// ============================================================================
// 村人・女剣士 — the two "everyday" bodies of the 3D roster.
//
// Both start from CC0 Grab3D bodies (medieval-villager-rigged / woman-rigged)
// whose costume is European, so the era look comes from a few pieces built at
// runtime on top of the rig (no extra download):
//   村人   … a straw 菅笠, a tenugui round the forehead, a waist obi and a short
//            maedare apron over the tunic  (indigo + unbleached cloth)
//   女剣士 … a wide obi, a pleated hakama down to the ankles, a white kimono
//            collar and a ribbon at the back of the head
// Head pieces ride the Head bone, waist pieces the Hips bone, so nothing swings
// with the wrong joint when the fighter turns into the stance.
// ============================================================================
import * as THREE from '../vendor/three.module.js';
import { mountWorld, headPos, taperedTube } from './oni.js';

let TEX = null;

function clothTexture(kind, base, stripe) {
  const W = 256, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  // woven grain
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * W, y = Math.random() * H;
    g.strokeStyle = `rgba(0,0,0,${0.02 + Math.random() * 0.05})`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 6, y + (Math.random() - 0.5) * 6); g.stroke();
  }
  if (kind === 'straw') {
    // 菅笠: radiating straw with the woven rings
    g.strokeStyle = 'rgba(90,70,40,.35)';
    for (let i = 0; i < 220; i++) {
      const a = Math.random() * Math.PI * 2, r0 = Math.random() * W * 0.5;
      g.lineWidth = 0.8 + Math.random() * 1.4;
      g.beginPath();
      g.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0 * 0.6);
      g.lineTo(W / 2 + Math.cos(a) * (r0 + 30), H / 2 + Math.sin(a) * (r0 + 30) * 0.6);
      g.stroke();
    }
    for (let y = 20; y < H; y += 26) {
      g.strokeStyle = 'rgba(120,95,55,.22)';
      g.lineWidth = 2;
      g.beginPath(); g.arc(W / 2, H / 2, y * 0.6, 0, Math.PI * 2); g.stroke();
    }
  }
  if (kind === 'hakama') {
    // 襞: the vertical pleats of a hakama
    for (let x = 0; x < W; x += 32) {
      g.fillStyle = 'rgba(0,0,0,.22)';
      g.fillRect(x, 0, 7, H);
      g.fillStyle = 'rgba(255,255,255,.05)';
      g.fillRect(x + 7, 0, 5, H);
    }
  }
  if (kind === 'maedare') {
    g.fillStyle = 'rgba(0,0,0,.16)';
    g.fillRect(0, H - 26, W, 26);
    g.fillStyle = 'rgba(255,255,255,.06)';
    g.fillRect(0, 0, W, 8);
  }
  if (stripe) {
    g.fillStyle = stripe;
    for (let x = 0; x < W; x += 64) g.fillRect(x, 0, 3, H);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function textures() {
  if (TEX) return TEX;
  TEX = {
    unbleached: clothTexture('plain', '#d8cdb6'),
    apron: clothTexture('maedare', '#cfc2a6', 'rgba(40,60,90,.25)'),
    indigo: clothTexture('plain', '#2b3a55'),
    hakama: clothTexture('hakama', '#3b4766'),
    obi: clothTexture('plain', '#b8823c'),
    obiWide: clothTexture('plain', '#7f2634'),
    straw: clothTexture('straw', '#cdb383'),
  };
  return TEX;
}

function clothMat(map, env, { rough = 0.92, side = THREE.DoubleSide, metal = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: metal, side });
  if (env) { m.envMap = env; m.envMapIntensity = 0.55; }
  return m;
}

function ring(radiusX, radiusZ, tube, seg = 28) {
  const g = new THREE.TorusGeometry(1, tube, 8, seg);
  g.rotateX(Math.PI / 2);
  g.scale(radiusX, 1, radiusZ);
  return g;
}

const hipPos = (rig) => rig.bones.Hips.getWorldPosition(new THREE.Vector3());

// ---------------------------------------------------------------- 村人
export function addVillagerKit({ rig, env }) {
  const T = textures();
  const hp = headPos(rig);
  const hip = hipPos(rig);

  // ---- 頭: 菅笠 and the 手ぬぐい under it (Head bone)
  const head = new THREE.Group();
  const band = new THREE.Mesh(ring(0.104, 0.100, 0.016), clothMat(T.indigo, env));
  band.position.set(hp.x, hp.y + 0.112, hp.z - 0.006);
  head.add(band);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.020, 10, 8), clothMat(T.indigo, env));
  knot.position.set(hp.x, hp.y + 0.102, hp.z - 0.100);
  head.add(knot);
  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(taperedTube([
      [hp.x + side * 0.012, hp.y + 0.096, hp.z - 0.106],
      [hp.x + side * 0.026, hp.y + 0.045, hp.z - 0.126],
      [hp.x + side * 0.040, hp.y - 0.005, hp.z - 0.132],
    ], 0.011, 0.006, 6), clothMat(T.indigo, env));
    head.add(tail);
  }
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.205, 0.115, 26, 1, true), clothMat(T.straw, env));
  hat.position.set(hp.x, hp.y + 0.255, hp.z - 0.010);
  hat.rotation.x = -0.05;
  head.add(hat);
  const brim = new THREE.Mesh(ring(0.205, 0.205, 0.012, 26), clothMat(T.straw, env));
  brim.position.set(hp.x, hp.y + 0.200, hp.z - 0.010);
  head.add(brim);
  head.name = 'villager-head';
  mountWorld('Head', head, rig, [0, 0, 0], null, 1, 'villager-head');

  // ---- 腰: 帯 and 前垂れ (Hips bone)
  const waist = new THREE.Group();
  const obi = new THREE.Mesh(ring(0.158, 0.122, 0.026), clothMat(T.obi, env));
  obi.position.set(hip.x, hip.y + 0.020, hip.z);
  waist.add(obi);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.30, 8, 6), clothMat(T.apron, env));
  apron.position.set(hip.x, hip.y - 0.135, hip.z + 0.150);
  apron.rotation.x = -0.10;
  {
    const p = apron.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setZ(i, -Math.abs(x) * 0.28);
    }
    p.needsUpdate = true;
    apron.geometry.computeVertexNormals();
  }
  waist.add(apron);
  waist.name = 'villager-waist';
  mountWorld('Hips', waist, rig, [0, 0, 0], null, 1, 'villager-waist');
  return head;
}

// ---------------------------------------------------------------- 女剣士
export function addSwordswomanKit({ rig, env }) {
  const T = textures();
  const hp = headPos(rig);
  const hip = hipPos(rig);

  // ---- 腰: 袴 + 帯 (Hips bone, so the skirt stays on the hips)
  const waist = new THREE.Group();
  const hakama = new THREE.Mesh(new THREE.CylinderGeometry(0.166, 0.286, 0.88, 28, 1, true), clothMat(T.hakama, env));
  hakama.position.set(hip.x, hip.y - 0.435, hip.z);
  waist.add(hakama);
  const obi = new THREE.Mesh(new THREE.CylinderGeometry(0.180, 0.176, 0.115, 26, 1, true), clothMat(T.obiWide, env));
  obi.position.set(hip.x, hip.y + 0.030, hip.z);
  waist.add(obi);
  const obiKnot = new THREE.Mesh(ring(0.048, 0.026, 0.022, 16), clothMat(T.obiWide, env));
  obiKnot.rotation.set(0, 0, Math.PI / 2);
  obiKnot.position.set(hip.x, hip.y + 0.028, hip.z + 0.166);
  waist.add(obiKnot);
  // 白襟: the white kimono collar round the base of the neck
  const collar = new THREE.Mesh(ring(0.068, 0.058, 0.014, 22), clothMat(T.unbleached, env));
  collar.position.set(hp.x, hp.y - 0.135, hip.z - 0.012);
  waist.add(collar);
  waist.name = 'swordswoman-waist';
  mountWorld('Hips', waist, rig, [0, 0, 0], null, 1, 'swordswoman-waist');

  // ---- 頭: 髪飾り (Head bone)
  const head = new THREE.Group();
  const ribbon = new THREE.Group();
  for (const side of [-1, 1]) {
    const bow = new THREE.Mesh(new THREE.CircleGeometry(0.038, 12), clothMat(T.obiWide, env));
    bow.position.set(side * 0.030, 0, 0);
    bow.rotation.y = side * 0.5;
    bow.scale.set(1, 0.65, 1);
    ribbon.add(bow);
  }
  ribbon.position.set(hp.x, hp.y + 0.085, hp.z - 0.115);
  head.add(ribbon);
  head.name = 'swordswoman-head';
  mountWorld('Head', head, rig, [0, 0, 0], null, 1, 'swordswoman-head');
  return head;
}
