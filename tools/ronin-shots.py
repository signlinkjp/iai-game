#!/usr/bin/env python3
"""Screenshot the 浪人 (ronin) in the real app: wardrobe portraits and a duel.

  python3 tools/ronin-shots.py [outdir]

Drives the page through the same UI a player uses (title → wardrobe → CPU
match) with the software WebGL renderer, and saves PNGs for review.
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
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, '..', '..', 'ronin-lab', 'shots')
os.makedirs(OUT, exist_ok=True)


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
srv.daemon_threads = True
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

TAP = """(id) => {
  const b = document.getElementById(id);
  b.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, cancelable:true, button:0, pointerType:'touch'}));
  return true;
}"""

errors, logs = [], []


def shot(pg, name, clip=None):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p, timeout=120000, clip=clip)
    print('SHOT', name, flush=True)
    return p


def canvas_shot(pg, name, sel='#stage3d'):
    bb = pg.evaluate("(s) => {const r=document.querySelector(s).getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height};}", sel)
    if bb['width'] < 2 or bb['height'] < 2:
        return None
    return shot(pg, name, clip=bb)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
                                '--disable-dev-shm-usage', '--mute-audio'])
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
    time.sleep(0.6)

    # ---- wardrobe: the ronin at portrait size, in several colours
    pg.click('#wardrobeBtn')
    time.sleep(1.0)
    for color in ['blue', 'red', 'black', 'gold']:
        pg.select_option('#wardrobeCharacter', 'ronin')
        pg.select_option('#wardrobeColor', color)
        time.sleep(1.6)
        canvas_shot(pg, f'wardrobe-ronin-{color}.png', '.iai-portrait-3d')
    fname = pg.evaluate("(() => document.getElementById('wardrobeName').textContent)()")
    print('wardrobe name:', fname, flush=True)

    pg.select_option('#wardrobeCharacter', 'ronin')
    pg.select_option('#wardrobeColor', 'blue')
    time.sleep(0.8)
    shot(pg, 'wardrobe-modal.png')
    pg.click('#wardrobeSave')
    time.sleep(0.3)
    pg.click("button.x[data-close='wardrobeModal']")
    time.sleep(0.5)

    # ---- CPU duel: the stand-off
    pg.click('#startCpuBtn')
    time.sleep(4.0)
    canvas_shot(pg, 'duel-standoff.png')
    info = pg.evaluate("""(() => ({
      p1: (window.G && G.profile) || null,
      cpu: (window.G && G.cpuProfile) || null,
      phase: window.G && G.phase,
    }))()""")
    print('duel:', json.dumps(info, ensure_ascii=False), flush=True)

    # ---- the drawing beat (斬) with the ronin in frame
    try:
        pg.wait_for_function("document.getElementById('signalText').className.indexOf('strike')>=0", timeout=30000)
        time.sleep(0.08)
        canvas_shot(pg, 'duel-cut.png')
        pg.evaluate(TAP, 'singleSlashBtn')
        time.sleep(1.6)
        canvas_shot(pg, 'duel-after.png')
    except Exception as e:
        print('cut beat skipped:', e, flush=True)

    b.close()
srv.shutdown()
print('--- errors ---')
for l in errors[-25:]:
    print(l)
