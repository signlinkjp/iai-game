import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync('index.html', 'utf8');

function sliceBetween(from, to, startAt = 0) {
  const a = html.indexOf(from, startAt);
  assert.ok(a >= 0, `missing anchor: ${from}`);
  const b = html.indexOf(to, a + from.length);
  assert.ok(b > a, `missing end anchor: ${to}`);
  return html.slice(a, b);
}

test('一本決着リザルトのオーバーレイ（2D/3D共通）: 勝者・理由・タイム・スコア・ボタン・カウント', () => {
  for (const id of ['roundResult', 'rrRound', 'rrWinner', 'rrReason', 'rrTimes', 'rrScore', 'rrCount', 'rrNextBtn', 'rrNote', 'rrHomeBtn']) {
    assert.ok(html.includes('id="' + id + '"'), 'missing #' + id);
  }
  // 特大文字でも崩れない：文字はすべて --t* 変数、カードはスクロール可、長い名前は折り返す
  const css = sliceBetween('/* ===== 一本決着リザルト', '</style>');
  assert.match(css, /\.rr-card\{[^}]*max-height:100%;overflow-y:auto;/);
  assert.match(css, /\.rr-winner\{[^}]*font-size:var\(--t21\)[^}]*overflow-wrap:anywhere;/);
  assert.match(css, /\.rr-count\{[^}]*font-size:var\(--t12\)[^}]*overflow-wrap:anywhere;/);
  assert.match(css, /\.rr-row\{[^}]*font-size:var\(--t12\)/);
  assert.match(css, /#roundResult\{[^}]*z-index:24;/);
  // リザルト中は斬撃ボタンを無効化（誤タップで次へ進まない）
  assert.match(html, /if \(\$\('roundResult'\) && \$\('roundResult'\)\.classList\.contains\('show'\)\) return;/);
});

test('ローカル戦は「次の一本へ」を押すまで次へ進まない（自動スキップ廃止）', () => {
  const rr = sliceBetween('function rrNextPressed() {', "$('rrNextBtn').addEventListener");
  assert.match(rr, /if \(RR\.kind === 'local'\) \{\n\s+RR\.advanced = true;\n\s+rrClose\(\);\n\s+G\.round\+\+;\n\s+startRound\(\);\n\s+return;\n\s+\}/);
  // ローカルの決着（CPU・1台2人・4人一斉）はすべてリザルト経由。2250msの自動進行は残っていない
  assert.ok(!html.includes('T.set(startRound, 2250)'));
  assert.ok(!html.includes('T.set(startRound, 2400)'));
  const roundElse = sliceBetween('T.set(() => startVictoryDance(winner), 1100);\n    } else {', 'function fmtVicTime(v, isFoul) {');
  assert.match(roundElse, /if \(G\.mode === 'qr'\) showRoundResult\('qr'[\s\S]*else showRoundResult\('local', \{\}\);/);
  const proNoWin = sliceBetween('// 点なし（全員お手付き／誰も抜刀せず）', 'winner.score++;');
  assert.match(proNoWin, /showRoundResult\('local', \{\}\);\n\s+return;/);
  assert.match(proNoWin, /allFoul/);
  const proWinElse = sliceBetween('T.set(() => startVictoryDance(isP1 ? \'p1\' : \'p2\'), 1100);\n    } else {', 'function resolveRound(winner, opts) {');
  assert.match(proWinElse, /showRoundResult\('local', \{\}\);/);
  // 3本先取の最終勝利は従来どおり最終結果画面へ
  assert.match(html, /T\.set\(\(\) => startVictoryDance\(isP1 \? 'p1' : 'p2'\), 1100\);/);
  assert.match(html, /T\.set\(\(\) => startVictoryDance\(winner\), 1100\);/);
});

test('斬撃演出を少し見せてからリザルトを出す（2D koukaniFX / 3Dの一閃を隠さない）', () => {
  const sched = sliceBetween('function showRoundResult(kind, opts) {', 'function rrReveal(kind, opts) {');
  assert.match(sched, /const delay = \(opts\.delay === undefined\) \? 1980 : opts\.delay;/);
  assert.match(sched, /RR\.revealTimer = setTimeout\(\(\) => \{/);
  assert.match(sched, /if \(G\.phase === 'finished'\) return;/);
  assert.match(sched, /rrReveal\(kind, Object\.assign\(\{\}, opts, \{ revealDelay: delay \}\)\);/);
  // startRound / goTitle / rrClose で保留中の表示も取り消す
  assert.match(html, /function rrCloseTimers\(\) \{[\s\S]*?rrClearReveal\(\);\n\s+\}/);
});

test('リザルト内容：理由（早抜き/お手付き/タイムアップ/やり直し）・タイム・スコア', () => {
  const rk = sliceBetween('function rrReasonKey(L) {', 'function showRoundResult(');
  assert.match(rk, /if \(L\.allFoul\) return 'roundAllFoul';/);
  assert.match(rk, /return 'reasonFastest';/);
  assert.match(rk, /if \(L\.foul && L\.foulBy\) return 'reasonFoul';/);
  assert.match(rk, /if \(typeof winRt !== 'number' \|\| !isFinite\(winRt\)\) return 'roundNoScore';/);
  assert.match(rk, /if \(typeof loseRt !== 'number' \|\| !isFinite\(loseRt\)\) return 'reasonTimeout';/);
  const tt = sliceBetween('function rrTimeText(rt) {', 'function rrReasonKey(');
  assert.match(tt, /if \(rt === 'FOUL'\) return escHtml\(t\('foul'\)\);/);
  assert.match(tt, /return escHtml\(t\('noResp'\)\);/);
  assert.match(tt, /\(rt \/ 1000\)\.toFixed\(3\) \+ escHtml\(t\('sec'\)\) \+ ' <small>' \+ Math\.round\(rt\) \+ ' ms<\/small>'/);
  const rev = sliceBetween('function rrReveal(kind, opts) {', 'function rrTick() {');
  // 勝者（1v1は verdict / 相手お手付きは verdictFoul、4人は verdict）、理由、全員のタイム行、現在スコア
  assert.match(rev, /t\(rk === 'reasonFoul' && !multi \? 'verdictFoul' : 'verdict', \{ name: who \}\)/);
  assert.match(rev, /L\.mrow\.map\(r => '<div class="rr-row'/);
  assert.match(rev, /\$?\('rrScore'\)\.innerHTML = '<small>' \+ escHtml\(t\('rrScore'\)\) \+ '<\/small>' \+ escHtml\(scoreVal\);/);
  assert.match(rev, /const scoreVal = multi \? G\.parts\.map\(p => p\.score\)\.join\(' - '\) : \(G\.p1 \+ ' - ' \+ G\.p2\);/);
  assert.match(rev, /\$\('rrRound'\)\.textContent = t\('rrTitle', \{ round: t\('roundN', \{ n: Math\.min\(roundNo, 5\) \}\) \}\);/);
});

test('通信戦（QR・ルーム）：10秒カウント・Ready表示・全員Readyで即開始・二重遷移しない', () => {
  const rev = sliceBetween('function rrReveal(kind, opts) {', 'function rrTick() {');
  assert.match(rev, /const budget = Math\.max\(5000, 10000 - \(Number\(opts\.revealDelay\) \|\| 0\)\);/);
  assert.match(rev, /RR\.deadline = Date\.now\(\) \+ budget;/);
  assert.match(rev, /RR\.tick = setInterval\(rrTick, 200\);/);
  assert.match(rev, /if \(RR\.host\) RR\.timer = setTimeout\(\(\) => \{ RR\.timer = null; if \(RR\.show && !RR\.advanced\) rrHostAdvance\(\); \}, budget\);/);
  // カウントダウン＋準備完了 a/b の表示
  const tick = sliceBetween('function rrTick() {', 'function rrCloseTimers() {');
  assert.match(tick, /Math\.ceil\(\(RR\.deadline - Date\.now\(\)\) \/ 1000\)/);
  assert.match(tick, /t\('rrAutoIn', \{ s: left \}\)/);
  assert.match(tick, /a >= b \? t\('rrReadyAll'\) : t\('rrReady', \{ a: a, b: b \}\)/);
  // ホスト：全員Readyで即開始（ガード付き）
  const adv = sliceBetween('function rrHostAdvance() {', 'function rrAfterReadyChange(');
  assert.match(adv, /if \(!RR\.show \|\| !RR\.host \|\| RR\.advanced\) return;\n\s+RR\.advanced = true;\n\s+rrClose\(\);\n\s+G\.round\+\+;\n\s+startRound\(\);/);
  const after = sliceBetween('function rrAfterReadyChange(broadcast, kind) {', 'function rrNextPressed() {');
  assert.match(after, /if \(!RR\.show \|\| RR\.advanced\) return;/);
  assert.match(after, /const keys = rrActiveKeys\(kind\);\n\s+const a = keys\.filter\(k => RR\.ready\[k\]\)\.length;/);
  assert.match(after, /if \(a >= RR\.total\) \{ rrHostAdvance\(\); return; \}/);
  assert.match(after, /onlSend\('readycount', \{ seq: RR\.seq, ready: a, total: RR\.total \}\)/);
  assert.match(after, /qrSend\('readycount', \{ seq: RR\.seq, ready: a, total: RR\.total \}\)/);
  // 各自のボタン：ゲストは ready を送るだけ（自分では進めない）、ホストは自分もReadyにして判定
  const next = sliceBetween('function rrNextPressed() {', "$('rrNextBtn').addEventListener");
  assert.match(next, /if \(!RR\.show \|\| RR\.mine \|\| RR\.advanced\) return;/);
  assert.match(next, /if \(btn\) btn\.textContent = t\('rrWaiting'\);/);
  assert.match(next, /if \(RR\.host\) \{\n\s+rrMarkReady\(RR\.kind === 'onl' \? \(ONL\.net \? ONL\.net\.id : 'host'\) : 'host'\);\n\s+rrAfterReadyChange\(true, RR\.kind\);\n\s+\} else \{/);
  assert.match(next, /if \(RR\.kind === 'onl'\) \{ if \(typeof onlSend === 'function'\) onlSend\('ready', \{ seq: RR\.seq \}\); \}/);
  assert.match(next, /else if \(typeof qrSend === 'function'\) qrSend\('ready', \{ seq: RR\.seq \}\);/);
  // 受信側：ルーム（ホストがreadyを集計・ゲストはreadycountを表示だけ）
  const onl = sliceBetween('function onlRoomEvent(ev, p) {', 'function onlCheckGone(');
  assert.match(onl, /if \(ev === 'ready'\) \{[\s\S]*?if \(RR\.show && RR\.kind === 'onl' && Number\(p\.seq\) === RR\.seq\) \{\n\s+rrMarkReady\(p\.from\);\n\s+rrAfterReadyChange\(true, 'onl'\);/);
  assert.match(onl, /if \(ev === 'readycount'\) \{[\s\S]*?RR\.remoteCount = Number\(p\.ready\) \|\| 0;\n\s+if \(Number\(p\.total\) >= 2\) RR\.total = Number\(p\.total\);\n\s+rrTick\(\);/);
  // 受信側：QR
  const qr = sliceBetween('function qrEvent(ev, p) {', 'function qrResetInvite() {');
  assert.match(qr, /if \(ev === 'ready'\) \{\n\s+if \(RR\.show && RR\.kind === 'qr' && Number\(p\.seq\) === RR\.seq\) \{\n\s+rrMarkReady\('guest'\);\n\s+rrAfterReadyChange\(true, 'qr'\);/);
  assert.match(qr, /if \(ev === 'readycount'\) \{\n\s+if \(RR\.show && RR\.kind === 'qr' && Number\(p\.seq\) === RR\.seq\) \{\n\s+RR\.remoteCount = Number\(p\.ready\) \|\| 0;/);
});

test('通信の次ラウンド遷移：ホストの next でゲストも同じラウンド番号へ・リザルトは閉じる', () => {
  // 各受信ハンドラでリザルトを出す
  assert.match(html, /showRoundResult\('onl', \{\n\s+host: ONL\.role === 'host', seq: Number\(p\.seq\) \|\| ONL\.seq,\n\s+total: ONL\.seats\.filter\(s => !ONL\.left\[s\.key\]\)\.length \|\| 2,\n\s+\}\);/);
  assert.match(html, /showRoundResult\('qr', \{ host: false, seq: Number\(m\.seq\) \|\| QR\.seq, total: 2 \}\);/);
  assert.match(html, /if \(G\.mode === 'qr'\) showRoundResult\('qr', \{ host: QR\.role === 'host', seq: QR\.seq, total: 2 \}\);/);
  // ゲストは next の round を反映して startRound（startRound の先頭で rrClose）
  assert.match(html, /if \(Number\(plan\.round\)\) G\.round = Number\(plan\.round\);\n\s+ONL\.cueSeq = 0;/);
  assert.match(html, /if \(Number\(plan\.round\)\) G\.round = Number\(plan\.round\);\n\s+QR\.cueSeq = 0;/);
  assert.match(html, /function startRound\(\) \{\n\s+rrClose\(\);/);
  // ゲストのラウンド番号は決着時に進めない（次の next で進む）
  assert.match(html, /G\.round = Number\(m\.round\) \|\| G\.round;/);
  assert.ok(!html.includes('G.round = (Number(p.round) || G.round) + 1;'));
});

test('リザルト文言（理由・ボタン・Ready・10秒カウント）は全12言語に揃っている', () => {
  const ks = html.indexOf('const RR_KEYS = [');
  assert.ok(ks > 0);
  const keysSrc = html.slice(ks + 'const RR_KEYS = '.length, html.indexOf('];', ks) + 1);
  const keys = Function('return ' + keysSrc)();
  for (const k of ['rrTitle', 'reasonFastest', 'reasonFoul', 'reasonTimeout', 'rrScore', 'rrNext',
    'rrLocalNote', 'rrAutoIn', 'rrReady', 'rrReadyAll', 'rrWaiting', 'rrWaitingHost', 'rrNetNote']) {
    assert.ok(keys.includes(k), 'missing ' + k);
  }
  const start = html.indexOf('const rrText = {');
  const end = html.indexOf('};\n  for (const [lang, row] of Object.entries(rrText))', start);
  assert.ok(start > 0 && end > start);
  const rows = Function('return ' + html.slice(start + 'const rrText = '.length, end + 1))();
  assert.deepEqual(Object.keys(rows).sort(), ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'th', 'vi', 'zh-Hans', 'zh-Hant']);
  for (const [lang, row] of Object.entries(rows)) {
    assert.equal(row.length, keys.length, `${lang}: expected ${keys.length}, found ${row.length}`);
    row.forEach((v, i) => assert.ok(typeof v === 'string' && v.trim().length > 0, `${lang}:${keys[i]} empty`));
  }
  // プレースホルダが各言語に残っている
  const idx = (k) => keys.indexOf(k);
  for (const [lang, row] of Object.entries(rows)) {
    assert.ok(row[idx('rrTitle')].includes('{round}'), lang + ' rrTitle placeholder');
    assert.ok(row[idx('rrAutoIn')].includes('{s}'), lang + ' rrAutoIn placeholder');
    assert.ok(row[idx('rrReady')].includes('{a}') && row[idx('rrReady')].includes('{b}'), lang + ' rrReady placeholder');
  }
  assert.equal(rows.ja[idx('rrNext')], '次の一本へ');
  assert.equal(rows.en[idx('rrNext')], 'Next round');
  assert.match(rows.ja[idx('rrAutoIn')], /10|{s}/);
});

test('結果表示までの残心は1980ms・途中退出や再予約では古い表示を出さない', () => {
  const src = sliceBetween('function showRoundResult(kind, opts) {', 'function rrReveal(kind, opts) {');
  const timers = new Map();
  let clock = 0, id = 0, active = true;
  const revealed = [];
  const ctx = {
    RR: { revealTimer: null },
    G: { phase: 'resolved' },
    $: () => ({ classList: { contains: () => active } }),
    setTimeout: (fn, ms) => { timers.set(++id, { fn, at: clock + ms }); return id; },
    clearTimeout: key => timers.delete(key),
    rrClearReveal: () => { timers.delete(ctx.RR.revealTimer); ctx.RR.revealTimer = null; },
    rrReveal: (kind, opts) => revealed.push({ kind, delay: opts.revealDelay }),
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  function advance(ms) {
    clock += ms;
    for (const [key, item] of timers) if (item.at <= clock) { timers.delete(key); item.fn(); }
  }
  for (const kind of ['local', 'qr', 'onl']) {
    ctx.showRoundResult(kind, {});
    const before = revealed.length;
    advance(1979);
    assert.equal(revealed.length, before);
    advance(1);
    assert.deepEqual(revealed.at(-1), { kind, delay: 1980 });
    assert.equal(revealed.length, before + 1);
  }
  ctx.showRoundResult('local', {});
  advance(1000);
  ctx.showRoundResult('qr', {});
  advance(980);
  assert.equal(revealed.length, 3);
  advance(1000);
  assert.equal(revealed.length, 4);
  ctx.showRoundResult('local', {});
  ctx.rrClearReveal();
  advance(1980);
  assert.equal(revealed.length, 4);
  ctx.showRoundResult('local', {});
  active = false;
  advance(1980);
  assert.equal(revealed.length, 4);
  active = true;
  ctx.G.phase = 'finished';
  ctx.showRoundResult('local', {});
  advance(1980);
  assert.equal(revealed.length, 4);
  assert.match(html, /#roundResult\.show\{display:flex;animation:rrFadeIn \.22s ease-out both;\}/);
  assert.match(html, /@media\(prefers-reduced-motion:reduce\)\{#roundResult\.show\{animation:none;\}\}/);
  assert.equal(Math.max(5000, 10000 - 1980), 8020);
});
