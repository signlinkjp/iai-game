#!/usr/bin/env python3
"""3d-proto review shots for the CMU 居合 set (構え → 抜刀/斬撃 → 納刀 → 残心).

    python3 tools/e2e-3d-iai-mocap.py [outdir] [--cast=samurai,kunoichi] [--only=miai,cut,sheath]

The winner's camera follows the body, so every beat of the 一閃 stays in frame
(the fixed arena camera used for the 見合い cuts the lunging winner off).
Frames are seeked with IAI_STAGE.debugAt(), so the same instant is photographed
every run.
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
OUT = sys.argv[1] if len(sys.argv) > 1 else '/workspace/downloads/iai-3d-mocap-preview'
ONLY = set()
CAST = ('samurai', 'kunoichi')
SIZE = (420, 860)
for arg in sys.argv[2:]:
    if arg.startswith('--only='):
        ONLY = set(arg.split('=', 1)[1].split(','))
    elif arg.startswith('--cast='):
        CAST = tuple(arg.split('=', 1)[1].split(','))
    elif arg.startswith('--size='):
        w, h = arg.split('=', 1)[1].split('x')
        SIZE = (int(w), int(h))


def want(section):
    return not ONLY or section in ONLY


os.makedirs(OUT, exist_ok=True)
errors, failures = [], []
ARENA = {'x': int(SIZE[0] * 0.03), 'y': int(SIZE[1] * 0.10),
         'width': int(SIZE[0] * 0.94), 'height': int(SIZE[1] * 0.80)}


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.HTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

CDP = {}


def shot(pg, name):
    import base64
    p = os.path.join(OUT, name)
    cdp = CDP.get('s')
    if cdp is None:
        cdp = CDP['s'] = pg.context.new_cdp_session(pg)
    res = cdp.send('Page.captureScreenshot', {
        'format': 'png', 'captureBeyondViewport': False,
        'clip': {'x': ARENA['x'], 'y': ARENA['y'], 'width': ARENA['width'],
                 'height': ARENA['height'], 'scale': 1}})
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
    time.sleep(1.0)


def seek(pg, t):
    pg.evaluate("(t) => { const s = window.IAI_STAGE; s.paused = true; s.debugAt(t); }", t)
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
    time.sleep(0.2)


def check(name, ok, detail=''):
    print(('ok   ' if ok else 'FAIL ') + name + (' — ' + detail if detail else ''), flush=True)
    if not ok:
        failures.append(name)


ENV = dict(os.environ)
LIB = '/workspace/work/_mocap/libroot/usr/lib/x86_64-linux-gnu'
if os.path.isdir(LIB):
    ENV['LD_LIBRARY_PATH'] = LIB + ':' + ENV.get('LD_LIBRARY_PATH', '')

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
                                '--disable-dev-shm-usage', '--mute-audio'], env=ENV)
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
    check('the stage loads the clip bundle', bool(clips), str(len(clips or [])))
    for c in ['iaiNukiuchi', 'sheath', 'impact']:
        check(f'clip {c}', bool(clips) and c in clips)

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

    cast = [{'fighter': f, 'armor': a} for f, a in zip(CAST, ('blue', 'red'))]

    # ---------------------------------------------------------------- 見合い
    if want('miai'):
        pg.evaluate("(c) => window.IAI_STAGE.show(c)", cast)
        time.sleep(1.8)
        pg.evaluate("() => { const s = window.IAI_STAGE; s.idle(); s.paused = false; }")
        time.sleep(0.4)
        pg.evaluate("() => { const s = window.IAI_STAGE; s.paused = true; s.pose(0.001); }")
        frame(pg, 0.05, 1.28, 5.9, 0, 1.13, 0, 42)
        shot(pg, '00-miai-wide.png')
        frame(pg, 0.0, 1.22, 4.4, -0.85, 1.00, 0, 30)
        shot(pg, '01-miai-close.png')

    # ---------------------------------------------------------------- 一閃
    if want('cut'):
        pg.evaluate("(c) => window.IAI_STAGE.show(c)", cast)
        time.sleep(1.4)
        for t, tag in [(0.06, 'a-kamae'), (0.14, 'b-nuki'), (0.24, 'c-raise'),
                       (0.32, 'd-cut'), (0.40, 'e-through'), (0.52, 'f-follow'),
                       (0.66, 'g-zanshin')]:
            pg.evaluate("() => { const s = window.IAI_STAGE; s.round({ winner: 0, times: [96, 430], foulBy: -1, final: false }); }")
            seek(pg, t)
            st = pg.evaluate("""() => {
              const s = window.IAI_STAGE; const a = s.actors[0]; const V3 = s.camera.position.constructor;
              const w = (o) => o ? o.getWorldPosition(new V3()).toArray().map(v => +v.toFixed(3)) : null;
              return { T: +s.T.toFixed(2), root: a.root.position.toArray().map(v => +v.toFixed(3)),
                       head: w(a.rig.bones.Head), rh: w(a.rig.bones.RightHand),
                       blade: w(a.katana), vis: a.katana.visible };
            }""")
            print('  cut', tag, json.dumps(st), flush=True)
            wx, wy, wz = st['root']
            frame(pg, wx + 1.75, 1.24, wz + 2.75, wx + 0.10, 0.98, wz, 38)
            shot(pg, f'02-cut-{tag}.png')
            if st['head']:
                check(f'cut {tag}: the head stays above the floor', st['head'][1] > 0.35, str(st['head']))

    # ------------------------------------------------- 一閃の連続コマ（0.02→0.70 s）
    if want('strip'):
        pg.evaluate("(c) => window.IAI_STAGE.show(c)", cast)
        time.sleep(1.4)
        base = None
        for i in range(18):
            t = round(0.02 + 0.04 * i, 2)
            pg.evaluate("() => { const s = window.IAI_STAGE; s.round({ winner: 0, times: [96, 430], foulBy: -1, final: false }); }")
            seek(pg, t)
            if base is None:
                base = pg.evaluate("() => window.IAI_STAGE.actors[0].base.toArray()")
                frame(pg, base[0] + 1.55, 1.20, base[2] + 2.55, base[0] + 0.18, 0.98, base[2], 40)
            shot(pg, '04-strip-%02d-%04.2fs.png' % (i, t))

    # --------------------------------------------- 一閃のフィルム（0→2.4 s, 30fps）
    if want('film'):
        pg.evaluate("(c) => window.IAI_STAGE.show(c)", cast)
        time.sleep(1.4)
        pg.evaluate("() => { const s = window.IAI_STAGE; s.round({ winner: 0, times: [96, 430], foulBy: -1, final: true }); }")
        base = pg.evaluate("() => window.IAI_STAGE.actors[0].base.toArray()")
        # 斬り込みで体が相手側(+x)へ出るので、最初の立ち位置から引いて両者を入れる
        frame(pg, base[0] + 2.55, 1.30, base[2] + 3.55, base[0] + 0.85, 1.00, base[2], 40)
        os.makedirs(os.path.join(OUT, 'film'), exist_ok=True)
        for i in range(73):
            seek(pg, round(i / 30.0, 3))
            shot(pg, 'film/%03d.png' % i)

    # ---------------------------------------------------------------- 納刀 → 残心
    if want('sheath'):
        pg.evaluate("(c) => window.IAI_STAGE.show(c)", cast)
        time.sleep(1.4)
        for t, tag in [(0.60, 'a-zanshin'), (0.76, 'b-start'), (1.05, 'c-lower'),
                       (1.40, 'd-guide'), (1.85, 'e-home'), (2.30, 'f-victory')]:
            pg.evaluate("() => { const s = window.IAI_STAGE; s.round({ winner: 0, times: [90, 520], foulBy: -1, final: true }); }")
            seek(pg, t)
            st = pg.evaluate("""() => {
              const s = window.IAI_STAGE; const a = s.actors[0]; const V3 = s.camera.position.constructor;
              const w = (o) => o ? o.getWorldPosition(new V3()).toArray().map(v => +v.toFixed(3)) : null;
              const saya = a.saya.getWorldPosition(new V3());
              return { T: +s.T.toFixed(2), root: a.root.position.toArray().map(v => +v.toFixed(3)),
                       hand: w(a.rig.bones.RightHand), saya: saya.toArray().map(v => +v.toFixed(3)),
                       blade: w(a.katana), vis: a.katana.visible };
            }""")
            print('  sheath', tag, json.dumps(st), flush=True)
            wx, wy, wz = st['root']
            frame(pg, wx + 1.9, 1.26, wz + 2.9, wx, 0.98, wz, 36)
            shot(pg, f'03-sheath-{tag}.png')
            if tag.startswith('e-home'):
                # 納刀の終わり: 右手が鞘口そばに寄り、刀身は鞘の軸に載っている
                d = sum((a - b) ** 2 for a, b in zip(st['hand'], st['saya'])) ** 0.5
                check('the right hand comes to the scabbard mouth', d < 0.40, 'distance %.3f m' % d)
            if tag.startswith('f-victory'):
                d = sum((a - b) ** 2 for a, b in zip(st['blade'], st['saya'])) ** 0.5
                check('the tachi stays in the scabbard for the victory pose', d < 0.10, 'distance %.3f m' % d)

    if errors:
        print('CONSOLE ERRORS:', errors[:8], flush=True)
    print('failures:', failures, flush=True)
    raise SystemExit(1 if failures else 0)
