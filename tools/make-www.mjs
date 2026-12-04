#!/usr/bin/env node
/**
 * Build www/ — the bundle Capacitor ships in the iOS/Android app.
 *
 * Since the 3D stage became the app's presentation, the native bundle is the
 * same 3D build the browser preview runs (app + moonlit duel ground), so the
 * store build and the tested preview never drift apart. The actual work lives
 * in tools/build-3d-proto.mjs (it writes 3d-proto/index.html and www/).
 *
 *   node tools/make-www.mjs
 */
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
execFileSync(process.execPath, [path.join(root, 'tools', 'build-3d-proto.mjs')], { stdio: 'inherit' });
console.log('Built www/ for IAI!! (3D build)');
