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
