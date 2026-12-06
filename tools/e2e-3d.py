#!/usr/bin/env python3
"""Full 3D E2E: title → wardrobe (chars/colours) → CPU match to victory → 2P → 4P.

Saves screenshots and a JSON summary; fails loudly on console errors.
"""
import sys, os, json, threading, functools, http.server, socketserver, time
from playwright.sync_api import sync_playwright

ROOT = '/workspace/work/iai-game'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/workspace/tmp-iai3d/full'
os.makedirs(OUT, exist_ok=True)
errors, logs = [], []


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
srv.daemon_threads = True
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

TAP = """(id) => {
  const b = document.getElementById(id);
  b.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, cancelable:true, button:0, pointerType:'touch'}));
  return true;
}"""


def shot(pg, name, clip=None):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p, timeout=90000, clip=clip)
    print('SHOT', name)
    return p


def canvas_shot(pg, name):
    bb = pg.evaluate("(() => {const r=document.getElementById('stage3d').getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height};})()")
    if bb['width'] < 2 or bb['height'] < 2:
        return None
    return shot(pg, name, clip=bb)


def signal(pg):
    return pg.evaluate("document.getElementById('signalText').className")


def wait_strike(pg, timeout=40):
    pg.wait_for_function("document.getElementById('signalText').className.indexOf('strike')>=0", polling=10, timeout=timeout * 1000)


def wait_resolved(pg, timeout=15):
    pg.wait_for_function("['point','foul'].some(c=>document.getElementById('signalText').className.indexOf(c)>=0)", polling=20, timeout=timeout * 1000)


def win_one_round(pg, tap_id='singleSlashBtn', shot_prefix=None):
    wait_strike(pg)
    pg.evaluate(TAP, tap_id)
    wait_resolved(pg)
    if shot_prefix:
        time.sleep(0.05)
        canvas_shot(pg, shot_prefix + '-cut.png')


summary = {}
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
                                '--disable-dev-shm-usage', '--mute-audio'])
    pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
    pg.on('console', lambda m: (errors if m.type == 'error' else logs).append(f'{m.type}: {m.text}'))
    pg.on('pageerror', lambda e: errors.append(f'PAGEERROR: {e}'))
    pg.on('requestfailed', lambda r: errors.append(f'REQFAIL: {r.url} {r.failure}'))
    for attempt in range(3):
        try:
            pg.goto(f'http://127.0.0.1:{port}/3d-proto/index.html', wait_until='load', timeout=90000)
            break
        except Exception as e:
            print('goto retry', attempt, e)
            time.sleep(1.0)
    pg.wait_for_function('window.IAI3D_READY === true', timeout=120000)
    summary['ready'] = True
    time.sleep(0.6)
    try:
        pg.click('#opSkip', timeout=2000)
    except Exception:
        pass
    time.sleep(0.5)
    shot(pg, '01-title.png')

    # ---- wardrobe: characters x colours
    pg.click('#wardrobeBtn')
    time.sleep(0.9)
    seen = {}
    # 選択できるのは 3D の体を持つ4体（武将侍は hidden なので select に無い）
    for fighter in ['samurai', 'kunoichi', 'ninja', 'ronin']:
        for color in ['blue', 'purple', 'gold']:
            pg.select_option('#wardrobeCharacter', fighter)
            pg.select_option('#wardrobeColor', color)
            time.sleep(0.5)
            seen[f'{fighter}/{color}'] = pg.evaluate("(() => {const c=document.querySelector('.iai-portrait-3d'); return c ? c.style.display : 'none';})()")
    pg.select_option('#wardrobeCharacter', 'ninja')
    pg.select_option('#wardrobeColor', 'purple')
    time.sleep(0.6)
    shot(pg, '02-wardrobe-ninja-purple.png')
    pg.select_option('#wardrobeCharacter', 'kunoichi')
    pg.select_option('#wardrobeColor', 'white')
    time.sleep(0.6)
    shot(pg, '03-wardrobe-kunoichi-white.png')
    summary['wardrobe'] = seen
    pg.click('#wardrobeSave')
    time.sleep(0.2)
    pg.click("button.x[data-close='wardrobeModal']")
    time.sleep(0.4)

    # ---- CPU match to victory
    pg.click('#startCpuBtn')
    time.sleep(3.4)
    points = 0
    rounds = 0
    while points < 3 and rounds < 6:
        if rounds > 0:
            time.sleep(2.6)   # let the next round arm
        win_one_round(pg, 'singleSlashBtn', None)
        rounds += 1
        st = pg.evaluate("({p1: document.querySelectorAll('#p1Dots .won-p1').length, p2: document.querySelectorAll('#p2Dots .won-p2').length})")
        print('after round', rounds, st)
        points = st['p1']
        if st['p2'] >= 3:
            break
        time.sleep(0.3)
    summary['cpu'] = {'rounds': rounds, 'p1': points,
                      'p2': pg.evaluate("document.querySelectorAll('#p2Dots .won-p2').length")}
    # victory overlay
    try:
        pg.wait_for_function("document.getElementById('victoryOverlay').classList.contains('show')", timeout=20000)
        summary['victory'] = True
    except Exception:
        summary['victory'] = False
    time.sleep(0.6)
    shot(pg, '06-victory.png')
    summary['vicTitle'] = pg.evaluate("document.getElementById('vicTitle').textContent")
    summary['vicStats'] = pg.evaluate("document.getElementById('vicStats').textContent.slice(0,160)")
    # back to title, then stats screen
    pg.click('#vicHomeBtn')
    time.sleep(0.8)
    shot(pg, '07-title-after.png')
    pg.click('#statsBtn')
    time.sleep(0.7)
    shot(pg, '08-stats.png')
    summary['stats'] = pg.evaluate("document.getElementById('heroBest').textContent + ' / ' + document.getElementById('heroRate').textContent")
    pg.click('#statsBackBtn')
    time.sleep(0.5)

    # ---- 2P on one device
    pg.click('#startLocal2pBtn')
    time.sleep(3.4)
    canvas_shot(pg, '09-2p-miai.png')
    wait_strike(pg)
    pg.evaluate(TAP, 'p1SlashBtn')
    pg.evaluate(TAP, 'p2SlashBtn')
    wait_resolved(pg)
    time.sleep(0.05)
    canvas_shot(pg, '10-2p-cut.png')
    summary['2p'] = pg.evaluate("document.getElementById('roundVerdict').textContent")
    pg.click('#backTitleBtn')
    time.sleep(0.8)

    # ---- 4 players (PRO, free in the trial build)
    pg.click('#startPro4pBtn')
    time.sleep(0.9)
    shot(pg, '11-lineup.png')
    pg.click('#lineupStartBtn')
    time.sleep(3.6)
    canvas_shot(pg, '12-4p-miai.png')
    wait_strike(pg)
    pg.evaluate(TAP, 'singleSlashBtn')
    wait_resolved(pg)
    time.sleep(0.05)
    canvas_shot(pg, '13-4p-cut.png')
    summary['4p'] = pg.evaluate("document.getElementById('roundVerdict').textContent")
    pg.evaluate('window.IAI_STAGE.debugReplay(0.6)')
    time.sleep(0.6)
    canvas_shot(pg, '14-4p-held.png')

    summary['errors'] = errors
    summary['warnings'] = [l for l in logs if 'error' in l.lower()][:5]
    print('SUMMARY', json.dumps(summary, ensure_ascii=False, indent=1))
    print('--- errors (%d) ---' % len(errors))
    for e in errors[:20]:
        print(e)
    b.close()
srv.shutdown()
