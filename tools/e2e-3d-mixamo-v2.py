#!/usr/bin/env python3
"""3d-proto review shots for the 2026-12-06 Mixamo set (見合い/斬る/被弾/倒れる/納刀).

    python3 tools/e2e-3d-mixamo-v2.py [outdir] [--only=miai,cut,fall,sheath] [--cast=samurai,kunoichi]

Same rig as e2e-3d-mixamo.py (real 3d-proto build over a local server at 390x844),
but it seeks deterministic frames instead of playing in real time, so the fall and
the sheathe can be photographed at the exact instant the brief asks about.
"""
import functools
import http.server
import json
import os
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/workspace/downloads/iai-3d-mixamo-v2'
ONLY = set()
CAST = ('samurai', 'kunoichi')
SIZE = (390, 844)
FRAMES = set()
for arg in sys.argv[2:]:
    if arg.startswith('--only='):
        ONLY = set(arg.split('=', 1)[1].split(','))
    elif arg.startswith('--frames='):
        FRAMES = set(arg.split('=', 1)[1].split(','))
    elif arg.startswith('--cast='):
        CAST = tuple(arg.split('=', 1)[1].split(','))
    elif arg.startswith('--size='):
        w, h = arg.split('=', 1)[1].split('x')
        SIZE = (int(w), int(h))
def want(section):
    return not ONLY or section in ONLY
os.makedirs(OUT, exist_ok=True)
errors, failures = [], []
FULL = {'x': 0, 'y': 0, 'width': SIZE[0], 'height': SIZE[1]}
ARENA = {'x': int(SIZE[0] * 0.036), 'y': int(SIZE[1] * 0.092),
         'width': int(SIZE[0] * 0.928), 'height': int(SIZE[1] * 0.770)}


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.HTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

CDP = {}


def shot(pg, name, clip=FULL):
    import base64
    p = os.path.join(OUT, name)
    cdp = CDP.get('s')
    if cdp is None:
        cdp = CDP['s'] = pg.context.new_cdp_session(pg)
    params = {'format': 'png', 'captureBeyondViewport': False}
    if clip:
        params['clip'] = {'x': clip['x'], 'y': clip['y'], 'width': clip['width'],
                          'height': clip['height'], 'scale': 1}
    res = cdp.send('Page.captureScreenshot', params)
    with open(p, 'wb') as f:
        f.write(base64.b64decode(res['data']))
    print('SHOT', name, flush=True)
    return p


def frame(pg, *cam):
    pg.evaluate("""(a) => new Promise(r => requestAnimationFrame(() => {
      window.IAI_STAGE.debugCam(...a);
      const c = document.getElementById('stage3d');
      if (c) { c.style.opacity = '0.999'; void c.offsetWidth; c.style.opacity = ''; }
      requestAnimationFrame(r);
    }))""", list(cam))
    time.sleep(1.2)


def seek(pg, t):
    pg.evaluate("(t) => { const s = window.IAI_STAGE; s.paused = true; s.debugAt(t); }", t)
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
    time.sleep(0.2)


def check(name, ok, detail=''):
    print(('ok   ' if ok else 'FAIL ') + name + (' — ' + detail if detail else ''), flush=True)
    if not ok:
        failures.append(name)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
                                '--disable-dev-shm-usage', '--mute-audio'])
    pg = b.new_page(viewport={'width': SIZE[0], 'height': SIZE[1]}, device_scale_factor=1)
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('requestfailed', lambda r: errors.append(f'REQFAIL {r.url}'))
    pg.add_init_script('''() => {
      const st = window.setTimeout;
      window.setTimeout = (fn, ms, ...a) => st(fn, (ms || 0) >= 400 ? (ms || 0) * 20 : ms, ...a);
    }''')
    pg.goto(f'http://127.0.0.1:{port}/3d-proto/index.html?stage=moon', wait_until='load', timeout=90000)
    pg.wait_for_function('window.IAI3D_READY === true', timeout=240000)
    time.sleep(0.3)

    clips = pg.evaluate("() => { const s = window.IAI_STAGE; return s && s.clips ? Object.keys(s.clips) : null; }")
    check('Mixamo clips are loaded by the stage', bool(clips), str(clips))
    if clips:
        for c in ['idleGreat2', 'crouchShield', 'crouchGreat2', 'slashGreat3',
                  'impact', 'deathShield2', 'sheath', 'victory']:
            check(f'clip {c}', c in clips)

    pg.evaluate("() => { const b = document.getElementById('opSkip'); if (b) b.click(); }")
    time.sleep(0.8)
    pg.evaluate("""() => {
      document.getElementById('titleScreen').classList.remove('active');
      document.getElementById('battleScreen').classList.add('active');
      const s = window.IAI_STAGE;
      s.placeCanvas('battle');
      s.resize(true);
    }""")
    time.sleep(0.4)

    def idle(cast, tag, close=None, wait=1.8):
        pg.evaluate("(c) => window.IAI_STAGE.show(c)", [{'fighter': f, 'armor': a} for f, a in cast])
        time.sleep(wait)
        pg.evaluate("() => { const s = window.IAI_STAGE; s.idle(); s.paused = false; }")
        time.sleep(0.35)
        pg.evaluate("() => { const s = window.IAI_STAGE; s.paused = true; s.pose(0.001); }")
        frame(pg, 0.05, 1.28, 5.9, 0, 1.13, 0, 42)
        shot(pg, f'{tag}-wide.png', ARENA)
        if close:
            frame(pg, *close)
            shot(pg, f'{tag}-close.png', ARENA)

    # ---- 見合い of the four bodies with their new stance clips
    if want('miai'):
        idle([('samurai', 'blue'), ('kunoichi', 'red')], '01-miai-samurai-kunoichi',
             (0.0, 1.22, 4.6, -0.95, 0.98, 0, 30))
        idle([('ninja', 'black'), ('ronin', 'green')], '02-miai-ninja-ronin',
             (0.0, 1.22, 4.6, 0.95, 0.98, 0, 30))
        idle([('ronin', 'white'), ('samurai', 'red')], '03-miai-ronin-samurai',
             (0.0, 1.22, 4.6, -0.95, 0.98, 0, 30))

    # ---- 斬る: each fighter's slash clip at its strike and zanshin frames
    if want('cut'):
        for winner_fighter, tag in [('samurai', 'samurai-slashGreat3'), ('ronin', 'ronin-slashGreat3')]:
            if FRAMES:  # --frames=samurai-slashGreat3 to shoot one fighter only
                if tag not in FRAMES:
                    continue
            pg.evaluate("(c) => window.IAI_STAGE.show(c)",
                        [{'fighter': winner_fighter, 'armor': 'blue'}, {'fighter': 'kunoichi', 'armor': 'red'}])
            time.sleep(1.4)
            for t, sub in [(0.30, 'draw'), (0.38, 'strike'), (0.62, 'through'), (0.86, 'zanshin')]:
                pg.evaluate("() => { const s = window.IAI_STAGE; s.round({ winner: 0, times: [96, 430], foulBy: -1, final: false }); }")
                seek(pg, t)
                frame(pg, 0.16, 1.22, 4.6, 0.35, 1.05, 0, 34)
                shot(pg, f'04-cut-{tag}-{sub}.png', ARENA)

    # ---- 被弾と倒れる: the target's recoil, then the fall, then the floor
    if want('fall'):
        pg.evaluate("(c) => window.IAI_STAGE.show(c)",
                    [{'fighter': CAST[0], 'armor': 'blue'}, {'fighter': CAST[1], 'armor': 'red'}])
        time.sleep(1.4)
        pg.evaluate("""() => {
          const el = document.getElementById('signalText');
          if (el) { el.textContent = '一閃！'; el.className = 'signal-text'; }
        }""")
        for t, tag in [(0.30, 'a-stand'), (0.38, 'b-hit'), (0.46, 'c-recoil'), (0.60, 'd-stagger'),
                       (0.95, 'e-knees'), (1.55, 'f-down'), (2.30, 'g-floor')]:
            if FRAMES and tag.split('-')[0] not in FRAMES:
                continue
            pg.evaluate("() => { const s = window.IAI_STAGE; s.round({ winner: 0, times: [96, 430], foulBy: -1, final: false }); }")
            seek(pg, t)
            st = pg.evaluate("""() => {
              const s = window.IAI_STAGE; const V3 = s.camera.position.constructor;
              const a = s.actors[1];
              const w = (b) => { const o = a.rig.bones[b]; return o ? o.getWorldPosition(new V3()).toArray().map(v => +v.toFixed(3)) : null; };
              return { T: +s.T.toFixed(2), mode: a.mode,
                       hips: w('Hips'), head: w('Head'), lfoot: w('LeftFoot'), rfoot: w('RightFoot') };
            }""")
            print('  state', tag, json.dumps(st), flush=True)
            rx, ry, rz = st['hips']
            frame(pg, rx - 0.55, 1.30, rz + 4.3, rx, 0.55, rz, 34)
            shot(pg, f'05-fall-{CAST[0]}-{CAST[1]}-{tag}.png', ARENA)
        lo = pg.evaluate("""() => {
          const s = window.IAI_STAGE; const V3 = s.camera.position.constructor;
          const a = s.actors[1]; const out = {};
          a.rig.root.traverse(o => { if (o.isBone) out[o.name] = +o.getWorldPosition(new V3()).y.toFixed(3); });
          return out;
        }""")
        lowest = sorted(lo.items(), key=lambda kv: kv[1])[:4] if lo else []
        print('  lowest bones at the floor frame', lowest, flush=True)
        check('the fallen body stays out of the floor', bool(lowest) and lowest[0][1] > -0.06,
              str(lowest))

    # ---- 勝利・納刀: the winner sheathes the tachi, then holds the victory pose
    if want('sheath'):
        pg.evaluate("(c) => window.IAI_STAGE.show(c)",
                    [{'fighter': CAST[0], 'armor': 'blue'}, {'fighter': CAST[1], 'armor': 'red'}])
        time.sleep(1.4)
        for t, tag in [(0.55, 'a-zanshin'), (0.70, 'b-start'), (1.05, 'c-slide'), (1.45, 'd-guide'),
                       (1.95, 'e-home'), (2.35, 'f-victory')]:
            if FRAMES and tag.split('-')[0] not in FRAMES:
                continue
            pg.evaluate("() => { const s = window.IAI_STAGE; s.round({ winner: 0, times: [90, 520], foulBy: -1, final: true }); }")
            seek(pg, t)
            st2 = pg.evaluate("""() => {
              const s = window.IAI_STAGE; const a = s.actors[0]; const V3 = s.camera.position.constructor;
              const hand = a.rig.bones.RightHand.getWorldPosition(new V3());
              const saya = a.saya.getWorldPosition(new V3());
              return { T: +s.T.toFixed(2), kat: a.katana.visible,
                       hand: hand.toArray().map(v => +v.toFixed(3)),
                       saya: saya.toArray().map(v => +v.toFixed(3)),
                       root: a.root.position.toArray().map(v => +v.toFixed(3)) };
            }""")
            print('  sheath', tag, json.dumps(st2), flush=True)
            wx, wy, wz = st2['root']
            # 勝者は相手（+x）を向く。正面＝相手側から寄って、腰の鞘と手元を写す。
            frame(pg, wx + 1.9, 1.26, wz + 2.9, wx, 0.98, wz, 36)
            shot(pg, f'06-sheath-{tag}.png', ARENA)

    if errors:
        print('CONSOLE ERRORS:', errors[:8], flush=True)
    print('failures:', failures, flush=True)
    b.close()
