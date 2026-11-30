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
