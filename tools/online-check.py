#!/usr/bin/env python3
"""IAI!! オンライン対戦の実通信 E2E テスト。

実際に 2〜4 個の独立したブラウザ（別プロセス）を同時に動かし、Supabase Realtime の
presence / broadcast 経由でクイック1vs1 と 4人対戦が成立し、時刻同期した合図で
3本先取まで完走することを確かめる。

確認すること
  1. 会場で相手が見つかり、同じ対戦ルームに入る（クイック1vs1 / 4人対戦）
  2. 全端末の「斬‼️」が同じ瞬間に発火する（差が SYNC_LIMIT_MS 未満）
  3. 全端末が同じ勝者・同じスコアで 3本先取を終え、勝利画面まで進む
  4. ページ内エラーが出ていない
  5. （任意）PRO 未解放ではオンライン対戦が PRO 案内になる

使い方
  python3 tools/online-check.py                 # ローカルの index.html で 1vs1 と 4人対戦
  python3 tools/online-check.py --url https://signlinkjp.github.io/iai-game/
  python3 tools/online-check.py --headed --only q1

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
SYNC_LIMIT_MS = 30.0

CHROME_FLAGS = [
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--mute-audio',
]

# テスト用: iOS アプリで PRO 購入済みの状態を作る（製品コードには入らない）
CAP_PRO = """
window.Capacitor = {
  isNativePlatform: () => true,
  Plugins: {
    StoreKit: {
      entitlement: async () => ({ entitled: true }),
      purchase: async () => ({ entitled: true }),
      restore: async () => ({ entitled: true }),
    },
  },
};
"""

# 合図（armed）で自動タップ。席順で少しずつ遅らせ、席0（ホスト）が毎回勝つようにする。
AUTO_TAP = """
(() => {
  window.__autoTap = { enabled: true, base: 150, step: 220 };
  const arm = () => {
    const btn = document.getElementById('singleSlashBtn');
    if (!btn) return;
    let pending = false;
    new MutationObserver(() => {
      if (!btn.classList.contains('armed')) { pending = false; return; }
      if (pending || !window.__autoTap.enabled) return;
      pending = true;
      const onl = window.__iaiOnline;
      const seat = (onl && onl.state === 'playing') ? (onl.mySeat || 0) : 0;
      const delay = window.__autoTap.base + seat * window.__autoTap.step;
      setTimeout(() => {
        btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1 }));
      }, delay);
    }).observe(btn, { attributes: true, attributeFilter: ['class'] });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm); else arm();
})();
"""

# 1つのブラウザに複数ページを置くとき、背面タブ扱いで document.hidden になるのを避ける
VISIBLE = """
(() => {
  try {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  } catch (_) {}
})();
"""


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


def start_server(port):
    proc = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1'],
                            cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{port}/index.html', timeout=1).read(64)
            return proc
        except Exception:
            time.sleep(0.1)
    raise RuntimeError('local server did not start')


def open_clients(p, base, n, headed=False, per_browser=2):
    """n 人分のページを作る。サンドボックスのプロセス上限（256）に収めるため、
    1ブラウザあたり per_browser ページまでとする。"""
    clients = []
    i = 0
    while i < n:
        br = p.chromium.launch(headless=not headed, args=CHROME_FLAGS)
        for _ in range(min(per_browser, n - i)):
            ctx = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
            pg = ctx.new_page()
            errs = []
            pg.add_init_script(VISIBLE)
            pg.add_init_script(CAP_PRO)
            pg.add_init_script(AUTO_TAP)
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(base, wait_until='load')
            pg.wait_for_selector('#startCpuBtn', state='visible', timeout=30000)
            clients.append({'name': f'p{i}', 'browser': br, 'page': pg, 'errors': errs})
            i += 1
    return clients


def enter_search(c, mode):
    pg = c['page']
    pg.click('#onlineRealBtn')
    pg.wait_for_selector('#onlineModal.show', timeout=10000)
    pg.click('#onlQuickBtn' if mode == 'q1' else '#onlFourBtn')
    pg.wait_for_function("() => window.__iaiOnline && ['search','offer','joining','room','playing']"
                         ".includes(window.__iaiOnline.state)", timeout=10000)


def run_match(p, base, mode, n, headed, timeout=220):
    cs = open_clients(p, base, n, headed, per_browser=(1 if n <= 2 else 2))
    result = {'mode': mode, 'players': n, 'ok': False}
    try:
        for i, c in enumerate(cs):
            enter_search(c, mode)
            time.sleep(0.25)
        # 全員が対戦画面に入る
        for c in cs:
            c['page'].wait_for_function(
                "() => document.getElementById('battleScreen').classList.contains('active')", timeout=60000)
        seats = [c['page'].evaluate('() => window.__iaiOnline.seats.map(s => s.name)') for c in cs]
        print(f"      seats seen: {seats}")
        # 3本先取まで
        deadline = time.time() + timeout
        for c in cs:
            c['page'].wait_for_function(
                "() => window.__iaiDiag && window.__iaiDiag.verdict.length >= 3", timeout=timeout * 1000)
        # 勝利画面（演舞のあと）
        for c in cs:
            c['page'].wait_for_function(
                "() => document.getElementById('victoryOverlay').classList.contains('show')",
                timeout=max(5000, int((deadline - time.time()) * 1000)))
        time.sleep(0.8)

        cues = []
        for c in cs:
            cues.append({x['seq']: x for x in c['page'].evaluate("() => window.__iaiDiag.cue")})
        verdicts = [c['page'].evaluate("() => window.__iaiDiag.verdict") for c in cs]
        finals = [c['page'].evaluate('() => ({scores: window.__iaiOnline.scores, seats: window.__iaiOnline.seats, state: window.__iaiOnline.state, ended: window.__iaiOnline.ended})') for c in cs]

        seqs = sorted(set().union(*[set(c.keys()) for c in cues]))
        pairs = []
        for seq in seqs:
            times = [c[seq]['at'] for c in cues if seq in c]
            if len(times) == n:
                pairs.append({'seq': seq, 'spreadMs': max(times) - min(times),
                              'scheduled': [c[seq].get('scheduled') for c in cues if seq in c],
                              'fallback': [c[seq].get('fallback', False) for c in cues if seq in c],
                              'offsetMs': [c[seq].get('offset') for c in cues if seq in c],
                              'rttMs': [c[seq].get('rtt') for c in cues if seq in c]})
        spreads = [x['spreadMs'] for x in pairs]
        sync_ok = bool(spreads) and max(spreads) <= SYNC_LIMIT_MS
        scores0 = finals[0]['scores']
        score_ok = max(scores0) >= 3 and scores0[0] >= 3
        same_scores = all(f['scores'] == scores0 for f in finals)
        counts = sorted(len(v) for v in verdicts)
        end_ok = all(f['ended'] for f in finals) and all(f['state'] == 'done' for f in finals)
        errors = {c['name']: c['errors'] for c in cs}
        clean = all(not v for v in errors.values())
        result.update({
            'seats': finals[0]['seats'], 'scores': scores0, 'rounds': len(seqs),
            'cuePairs': pairs, 'maxSpreadMs': max(spreads) if spreads else None,
            'avgSpreadMs': round(sum(spreads) / len(spreads), 2) if spreads else None,
            'syncLimitMs': SYNC_LIMIT_MS, 'syncOk': sync_ok,
            'scoreOk': score_ok, 'sameScores': same_scores, 'endOk': end_ok,
            'verdictCounts': counts, 'errors': errors, 'noErrors': clean,
        })
        result['ok'] = sync_ok and score_ok and same_scores and end_ok and clean and len(seqs) >= 3
        print('SUMMARY ' + json.dumps({
            'mode': mode, 'maxSpreadMs': result['maxSpreadMs'], 'spreads': [p['spreadMs'] for p in pairs],
            'scheduled': [p['scheduled'] for p in pairs], 'rtt': [p['rttMs'] for p in pairs],
            'scores': scores0, 'ok': result['ok'],
        }, ensure_ascii=False))
    finally:
        seen = set()
        for c in cs:
            if id(c['browser']) in seen:
                continue
            seen.add(id(c['browser']))
            try:
                c['browser'].close()
            except Exception:
                pass
    return result


def run_pro_gate(p, base):
    """PRO 未解放（Web のまま）ではオンライン対戦が PRO 案内になる。"""
    br = p.chromium.launch(headless=True, args=CHROME_FLAGS)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(base, wait_until='load')
    pg.wait_for_selector('#onlineRealBtn', timeout=30000)
    time.sleep(0.8)
    badge = pg.inner_text('#onlineRealPro')
    pg.click('#onlineRealBtn')
    time.sleep(0.6)
    pro_shown = pg.evaluate("() => document.getElementById('proModal').classList.contains('show')")
    online_shown = pg.evaluate("() => document.getElementById('onlineModal').classList.contains('show')")
    br.close()
    return {'badge': badge, 'proModal': pro_shown, 'onlineModal': online_shown,
            'ok': pro_shown and not online_shown and '🔒' in badge and not errs, 'errors': errs}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--headed', action='store_true')
    ap.add_argument('--url', default=None)
    ap.add_argument('--timeout', type=float, default=240)
    ap.add_argument('--only', choices=['q1', 'q4', 'gate'], default=None)
    args = ap.parse_args()

    port = None
    server = None
    if args.url:
        base = args.url.rstrip('/') + '/'
    else:
        port = free_port()
        server = start_server(port)
        base = f'http://127.0.0.1:{port}/index.html'
    print(f'base = {base}')

    out = {}
    try:
        with sync_playwright() as p:
            if args.only in (None, 'q1'):
                print('[q1] クイック1vs1（2ブラウザ）')
                out['q1'] = run_match(p, base, 'q1', 2, args.headed, args.timeout)
                print(json.dumps(out['q1'], ensure_ascii=False, indent=2))
            if args.only in (None, 'q4'):
                print('[q4] 4人対戦（4ブラウザ）')
                out['q4'] = run_match(p, base, 'q4', 4, args.headed, args.timeout)
                print(json.dumps(out['q4'], ensure_ascii=False, indent=2))
            if args.only in (None, 'gate'):
                print('[gate] PRO未解放の案内')
                out['gate'] = run_pro_gate(p, base)
                print(json.dumps(out['gate'], ensure_ascii=False, indent=2))
    finally:
        if server:
            server.terminate()

    ok = all(v.get('ok') for v in out.values())
    print(json.dumps({'results': {k: v.get('ok') for k, v in out.items()}}, ensure_ascii=False))
    print('RESULT:', 'PASS' if ok else 'FAIL')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
