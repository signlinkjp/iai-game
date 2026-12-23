import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync('index.html', 'utf8');

function sliceBetween(from, to, startAt = 0) {
  const a = html.indexOf(from, startAt);
  assert.ok(a >= 0, `missing anchor: ${from}`);
  const b = html.indexOf(to, a + from.length);
  assert.ok(b > a, `missing end anchor: ${to}`);
  return html.slice(a, b);
}

test('無料は2Dのみ・全難易度解放（cpuAllowed は3段階とも許可）', () => {
  assert.match(html, /const DEFAULTS = \{[^}]*viewMode:'2d'[^}]*\};/);
  assert.match(html, /function cpuAllowed\(diff\) \{ return \['easy', 'normal', 'master'\]\.includes\(diff\); \}/);
  // 難易度ピルにPROロックを出さない（3段階すべて無料）
  const body = sliceBetween('function renderCpuAccess() {', 'async function refreshPro()');
  assert.doesNotMatch(body, /PRO/);
  assert.match(body, /dp-main/);
});

test('2D / 3D 切替：無料で3Dを押すとロック＋PRO案内、PROだけが3D表示を選べる', () => {
  assert.match(html, /id="viewToggle"/);
  assert.match(html, /id="segView"/);
  assert.match(html, /data-i18n="viewTitle"/);
  const setView = sliceBetween('async function setViewMode(mode) {', 'function stageSegHtml(');
  assert.match(setView, /if \(!proEntitled\) \{ openModal\('proModal'\); return; \}/);
  assert.match(setView, /S\.viewMode = '3d'; saveSettings\(\);/);
  assert.match(setView, /if \(!s\) \{ toast\(t\('stage3dFail'\)\); return; \}/);
  // ホームのトグルは無料の3Dを data-locked でロック表示
  assert.match(html, /const lock = v === '3d' && !proEntitled;/);
  const viewCtrl = sliceBetween('function renderViewControls() {', 'function syncStage3DWithSettings()');
  assert.match(viewCtrl, /\(lock \? ' data-locked="true"' : ''\)/);
  // クリックハンドラ：ロックされていればPRO案内
  assert.match(html, /if \(b\.getAttribute\('data-locked'\) === 'true'\) \{ openModal\('proModal'\); return; \}/);
  assert.match(html, /function viewIs3D\(\) \{ return !!\(proEntitled && S\.viewMode === '3d'\); \}/);
  assert.match(html, /function title3DAllowed\(\) \{ return !!\(proEntitled && S\.viewMode === '3d' && !qrIsGuest\(\)\); \}/);
  // FX3D は 3D 表示が許可されたときだけステージへ転送する
  const fx3d = sliceBetween("const FX3D = (fn, arg) => {", "FX3D.ok = () =>");
  assert.match(fx3d, /const allow = isTitle \? title3DAllowed\(\) : !!G\.view3d;/);
  assert.match(fx3d, /if \(!allow\) return undefined;/);
});

test('3Dステージは遅延読み込み（無料2Dはjs/stage3d.jsを取得しない）', () => {
  assert.match(html, /<canvas id="stage3d" aria-hidden="true"><\/canvas>/);
  assert.match(html, /import\('\.\/js\/stage3d\.js'\)/);
  assert.match(html, /function ensureStage3D\(\)/);
  assert.match(html, /window\.IAI_STAGE = stage;/);
  assert.match(html, /function stageLeave\(\)/);
  assert.match(html, /#stage3dLayer\{/);
  // 起動時にいきなり読み込む import を置かない
  assert.ok(!/^\s*import .*stage3d/m.test(html.slice(html.indexOf('<script>'), html.indexOf('</script>'))));
});

test('3D対戦では3Dステージが斬撃を描き、2DのkoukaniFXは止まる（2Dは従来どおり）', () => {
  assert.match(html, /function playCutFx\(mirror\) \{\n    if \(G\.view3d\) return false;/);
  assert.match(html, /function warmCutFx\(\) \{\n    if \(G\.view3d\) return;/);
  // 2D向けの呼び出しはすべて残っている（既存テストと同じ呼び出し）
  for (const call of ['playCutFx(!isP1)', "playCutFx(winner !== 'p1')", 'playCutFx(false)',
    'playCutFx(Number(p.winner) !== ONL.mySeat)', 'playCutFx(!winnerIsMe)']) {
    assert.ok(html.includes(call), `missing ${call}`);
  }
  // 3Dでは勝利の演舞スプライトの代わりにステージの残心を残す
  assert.match(html, /if \(G\.view3d && FX3D\.ok\(\) && FX3D\.ok\(\)\.active\) \{/);
});

test('ルーム対戦（PROホスト）は stageMode を start で配り、参加端末が同期する', () => {
  assert.match(html, /roomKind: '', pickStage: '2d', stageMode: '2d'/);
  const host = sliceBetween('function onlBeginHost() {', 'function onlBeginMatch(');
  assert.match(host, /onlSend\('start', \{ seats: seats, stageMode: ONL\.stageMode \}\)/);
  assert.match(host, /ONL\.stageMode = \(proEntitled && ONL\.pickStage === '3d'\) \? '3d' : '2d';/);
  // ゲスト側：start の stageMode を適用
  const onStart = sliceBetween("if (ev === 'start') {", "if (ev === 'ping') {");
  assert.match(onStart, /ONL\.stageMode = p\.stageMode === '3d' \? '3d' : '2d';/);
  // 対戦開始は ONL.stageMode に従う
  assert.match(html, /if \(mode === 'onl'\) return ONL\.stageMode === '3d';/);
  // 再戦でも stageMode を保持する
  assert.match(html, /onlSend\('rematch', \{ seats: alive, stageMode: ONL\.stageMode \}\)/);
  assert.match(html, /if \(p\.stageMode\) ONL\.stageMode = p\.stageMode === '3d' \? '3d' : '2d';/);
  // ホストのステージ選択UI（ルームモーダル）
  assert.match(html, /id="onlStageRow"/);
  assert.match(html, /id="onlStageSeg"/);
  assert.match(html, /data-i18n="hostStage"/);
  assert.match(html, /ONL\.pickStage = stage;\n\s+if \(ONL\.role === 'host' && ONL\.state === 'room'\) ONL\.stageMode = stage;/);
});

test('QRコード招待もホストが 2D / 3D を選び、ゲスト端末が同期する', () => {
  assert.match(html, /stageMode: '2d', stagePick: '2d', myProfile: null, peerProfile: null/);
  assert.match(html, /const hostCard = \{ name: QR\.name, fighter: QR\.myProfile\.fighter, armor: QR\.myProfile\.armor, custom: true, stageMode: QR\.stageMode \};/);
  assert.match(html, /qrSend\('welcome', hostCard\);/);
  assert.match(html, /qrSend\('start', hostCard\);/);
  // ゲスト：welcome / start で stageMode を反映
  assert.match(html, /if \(p\.stageMode === '3d' \|\| p\.stageMode === '2d'\) QR\.stageMode = p\.stageMode;/);
  assert.match(html, /QR\.stageMode = p\.stageMode === '3d' \? '3d' : '2d';/);
  assert.match(html, /if \(QR\.stageMode === '3d' && !stageReady\(\)\) ensureStage3D\(\);/);
  // 試合開始時は QR.stageMode を startMatch に渡す（ゲストは非PROでもホストの3Dに合わせる）
  assert.match(html, /const opts = \{ stageMode: QR\.stageMode, myProfile: QR\.myProfile, foeProfile: QR\.peerProfile \};/);
  assert.match(html, /startMatch\('qr', Object\.assign\(\{ onlineName: QR\.peerName \|\| 'ホスト' \}, opts\)\);/);
  assert.match(html, /if \(mode === 'qr'\) return !!\(opts && opts\.stageMode === '3d'\);/);
  // ホストのステージ選択UI（QRモーダル）
  assert.match(html, /id="qrStageRow"/);
  assert.match(html, /id="qrStageSeg"/);
  assert.match(html, /QR\.stagePick = stage; QR\.stageMode = stage;/);
});

test('キャラクターは各端末で選択し、ルーム/QRのメッセージに載せて相手画面へ反映する', () => {
  // ルーム：presence の meta に fighter/armor/custom を載せる
  assert.match(html, /const myProf = myOnlineProfile\(\);\n\s+net\.meta\.fighter = myProf\.fighter; net\.meta\.armor = myProf\.armor; net\.meta\.custom = myProf\.custom;/);
  // ホスト：ゲストの選択をシートに反映（無料の未設定は席ごとの既定色）
  const host = sliceBetween('function onlBeginHost() {', 'function onlBeginMatch(');
  assert.match(host, /const custom = g\.custom === true && rosterIds\.includes\(g\.fighter\);/);
  assert.match(host, /const armor = \(custom && colorIds\.includes\(g\.armor\)\) \? g\.armor : \['red', 'green', 'gold'\]\[i\];/);
  assert.match(host, /return \{ key: g\.key, name: name, icon: \['🔴', '🟢', '🟡'\]\[i\], armor: armor, fighter: fighter, custom: custom \};/);
  // ゲスト：start の seats から fighter を復元
  assert.match(html, /fighter: rosterIds\.includes\(s\.fighter\) \? s\.fighter : 'samurai' \}\)/);
  // 対戦開始：自分の席・相手の席のプロフィールを G.profile / G.cpuProfile へ（3Dキャスト・2Dスプライト共通）
  const startMatch = sliceBetween('function startMatch(mode, opts) {', 'function runPreDuelCountdown()');
  assert.match(startMatch, /if \(opts\.myProfile\) G\.profile = normalizeProfile\(opts\.myProfile\);/);
  assert.match(startMatch, /if \(opts\.foeProfile\) G\.cpuProfile = normalizeProfile\(opts\.foeProfile\);/);
  assert.match(startMatch, /if \(mine\) G\.profile = normalizeProfile\(\{ fighter: mine\.fighter, armor: mine\.armor, username: '' \}\);/);
  assert.match(startMatch, /if \(foe\) G\.cpuProfile = normalizeProfile\(\{ fighter: foe\.fighter, armor: foe\.armor, username: '' \}\);/);
  assert.match(startMatch, /fighter: rosterIds\.includes\(s\.fighter\) \? s\.fighter : 'samurai', name: s\.name/);
  // 3Dキャストは G.profile / G.cpuProfile（1v1）と G.parts の fighter（4人）を使う
  const cast = sliceBetween('function stage3dCast() {', '// One round, in the stage');
  assert.match(cast, /const me = G\.profile \|\| \{ fighter: 'samurai', armor: 'blue' \};/);
  assert.match(cast, /const foe = G\.cpuProfile \|\| \{ fighter: 'samurai', armor: 'red' \};/);
  assert.match(cast, /fighter: p\.fighter \|\| \(i % 2 === 0 \? 'samurai' : 'kunoichi'\)/);
  // QR：hello / presence meta に fighter/armor/custom、welcome/start でホストのプロフィールを配る
  assert.match(html, /fighter: QR\.myProfile \? QR\.myProfile\.fighter : 'samurai',\n\s+armor: QR\.myProfile \? QR\.myProfile\.armor : 'red', custom: proEntitled \}\);/);
  assert.match(html, /function qrProfileFromMeta\(m, role\)/);
  assert.match(html, /function qrProfileFor\(role\)/);
  assert.match(html, /QR\.peerProfile = qrProfileFromMeta\(guest, 'guest'\);/);
  assert.match(html, /QR\.peerProfile = qrProfileFromMeta\(p, 'guest'\);/);
  assert.match(html, /if \(p\.fighter\) QR\.peerProfile = qrProfileFromMeta\(p, 'host'\);/);
  // ホスト名はホストが参加前に「ゲスト参加」を伝えるときも最新のキャラクター名を使う
  assert.match(html, /QR\.myProfile = qrProfileFor\('host'\);\n\s+QR\.name = qrLocalName\('host'\);/);
});

test('4人まで通信対戦（ルーム対戦）: ホストは最大3ゲスト、4人揃えば自動開始・手動開始も可', () => {
  const host = sliceBetween('function onlBeginHost() {', 'function onlBeginMatch(');
  assert.match(host, /const guests = \(ONL\.guests \|\| \[\]\)\.slice\(0, 3\);/);
  const maybe = sliceBetween('function onlMaybeStart() {', 'function onlBeginHost()');
  assert.match(maybe, /if \(ONL\.roomKind === 'room'\) \{/);
  assert.match(maybe, /if \(g >= 3\) ONL\.startTimer = setTimeout/);
  assert.match(html, /id="onlStartNowBtn"/);
  assert.match(html, /onlStartNowBtn'\)\.addEventListener\('click'/);
  assert.match(html, /const canStart = ONL\.state === 'room' && ONL\.role === 'host' && \(ONL\.guests \|\| \[\]\)\.length >= 1 && !ONL\.startTimer;/);
  assert.match(html, /t\('onlStartNow', \{ n: 1 \+ Math\.min\(3, \(ONL\.guests \|\| \[\]\)\.length\) \}\)/);
  // ルーム作成/参加は room モードとして開始する
  assert.match(html, /ONL\.roomKind = 'room';\n\s+ONL\.mode = 'q4';/);
});

test('PROゲート：ルーム主催はPRO限定・PROホストのルームには無料ゲストも参加できる', () => {
  // 作成ボタンはPROゲート（PRO案内を開く）
  const cb = html.indexOf("$('onlCreateBtn').addEventListener('click', () =>");
  assert.ok(cb > 0, 'onlCreateBtn listener');
  const btn = html.slice(cb, cb + 220);
  assert.match(btn, /if \(!proEntitled\) \{ toast\(t\('onlProOnly'\)\); openModal\('proModal'\); return; \}/);
  // onlCreateRoom 自体もPRO限定
  assert.match(html, /function onlCreateRoom\(\) \{\n    Audio1\.ensure\(\);\n    if \(!proEntitled\) \{ toast\(t\('onlProOnly'\)\); openModal\('proModal'\); return; \}/);
  // ゲストは無料でも startMatch('onl') できる（ホストだけPRO必須）
  assert.match(html, /if \(ONL\.role === 'host' && !proEntitled\) \{ openModal\('proModal'\); return; \}/);
  // onlOpen は誰でもモーダルを開ける（PRO案内で弾かない）
  const open = sliceBetween('async function onlOpen() {', "$('onlineRealBtn').addEventListener");
  assert.doesNotMatch(open, /openModal\('proModal'\); return;/);
  // 3D選択（ルーム/QR）はPRO限定、ゲストは stageMode 同期のみ
  assert.match(html, /if \(stage === '3d' && !proEntitled\) \{\n\s+\/\/ 開いているモーダルよりPRO案内を前に出す[\s\S]*?openModal\('proModal'\);\n\s+return;\n\s+\}/);
  assert.ok(!/SAFARI_TRIAL = true/.test(html));
});

test('ハイブリッド文言（2D/3D・ホスト選択・キャラ各端末）は全12言語に揃っている', () => {
  const ks = html.indexOf('const HYBRID_KEYS = [');
  assert.ok(ks > 0);
  const keysSrc = html.slice(ks + 'const HYBRID_KEYS = '.length, html.indexOf('];', ks) + 1);
  const keys = Function('return ' + keysSrc)();
  for (const k of ['view2d', 'view3d', 'viewTitle', 'viewHint', 'hostStage', 'onlStartNow',
    'charPerDevice', 'stage3dLoading', 'stage3dFail', 'h6step', 'proFree1', 'proPro1', 'proPro4']) {
    assert.ok(keys.includes(k), 'missing key ' + k);
  }
  const start = html.indexOf('const hybridText = {');
  const end = html.indexOf('};\n  for (const [lang, row] of Object.entries(hybridText))', start);
  assert.ok(start > 0 && end > start, 'hybridText table not found');
  const rows = Function('return ' + html.slice(start + 'const hybridText = '.length, end + 1))();
  assert.deepEqual(Object.keys(rows).sort(), ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'th', 'vi', 'zh-Hans', 'zh-Hant']);
  for (const [lang, row] of Object.entries(rows)) {
    assert.equal(row.length, keys.length, `${lang}: expected ${keys.length} strings, found ${row.length}`);
    row.forEach((v, i) => assert.ok(typeof v === 'string' && v.trim().length > 0, `${lang}:${keys[i]} is empty`));
  }
  // PRO一覧の無料/有料の表記が新仕様（全難易度無料・2D/3D切替・最大4人・キャラ選択）を伝える
  assert.match(rows.ja[keys.indexOf('proFree1')], /初級・中級・達人/);
  assert.match(rows.ja[keys.indexOf('proPro1')], /2D \/ 3D/);
  assert.match(rows.ja[keys.indexOf('proPro3')], /最大4人/);
  assert.match(rows.ja[keys.indexOf('proPro4')], /キャラクター/);
  assert.match(rows.en[keys.indexOf('proPro3')], /up to 4/i);
  assert.match(rows.en[keys.indexOf('charPerDevice')], /device/i);
});

test('npm run www は 2D スプライトと 3D ステージ（js / vendor / GLB / clips）の両方を同梱する', () => {
  const mk = fs.readFileSync('tools/make-www.mjs', 'utf8');
  assert.match(mk, /for \(const dir of \['assets', 'js', 'vendor'\]\)/);
  for (const f of ['js/stage3d.js', 'vendor/three.module.js', 'assets/samurai.glb',
    'assets/ninja.glb', 'assets/kunoichi.glb', 'assets/mixamo/clips.json',
    'assets/fx/koukanifx/iai_cut_color.webp', 'assets/fx/koukanifx/iai_cut_mono.webp']) {
    assert.ok(fs.existsSync(f), 'missing source file ' + f);
    assert.ok(mk.includes(f), 'make-www does not require ' + f);
  }
  // CAP の www は index.html をそのまま同梱（3Dは動的import）
  assert.match(mk, /fs\.copyFileSync\(path\.join\(root, 'index\.html'\), path\.join\(www, 'index\.html'\)\);/);
});
