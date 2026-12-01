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
  assert.match(html, /function qrHostCueSent\(/);
  assert.match(html, /function qrGuestRound\(/);
  assert.match(html, /qrUrl\(/);
  assert.match(html, /'\?room=' \+ encodeURIComponent/);
  assert.doesNotMatch(html, /startCpuBtn'\)\?\.click/);
});

test('the QR room code fits the built-in QR (Version 4-L, 78 bytes)', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const url = 'https://signlinkjp.github.io/iai-game/?room=' + 'ABCDEF' + '&guest=1';
  assert.ok(Buffer.byteLength(url, 'utf8') <= 78);
  assert.match(html, /qrNewCode\(6\)/);
});
