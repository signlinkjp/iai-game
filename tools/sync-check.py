#!/usr/bin/env python3
"""2台の端末（ホスト／ゲスト）を同時に動かして、QR通信対戦の同期を実測する検査。

確認すること
  1. 合図「斬‼️」が両端末で同時に発火しているか（差が 15ms 未満か）
  2. タップした瞬間に端末内だけで手応え（斬撃演出／自分のタイム表示）が返るか
     ―― 相手が反応しないラウンドでも、自分のタイムはすぐ出るか
  3. 3本先取まで試合が破綻せず進むか
  4. ページ内エラーが出ていないか

使い方
  python3 tools/sync-check.py            # ヘッドレスで実行
  python3 tools/sync-check.py --headed   # 画面を見ながら実行

必要なもの: playwright (python) と chromium
"""
import argparse
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SYNC_LIMIT_MS = 15.0  # 2台の合図の時刻差の上限

# 背景タブのタイマー抑制を切る（本物の2台では起きない現象を避ける）
CHROME_FLAGS = [
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--mute-audio',
]

AUTO_TAP = """
window.__autoTap = { delay: 0, enabled: false };
document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('singleSlashBtn');
  if (!btn) return;
  let pending = false;
  new MutationObserver(() => {
    const armed = btn.classList.contains('armed');
    if (armed && !pending && window.__autoTap.enabled) {
      pending = true;
      setTimeout(() => {
        btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1 }));
      }, window.__autoTap.delay);
    }
    if (!armed) pending = false;
  }).observe(btn, { attributes: true, attributeFilter: ['class'] });
});
"""


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
    s.close()
    return port


def start_server(port):
    proc = subprocess.Popen(
        [sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1'],
        cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{port}/index.html', timeout=1).read(64)
            return proc
        except Exception:
            time.sleep(0.1)
    raise RuntimeError('local server did not start')


def diag(page, kind):
    return page.evaluate("(k) => (window.__iaiDiag ? window.__iaiDiag[k] : [])", kind)


def set_auto_tap(page, delay, enabled=True):
    page.evaluate("([d, e]) => { window.__autoTap.delay = d; window.__autoTap.enabled = e; }", [delay, enabled])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--headed', action='store_true')
    ap.add_argument('--timeout', type=float, default=120.0)
    ap.add_argument('--url', default=None, help='デプロイ済みのURLで検査する（省略時はローカルの index.html）')
    ap.add_argument('--gskew', type=int, default=0, help='ゲスト端末の時計をわざとずらす（ミリ秒）')
    args = ap.parse_args()

    port = free_port()
    server = start_server(port) if not args.url else None
    base = args.url or f'http://127.0.0.1:{port}/index.html'
    if args.url and '?' not in base:
        base = base.rstrip('/') + '/'
    errors = {'host': [], 'guest': []}
    result = {'ok': False}
    deadline = time.time() + args.timeout

    try:
        with sync_playwright() as p:
            # 端末ごとに別プロセス（別ブラウザ）で開く＝本物の2台に近い条件
            host_br = p.chromium.launch(headless=not args.headed, args=CHROME_FLAGS)
            guest_br = p.chromium.launch(headless=not args.headed, args=CHROME_FLAGS)
            host_ctx = host_br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
            guest_ctx = guest_br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
            host = host_ctx.new_page()
            guest = guest_ctx.new_page()
            host.add_init_script(AUTO_TAP)
            guest.add_init_script(AUTO_TAP)
            host.on('pageerror', lambda e: errors['host'].append(str(e)))
            guest.on('pageerror', lambda e: errors['guest'].append(str(e)))
            if args.gskew:
                # 端末の時計が数秒〜数分ずれている人でも遊べるか（時計合わせの検査）
                guest.add_init_script(
                    '(() => { const real = Date.now.bind(Date); const skew = %d;'
                    ' Date.now = () => real() + skew; })();' % args.gskew)

            print('[1/6] ホストがQRルームを発行')
            host.goto(base, wait_until='load')
            host.wait_for_selector('#qrInviteBtn', state='visible', timeout=30000)
            host.click('#qrInviteBtn')
            host.wait_for_function(
                "() => { const el = document.querySelector('#qrRoomCode'); return el && /^[A-Z0-9]{6}$/.test(el.textContent.trim()); }",
                timeout=30000)
            code = host.inner_text('#qrRoomCode').strip()
            print(f'      room = {code}')
            set_auto_tap(host, 220, True)

            print('[2/6] ゲストが招待URLから参加')
            guest.goto(f'{base}?room={code}&guest=1', wait_until='domcontentloaded')
            guest.wait_for_selector('#singleSlashBtn', state='attached', timeout=30000)
            set_auto_tap(guest, 5000, True)

            print('[3/6] 両端末が対戦画面に入るのを待機')
            for label, page in (('host', host), ('guest', guest)):
                page.wait_for_function(
                    "() => document.querySelector('#battleScreen') && document.querySelector('#battleScreen').classList.contains('active')",
                    timeout=30000)
                print(f'      {label}: battle')

            print('[4/6] 1本目の合図を待機（見合いは最大15秒）')
            host.wait_for_function("() => window.__iaiDiag && window.__iaiDiag.cue.length >= 1", timeout=45000)
            guest.wait_for_function("() => window.__iaiDiag && window.__iaiDiag.cue.length >= 1", timeout=45000)
            host.wait_for_function("() => window.__iaiDiag && window.__iaiDiag.tap.length >= 1", timeout=10000)
            # 1本目は相手が来ないので、タイムは即・判定は約3.9秒後になるはず
            host.wait_for_function("() => window.__iaiDiag && window.__iaiDiag.verdict.length >= 1", timeout=10000)
            print('      1本目: 自分のタイムは即表示のまま、判定まで待機していることを確認')

            # 2本目以降はゲストも反応して、通常のラウンド進行を回す
            set_auto_tap(guest, 380, True)

            print('[5/6] 3本先取まで進める')
            host.wait_for_function("() => window.__iaiDiag && window.__iaiDiag.verdict.length >= 3", timeout=90000)
            guest.wait_for_function("() => window.__iaiDiag && window.__iaiDiag.verdict.length >= 3", timeout=90000)
            time.sleep(0.5)

            print('[6/6] 計測結果を集計')
            h_cues = {c['seq']: c for c in diag(host, 'cue')}
            g_cues = {c['seq']: c for c in diag(guest, 'cue')}
            h_taps = {t['seq']: t for t in diag(host, 'tap')}
            h_verdicts = diag(host, 'verdict')
            first_tap = h_taps.get(1)
            first_verdict = next((v for v in h_verdicts if v.get('round') == 1), None)
            first_round = {
                'cueAt': h_cues.get(1, {}).get('at'),
                'tapAt': first_tap['at'] if first_tap else None,
                'tapRt': first_tap['rt'] if first_tap else None,
                'chipShown': first_tap['chipShown'] if first_tap else None,
                'chipLatencyMs': (first_tap['chipAt'] - first_tap['at']) if first_tap else None,
                'verdictAt': first_verdict['at'] if first_verdict else None,
                'waitForOpponentMs': (first_verdict['at'] - first_tap['at']) if (first_tap and first_verdict) else None,
            }
            print('      1本目: ' + json.dumps(first_round, ensure_ascii=False))
            pairs = []
            for seq, hc in sorted(h_cues.items()):
                gc = g_cues.get(seq)
                if not gc:
                    continue
                pairs.append({
                    'seq': seq,
                    'hostAt': hc['at'],
                    'guestAt': gc['at'],
                    # ゲストの時計をわざとずらした場合は、その分を引いて比べる
                    'deltaMs': gc['at'] - args.gskew - hc['at'],
                    'hostScheduled': hc.get('scheduled'),
                    'guestScheduled': gc.get('scheduled'),
                    'guestFallback': gc.get('fallback', False),
                    'rttMs': gc.get('rtt'),
                    'offsetMs': gc.get('offset'),
                })

            deltas = [abs(x['deltaMs']) for x in pairs]
            result = {
                'room': code,
                'rounds': len(pairs),
                'pairs': pairs,
                'maxDeltaMs': max(deltas) if deltas else None,
                'avgDeltaMs': round(sum(deltas) / len(deltas), 2) if deltas else None,
                'syncLimitMs': SYNC_LIMIT_MS,
                'syncOk': bool(deltas) and max(deltas) < SYNC_LIMIT_MS,
                'firstRound': first_round,
                'localFeedbackOk': bool(
                    first_round['chipShown']
                    and first_round['chipLatencyMs'] is not None
                    and first_round['chipLatencyMs'] <= 5
                    and (first_round['waitForOpponentMs'] or 0) >= 3000
                ),
                'noFallbackCue': all(not x['guestFallback'] for x in pairs),
                'guestVerdicts': len(diag(guest, 'verdict')),
                'hostVerdicts': len(diag(host, 'verdict')),
                'errors': errors,
                'ok': False,
            }
            result['ok'] = bool(
                result['syncOk']
                and result['localFeedbackOk']
                and result['noFallbackCue']
                and not errors['host'] and not errors['guest']
            )
            result['guestClockSkewMs'] = args.gskew

            host_br.close()
            guest_br.close()
    finally:
        if server:
            server.terminate()

    print(json.dumps(result, ensure_ascii=False, indent=2))
    print('RESULT:', 'PASS' if result.get('ok') else 'FAIL')
    return 0 if result.get('ok') else 1


if __name__ == '__main__':
    sys.exit(main())
