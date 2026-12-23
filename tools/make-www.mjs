#!/usr/bin/env node
/**
 * Build www/ — the bundle Capacitor ships in the iOS/Android app (and the web
 * preview serves).
 *
 * 2D / 3D hybrid: the same index.html carries both presentations.
 *   - 2D: the koukaniFX sprite sheets under assets/fighters + assets/fx
 *   - 3D: the optional WebGL duel stage (js/ + vendor/ + GLB models + Mixamo/CMU clips)
 * The 3D module is lazy-loaded only when 3D is available (PRO, or a guest of a
 * PRO host), so a free 2D player never downloads it.
 *
 *   node tools/make-www.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const www = path.join(root, 'www');
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });
fs.copyFileSync(path.join(root, 'index.html'), path.join(www, 'index.html'));
for (const dir of ['assets', 'js', 'vendor']) {
  const from = path.join(root, dir);
  if (!fs.existsSync(from)) throw new Error('missing directory: ' + dir);
  fs.cpSync(from, path.join(www, dir), { recursive: true });
}

// The 3D stage is optional at runtime, but a bundle without it would silently
// lose every 3D match: fail the build if any of its files is missing.
const REQUIRED = [
  'js/stage3d.js', 'js/scene.js', 'js/props.js', 'js/character.js', 'js/clothing-material.js',
  'js/fighter-config.js', 'js/mixamo.js', 'js/rig.js', 'js/poses.js', 'js/ronin.js', 'js/shogun.js',
  'vendor/three.module.js', 'vendor/addons/loaders/GLTFLoader.js',
  'vendor/addons/loaders/DRACOLoader.js', 'vendor/addons/utils/SkeletonUtils.js',
  'vendor/addons/utils/BufferGeometryUtils.js', 'vendor/draco/draco_decoder.wasm',
  'vendor/draco/draco_wasm_wrapper.js',
  'assets/samurai.glb', 'assets/ninja.glb', 'assets/kunoichi.glb', 'assets/mixamo/clips.json',
  'assets/fx/koukanifx/iai_cut_color.webp', 'assets/fx/koukanifx/iai_cut_mono.webp',
];
const missing = REQUIRED.filter((rel) => !fs.existsSync(path.join(www, rel)));
if (missing.length) throw new Error('www is missing: ' + missing.join(', '));

console.log('Built www/ for IAI!! (2D + 3D hybrid)');
