#!/usr/bin/env python3
"""3D regression: the stand-off camera must come back on every round, and the
title / opening must be the live stage (not the still picture).

Plays a CPU match at 390x844 while a sampler watches the stage during every
"見合い…": the camera must sit on the symmetric stand-off shot at the start of
each round, never on the previous round's winner close-up. Also checks that the
opening and the title run on the 3D stage and that the console stays clean.

    python3 tools/e2e-3d-rounds.py [outdir]

IAI3D_E2E_ARGS adds extra Chromium flags (e.g. "--single-process" on a small
CI box whose thread limit is tight).
"""
import sys, os, json, threading, functools, http.server, time, collections
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/workspace/tmp-iai3d/rounds'
os.makedirs(OUT, exist_ok=True)
errors, logs, failures = [], [], []


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
srv.daemon_threads = True
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

TAP = """(id) => {
  const b = document.getElementById(id);
  b.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, cancelable:true, button:0, pointerType:'touch'}));
  return true;
}"""

# Watches the stage every 200 ms while the app says "見合い…" (phase idle).
SAMPLER = """() => {
  window.__samples = [];
  setInterval(() => {
    const s = window.IAI_STAGE;
    if (!s || !s.active || s.phase !== 'idle' || !s.actors.length) return;
    // only while the app itself says 見合い… (the cue push is a deliberate move)
    const sig = document.getElementById('signalText');
    if (!sig || sig.className !== 'signal-text') return;
    const k = s.fitScale(); const n = s.actors.length;
    const base = n > 2 ? [0.2*k, 1.66*(0.55+0.45*k), 7.8*k] : [0.05*k, 1.30*(0.55+0.45*k), 6.55*k];
    const pts = s.actors.map(a => {
      const v = a.root.position.clone(); v.y += 1; v.project(s.camera);
      return [+v.x.toFixed(3), +v.y.toFixed(3)];
    });
    window.__samples.push({
      round: document.getElementById('roundLabel').textContent,
      pos: s.cam.pos.toArray().map(v => +v.toFixed(3)),
      base: base.map(v => +v.toFixed(3)), goal: s.cam.goal.pos.toArray().map(v => +v.toFixed(3)), speed: s.cam.speed,
      pts, mode: s.mode, t: performance.now(), frame: s.frameNo, paused: s.paused, lost: s.contextLost, hidden: document.hidden,
    });
  }, 200);
}"""


def shot(pg, name):
    p = os.path.join(OUT, name)
    # freeze the stage for the capture: a software GL renderer can starve the
    # screenshot while it is drawing 60 fps
    pg.evaluate('window.IAI_STAGE && (window.IAI_STAGE.paused = true)')
    time.sleep(0.15)
    pg.screenshot(path=p, timeout=90000)
    pg.evaluate('window.IAI_STAGE && (window.IAI_STAGE.paused = false, window.IAI_STAGE.lastTs = 0)')
    print('SHOT', name)
    return p


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ((' — ' + detail) if detail else ''))
    if not ok:
        failures.append(name + ' ' + detail)


summary = {'rounds': {}}
with sync_playwright() as p:
    extra = os.environ.get('IAI3D_E2E_ARGS', '').split()
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
                                '--disable-dev-shm-usage', '--mute-audio'] + extra)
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

    # ---- opening: the live 3D stage behind the logo
    time.sleep(0.9)
    op = pg.evaluate("""() => {
      const layer = document.getElementById('stage3dLayer');
      const canvas = document.getElementById('stage3d');
      const r = canvas ? canvas.getBoundingClientRect() : null;
      const bg = getComputedStyle(document.querySelector('.op-bg-img')).backgroundImage;
      return {
        titleClass: document.body.classList.contains('iai3d-title'),
        openingClass: document.body.classList.contains('iai3d-opening'),
        inLayer: !!(layer && canvas && canvas.parentElement === layer),
        mode: window.IAI_STAGE && window.IAI_STAGE.mode,
        size: r ? [Math.round(r.width), Math.round(r.height)] : null,
        stillPicture: bg.includes('bg-shrine'),
        samuraiHidden: getComputedStyle(document.querySelector('.op-samurai')).display === 'none',
      };
    }""")
    summary['opening'] = op
    check('opening runs on the 3D stage', op['titleClass'] and op['inLayer'] and op['mode'] == 'title', json.dumps(op))
    check('opening covers the title screen while it plays', op['openingClass'])
    check('opening no longer uses the 2D shrine picture', not op['stillPicture'])
    check('opening 2D figures are gone', op['samuraiHidden'])
    shot(pg, '01-opening-3d.png')

    # let the opening finish -> title screen on the same stage
    try:
        pg.click('#opSkip', timeout=2000)
    except Exception:
        pass
    time.sleep(1.4)
    title = pg.evaluate("""() => {
      const c = document.getElementById('stage3d');
      const r = c.getBoundingClientRect();
      const runBtn = document.getElementById('startCpuBtn').getBoundingClientRect();
      const hit = document.elementFromPoint(runBtn.x + runBtn.width / 2, runBtn.y + runBtn.height / 2);
      return {active: document.getElementById('titleScreen').classList.contains('active'),
              mode: window.IAI_STAGE && window.IAI_STAGE.mode, w: Math.round(r.width), h: Math.round(r.height),
              tappable: !!(hit && hit.closest('button'))};
    }""")
    summary['title'] = title
    check('title screen shows the 3D stage', title['active'] and title['mode'] == 'title' and title['w'] >= 380)
    check('title buttons stay tappable above the stage', title['tappable'])
    shot(pg, '02-title-3d.png')

    # ---- CPU match: every round must open on the symmetric stand-off
    pg.click('#startCpuBtn')
    pg.evaluate(SAMPLER)
    time.sleep(0.4)
    for i in range(4):
        try:
            pg.wait_for_function("document.getElementById('signalText').className.indexOf('strike')>=0", timeout=30000)
            pg.evaluate(TAP, 'singleSlashBtn')
        except Exception:
            pass
        time.sleep(2.6)

    samples = pg.evaluate('window.__samples || []')
    per = collections.OrderedDict()
    for s in samples:
        per.setdefault(s['round'], []).append(s)
    summary['rounds'] = {k: v[-1] for k, v in per.items()}
    if os.environ.get('IAI3D_DUMP'):
        for k, v in per.items():
            for smp in v[-3:]:
                print('DUMP', k, json.dumps(smp))
    check('at least two rounds were sampled on the stand-off', len(per) >= 2, f'{len(per)} rounds')
    stalled = 0
    for rnd, ss in per.items():
        ok, why = True, []
        # 1) the regression itself: every round's camera GOAL is the stand-off
        #    (the old bug left the winner close-up as the goal, so 見合い opened there)
        off = [smp for smp in ss if max(abs(smp['goal'][i] - smp['base'][i]) for i in range(3)) > 0.02]
        if off:
            ok = False
            why.append(f"camera goal {off[0]['goal']} is not the stand-off {off[0]['base']}")
        # 2) once frames are flowing, the camera is actually there, both fighters
        #    symmetric and inside the frame
        settled = [smp for smp in ss if smp.get('frame', 0) - ss[0].get('frame', 0) >= 8]
        if not settled:
            stalled += 1
            why.append('frames stalled (software GL); goal checked only')
        else:
            last = settled[-1]
            d = max(abs(last['pos'][i] - last['base'][i]) for i in range(3))
            if d > 0.06:
                ok = False
                why.append(f"camera {last['pos']} != stand-off {last['base']} (Δ{d:.3f})")
            if len(last['pts']) >= 2:
                lx, ly = last['pts'][0]
                rx, ry = last['pts'][1]
                if abs(lx + rx) > 0.05:
                    ok = False
                    why.append(f'asymmetric x {lx} / {rx}')
                # 左（P1）は踏み込み構えで腰が 0.13〜0.16m 低く、右（P2/CPU）は
                # 素の立ち姿（2026-12-06 のユーザー指示）なので、画面の高さは
                # 左右でそろわない。ここで見るのは「両者が画面内でカメラが
                # 見合いの基準位置に戻っている」ことなので、構えの差だけ許す。
                if abs(ly - ry) > 0.075:
                    ok = False
                    why.append(f'screen heights differ {ly} / {ry}')
                if max(abs(lx), abs(rx)) > 0.95:
                    ok = False
                    why.append(f'fighter out of frame {lx} / {rx}')
        check(f'{rnd} opens on the stand-off camera', ok, '; '.join(why))
    shot(pg, '03-miai.png')

    summary['errors'] = errors
    check('no console errors', len(errors) == 0, '; '.join(errors[:4]))
    print('SUMMARY', json.dumps(summary, ensure_ascii=False)[:2000])
    print('FAILURES', len(failures))
    for f in failures:
        print(' -', f)
    b.close()
srv.shutdown()
sys.exit(1 if failures else 0)
