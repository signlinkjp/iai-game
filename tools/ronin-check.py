#!/usr/bin/env python3
"""Fast check of the 浪人 path in the real app.

Opens the 3D build, walks the whole roster through the wardrobe, equips the
ronin, plays one CPU round, and reports console errors plus a few facts.
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
errors, logs = [], []


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
srv.daemon_threads = True
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

TAP = """(id) => { const b = document.getElementById(id);
  b.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, cancelable:true, button:0, pointerType:'touch'})); return true; }"""

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'])
    pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
    pg.on('console', lambda m: (errors if m.type == 'error' else logs).append(f'{m.type}: {m.text}'))
    pg.on('pageerror', lambda e: errors.append(f'PAGEERROR: {e}'))
    pg.goto(f'http://127.0.0.1:{port}/3d-proto/index.html', wait_until='load', timeout=90000)
    pg.wait_for_function('window.IAI3D_READY === true', timeout=120000)
    time.sleep(0.8)
    try:
        pg.click('#opSkip', timeout=3000)
    except Exception:
        pass
    time.sleep(0.5)
    pg.click('#wardrobeBtn')
    time.sleep(0.8)
    ids = pg.evaluate("() => Array.from(document.getElementById('wardrobeCharacter').options).map(o => [o.value, o.textContent])")
    print('roster:', json.dumps(ids, ensure_ascii=False), flush=True)
    seen = {}
    for fid, _ in ids:
        pg.select_option('#wardrobeCharacter', fid)
        time.sleep(0.7)
        seen[fid] = pg.evaluate("(() => { const c = document.querySelector('.iai-portrait-3d'); return c ? getComputedStyle(c).display : 'none'; })()")
    print('portraits:', json.dumps(seen), flush=True)
    pg.select_option('#wardrobeCharacter', 'ronin')
    pg.select_option('#wardrobeColor', 'blue')
    time.sleep(0.8)
    name = pg.evaluate("() => document.getElementById('wardrobeName').textContent")
    print('name:', name, flush=True)
    pg.click('#wardrobeSave')
    time.sleep(0.3)
    pg.click("button.x[data-close='wardrobeModal']")
    time.sleep(0.4)

    pg.click('#startCpuBtn')
    time.sleep(3.2)
    pg.wait_for_function("document.getElementById('signalText').className.indexOf('strike')>=0", timeout=40000)
    pg.evaluate(TAP, 'singleSlashBtn')
    time.sleep(1.2)
    st = pg.evaluate("""() => ({
      p1: document.querySelectorAll('#p1Dots .won-p1').length,
      p2: document.querySelectorAll('#p2Dots .won-p2').length,
      profile: JSON.parse(localStorage.getItem('setsuna_settings_v1') || '{}').fighter || null,
      stageActive: !!window.IAI_STAGE && window.IAI_STAGE.active,
    })""")
    print('round:', json.dumps(st, ensure_ascii=False), flush=True)
    b.close()
srv.shutdown()
print('errors:', len(errors))
for e in errors[:10]:
    print(' ', e)
