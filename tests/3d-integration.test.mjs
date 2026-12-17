import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIGHTERS, PALETTE, ROSTER, normalizeFighter, normalizeColor, normalizePick, profileFromSource } from '../3d-proto/js/fighter-config.js';

const root = '3d-proto';

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync('index.html', 'utf8');
const fighterIds = JSON.parse((app.match(/const fighterIds=(\[[^\]]*\])/) || [null, '[]'])[1].replace(/'/g, '"'));

test('the Mixamo sword clips are on disk and shaped for the stage', () => {
  const file = path.join(root, 'assets/mixamo/clips.json');
  assert.ok(fs.existsSync(file), 'clips.json');
  const clips = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const name of ['idle', 'slashOut', 'slashShield', 'slashGreat2', 'deathSword', 'deathBack',
    'sheath', 'victory', 'idleGreat2', 'crouchGreat2', 'crouchShield', 'slashGreat3',
    'impact', 'deathShield2']) {
    assert.ok(clips[name], name);
  }
  for (const [name, clip] of Object.entries(clips)) {
    assert.ok(clip.frames > 10 && clip.duration > 0.3, name);
    assert.equal(clip.fps, 30, name);
    assert.ok(clip.hips.length === clip.frames, name + ' hips frames');
    assert.ok(clip.hipsRest > 0.9 && clip.hipsRest < 1.2, name + ' hips height');
    for (const [bone, entry] of Object.entries(clip.bones)) {
      assert.equal(entry.d.length, clip.frames * 4, `${name}/${bone} keys`);
      // Mixamo のクリップは rest の向き (q) を持つ。BVH から作るクリップは持たない
      // (rest の向きが単位行列なので dir だけで載る)。
      if (entry.q) assert.equal(entry.q.length, 4, `${name}/${bone} rest`);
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
  for (const hook of ["a.stanceClip", "a.slashClip", "a.deathClip", "a.impactClip",
    "clips.sheath", "clips.victory"]) {
    assert.ok(stage.includes(hook), hook);
  }
  // 被弾（impact）→ 倒れる（death）、納刀（Sheathing Sword）→ 鞘に残す
  assert.ok(stage.includes('const RECOIL = { out:'), 'the recoil beat is a named constant');
  assert.ok(stage.includes('plan.accent'), 'the impact is layered on the fall');
  assert.ok(stage.includes('sheatheHome('), 'the sheathing hands the blade to the scabbard');
  assert.ok(stage.includes("plan.kind === 'victory'") && stage.includes('a.katana.visible = true'),
    'after sheathing the tachi stays in the scabbard');
  assert.ok(stage.includes("from './mixamo.js'"));
});

test('CMU 剣劇の振りかぶり（iaiNukiuchi）が束に入り、侍系の一閃に割り当たっている', () => {
  const clips = JSON.parse(fs.readFileSync(path.join(root, 'assets/mixamo/clips.json'), 'utf8'));
  const clip = clips.iaiNukiuchi;
  assert.ok(clip, 'iaiNukiuchi is in clips.json');
  // Mixamo のクリップと同じ形（30fps・hips がフレーム数ぶん・共通22ボーン）
  assert.equal(clip.fps, 30);
  assert.equal(clip.hips.length, clip.frames);
  assert.equal(Object.keys(clip.bones).length, 22);
  assert.ok(clip.hipsRest > 0.9 && clip.hipsRest < 1.2);
  // ライセンス: CMU（商用可・クレジット不要）のキーフレームだけを同梱し、BVH は置かない
  assert.match(clip.license, /CMU Mocap/);
  assert.equal(clip.source, '002_02_07.bvh');
  assert.ok(!fs.readdirSync(path.join(root, 'assets/mixamo')).some((f) => f.endsWith('.bvh')),
    'no BVH file is shipped');
  // 短いクリップ（振りかぶり〜斬り下ろし）で、薄め始め (slashFade[0]) が
  // 一閃の切り口 (CFG.cutEnd = 0.322 秒) より前にある
  assert.ok(clip.duration > 0.3 && clip.duration < 0.6, 'windup + swing-down, one beat');
  assert.ok(FIGHTERS.samurai.slashFade[0] < 0.322, 'the windup peaks before the cut');
  // 侍・浪人・将軍は CMU、忍者・くノ一はしゃがみ構えなので Mixamo のまま
  for (const id of ['samurai', 'ronin', 'shogun']) {
    assert.equal(FIGHTERS[id].slashClip, 'iaiNukiuchi', id + ' cuts with the CMU windup');
    assert.deepEqual(FIGHTERS[id].slashFade, [0.24, 0.40], id + ' fades the deep fold out early');
    assert.ok(FIGHTERS[id].slashWeight > 0.5 && FIGHTERS[id].slashWeight < 1, id + ' softens the torso');
  }
  for (const id of ['ninja', 'kunoichi']) {
    assert.notEqual(FIGHTERS[id].slashClip, 'iaiNukiuchi', id + ' keeps the Mixamo slash');
    assert.equal(FIGHTERS[id].slashFade, undefined, id + ' uses the default fade');
  }
  // 舞台は体ごとの薄め方を使い、既定はこれまでと同じ
  const stage = fs.readFileSync(path.join(root, 'js/stage3d.js'), 'utf8');
  assert.ok(stage.includes('const [fadeA, fadeB] = a.slashFade || CFG.slashFade;'));
  assert.ok(stage.includes('const k = a.slashWeight == null ? 1 : a.slashWeight;'));
  assert.ok(stage.includes('slashFade: [0.58, 0.92],') && stage.includes('slashWeight: 1.0,'));
  assert.ok(stage.includes('this.slashFade = fcfg.slashFade || CFG.slashFade;'));
  // 変換表と変換スクリプトがリポジトリにある（BVH から作り直せる）
  const build = fs.readFileSync('tools/build-cmu-clips.py', 'utf8');
  assert.ok(build.includes("('iaiNukiuchi', '002_02_07.bvh', 2.90, 0.75, 2.00)"), 'the segment table');
  assert.ok(fs.existsSync('tools/bvh2clip.py'), 'the BVH converter ships with the repo');
  // 納刀と被弾はこれまでどおり Mixamo のクリップで繋がる
  assert.equal(clips.sheath.frames > 10, true);
  assert.equal(clips.impact.frames > 10, true);
});

test('the picker shows the four bodies that exist, the rest keep their data', () => {
  // all eight characters stay in the data (names, voices, sprites)…
  assert.equal(fighterIds.length, 8);
  assert.deepEqual(fighterIds, ['samurai', 'ninja', 'kunoichi', 'shogun', 'ronin', 'warlord', 'lord', 'jester']);
  // …but only the four with a 3D body of their own are on the roster
  assert.ok(app.includes("const rosterIds=['samurai','ninja','kunoichi','ronin'];"));
  assert.ok(app.includes("x.replaceChildren(...rosterIds.map(id=>new Option(t('fighter_'+id),id)));"), 'wardrobe select');
  assert.ok(app.includes('const choices=rosterIds.filter(id=>id!==lastCpuFighter);'), 'CPU roster');
  assert.ok(app.includes("rosterIds.includes(p.fighter)?p.fighter:'samurai'"), 'a hidden pick falls back to the samurai');
  // the 3D side carries the same flag, so the stage can answer for itself
  assert.equal(FIGHTERS.shogun.hidden, true);
  assert.equal(FIGHTERS.warlord.hidden, true);
  assert.equal(FIGHTERS.lord.hidden, true);
  assert.equal(FIGHTERS.jester.hidden, true);
  assert.equal(FIGHTERS.samurai.hidden, undefined);
  assert.deepEqual(ROSTER.slice().sort(), ['kunoichi', 'ninja', 'ronin', 'samurai']);
  assert.equal(normalizePick('shogun'), 'samurai');
  assert.equal(normalizePick('ronin'), 'ronin');
  // a name for every locale
  const table = app.match(/const shogunNames=\{([^}]*)\}/);
  assert.ok(table, 'shogunNames table');
  assert.equal((table[1].match(/:/g) || []).length, 12);
  // the wardrobe copy now says four in every locale
  for (const word of ['4種類', 'four characters', '4种角色', '4種角色', '4종', 'cuatro personajes',
    'quatre personnages', 'vier Figuren', 'quatro personagens', 'quattro personaggi', '4 แบบ', 'bốn nhân vật']) {
    assert.ok(app.includes(word), word);
  }
  // and no locale still promises eight
  for (const word of ['8種類のキャラクター', 'eight characters', '8种角色', '8種角色', '캐릭터 8종',
    'ocho personajes', 'huit personnages', 'acht Figuren', 'oito personagens', 'otto personaggi',
    'ตัวละคร 8 แบบ', 'tám nhân vật']) {
    assert.ok(!app.includes(word), 'still eight: ' + word);
  }
  // the 2D fallback art and the victory dance follow the samurai
  assert.ok(app.includes("function spriteFighter(id){ return (id==='shogun'||id==='ronin') ? 'samurai' : id; }"));
  assert.ok(app.includes("shogun: { pose: 1, faces: 'right' }"));
  // the shogun speaks with the warlord takes, and his own line matches them
  assert.ok(app.includes("const VOICE_ID={shogun:'warlord',ronin:'samurai'};"));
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

test('見合いは体を画面側へ開き、顔だけが相手を睨む（一閃で相手へ向き直る）', () => {
  const stage = fs.readFileSync(path.join(root, 'js/stage3d.js'), 'utf8');
  const open = Number((stage.match(/standOpen:\s*([\d.]+)/) || [])[1]);
  assert.ok(open >= 0.20 && open <= 0.35, 'the body opens 0.20-0.35 rad to the camera');
  // 見える体だけ開き、斬撃・踏み込みの軸は相手方向のまま
  assert.ok(stage.includes('this.standYaw = (left ? 1 : -1) * CFG.standOpen;'));
  assert.ok(stage.includes('this.root.rotation.set(0, this.standYaw, 0);'));
  assert.ok(stage.includes('this.forward = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();'));
  // 首と頭でヨーを分担する（片方の骨にねじれを集中させない）
  assert.ok(stage.includes('neckBone.rotateY(aimYaw(neckBone) * CFG.neckShare);'));
  assert.ok(stage.includes('headBone.rotateY(aimYaw(headBone) * 0.96);'));
  assert.ok(stage.includes('function bodyYawAt('));
  // 見合い→一閃: 相手へ向き直る補間と、体に追従する足の向き
  assert.ok(/return stand \+ \(atk - stand\) \* kf\(u, \[\[-0\.02, 0\], \[0\.02, 0\], \[0\.14, 1\]/.test(stage));
  assert.ok(stage.includes('a.root.rotation.set(0, by, 0);'));
  assert.ok(stage.includes('setFromAxisAngle(UP, by).multiply(a.footQLocal[side])'));
  // 目線は相手の Head ボーンに合わせる（しゃがむ忍者とも目が合う）
  assert.ok(stage.includes('const foeEye = () =>'));
});

test('4つの舞台を1試合ごとにランダムで選ぶ（選択UIなし）', () => {
  const scene = fs.readFileSync(path.join(root, 'js/scene.js'), 'utf8');
  assert.match(scene, /export const STAGES = \['moon', 'sakura', 'snow', 'dawn'\]/);
  const themeIds = (scene.match(/^\s{2}(moon|sakura|snow|dawn): \{$/gm) || []);
  assert.equal(themeIds.length, 4, 'four theme tables');
  assert.ok(scene.includes('const setTheme = (id) =>'));
  // 雪と花びらはそれぞれ1ドローコールのインスタンス描画
  assert.ok(scene.includes('flakes.count = Math.min(SNOW, t.snow || 0);'));
  assert.ok(scene.includes('petals.count = petalCount;'));
  // 追加アセットを読まない（テクスチャはすべて canvas 生成）
  assert.ok(!/new THREE\.TextureLoader|fetch\(|GLTFLoader/.test(scene));

  const stage = fs.readFileSync(path.join(root, 'js/stage3d.js'), 'utf8');
  assert.ok(stage.includes('this.pickStage();'), 'a match picks a stage');
  assert.ok(/pickStage\(\) \{[\s\S]*?Math\.random\(\)/.test(stage), 'random, not fixed');
  assert.ok(stage.includes('const pool = STAGES.filter((s) => s !== this.stageId);'), 'never twice in a row');
  assert.ok(stage.includes("new URLSearchParams(location.search).get('stage')"), '?stage= lock for tests');
  assert.ok(stage.includes("this.world.setTheme(this.stageLock || 'moon');"), 'the title keeps the moonlit ground');
});

test('見合いの構え: 内脚を踏み出し、外脚を後ろ外へ伸ばす非対称の構え（見本写真 IMG_4758）', () => {
  const { samurai, ronin, ninja, kunoichi } = FIGHTERS;
  // 四人とも同じ構え: 内脚（相手側）は前へ踏み出して膝を深く曲げ、外脚は斜め
  // 後ろ外へ長く伸ばす。腰は前脚側へ寄せ、上体は相手へ35〜40°。
  for (const c of [samurai, ronin, ninja, kunoichi]) {
    const st = c.stance;
    assert.equal(st.leftHand, 'saya', 'the left hand rests on the scabbard');
    assert.ok(st.drop >= 0.10 && st.drop <= 0.20, 'hips drop into the stance');
    assert.ok(st.pitch >= 4 && st.pitch <= 8, 'the back leans in 5-8 degrees, no hunch');
    // 内脚は相手側へ、外脚は後ろ外へ。踏み出し量は内脚の方が必ず前。
    assert.ok(st.feet.inner.a > 0.2, 'the inner foot steps toward the opponent');
    assert.ok(st.feet.outer.a < -0.35, 'the outer foot reaches back-out');
    assert.ok(st.feet.outer.a < st.feet.inner.a - 0.6, 'the stance is asymmetric, not a 四股立ち');
    // つま先: 内脚は相手方向へ、外脚は外へ大きく開く
    assert.ok(st.feet.inner.yaw > 20 && st.feet.inner.yaw < 70, 'the inner toe points at the opponent');
    assert.ok(st.feet.outer.yaw < -60, 'the outer toe turns right out');
    // 膝: 内脚は前、外脚は外へ
    assert.ok(st.knees.inner[1] > st.knees.inner[0], 'the inner knee points forward');
    assert.ok(st.knees.outer[0] < -0.3, 'the outer knee opens out');
    // 腰は前脚側へ寄せる（後脚が長く伸びる）
    assert.ok(st.rootShift && st.rootShift.a > 0.05, 'the hips sit toward the front foot');
    // 両手は柄と鞘で18〜24cm離す（中央に鍔が見える）
    assert.ok(st.sayaGrip - st.hiltGrip >= 0.18 && st.sayaGrip - st.hiltGrip <= 0.24, 'hands 18-24cm apart');
    assert.ok(st.hiltGrip < 0.12, 'the inner hand grips the hilt near the kashira');
    assert.ok(st.sayaGrip > 0.215 - 0.04, 'the outer hand grips the scabbard past the tsuba');
    assert.ok(st.fingerCurl > 0.5, 'the fingers close around the hilt');
    assert.notEqual(c.showSaya, false, 'everybody carries our hip scabbard');
    assert.notEqual(c.hideSwordAtRest, true, 'the sheathed sword shows at rest');
  }
  // くノ一・忍者の方がより低く、より広い
  for (const c of [ninja, kunoichi]) {
    assert.ok(c.stance.drop > samurai.stance.drop, 'lower than the samurai');
    assert.ok(c.stance.feet.outer.a < samurai.stance.feet.outer.a, 'at least as wide');
  }
  // 鞘は腰の前をほぼ水平に横切る: 柄尻は相手側（x>0）で胸の高さ、鞘先は外側（x<0）
  // へ下がる。y の差は鞘の長さに比べて小さい（= 水平に近い）。
  for (const c of [samurai, ronin, ninja, kunoichi]) {
    const { a, b } = c.saya;
    assert.ok(a[0] > 0.10, 'the hilt sits on the opponent side of the waist');
    assert.ok(a[2] > 0.15, 'the hilt sits in front of the belly');
    assert.ok(b[0] < -0.4, 'the tip runs out past the hip');
    assert.ok(a[1] - b[1] < 0.45, 'the scabbard lies almost level, not hanging');
  }
  // the pose keeps the gaze on the opponent once the hips drop
  const stage = fs.readFileSync(path.join(root, 'js/stage3d.js'), 'utf8');
  assert.ok(stage.includes('b.neckP -= (st.pitch || 0) * 0.55 * settled;'));
  assert.ok(stage.includes('b.headP -= (st.pitch || 0) * 0.45 * settled;'));
  // …and bladed to the opponent whichever side the actor stands on
  assert.ok(stage.includes('const turn = a.left ? 1 : -1;'));
  // 内側の手で柄・外側の手で鞘（左右どちらの席でも鏡像）
  assert.ok(stage.includes('if (a.left) { leftTarget = hiltGrip.clone(); rightTarget = sayaGrip.clone(); }'));
  assert.ok(stage.includes('else { rightTarget = hiltGrip.clone(); leftTarget = sayaGrip.clone(); }'));
  // 鞘を持つ手は手のひらが刀を包むよう、前腕の軸まわりにひねり、指を握る
  assert.ok(stage.includes('const axisL = axisW.applyQuaternion(pump.invert());'));
  assert.ok(stage.includes("st.wristTwist ?? 1.5708"));
  assert.ok(stage.includes('st.fingerCurl'), 'fingers close around the hilt');
  // 見合いの足は「内脚/外脚」で置く（左右の席で legRole を判定）
  assert.ok(stage.includes("this.legRole = { L: this.innerSide === 'L' ? 'inner' : 'outer'"), 'leg roles per seat');
  assert.ok(stage.includes('st.rootShift'), 'hips over the front foot');
  // 首の骨が傾いても顔は水平（ロールだけ直す）
  assert.ok(stage.includes('makeBasis(right, upper, faceFinal)'), 'the head is levelled');
  assert.ok(stage.includes('const p = (st.facePitch || 0) * DEG;'), 'the chin tucks by facePitch');
});

test('右側（P2/CPU）の見合い: 踏み込みを外して素の立ち姿、上体と手元は左と同じ', () => {
  const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..', '3d-proto');
  const stage = fs.readFileSync(path.join(root, 'js/stage3d.js'), 'utf8');
  // 左右で構えを分ける: 左（P1）は FIGHTERS の非対称の踏み込み、右（P2/CPU）は plainStand
  assert.ok(stage.includes('this.stance = left ? baseStance : plainStand(baseStance)'),
    'the right seat gets its own stance');
  const fn = stage.match(/function plainStand\(st\) \{[\s\S]*?\n\}/);
  assert.ok(fn, 'plainStand() exists');
  // 踏み込みの脚配置と腰の寄せを外す（Build 17 の feet / rootShift / 膝）
  for (const k of ['feet: null', 'knees: null', 'rootShift: null']) {
    assert.ok(fn[0].includes(k), 'plainStand drops ' + k);
  }
  for (const k of ['drop: 0', 'pitch: 0', 'yaw: 0', 'toe: 0', 'kneeOut: 0']) {
    assert.ok(fn[0].includes(k), 'plainStand zeroes ' + k);
  }
  // 上体・手元は残す（Object.assign で元の stance を残す）
  assert.ok(fn[0].includes('Object.assign({}, st'), 'the rest of the stance is kept');
  // 上体の開き・胸・視線は両席とも同じ値を使う
  assert.ok(stage.includes('b.s2Y += (st.chestTurn || 0) * turn * settled;'));
  assert.ok(stage.includes('b.neckP -= (st.headUp || 0) * 0.5 * settled;'));
  // 踏み込みの足は「素の立ち位置」から作るので、右側はモデルの足の間隔のまま
  assert.ok(stage.includes('const rest = this.feetRest ? this.feetRest[side] : this.feetHome[side];'));
  assert.ok(stage.includes('place[side] = rest.clone();'), 'no step -> the model\'s own feet');
});

test('鞘と柄は左右で鏡像（両者とも柄が内側・鞘先が外側）', () => {
  // character.js flips the hip scabbard by x for the right-hand seat; the stage
  // asks for the mirror from the seat
  const ch = fs.readFileSync(path.join(root, 'js/character.js'), 'utf8');
  assert.ok(ch.includes('const mirror = !!opts.mirror;'));
  assert.ok(ch.includes('if (mirror) { A.x = -A.x; B.x = -B.x; }'));
  const stage = fs.readFileSync(path.join(root, 'js/stage3d.js'), 'utf8');
  assert.ok(stage.includes('mirror: !layout[i].left,'));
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
    'js/rig.js', 'js/scene.js', 'js/props.js', 'js/shogun.js', 'js/ronin.js', 'vendor/three.module.js',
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

test('five characters have their own body, the other three fall back explicitly', () => {
  const modelled = Object.entries(FIGHTERS).filter(([, c]) => c.url).map(([id]) => id).sort();
  assert.deepEqual(modelled, ['kunoichi', 'ninja', 'ronin', 'samurai', 'shogun']);
  assert.equal(normalizeFighter('ninja'), 'ninja');
  assert.equal(normalizeFighter('shogun'), 'shogun');
  assert.equal(normalizeFighter('ronin'), 'ronin');
  // the shogun is the samurai body dressed differently, so it ships no second GLB
  assert.equal(FIGHTERS.shogun.url, FIGHTERS.samurai.url);
  assert.equal(FIGHTERS.shogun.variant, 'shogun');
  assert.equal(FIGHTERS.shogun.clothing, 'shogun');
  assert.ok(FIGHTERS.shogun.tachi.bladeLen > 0.62, 'the shogun carries a longer tachi');
  assert.equal(normalizeFighter('warlord'), 'samurai');
  assert.equal(normalizeFighter('nonsense'), 'samurai');
});

test('浪人 is the plain samurai: kabuto off, hair and hachimaki on', () => {
  const cfg = FIGHTERS.ronin;
  assert.equal(cfg.url, FIGHTERS.samurai.url, 'same GLB, no second download');
  assert.equal(cfg.sharesModel, 'samurai');
  assert.equal(cfg.variant, 'ronin');
  assert.equal(cfg.clothing, 'samurai', 'the seven colours still recolour the armour');
  assert.ok(cfg.stance && cfg.stanceClip, 'it stands and draws like the others');
  // the head work really is in the stage code
  const ronin = fs.readFileSync(path.join(root, 'js/ronin.js'), 'utf8');
  for (const piece of ['stripKabuto', 'addRoninHair', 'makeCap', 'makeFlowCards', 'makeBand', 'makeTopknot', 'ronin-hachimaki', 'mountOnBone']) {
    assert.ok(ronin.includes(piece), piece);
  }
  const character = fs.readFileSync(path.join(root, 'js/character.js'), 'utf8');
  assert.ok(character.includes("cfg.variant === 'ronin'"), 'the stage dresses the ronin');
  // a name for every locale, and the roster carries it
  const names = app.match(/const roninNames=\{([^}]*)\}/);
  assert.ok(names, 'roninNames table');
  assert.equal((names[1].match(/:/g) || []).length, 12);
  assert.ok(app.includes("ronin: ['勝負あり。', '我が剣、見切った。']"), 'the ronin speaks with the samurai takes');
  assert.ok(app.includes("ronin: { pose: 1, faces: 'right' }"), '2D fallback stance');
  assert.ok(app.includes("ronin:[0,750,1420,1630,2710,4000]"), '2D dance timing');
  // the six names in the wardrobe table keep their slots; 将軍 and 浪人 are
  // patched by their own tables, and the seven colour names keep theirs
  assert.ok(app.includes("const tableFighterIds=['samurai','ninja','kunoichi','warlord','lord','jester'];"));
  assert.ok(app.includes("tableFighterIds.forEach((id,i)=>I18N[lang]['fighter_'+id]=row[9+i]);"));
  assert.ok(app.includes("colorIds.forEach((id,i)=>I18N[lang]['color_'+id]=row[15+i]);"));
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
