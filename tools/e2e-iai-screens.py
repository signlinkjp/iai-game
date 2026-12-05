#!/usr/bin/env python3
"""Build check for the room-mode / four-character / stance build.

    python3 tools/e2e-iai-screens.py [outdir] [--ui] [--stance] [--all]

--ui      the home (room match button), the wardrobe (four characters) and the
          room sheet (create → code, join → code entry) at 390x844
--stance  the 見合い of the four bodies from the duel camera and close up,
          including the mirrored pair (no actor may fall apart on either side)

Screenshots land in downloads/iai-stance-preview by default.
"""
import base64
import functools
import http.server
import json
import os
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
FLAGS = {a for a in sys.argv[1:] if a.startswith('--')}
OUT = ARGS[0] if ARGS else '/workspace/downloads/iai-stance-preview'
DO_UI = bool({'--ui', '--all'} & FLAGS) or not FLAGS
DO_STANCE = bool({'--stance', '--all'} & FLAGS) or not FLAGS
DO_ROOM = bool({'--room', '--all'} & FLAGS)
os.makedirs(OUT, exist_ok=True)
W, H = 390, 844
FULL = {'x': 0, 'y': 0, 'width': W, 'height': H}
ARENA = {'x': 0, 'y': 78, 'width': W, 'height': 650}
errors, failures = [], []


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.HTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
CDP = {}


def shot(pg, name, clip=FULL):
    p = os.path.join(OUT, name)
    cdp = CDP.get('s')
    if cdp is None:
        cdp = CDP['s'] = pg.context.new_cdp_session(pg)
    params = {'format': 'png', 'captureBeyondViewport': False}
    if clip:
        params['clip'] = dict(clip, scale=1)
    res = cdp.send('Page.captureScreenshot', params)
    with open(p, 'wb') as f:
        f.write(base64.b64decode(res['data']))
    print('SHOT', name, flush=True)
    return p


def check(name, ok, detail=''):
    print(('ok   ' if ok else 'FAIL ') + name + (' — ' + detail if detail else ''), flush=True)
    if not ok:
        failures.append(name)


def cam(pg, *a):
    pg.evaluate("""(a) => new Promise(r => requestAnimationFrame(() => {
      window.IAI_STAGE.debugCam(...a);
      const c = document.getElementById('stage3d');
      if (c) { c.style.opacity = '0.999'; void c.offsetWidth; c.style.opacity = ''; }
      requestAnimationFrame(r);
    }))""", list(a))
    time.sleep(1.0)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
                                '--disable-dev-shm-usage', '--mute-audio'])
    pg = b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    pg.on('requestfailed', lambda r: errors.append('REQFAIL ' + r.url) if 'supabase' not in r.url else None)
    if DO_ROOM and not (DO_UI or DO_STANCE):
        pass  # the room check opens its own two pages
    else:
        pg.goto(f'http://127.0.0.1:{port}/3d-proto/index.html', wait_until='load', timeout=90000)
        pg.wait_for_function('window.IAI3D_READY === true', timeout=240000)
        pg.evaluate("() => { const b = document.getElementById('opSkip'); if (b) b.click(); }")
        time.sleep(1.0)

    if DO_UI:
        pg.evaluate("() => document.getElementById('titleScreen').scrollTo(0,0)")
        time.sleep(0.4)
        shot(pg, '01-home.png')
        home = pg.evaluate("""() => {
          const btn = document.getElementById('onlineRealBtn');
          const qr = document.getElementById('qrInviteBtn');
          return { text: btn ? btn.innerText.replace(/\\s+/g, ' ').trim() : null,
                   qr: qr ? qr.innerText.replace(/\\s+/g, ' ').trim() : null,
                   quickHidden: getComputedStyle(document.getElementById('onlQuickModes')).display };
        }""")
        print('home', json.dumps(home, ensure_ascii=False), flush=True)
        check('home offers ルーム対戦', 'ルーム対戦' in (home['text'] or ''), str(home['text']))
        check('QR invite stays on the home screen', 'QR' in (home['qr'] or ''), str(home['qr']))

        # wardrobe: four characters
        pg.evaluate("() => document.getElementById('wardrobeBtn').click()")
        time.sleep(0.8)
        ward = pg.evaluate("""() => {
          document.getElementById('wardrobeModal').scrollTo(0,0);
          const sel = document.getElementById('wardrobeCharacter');
          return { options: [...sel.options].map(o => o.value + ':' + o.textContent),
                   note: document.querySelector('#wardrobeModal .note').textContent.trim() };
        }""")
        print('wardrobe', json.dumps(ward, ensure_ascii=False), flush=True)
        check('the picker lists exactly the four bodies',
              [o.split(':')[0] for o in ward['options']] == ['samurai', 'ninja', 'kunoichi', 'ronin'],
              str(ward['options']))
        check('the sheet says four characters', '4種類' in ward['note'], ward['note'][:40])
        shot(pg, '02-wardrobe.png')
        pg.evaluate("() => document.querySelector('#wardrobeModal [data-close]').click()")
        time.sleep(0.5)

        # room sheet
        pg.evaluate("() => document.getElementById('onlineRealBtn').click()")
        time.sleep(1.2)
        room = pg.evaluate("""() => {
          const m = document.getElementById('onlineModal');
          m.querySelector('.sheet-body').scrollTo(0, 0);
          return { title: document.querySelector('#onlineHeading').textContent.trim(),
                   lead: m.querySelector('[data-i18n="onlLead"]').textContent.trim(),
                   modes: [...m.querySelectorAll('#onlModes .onl-mode')].map(b => b.innerText.replace(/\\s+/g, ' ').trim()),
                   quick: getComputedStyle(document.getElementById('onlQuickModes')).display };
        }""")
        print('room', json.dumps(room, ensure_ascii=False), flush=True)
        check('the sheet is the room match', 'ルーム対戦' in room['title'], room['title'])
        check('it offers 作る / 参加', len(room['modes']) == 2 and 'ルームを作る' in room['modes'][0], str(room['modes']))
        check('quick match stays hidden', room['quick'] == 'none', room['quick'])
        shot(pg, '03-room-sheet.png')

        # join: the code field
        pg.evaluate("() => document.getElementById('onlJoinBtn').click()")
        time.sleep(0.6)
        join = pg.evaluate("""() => {
          const el = document.getElementById('onlCodeInput');
          el.value = 'ab c-12';
          el.dispatchEvent(new Event('input', { bubbles: true }));
          return { shown: getComputedStyle(document.getElementById('onlJoinRow')).display,
                   value: el.value };
        }""")
        print('join', json.dumps(join, ensure_ascii=False), flush=True)
        check('the code field shows and keeps only the code alphabet', join['shown'] != 'none' and join['value'] == 'ABC12', str(join))
        shot(pg, '04-room-join.png')
        pg.evaluate("() => { const el = document.getElementById('onlCodeInput'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); }")
        time.sleep(0.3)

        # host: create a room and show the code
        pg.evaluate("() => document.getElementById('onlCreateBtn').click()")
        time.sleep(3.0)
        host = pg.evaluate("""() => {
          const box = document.getElementById('onlRoomBox');
          return { shown: getComputedStyle(box).display, code: document.getElementById('onlRoomCode').textContent.trim(),
                   status: document.getElementById('onlStatus').textContent.trim(),
                   state: (window.__iaiOnline || {}).state, role: (window.__iaiOnline || {}).role };
        }""")
        print('host', json.dumps(host, ensure_ascii=False), flush=True)
        check('creating a room shows its code', host['shown'] != 'none' and len(host['code']) == 6, str(host))
        check('the room is live and waiting', host['state'] in ('room', 'joining'), str(host['state']))
        shot(pg, '05-room-host.png')
        pg.evaluate("() => { const c = document.getElementById('onlCancelBtn'); if (c) c.click(); }")
        time.sleep(0.6)
        pg.evaluate("() => document.querySelector('#onlineModal .x').click()")
        time.sleep(0.4)

    if DO_STANCE:
        pg.evaluate("""() => {
          document.getElementById('titleScreen').classList.remove('active');
          document.getElementById('battleScreen').classList.add('active');
          document.body.classList.add('iai3d');
          document.body.classList.remove('iai3d-title');
          const s = window.IAI_STAGE; s.placeCanvas('battle'); s.resize(true);
        }""")
        time.sleep(0.6)
        def standoff(cast, tag, close=None):
            pg.evaluate("(c) => window.IAI_STAGE.show(c)", cast)
            time.sleep(2.4)
            pg.evaluate("() => { const s = window.IAI_STAGE; s.idle(); s.paused = false; }")
            time.sleep(0.4)
            pg.evaluate("() => { const s = window.IAI_STAGE; s.paused = true; s.pose(0.001); }")
            info = pg.evaluate("""() => window.IAI_STAGE.actors.map(a => {
              const V3 = window.IAI_STAGE.camera.position.constructor;
              const t = (n) => a.rig.bones[n] ? a.rig.bones[n].getWorldPosition(new V3()).toArray().map(v => +v.toFixed(2)) : null;
              return { fighter: a.fighter, left: a.left, hips: t('Hips'), head: t('Head'),
                       rHand: t('RightHand'), grip: a.sword ? a.sword.p.toArray().map(v => +v.toFixed(2)) : null };
            })""")
            print(tag, json.dumps(info, ensure_ascii=False), flush=True)
            cam(pg, 0.0, 1.15, 4.6, 0.0, 1.0, 0.0, 40)
            shot(pg, f'{tag}-wide.png', ARENA)
            if not close:
                return info
            for i, row in enumerate(info):
                x = row['fighter']
                sign = 1 if row['left'] else -1
                bx = -0.95 if row['left'] else 0.95
                cam(pg, bx + sign * 1.9, 1.05, 1.9, bx, 0.90, 0.0, 30)
                shot(pg, f'{tag}-{i}-{x}.png', ARENA)
            return info

        PAIR = os.environ.get('PAIR', 'a')
        if PAIR == 'a':
            standoff([{'fighter': 'samurai', 'armor': 'blue'}, {'fighter': 'kunoichi', 'armor': 'red'}], '10-samurai-vs-kunoichi', close=True)
        else:
            standoff([{'fighter': 'ronin', 'armor': 'gold'}, {'fighter': 'ninja', 'armor': 'black'}], '11-ronin-vs-ninja', close=True)
        # the same bodies mirrored: nothing may break when a body swaps sides
        if PAIR == 'a':
            standoff([{'fighter': 'ninja', 'armor': 'black'}, {'fighter': 'samurai', 'armor': 'blue'}], '12-mirror-ninja-left', close=False)
        else:
            standoff([{'fighter': 'kunoichi', 'armor': 'red'}, {'fighter': 'ronin', 'armor': 'gold'}], '12-mirror-kunoichi-left', close=False)

    if DO_ROOM:
        # two devices: one opens a room, the other joins with the code
        host = b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
        host.on('pageerror', lambda e: errors.append('HOST PAGEERROR ' + str(e)))
        host.add_init_script("""() => {
          // no opening replay: it ends on the title and would close a live room
          localStorage.setItem('setsuna_iaido_v1_trial', JSON.stringify({ skipOp: true }));
        }""")
        host.goto(f'http://127.0.0.1:{port}/3d-proto/index.html', wait_until='load', timeout=90000)
        host.wait_for_function('!!window.__iaiOnline', timeout=60000)
        host.evaluate("() => { const b = document.getElementById('opSkip'); if (b) b.click(); }")
        time.sleep(0.8)
        host.evaluate("() => document.getElementById('onlineRealBtn').click()")
        time.sleep(0.8)
        host.evaluate("() => document.getElementById('onlCreateBtn').click()")
        time.sleep(2.5)
        code = host.evaluate("() => document.getElementById('onlRoomCode').textContent.trim()")
        print('room code', code, flush=True)
        check('the host room has a code', len(code) == 6, code)

        guest = b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
        guest.on('pageerror', lambda e: errors.append('GUEST PAGEERROR ' + str(e)))
        guest.add_init_script("""() => {
          localStorage.setItem('setsuna_iaido_v1_trial', JSON.stringify({ skipOp: true }));
        }""")
        guest.goto(f'http://127.0.0.1:{port}/3d-proto/index.html', wait_until='load', timeout=90000)
        guest.wait_for_function('!!window.__iaiOnline', timeout=60000)
        guest.evaluate("() => { const b = document.getElementById('opSkip'); if (b) b.click(); }")
        time.sleep(0.8)
        guest.evaluate("() => document.getElementById('onlineRealBtn').click()")
        time.sleep(0.8)
        guest.evaluate("() => document.getElementById('onlJoinBtn').click()")
        time.sleep(0.4)
        guest.evaluate("(c) => { const el = document.getElementById('onlCodeInput'); el.value = c; el.dispatchEvent(new Event('input', { bubbles: true })); }", code)
        guest.evaluate("() => document.getElementById('onlCodeGoBtn').click()")
        time.sleep(6.0)
        state = {'host': host.evaluate("() => ({ state: window.__iaiOnline.state, role: window.__iaiOnline.role, seats: window.__iaiOnline.seats.length })"),
                 'guest': guest.evaluate("() => ({ state: window.__iaiOnline.state, role: window.__iaiOnline.role, seats: window.__iaiOnline.seats.length })")}
        print('room state', json.dumps(state, ensure_ascii=False), flush=True)
        shot(host, '06-room-host-started.png')
        shot(guest, '07-room-guest-started.png')
        check('both sides are in the duel room match',
              state['host']['state'] in ('playing', 'room') and state['guest']['state'] in ('playing', 'room'), str(state))

    if errors:
        print('CONSOLE:', errors[:10], flush=True)
        check('no console errors', False, str(errors[:3]))
    else:
        check('no console errors', True)
    print('FAILURES:', failures, flush=True)
    b.close()
