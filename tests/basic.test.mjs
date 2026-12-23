import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('index.html and 3D assets exist', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /IAI!!/);
  assert.match(html, /qrInviteBtn/);
  assert.match(html, /assets\/bg-shrine\.webp/);
  assert.match(html, /assets\/samurai-blue\.webp/);
  assert.match(html, /assets\/samurai-red\.webp/);
  assert.ok(fs.existsSync('assets/bg-shrine.webp'));
  assert.ok(fs.existsSync('assets/samurai-blue.webp'));
  assert.ok(fs.existsSync('assets/samurai-red.webp'));
});

test('Capacitor config covers iOS and Android with the same identity', () => {
  const cfg = JSON.parse(fs.readFileSync('capacitor.config.json', 'utf8'));
  assert.equal(cfg.appId, 'jp.signlink.Iai');
  assert.equal(cfg.appName, 'IAI!!');
  assert.equal(cfg.webDir, 'www');
  assert.equal(cfg.ios.backgroundColor, '#1d1214');
  assert.equal(cfg.android.backgroundColor, '#1d1214');
});

test('package.json carries the Capacitor 8.6.2 Android platform', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.equal(pkg.dependencies['@capacitor/core'], '8.6.2');
  assert.equal(pkg.dependencies['@capacitor/ios'], '8.6.2');
  assert.equal(pkg.dependencies['@capacitor/android'], '8.6.2');
  assert.equal(pkg.devDependencies['@capacitor/cli'], '8.6.2');
  assert.match(pkg.scripts['android:sync'], /cap sync android/);
  assert.match(pkg.scripts['ios:sync'], /cap sync ios/);
});

test('docs/android-play.yml is the Google Play .aab workflow for IAI!!', () => {
  const yml = fs.readFileSync('docs/android-play.yml', 'utf8');
  assert.match(yml, /^name: IAI!! Android Play Build/m);
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /node-version: "22"/);
  assert.match(yml, /java-version: "21"/);
  assert.match(yml, /node tools\/make-www\.mjs/);
  assert.match(yml, /npm test/);
  assert.match(yml, /npx cap add android/);
  assert.match(yml, /npx cap sync android/);
  assert.match(yml, /versionCode 10/);
  assert.match(yml, /versionName "1\.0\.0"/);
  assert.match(yml, /screenOrientation="portrait"/);
  assert.match(yml, /\.\/gradlew bundleRelease/);
  assert.match(yml, /outputs\/bundle\/release\/\*\.aab/);
  // The Python blocks are embedded as heredocs; every one must be closed.
  assert.equal((yml.match(/python3 - <<'PY'/g) || []).length, (yml.match(/^ {10}PY$/gm) || []).length);
});

test('each match starts with an empty round history (no carry-over from a previous opponent)', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const start = html.indexOf('function startMatch(');
  assert.ok(start > 0);
  const body = html.slice(start, html.indexOf('function runPreDuelCountdown', start));
  assert.match(body, /G\.roundLogs = \[\]/);
  assert.match(body, /G\.p1Times = \[\]/);
  assert.match(body, /G\.p2Times = \[\]/);
});

test('brush banners for 3/2/1/決戦/見合い/斬/一本 exist and are wired to the banner', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  for (const key of ['3', '2', '1', 'kessen', 'miai', 'kiru', 'ippon']) {
    assert.ok(fs.existsSync(`assets/brush/${key}.webp`), `missing assets/brush/${key}.webp`);
    assert.ok(fs.statSync(`assets/brush/${key}.webp`).size > 4000);
  }
  assert.match(html, /id="signalBrush"/);
  assert.match(html, /data-brush="kessen"/);
  assert.match(html, /BRUSH_KEYS/);
  assert.match(html, /assets\/brush\//);
});

test('QR invite is a real Supabase Realtime duel, not a simulated CPU match', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /iai-duel:/);
  assert.match(html, /siivncidktbuyqwsjeqd\.supabase\.co/);
  assert.match(html, /realtime\/v1\/websocket/);
  assert.match(html, /function qrGuestRound\(/);
  assert.match(html, /qrUrl\(/);
  assert.match(html, /'\?room=' \+ encodeURIComponent/);
  assert.doesNotMatch(html, /startCpuBtn'\)\?\.click/);
});

test('QR duel syncs by a shared future target time instead of sending the cue late', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  // host picks the cue instant up front and ships the timestamp, not the cue
  assert.match(html, /const targetTime = Date\.now\(\) \+ delay/);
  assert.match(html, /qrSend\('next', \{ seq: QR\.seq, targetTime: targetTime/);
  // guest converts the host clock into its own and fires locally at that instant
  assert.match(html, /function qrGuestApplyPlan\(/);
  assert.match(html, /const delta = \(target - QRSync\.offset\) - Date\.now\(\)/);
  assert.match(html, /function qrOnCue\(/);
  // clock skew is measured with ping/pong (lowest-RTT sample wins)
  assert.match(html, /const QRSync = \{/);
  assert.match(html, /qrSend\('pong', \{ t0: t0, t1: Date\.now\(\) \}\)/);
  assert.match(html, /if \(ev === 'ping'\)/);
  // audio is scheduled on the audio clock, visuals on a sub-ms timer
  assert.match(html, /scheduleCueAt\(atWallMs\)/);
  assert.match(html, /outputLatency/);
  assert.match(html, /const CueClock = \{/);
  // the late-arriving plan asks the host to re-plan instead of firing out of sync
  assert.match(html, /qrSend\('late', \{ seq: seq \}\)/);
  assert.match(html, /function qrHostReplan\(/);
});

test('QR tap gives instant local feedback without waiting for the opponent', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /function qrLocalSlashFx\(/);
  // the tap path reaches the local effects before any network send
  const start = html.indexOf('    if (who !== \'p1\' || G.p1Rt !== null) return;');
  assert.ok(start > 0);
  const body = html.slice(start, start + 600);
  assert.ok(body.indexOf('qrLocalTap(rt)') < body.indexOf('Audio1.tap()'), 'local FX must run before the generic tap sound');
  assert.match(html, /id="rtChip"/);
  assert.match(html, /localFx: opts\.localFx \|\| false/);
});

test('the QR room code fits the built-in QR (Version 4-L, 78 bytes)', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const url = 'https://signlinkjp.github.io/iai-game/?room=' + 'ABCDEF' + '&guest=1';
  assert.ok(Buffer.byteLength(url, 'utf8') <= 78);
  assert.match(html, /qrNewCode\(6\)/);
});

test('the released build carries no prototype wording in the app or privacy policy', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.doesNotMatch(html, /試作/);
  assert.doesNotMatch(html, /PROTOTYPE|prototype (lobby|demo)|\((P|p)rototype\)/);
  assert.doesNotMatch(fs.readFileSync('docs/privacy.md', 'utf8'), /試作|prototype/i);
});

test('4-player rush opens a lineup: 1-2 humans + 0-3 CPU with a CPU level', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /id="lineupModal"/);
  assert.match(html, /data-humans="1"/);
  assert.match(html, /data-humans="2"/);
  for (const n of [0, 1, 2, 3]) assert.match(html, new RegExp(`data-cpus="${n}"`));
  for (const lv of ['easy', 'normal', 'master']) assert.match(html, new RegExp(`data-level="${lv}"`));
  assert.match(html, /function normalizeLine/);
  assert.match(html, /humans === 1 \? 1 : 0/);
  assert.match(html, /humans === 1 \? 3 : 2/);
  assert.match(html, /function buildParts/);
  assert.match(html, /G\.line = normalizeLine/);
  assert.match(html, /function openLineup/);
});

test('the lineup drives the controls, roster and every participant\'s result', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /const twoHumans = mode === 'pro4p' && G\.line\.humans === 2/);
  assert.match(html, /G\.parts\.map\(\(p, i\)/);
  assert.match(html, /function partRoleShort/);
  assert.match(html, /function handleProSlash/);
  assert.match(html, /function proFoul/);
  assert.match(html, /function resolvePro/);
  assert.match(html, /p\.score >= 3/);
  assert.match(html, /function renderProVicStats/);
});

test('all 12 locales carry the lineup, role and foul wording', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  for (const key of ['lineupTitle', 'lineupLead', 'lineupHumans', 'lineupCpus', 'lineupLevel',
    'lineupSum', 'lineupStart', 'foulNamed', 'roundAllFoul', 'roundNoScore', 'rosterScore']) {
    const n = (html.match(new RegExp(key + ':', 'g')) || []).length;
    assert.ok(n >= 12, `${key} must be defined in all 12 locales (found ${n})`);
  }
  for (const lang of ['ja', 'en', 'zh-Hans', 'zh-Hant', 'ko', 'es', 'fr', 'de', 'pt', 'it', 'th', 'vi']) {
    assert.ok(html.includes(`'${lang}':`) || html.includes(`${lang}:`), `missing locale ${lang}`);
  }
});

test('online battle (quick 1v1 / 2-4 players) is wired through Supabase Realtime', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  for (const id of ['onlineRealBtn', 'onlineModal', 'onlQuickBtn', 'onlFourBtn', 'onlCancelBtn', 'onlAiBtn', 'onlStatus', 'onlSeats']) {
    assert.match(html, new RegExp('id="' + id + '"'), `missing #${id}`);
  }
  assert.match(html, /iai-pool:v1/);            // 会場（presence）のチャンネル
  assert.match(html, /iai-rq:/);                // 対戦ルームのチャンネル
  assert.match(html, /function onlPlanRound/);  // ホストが合図時刻を配る
  assert.match(html, /function onlApplyPlan/);  // ゲストは自分の時計で発火する
  assert.match(html, /function onlJudge/);      // ホストが判定する
  assert.match(html, /function onlApplyResult/);
  assert.match(html, /function onlRenderMulti/); // 4人対戦の表示
  // 合図・判定は既存の仕組み（CueClock / QRSync / 予約音）を再利用する
  assert.match(html, /CueClock\.at\(/);
  assert.match(html, /Audio1\.scheduleCueAt/);
  assert.match(html, /QRSync\.addSample/);
  // クイック1vs1は標準の2人表示、3人以上は一斉早抜きの表示を使う
  assert.match(html, /mode === 'onl' && G\.parts\.length > 2/);
  // 待機中はキャンセルとAI練習への切り替えができる
  assert.match(html, /onlCancelBtn/);
  assert.match(html, /onlAiBtn/);
  // 退出・再戦の処理
  assert.match(html, /function onlHostPlayerGone/);
  assert.match(html, /function onlStartRematch/);
});

test('the home screen offers ルーム対戦: 部屋を作る / コードで入る', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  // the home button is the room match, not the old quick-match lobby
  assert.match(html, /id="onlineRealBtn"[^>]*>[\s\S]{0,200}bOnlineReal/);
  for (const id of ['onlCreateBtn', 'onlJoinBtn', 'onlCodeInput', 'onlCodeGoBtn', 'onlRoomCode', 'onlRoomBox', 'onlJoinRow']) {
    assert.match(html, new RegExp('id="' + id + '"'), `missing #${id}`);
  }
  // the two room entries really start a room through the existing transport
  assert.match(html, /function onlCreateRoom\(\)/);
  assert.match(html, /function onlJoinCodeRoom\(\)/);
  assert.match(html, /onlJoinRoom\('host', code, ''\)/);
  assert.match(html, /onlJoinRoom\('guest', code, ''\)/);
  assert.match(html, /qrNewCode\(6\)/);
  // a host waits minutes for a friend, not the quick-match seconds
  assert.match(html, /role === 'host' \? 180000 : 20000/);
  // quick match is still in the code, just switched off in the UI
  assert.match(html, /const ONL_QUICK_VISIBLE = false;/);
  assert.match(html, /id="onlQuickModes" style="display:none"/);
  assert.match(html, /id="onlQuickBtn"/);
  assert.match(html, /id="onlFourBtn"/);
  assert.match(html, /function onlStartSearch\(mode\)/);
  // every locale carries the room wording
  const ks = html.indexOf('const ROOM_KEYS = [');
  const keys = Function('return ' + html.slice(ks + 'const ROOM_KEYS = '.length, html.indexOf('];', ks) + 1))();
  const start = html.indexOf('const roomText = {');
  const end = html.indexOf('};\n  for (const [lang, row] of Object.entries(roomText))', start);
  assert.ok(start > 0 && end > start, 'roomText table not found');
  const rows = Function('return ' + html.slice(start + 'const roomText = '.length, end + 1))();
  assert.deepEqual(Object.keys(rows).sort(), ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'th', 'vi', 'zh-Hans', 'zh-Hant']);
  for (const [lang, row] of Object.entries(rows)) {
    assert.equal(row.length, keys.length, `${lang}: expected ${keys.length} strings, found ${row.length}`);
    row.forEach((v, i) => assert.ok(typeof v === 'string' && v.trim().length > 0, `${lang}:${keys[i]} is empty`));
  }
  // the code input only ever carries the code alphabet
  assert.match(html, /replace\(\/\[\^A-Z0-9\]\/g, ''\)/);
  // the room match keeps its PRO gate
  assert.match(html, /Room match is a PRO feature|ルーム対戦はPRO機能です/);
});

test('ルーム主催（作成）はPRO限定・無料ゲストはPROホストのルームに参加できる／ページからPROを解放しない', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  // ルームを作る（ホスト）はPRO限定。無料ならPRO案内を開く
  const createIdx = html.indexOf("$('onlCreateBtn').addEventListener('click'");
  assert.ok(createIdx > 0);
  const createBody = html.slice(createIdx, createIdx + 300);
  assert.match(createBody, /if \(!proEntitled\)/);
  assert.match(createBody, /openModal\('proModal'\)/);
  // ルーム対戦のモーダル自体は誰でも開ける（無料ゲストがコードで参加できる）
  const start = html.indexOf('async function onlOpen()');
  assert.ok(start > 0);
  const body = html.slice(start, html.indexOf("$('onlineRealBtn').addEventListener", start));
  assert.doesNotMatch(body, /openModal\('proModal'\); return;/);
  // ページ側のフラグやURLパラメータでPROを解放する抜け道がないこと
  assert.ok(!/pro=1|SAFARI_TRIAL = true/.test(html));
});

test('all 12 locales carry the online battle wording', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const ks = html.indexOf('const ONLINE_KEYS = [');
  const keysSrc = html.slice(ks + 'const ONLINE_KEYS = '.length, html.indexOf('];', ks) + 1);
  const keys = Function('return ' + keysSrc)();
  const start = html.indexOf('const onlineText = {');
  const end = html.indexOf('};\n  for (const [lang, row] of Object.entries(onlineText))', start);
  assert.ok(start > 0 && end > start, 'onlineText table not found');
  const rows = Function('return ' + html.slice(start + 'const onlineText = '.length, end + 1))();
  assert.deepEqual(Object.keys(rows).sort(), ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'th', 'vi', 'zh-Hans', 'zh-Hant']);
  for (const [lang, row] of Object.entries(rows)) {
    assert.equal(row.length, keys.length, `${lang}: expected ${keys.length} strings, found ${row.length}`);
    row.forEach((v, i) => assert.ok(typeof v === 'string' && v.trim().length > 0, `${lang}:${keys[i]} is empty`));
  }
});

test('2D iaido cut FX uses koukaniFX sprite sheets with a full-screen cover canvas', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  // koukaniFX の書き出しを512pxセルに再パックした軽量 WebP スプライトシート（商用OK・クレジット不要）
  const sheets = ['assets/fx/koukanifx/iai_cut_color.webp', 'assets/fx/koukanifx/iai_cut_mono.webp'];
  let total = 0;
  for (const f of sheets) {
    assert.ok(fs.existsSync(f), `missing ${f}`);
    const size = fs.statSync(f).size;
    assert.ok(size > 8000, `${f} looks empty`);
    total += size;
  }
  assert.ok(total <= 1024 * 1024, `FX sprite sheets must stay light (got ${total} bytes)`);
  // 全画面 cover キャンバス。HUD・合図バナー・スピードボード・操作ボタンの上に置く
  assert.match(html, /<canvas id="cutFx" aria-hidden="true"><\/canvas>/);
  assert.match(html, /#cutFx\{position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:14;/);
  assert.match(html, /#battleScreen \.hud-top, #battleScreen \.pro-roster, #battleScreen \.signal-banner,\s*\n\s*#battleScreen \.speed-board, #battleScreen \.controls\{z-index:22;\}/);
  // 交点（両侍の中間・胸の高さ）から画面の四辺を覆う正方形スケール → 四角い枠が出ない
  assert.match(html, /const side = 2 \* Math\.max\(cx, cr\.width - cx, cy, cr\.height - cy\) \* 1\.02;/);
  assert.match(html, /cy = \(sr\.bottom - padB - ih\) \+ ih \* 0\.265;/);
  // 白黒インパクト2コマ → 斬撃＋閃光22コマ（24fps・hold は koukaniFX スプライトシートJSONのまま）
  assert.match(html, /holds: \[1, 1, 1, 2, 1, 1, 1, 1, 2, 2, 1, 1, 2, 3, 2\]/);
  assert.match(html, /frames: 2, alpha: 0\.92/);
  assert.match(html, /function playCutFx\(/);
  assert.match(html, /function stopCutFx\(/);
  assert.match(html, /function cutFxGeometry\(/);
  // 2D の決着演出はすべて playCutFx（勝った側に合わせて左右反転）を通る
  for (const call of ['playCutFx(!isP1)', "playCutFx(winner !== 'p1')", 'playCutFx(false)',
    'playCutFx(Number(p.winner) !== ONL.mySeat)', 'playCutFx(!winnerIsMe)']) {
    assert.ok(html.includes(call), `missing ${call}`);
  }
  // 演出OFF・お手付き・reduced-motion 用に従来の白フラッシュ＋斬撃ラインも残す
  assert.match(html, /function legacySlashFx\(/);
  assert.match(html, /function clearVictoryFx\(\)\{\s*\n\s*stopCutFx\(\);/);
});

test('the 必殺演出 setting (ON/OFF) is stored, localised in 12 languages, and resets with the rest', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /username:'', fx: true \};/);
  assert.match(html, /segFx: \['fx', \[\{ v: true, k: 'on' \}, \{ v: false, k: 'off' \}\]\]/);
  assert.match(html, /id="segFx"/);
  assert.match(html, /data-i18n="optFx"/);
  assert.match(html, /function cutFxEnabled\(\) \{ return S\.fx !== false && !cutFxReduced\(\); \}/);
  // 47号: 全12言語にラベルがあること
  const i = html.indexOf('const CUT_FX_I18N = {');
  assert.ok(i > 0, 'CUT_FX_I18N not found');
  const rows = Function('return ' + html.slice(i + 'const CUT_FX_I18N = '.length, html.indexOf('};', i) + 1))();
  assert.deepEqual(Object.keys(rows).sort(), ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'th', 'vi', 'zh-Hans', 'zh-Hant']);
  for (const [lang, row] of Object.entries(rows)) {
    assert.ok(typeof row.optFx === 'string' && row.optFx.trim(), `${lang}: optFx is empty`);
    assert.ok(typeof row.optFxHint === 'string' && row.optFxHint.trim(), `${lang}: optFxHint is empty`);
  }
});
