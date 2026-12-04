#!/usr/bin/env python3
"""Build-14 check: the 3D opening, the home without the AI practice lobby, the
見合い stance of the three models, and the loser's collapse — at 390x844.

    python3 tools/e2e-3d-b14.py [outdir]

The software renderer used in CI takes ~10 s per screenshot, so the page's long
timers are stretched 20x for this run: the 3-second opening stays on screen long
enough to be photographed. Nothing else about the page changes.
"""
import sys, os, json, threading, functools, http.server, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/workspace/downloads/iai-3d-b14-preview'
os.makedirs(OUT, exist_ok=True)
errors, failures = [], []
FULL = {'x': 0, 'y': 0, 'width': 390, 'height': 844}
ARENA = {'x': 14, 'y': 78, 'width': 362, 'height': 650}


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.HTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()


def shot(pg, name, clip=FULL):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p, timeout=120000, clip=clip)
    print('SHOT', name, flush=True)
    return p


def frame(pg, *cam):
    pg.evaluate("(a) => { window.IAI_STAGE.debugCam(...a); }", list(cam))
    time.sleep(0.1)


def check(name, ok, detail=''):
    print(('ok   ' if ok else 'FAIL ') + name + (' — ' + detail if detail else ''), flush=True)
    if not ok:
        failures.append(name)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
                                '--disable-dev-shm-usage', '--mute-audio'])
    pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('requestfailed', lambda r: errors.append(f'REQFAIL {r.url}'))
    pg.add_init_script('''() => {
      const st = window.setTimeout;
      window.setTimeout = (fn, ms, ...a) => st(fn, (ms || 0) >= 400 ? (ms || 0) * 20 : ms, ...a);
    }''')
    pg.goto(f'http://127.0.0.1:{port}/3d-proto/index.html', wait_until='load', timeout=90000)
    pg.wait_for_function('window.IAI3D_READY === true', timeout=180000)
    time.sleep(0.2)

    # ---- 1. the 3D opening, with no 2D shrine / 2D figures / title underneath
    st = pg.evaluate("""() => {
      const bg = document.querySelector('#opening .op-bg-img');
      const fig = document.querySelector('#opening .op-samurai');
      return {
        opening: document.getElementById('opening').className,
        display: getComputedStyle(document.getElementById('opening')).display,
        openingBg: getComputedStyle(document.getElementById('opening')).backgroundImage,
        bgImg: getComputedStyle(bg).backgroundImage,
        fig: getComputedStyle(fig).display,
        titleOp: getComputedStyle(document.getElementById('titleScreen')).opacity,
        titleVis: getComputedStyle(document.getElementById('titleScreen')).visibility,
        layerZ: getComputedStyle(document.getElementById('stage3dLayer')).zIndex,
        canvas: (() => { const r = document.getElementById('stage3d').getBoundingClientRect(); return [r.width, r.height]; })(),
      };
    }""")
    print('opening state', json.dumps(st, ensure_ascii=False), flush=True)
    check('opening is playing on the 3D stage', st['display'] == 'block' and 'done' not in st['opening'], st['opening'])
    check('no 2D shrine background', 'bg-shrine' not in st['bgImg'] and st['openingBg'] == 'none')
    check('no 2D samurai flash', st['fig'] == 'none')
    check('title screen waits behind the opening', st['titleOp'] == '0')
    check('stage fills 390x844', st['canvas'] == [390, 844], str(st['canvas']))
    shot(pg, '01-opening-3d.png')

    # ---- 2. home: no practice lobby
    pg.evaluate("() => document.getElementById('opSkip').click()")
    time.sleep(0.8)
    home = pg.evaluate("""() => ({
      online: !!document.getElementById('onlineBtn'),
      lobby: !!document.getElementById('lobbyScreen'),
      real: !!document.getElementById('onlineRealBtn'),
      qr: !!document.getElementById('qrInviteBtn'),
      title: getComputedStyle(document.getElementById('titleScreen')).visibility,
    })""")
    check('practice lobby button is gone', home['online'] is False)
    check('practice lobby screen is gone', home['lobby'] is False)
    check('online duel and QR invite remain', home['real'] and home['qr'])
    check('title screen is back after the opening', home['title'] == 'visible', home['title'])
    shot(pg, '02-home.png')

    # ---- 3-6. 見合い: feet apart, low guard, per-character hands
    # No match is started here: the battle screen is shown with the stage directly,
    # so the app's own round timers cannot swap the cast while a slow capture runs.
    pg.evaluate("""() => {
      document.getElementById('titleScreen').classList.remove('active');
      document.getElementById('battleScreen').classList.add('active');
      const s = window.IAI_STAGE;
      s.placeCanvas('battle');
      s.resize(true);
    }""")
    time.sleep(0.4)

    def idle(cast, tag, close=None):
        pg.evaluate("(c) => window.IAI_STAGE.show(c)", cast)
        time.sleep(1.6)
        pg.evaluate("() => { const s = window.IAI_STAGE; s.idle(); s.pose(0.001); s.paused = true; }")
        # the app may have armed a round already; show the stand-off, not a verdict
        pg.evaluate("() => { const el = document.getElementById('signalText'); el.textContent = '見合い…'; el.className = 'signal-text'; }")
        frame(pg, 0.05, 1.28, 5.9, 0, 1.13, 0, 42)
        shot(pg, f'{tag}-wide.png', ARENA)
        if close:
            frame(pg, *close)
            shot(pg, f'{tag}-close.png', ARENA)

    idle([{'fighter': 'samurai', 'armor': 'blue'}, {'fighter': 'kunoichi', 'armor': 'red'}],
         '03-miai-samurai-kunoichi')
    idle([{'fighter': 'samurai', 'armor': 'blue'}, {'fighter': 'kunoichi', 'armor': 'red'}],
         '04-miai-samurai', (0.0, 1.2, 4.8, -0.95, 0.95, 0, 30))
    idle([{'fighter': 'kunoichi', 'armor': 'red'}, {'fighter': 'samurai', 'armor': 'blue'}],
         '05-miai-kunoichi', (0.0, 1.2, 4.8, -0.95, 0.95, 0, 30))
    idle([{'fighter': 'ninja', 'armor': 'black'}, {'fighter': 'samurai', 'armor': 'red'}],
         '06-miai-ninja', (0.0, 1.2, 4.8, -0.95, 0.95, 0, 30))

    # stance geometry: both feet well apart, one in front, and hips dropped
    geo = pg.evaluate("""() => {
      const s = window.IAI_STAGE; const a = s.actors[0];
      const B = a.rig.bones; const V3 = a.root.position.constructor;
      const hip = B.Hips.getWorldPosition(new V3());
      return {
        feet: [a.feetHome.L.toArray(), a.feetHome.R.toArray()],
        stance: a.stance, fighter: a.fighter,
        hipY: +hip.y.toFixed(3),
        footY: +a.footY.toFixed(3),
      };
    }""")
    print('stance', json.dumps(geo), flush=True)

    # ---- 4. defeat: the body falls, the feet no longer stay planted
    pg.evaluate("() => { const s = window.IAI_STAGE; s.paused = false; s.round({winner:0,times:[90,600],foulBy:-1,final:false}); }")
    time.sleep(0.2)
    for t, tag in [(0.95, '07-fall'), (1.3, '08-fall-deep')]:
        pg.evaluate("(t) => { const s = window.IAI_STAGE; s.paused = true; s.debugAt(t); }", t)
        frame(pg, 0.0, 1.0, 4.2, 0.95, 0.45, 0, 28)
        shot(pg, f'{tag}.png', ARENA)

    print('console errors:', len(errors), flush=True)
    for e in errors[:10]:
        print('  ', e, flush=True)
    print('failures:', failures, flush=True)
    b.close()
srv.shutdown()
sys.exit(1 if (failures or errors) else 0)
