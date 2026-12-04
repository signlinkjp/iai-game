import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIGHTERS, PALETTE, normalizeFighter, normalizeColor, profileFromSource } from '../3d-proto/js/fighter-config.js';

const root = '3d-proto';
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync('index.html', 'utf8');

test('the 3D build really is the shipping app plus a stage', () => {
  // same screens and modes as the app
  for (const id of ['titleScreen', 'battleScreen', 'statsScreen', 'victoryOverlay',
    'settingsModal', 'howtoModal', 'privacyModal', 'wardrobeModal', 'qrInviteModal', 'lineupModal']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  // all twelve languages came along
  assert.equal((app.match(/^\s*'zh-Hans':/gm) || []).length, (html.match(/^\s*'zh-Hans':/gm) || []).length);
  assert.ok(html.includes("bOnlineReal"));
});

test('the AI practice lobby is gone from the home screen and the 3D build', () => {
  for (const page of [app, html]) {
    assert.ok(!page.includes('id="onlineBtn"'), 'practice lobby button');
    assert.ok(!page.includes('id="lobbyScreen"'), 'practice lobby screen');
    assert.ok(!page.includes('id="startOnlineBtn"'), 'practice lobby start');
    assert.ok(!page.includes("renderLobby"), 'practice lobby code');
  }
  // the real online duel and the QR invite stay
  assert.ok(html.includes('id="onlineRealBtn"'));
  assert.ok(html.includes('id="qrInviteBtn"'));
});

test('every rule and timing hook is wired to the 3D stage', () => {
  for (const hook of ["FX3D('show', stage3dCast())", "FX3D('idle')", "FX3D('cue')",
    "FX3D('round', stage3dRound(winner, decided))", "FX3D('title', stage3dCast())",
    "FX3D('opening', stage3dCast())", "FX3D('clash')"]) {
    assert.ok(html.includes(hook), hook);
  }
  // the title and the opening run on the live stage, not a still picture
  assert.ok(html.includes('window.addEventListener(\'iai3d-ready\''));
  assert.ok(html.includes('body.iai3d-title #stage3dLayer'));
  assert.ok(html.includes('body.iai3d-title .op-bg-img'));
  // the four other resolve paths: 4-player, online 1v1, online 4-player, QR guest
  assert.ok(html.includes('stage3dRound(isP1 ? \'p1\' : \'p2\', decided, G.parts.indexOf(winner))'));
  assert.ok(html.includes("stage3dRound(iWon ? 'p1' : 'p2', !!p.end"));
  assert.ok(html.includes("stage3dRound(win === me ? 'p1' : 'p2', !!p.end, win)"));
  assert.ok(html.includes("stage3dRound(winnerIsMe ? 'p1' : 'p2', !!end"));
  // the verdict is still decided by the app: the stage only receives it
  assert.ok(html.includes('const decided = G.p1 >= 3 || G.p2 >= 3;'));
});

test('the 3D stage resets to the stand-off camera between rounds', () => {
  const stage = fs.readFileSync('3d-proto/js/stage3d.js', 'utf8');
  const idle = stage.slice(stage.indexOf('  idle() {'), stage.indexOf('  cue() {'));
  assert.match(idle, /setCamForCount\(/);
  assert.match(stage, /stand-off/i);
});

test('3D stage files and character models are present', () => {
  for (const f of ['js/stage3d.js', 'js/character.js', 'js/clothing-material.js', 'js/fighter-config.js',
    'js/rig.js', 'js/scene.js', 'js/props.js', 'vendor/three.module.js',
    'vendor/addons/loaders/GLTFLoader.js', 'vendor/addons/loaders/DRACOLoader.js',
    'vendor/addons/utils/SkeletonUtils.js', 'vendor/draco/draco_decoder.wasm']) {
    assert.ok(fs.existsSync(path.join(root, f)), f);
  }
  for (const [id, cfg] of Object.entries(FIGHTERS)) {
    if (!cfg.url) continue;
    const file = path.join(root, cfg.url);
    assert.ok(fs.existsSync(file), id);
    const size = fs.statSync(file).size;
    assert.ok(size > 200_000 && size < 4_000_000, `${id} is ${size} bytes (keep the payload phone-sized)`);
  }
});

test('three characters have their own GLB, the other three fall back explicitly', () => {
  const modelled = Object.entries(FIGHTERS).filter(([, c]) => c.url).map(([id]) => id).sort();
  assert.deepEqual(modelled, ['kunoichi', 'ninja', 'samurai']);
  assert.equal(normalizeFighter('ninja'), 'ninja');
  assert.equal(normalizeFighter('warlord'), 'samurai');
  assert.equal(normalizeFighter('nonsense'), 'samurai');
});

test('the seven outfit colours are the app colours', () => {
  assert.deepEqual(Object.keys(PALETTE).sort(),
    ['black', 'blue', 'gold', 'green', 'purple', 'red', 'white']);
  for (const c of Object.values(PALETTE)) {
    assert.match(c.main, /^#[0-9a-f]{6}$/);
    assert.match(c.accent, /^#[0-9a-f]{6}$/);
  }
  assert.equal(normalizeColor('purple'), 'purple');
  assert.equal(normalizeColor('chartreuse'), 'blue');
});

test('sprite paths of the app map to fighter/colour profiles', () => {
  assert.deepEqual(profileFromSource('assets/fighters/kunoichi/red-3.webp'), { fighter: 'kunoichi', armor: 'red' });
  assert.deepEqual(profileFromSource('assets/samurai-blue.webp'), { fighter: 'samurai', armor: 'blue' });
  assert.equal(profileFromSource('assets/title-brush.webp'), null);
});

test('the 3D build ships no 15 MB sprite sheets and does not request them', () => {
  assert.equal(fs.existsSync(path.join(root, 'assets/fighters')), false);
  assert.ok(html.includes("if (window.IAI3D_SPRITES === false) return 'assets/samurai-blue.webp';"));
  assert.ok(!html.includes('assets/fighters/samurai/red-0.webp'));
});

test('the preview build unlocks PRO on the web only', () => {
  assert.ok(html.includes('const SAFARI_TRIAL = true && !window.Capacitor?.isNativePlatform?.();'));
});

test('stage code keeps its hands off the game rules', () => {
  const stage = fs.readFileSync(path.join(root, 'js/stage3d.js'), 'utf8');
  // no audio, no storage, no network, no timers that decide anything
  assert.ok(!/localStorage|fetch\(|WebSocket|new Audio\(/.test(stage));
  assert.ok(!/AudioContext/.test(stage));
  // and no invented geometry for the characters
  assert.ok(!/new THREE\.(BoxGeometry|CylinderGeometry)\(\s*0?\.\d+\s*,\s*0?\.\d+\s*,\s*0?\.\d+\s*\)[\s\S]{0,80}char/i.test(stage));
});
