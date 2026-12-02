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
