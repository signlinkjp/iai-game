#!/usr/bin/env python3
"""Build check for the Mixamo sword motions + the fourth body (将軍).

    python3 tools/e2e-3d-mixamo.py [outdir]

Photographs the stand-off of every 3D body (including the shogun with the gold
crest), the winner's cut, the loser's fall (Mixamo death), the sheathe after a
won point, and the wardrobe preview. Runs the real 3d-proto build over a local
server at 390x844 — the phone the app ships on.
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
OUT = sys.argv[1] if len(sys.argv) > 1 else '/workspace/downloads/iai-3d-mixamo-preview'
ONLY = set()
for arg in sys.argv[2:]:
    if arg.startswith('--only='):
        ONLY = set(arg.split('=', 1)[1].split(','))
def want(section):
    return not ONLY or section in ONLY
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


CDP = {}


def shot(pg, name, clip=FULL):
    """Capture through CDP: the software renderer can take a minute per frame,
    and playwright's own screenshot waits on a "stable" frame that never comes."""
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
    # render inside a rAF and nudge the layer so the compositor picks the new frame up
    pg.evaluate("""(a) => new Promise(r => requestAnimationFrame(() => {
      window.IAI_STAGE.debugCam(...a);
      const c = document.getElementById('stage3d');
      if (c) { c.style.opacity = '0.999'; void c.offsetWidth; c.style.opacity = ''; }
      requestAnimationFrame(r);
    }))""", list(cam))
    time.sleep(1.2)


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
    pg.wait_for_function('window.IAI3D_READY === true', timeout=240000)
    time.sleep(0.3)

    # ---- the clips really arrived
    clips = pg.evaluate("() => { const s = window.IAI_STAGE; return s && s.clips ? Object.keys(s.clips) : null; }")
    check('Mixamo clips are loaded by the stage', bool(clips), str(clips))
    if clips:
        for c in ['idle', 'crouch', 'slashGreat', 'deathBack', 'deathSword', 'sheath']:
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
        pg.evaluate("(c) => window.IAI_STAGE.show(c)", cast)
        time.sleep(wait)
        pg.evaluate("() => { const s = window.IAI_STAGE; s.idle(); s.paused = false; }")
        time.sleep(0.35)
        pg.evaluate("() => { const s = window.IAI_STAGE; s.paused = true; s.pose(0.001); }")
        frame(pg, 0.05, 1.28, 5.9, 0, 1.13, 0, 42)
        shot(pg, f'{tag}-wide.png', ARENA)
        if close:
            frame(pg, *close)
            shot(pg, f'{tag}-close.png', ARENA)

    # ---- 1. 見合い of all four bodies
    if want('miai'):
        idle([{'fighter': 'samurai', 'armor': 'blue'}, {'fighter': 'shogun', 'armor': 'black'}],
             '01-miai-samurai-shogun')
        idle([{'fighter': 'shogun', 'armor': 'black'}, {'fighter': 'kunoichi', 'armor': 'red'}],
             '02-miai-shogun', (0.0, 1.22, 4.6, -0.95, 0.98, 0, 30))
        idle([{'fighter': 'samurai', 'armor': 'blue'}, {'fighter': 'kunoichi', 'armor': 'red'}],
             '03-miai-samurai', (0.0, 1.22, 4.6, -0.95, 0.98, 0, 30))
        idle([{'fighter': 'ninja', 'armor': 'black'}, {'fighter': 'shogun', 'armor': 'gold'}],
             '04-miai-ninja-shogun', (0.0, 1.22, 4.6, 0.95, 0.98, 0, 30))

    # the shogun really is a different body: crest + longer tachi + gold fittings
    info = pg.evaluate("""() => {
      const s = window.IAI_STAGE;
      const a = s.actors.find(x => x.fighter === 'shogun') || s.actors[0];
      const names = [];
      a.root.traverse(o => { if (o.name && o.name.indexOf('shogun') === 0) names.push(o.name); });
      return {
        fighter: a.fighter, variant: a.root.getObjectByName('shogun-Head') ? 'kitted' : 'plain',
        parts: names, stanceClip: a.stanceClip, deathClip: a.deathClip,
        katana: a.katana && a.katana.children.length,
      };
    }""")
    print('shogun', json.dumps(info, ensure_ascii=False), flush=True)
    check('the shogun body is on stage with its kit', info['variant'] == 'kitted', str(info['parts']))
    check('the shogun uses the sword clips', info['stanceClip'] == 'idle')

    # ---- 2. 一閃: the winner's draw-cut, mid-cut and at the zanshin
    if want('cut'):
        pg.evaluate("() => { const s = window.IAI_STAGE; s.paused = false; s.round({winner:0,times:[96,430],foulBy:-1,final:false}); }")
        time.sleep(0.2)
        for t, tag in [(0.28, '05-cut-draw'), (0.36, '06-cut-strike'), (0.75, '07-cut-zanshin')]:
            pg.evaluate("(t) => { const s = window.IAI_STAGE; s.round({ winner: 0, times: [96, 430], foulBy: -1, final: false }); s.paused = true; s.debugAt(t); }", t)
            pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
            frame(pg, 0.16, 1.22, 4.6, 0.35, 1.05, 0, 34)
            shot(pg, f'{tag}.png', ARENA)

    # ---- 3. 敗北ダウン: the loser's Mixamo death
    if want('fall'):
        pg.evaluate("""() => { const el = document.getElementById('signalText'); if (el) { el.textContent = '一閃！'; el.className = 'signal-text'; } }""")
        for t, tag in [(0.45, '08-fall-start'), (0.95, '09-fall-mid'), (1.75, '10-fall-down')]:
            st = pg.evaluate("""(t) => {
              const s = window.IAI_STAGE;
              s.round({ winner: 0, times: [96, 430], foulBy: -1, final: false });
              s.paused = true; s.debugAt(t);
              const a = s.actors[1];
              return { T: s.T, mode: a.mode, react: a.react, hitAt: a.hitAt,
                       root: a.root.position.toArray().map(v => +v.toFixed(2)) };
            }""", t)
            print('  state', tag, st, flush=True)
            pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
            info2 = pg.evaluate("""() => {
              const s = window.IAI_STAGE; const V3 = s.camera.position.constructor;
              const a = s.actors[1];
              const hp = a.rig.bones.Hips.getWorldPosition(new V3());
              let skinned = 0, roots = 0;
              s.scene.traverse(o => { if (o.isSkinnedMesh) skinned++; });
              for (const x of s.actors) roots++;
              const sp = hp.clone().project(s.camera);
              return { hips: hp.toArray().map(v => +v.toFixed(2)), screen: [ +sp.x.toFixed(2), +sp.y.toFixed(2) ], skinned, actors: roots };
            }""")
            print('  scene', tag, info2, flush=True)
            rx, ry, rz = info2['hips']
            frame(pg, rx - 0.4, 1.30, rz + 4.2, rx, 0.55, rz, 36)
            pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
            shot(pg, f'{tag}.png', ARENA)

    # ---- 4. 納刀: after a won point the winner sheathes the tachi
    if want('sheath'):
        pg.evaluate("() => { const s = window.IAI_STAGE; s.paused = false; s.round({winner:0,times:[90,520],foulBy:-1,final:true}); }")
        time.sleep(0.2)
        for t, tag in [(0.72, '11-sheath-a'), (0.92, '12-sheath-b'), (1.15, '13-sheath-c')]:
            st2 = pg.evaluate("""(t) => {
              const s = window.IAI_STAGE;
              s.round({ winner: 0, times: [90, 520], foulBy: -1, final: true });
              s.paused = true; s.debugAt(t);
              const a = s.actors[0];
              return { t, mode: a.mode, sheath: a.sheathStart, root: a.root.position.toArray().map(v => +v.toFixed(2)),
                       kat: a.katana.position.toArray().map(v => +v.toFixed(2)), vis: a.katana.visible };
            }""", t)
            print('  sheath', tag, st2, flush=True)
            pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
            wx, wy, wz = st2['root']
            frame(pg, wx + 0.5, 1.35, wz + 3.9, wx, 1.05, wz, 34)
            shot(pg, f'{tag}.png', ARENA)

    # ---- 5. wardrobe preview of the shogun (the 3D portrait)
    if want('wardrobe'):
        pg.evaluate("""() => {
          const s = window.IAI_STAGE;
          s.paused = false; s.hide();
          document.getElementById('battleScreen').classList.remove('active');
          document.getElementById('titleScreen').classList.add('active');
          const b = document.getElementById('wardrobeBtn');
          if (b) b.click();
          const sel = document.getElementById('wardrobeCharacter');
          sel.value = 'shogun';
          sel.dispatchEvent(new Event('change'));
        }""")
        time.sleep(3.0)
        shot(pg, '14-wardrobe-shogun.png')
        for color in ['red', 'gold', 'white']:
            pg.evaluate("""(c) => {
              const sel = document.getElementById('wardrobeColor');
              sel.value = c; sel.dispatchEvent(new Event('change'));
            }""", color)
            time.sleep(2.5)
            shot(pg, f'15-wardrobe-shogun-{color}.png')
        print('wardrobe name:', pg.evaluate("() => document.getElementById('wardrobeName').textContent"), flush=True)
