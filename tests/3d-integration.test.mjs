import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIGHTERS, PALETTE, normalizeFighter, normalizeColor, profileFromSource } from '../3d-proto/js/fighter-config.js';

const root = '3d-proto';

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync('index.html', 'utf8');
const fighterIds = JSON.parse((app.match(/const fighterIds=(\[[^\]]*\])/) || [null, '[]'])[1].replace(/'/g, '"'));

test('the Mixamo sword clips are on disk and shaped for the stage', () => {
  const file = path.join(root, 'assets/mixamo/clips.json');
  assert.ok(fs.existsSync(file), 'clips.json');
  const clips = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const name of ['idle', 'crouch', 'slashOut', 'slashGreat', 'slashShield', 'slashGreat2',
    'deathSword', 'deathBack', 'deathKneel', 'sheath', 'victory']) {
    assert.ok(clips[name], name);
  }
  for (const [name, clip] of Object.entries(clips)) {
    assert.ok(clip.frames > 10 && clip.duration > 0.3, name);
    assert.equal(clip.fps, 30, name);
    assert.ok(clip.hips.length === clip.frames, name + ' hips frames');
    assert.ok(clip.hipsRest > 0.9 && clip.hipsRest < 1.2, name + ' hips height');
    for (const [bone, entry] of Object.entries(clip.bones)) {
      assert.equal(entry.d.length, clip.frames * 4, `${name}/${bone} keys`);
      assert.equal(entry.q.length, 4, `${name}/${bone} rest`);
      if (entry.dir) assert.equal(entry.dir.length, 3, `${name}/${bone} dir`);
    }
  }
  // every bone the clip drives exists on the Grab3D rig
  const rig = fs.readFileSync(path.join(root, 'js/rig.js'), 'utf8');
  assert.ok(rig.includes('export function buildRig'));
  const mixamo = fs.readFileSync(path.join(root, 'js/mixamo.js'), 'utf8');
  for (const bone of ['Hips', 'Spine01', 'Spine02', 'neck', 'LeftUpLeg', 'RightForeArm']) {
    assert.ok(mixamo.includes(bone), bone);
  }
  // the stage really plays them in the four beats the brief asks for
  const stage = fs.readFileSync(path.join(root, 'js/stage3d.js'), 'utf8');
  for (const hook of ["a.stanceClip", "a.slashClip", "a.deathClip", "clips.sheath", "clips.victory"]) {
    assert.ok(stage.includes(hook), hook);
  }
  assert.ok(stage.includes("from './mixamo.js'"));
});

test('将軍 is the fourth 3D body and the seventh roster entry', () => {
  assert.equal(fighterIds.length, 7);
  assert.deepEqual(fighterIds, ['samurai', 'ninja', 'kunoichi', 'shogun', 'warlord', 'lord', 'jester']);
  // a name for every locale
  const table = app.match(/const shogunNames=\{([^}]*)\}/);
  assert.ok(table, 'shogunNames table');
  assert.equal((table[1].match(/:/g) || []).length, 12);
  // the wardrobe copy now says seven in every locale
  for (const word of ['7種類', 'seven characters', '7种角色', '7種角色', '7종', 'siete personajes',
    'sept personnages', 'sieben Figuren', 'sete personagens', 'sette personaggi', '7 แบบ', 'bảy nhân vật']) {
    assert.ok(app.includes(word), word);
  }
  // and no locale still promises six
  for (const word of ['6種類のキャラクター', 'six characters', '6种角色', '6種角色', '캐릭터 6종',
    'seis personajes', 'six personnages', 'sechs Figuren', 'seis personagens', 'sei personaggi',
    'ตัวละคร 6 แบบ', 'sáu nhân vật']) {
    assert.ok(!app.includes(word), 'still six: ' + word);
  }
  // the 2D fallback art and the victory dance follow the samurai
  assert.ok(app.includes("function spriteFighter(id){ return id==='shogun' ? 'samurai' : id; }"));
  assert.ok(app.includes("shogun: { pose: 1, faces: 'right' }"));
  // the shogun speaks with the warlord takes, and his own line matches them
  assert.ok(app.includes("const VOICE_ID={shogun:'warlord'};"));
  assert.ok(app.includes("shogun: ['我が勝利だ！', 'この一太刀、見たか！']"));
  // the 3D body is dressed by its own kit
  const shogun = fs.readFileSync(path.join(root, 'js/shogun.js'), 'utf8');
  for (const piece of ['addShogunOrnaments', 'shogun-kuwagata', 'kuwagataBlade', 'mountOnBone', 'koshimaki']) {
    assert.ok(shogun.includes(piece), piece);
  }
  // the black lacquer + gold fittings come from the clothing profile
  const cloth = fs.readFileSync(path.join(root, 'js/clothing-material.js'), 'utf8');
  assert.ok(cloth.includes("profile === 'shogun'"));
  assert.ok(cloth.includes('0xffc95e'));
});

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

test('four characters have their own body, the other three fall back explicitly', () => {
  const modelled = Object.entries(FIGHTERS).filter(([, c]) => c.url).map(([id]) => id).sort();
  assert.deepEqual(modelled, ['kunoichi', 'ninja', 'samurai', 'shogun']);
  assert.equal(normalizeFighter('ninja'), 'ninja');
  assert.equal(normalizeFighter('shogun'), 'shogun');
  // the shogun is the samurai body dressed differently, so it ships no second GLB
  assert.equal(FIGHTERS.shogun.url, FIGHTERS.samurai.url);
  assert.equal(FIGHTERS.shogun.variant, 'shogun');
  assert.equal(FIGHTERS.shogun.clothing, 'shogun');
  assert.ok(FIGHTERS.shogun.tachi.bladeLen > 0.62, 'the shogun carries a longer tachi');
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
