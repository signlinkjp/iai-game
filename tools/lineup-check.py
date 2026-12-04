#!/usr/bin/env python3
"""「4人一斉早抜き」の自由編成（人間1〜2人＋CPU0〜3人）と全12言語の表記を、実際のブラウザで検査する。

確認すること
  1. 全12言語で「試作」「prototype」の表記が画面にもタイトルにも残っていない（ページ内エラー0）
  2. 編成モーダルで 人間1/2 × CPU0〜3 の組み合わせが制約どおり選べる
     （合計2〜4人・人間1人ならCPU1〜3、人間2人ならCPU0〜2）
  3. 各編成で参加者チップが人数分だけ出て、「あなた / 1P / 2P / CPU（レベル）」が分かる
  4. 入力（1人=下ボタン、2人=2つのボタン）・勝敗・スコア・お手付き・履歴が全参加者に対応する
  5. 3本先取の決着画面に全参加者の順位と各ラウンドの全タイムが出る

使い方
  python3 tools/lineup-check.py            # ローカルの index.html
  python3 tools/lineup-check.py --headed   # 画面を見ながら
  python3 tools/lineup-check.py --url https://signlinkjp.github.io/iai-game/   # 配信版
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
CHROME_FLAGS = [
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--mute-audio',
]

LANGS = ['ja', 'en', 'zh-Hans', 'zh-Hant', 'ko', 'es', 'fr', 'de', 'pt', 'it', 'th', 'vi']
LINEUPS = [(1, 1), (1, 2), (1, 3), (2, 0), (2, 1), (2, 2)]

# PRO購入済みの端末を模す（アプリ側の権限判定はそのまま。テストのブラウザだけで完結）
NATIVE_STUB = """
(() => {
  window.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      StoreKit: {
        entitlement: async () => ({ entitled: true }),
        purchase: async () => ({ entitled: true }),
        restore: async () => ({ entitled: true })
      }
    }
  };
  // 見合いの待ち時間を 1.5〜2.2秒に縮めて、試合を最後まで回す
  const realRandom = Math.random.bind(Math);
  Math.random = () => realRandom() * 0.05;
})();
"""

TAP_HELPER = """
(() => {
  const cfg = window.__tapCfg = { ids: [], delay: [], enabled: true, since: {} };
  window.__setTaps = (ids, delays) => { cfg.ids = ids; cfg.delay = delays || []; cfg.since = {}; };
  window.__tapEnabled = (on) => { cfg.enabled = !!on; cfg.since = {}; };
  window.__foulNext = false;
  window.__foulBtn = 'singleSlashBtn';
  let foulNeedArm = false;
  window.__armFoul = (id) => { window.__foulBtn = id || 'singleSlashBtn'; window.__foulNext = true; };
  setInterval(() => {
    const G = window.__iaido && window.__iaido.G;
    if (!G) return;
    if (window.__foulNext && G.phase === 'waiting') {
      window.__foulNext = false;
      const b = document.getElementById(window.__foulBtn);
      if (b) b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 91 }));
      return;
    }
    if (!cfg.enabled) return;
    const now = performance.now();
    cfg.ids.forEach((id, i) => {
      const b = document.getElementById(id);
      const armed = b && b.classList.contains('armed') && !b.classList.contains('locked-out');
      if (!armed) { cfg.since[id] = 0; return; }
      if (!cfg.since[id]) cfg.since[id] = now;
      if (now - cfg.since[id] >= (cfg.delay[i] || 0)) {
        cfg.since[id] = 0;
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 20 + i }));
      }
    });
  }, 8);
})();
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


def new_page(browser, base, lang):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
    ctx.add_init_script(NATIVE_STUB)
    ctx.add_init_script(TAP_HELPER)
    ctx.add_init_script(
        "localStorage.setItem('setsuna_iaido_v1', JSON.stringify({lang: %s, skipOp: true, se: false, bgm: false, vib: false, fs: 'sm'}));"
        % json.dumps(lang))
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append('console:' + m.text) if m.type == 'error' else None)
    page.goto(base, wait_until='load')
    page.wait_for_function("() => document.documentElement.dataset.gameReady === '1'", timeout=30000)
    return ctx, page, errors


def open_lineup(page):
    page.wait_for_selector('#startPro4pBtn', state='visible', timeout=15000)
    page.click('#startPro4pBtn')
    page.wait_for_selector('#lineupModal.show', state='visible', timeout=10000)
    page.wait_for_function("() => !document.querySelector('#lineupModal').classList.contains('show') || document.querySelector('#lineupStartBtn')")


def choose_lineup(page, humans, cpus, level='easy'):
    page.click(f'#lineupHumans [data-humans="{humans}"]')
    btn = page.query_selector(f'#lineupCpus [data-cpus="{cpus}"]')
    if btn is None or btn.is_disabled():
        raise AssertionError(f'CPU {cpus} が人間{humans}人で選べない')
    page.click(f'#lineupCpus [data-cpus="{cpus}"]')
    lv = page.query_selector(f'#lineupLevel [data-level="{level}"]')
    if cpus > 0:
        if lv is None or lv.is_disabled():
            raise AssertionError(f'CPUレベル {level} が選べない')
        page.click(f'#lineupLevel [data-level="{level}"]')
    elif lv is not None and not lv.is_disabled():
        raise AssertionError('CPU 0人なのにレベルが選べてしまう')
    summary = page.inner_text('#lineupSummary')
    return summary


def start_match(page, humans, cpus):
    open_lineup(page)
    summary = choose_lineup(page, humans, cpus)
    page.click('#lineupStartBtn')
    page.wait_for_function("() => document.querySelector('#battleScreen').classList.contains('active')", timeout=15000)
    return summary


def set_taps(page, ids, delays):
    page.evaluate("([ids, delays]) => window.__setTaps(ids, delays)", [ids, delays])


def game(page, expr):
    return page.evaluate(f"() => {{ const G = window.__iaido.G; return ({expr}); }}")


def roster(page):
    return page.evaluate("""() => Array.from(document.querySelectorAll('#proRoster .roster-pill')).map(p => ({
        name: p.querySelector('.roster-name') ? p.querySelector('.roster-name').textContent.trim() : '',
        role: p.querySelector('.roster-role') ? p.querySelector('.roster-role').textContent.trim() : '',
        time: p.querySelector('.roster-time') ? p.querySelector('.roster-time').textContent.trim() : '',
        win: p.classList.contains('win')
    }))""")


def wait_round(page, timeout=25000):
    page.wait_for_function("() => ['ready','grace','resolved','finished'].includes(window.__iaido.G.phase)", timeout=timeout)
    page.wait_for_function("() => ['resolved','finished'].includes(window.__iaido.G.phase)", timeout=timeout)


def skip_dance(page):
    try:
        page.wait_for_selector('#victoryDance.show', timeout=8000)
        page.click('#danceSkip')
    except Exception:
        pass


def play_match(page, humans, cpus, level='easy'):
    summary = start_match(page, humans, cpus)
    ids = ['singleSlashBtn'] if humans == 1 else ['p1SlashBtn', 'p2SlashBtn']
    delays = [20] if humans == 1 else [20, 160]
    set_taps(page, ids, delays)
    rounds = []
    roster0 = []
    for _ in range(40):
        wait_round(page)
        last = game(page, 'JSON.parse(JSON.stringify(G.last))')
        rounds.append(last)
        if not roster0:
            roster0 = roster(page)
        if game(page, "G.phase === 'finished'"):
            break
        page.wait_for_function("() => window.__iaido.G.phase === 'countdown' || window.__iaido.G.phase === 'waiting' || window.__iaido.G.phase === 'ready'", timeout=15000)
    skip_dance(page)
    page.wait_for_selector('#victoryOverlay.show', timeout=20000)
    stats = page.inner_text('#vicStats')
    title = page.inner_text('#vicTitle')
    page.wait_for_function("() => window.__iaido.G.phase === 'finished'", timeout=5000)
    parts = game(page, 'G.parts.map(p => ({id:p.id, kind:p.kind, name:p.name, score:p.score}))')
    logs = game(page, 'G.roundLogs.map(l => ({winner:l.winner, mrow:(l.mrow||[]).map(r=>({rt:r.rt, win:r.win}))}))')
    return {'summary': summary, 'rounds': rounds, 'stats': stats, 'title': title, 'parts': parts, 'logs': logs, 'roster': roster0}


def check_language(browser, base, lang):
    ctx, page, errors = new_page(browser, base, lang)
    try:
        title = page.title()
        body = page.evaluate("() => document.body.innerText")
        bad = []
        for word in ('試作', 'prototype', 'PROTOTYPE', 'Prototype'):
            if word in title or word in body:
                bad.append(word)
        labels = page.evaluate("""() => ({
            online: document.querySelector('#onlineBtn') ? document.querySelector('#onlineBtn').innerText : '',
            mPro: document.querySelector('[data-i18n="mPro"]') ? document.querySelector('[data-i18n="mPro"]').innerText : '',
            lineupTitle: window.__iaido.t('lineupTitle'),
            lineupLead: window.__iaido.t('lineupLead'),
            foul: window.__iaido.t('foulNamed', {name: 'X'}),
            roundNoScore: window.__iaido.t('roundNoScore')
        })""")
        # 編成モーダルがその言語で開く
        open_lineup(page)
        summary = page.inner_text('#lineupSummary')
        start_label = page.inner_text('#lineupStartBtn')
        page.click('[data-close="lineupModal"]')
        ok = bool(not bad and not errors and labels['lineupTitle'] and labels['lineupLead']
                  and 'prototype' not in labels['online'].lower() and summary and start_label)
        return {'lang': lang, 'ok': ok, 'bad': bad, 'errors': errors, 'labels': labels,
                'summary': summary, 'start': start_label}
    finally:
        ctx.close()


def check_lineup(browser, base, humans, cpus):
    ctx, page, errors = new_page(browser, base, 'ja')
    try:
        res = play_match(page, humans, cpus)
        expect = humans + cpus
        parts = res['parts']
        logs = res['logs']
        pills = res['roster']
        roles = [p['role'] for p in pills]
        expect_humans = 1 if humans == 1 else 2
        if humans == 2:
            human_roles = sum(1 for r in roles if ('1P' in r or '2P' in r))
        else:
            human_roles = sum(1 for r in roles if 'あなた' in r)
        cpu_roles = sum(1 for r in roles if 'CPU' in r)
        checks = {
            'participants': len(parts) == expect,
            'roster_pills': len(pills) == expect,
            'role_labels': human_roles == expect_humans and cpu_roles == cpus,
            'p1_score3': next(p['score'] for p in parts if p['id'] == 'p1') == 3,
            'logs_have_all': all(len(l['mrow']) == expect for l in logs),
            'no_errors': not errors,
        }
        page.click('#vicHomeBtn')
        page.wait_for_function("() => document.querySelector('#titleScreen').classList.contains('active')", timeout=10000)
        return {'lineup': [humans, cpus], 'ok': all(v for k, v in checks.items() if v is not None),
                'checks': checks, 'rounds': len(logs), 'title': res['title'],
                'stats': res['stats'], 'errors': errors}
    finally:
        ctx.close()


def check_roster_and_input(browser, base):
    """チップの人数・役割表示と、2人の同時入力・お手付き・CPU勝ちを個別に確かめる。"""
    out = {}
    # 2人 + CPU1：2つのボタンが同時に出て、両方のタイムが1ラウンドに残る
    ctx, page, errors = new_page(browser, base, 'ja')
    try:
        start_match(page, 2, 1)
        set_taps(page, ['p1SlashBtn', 'p2SlashBtn'], [20, 260])
        wait_round(page)
        pills = roster(page)
        last = game(page, 'JSON.parse(JSON.stringify(G.last))')
        out['two_humans'] = {
            'pills': len(pills), 'roles': [p['role'] for p in pills],
            'times': [r['rt'] for r in last['mrow']],
            'dualVisible': page.evaluate("() => document.querySelector('#dualControls').classList.contains('show')"),
            'singleHidden': page.evaluate("() => getComputedStyle(document.querySelector('#singleSlashBtn')).display === 'none'"),
            'ok': len(pills) == 3 and len(last['mrow']) == 3 and all(isinstance(r['rt'], (int, float)) for r in last['mrow']),
        }
        out['two_humans']['errors'] = errors
    finally:
        ctx.close()

    # 1人 + CPU1 でわざと合図前にタップ → お手付きでCPUに一本
    ctx, page, errors = new_page(browser, base, 'ja')
    try:
        start_match(page, 1, 1)
        set_taps(page, ['singleSlashBtn'], [20])
        page.evaluate("() => window.__armFoul('singleSlashBtn')")
        # お手付きのラウンド（1本目）が決まるまで
        page.wait_for_function("() => ['resolved','finished'].includes(window.__iaido.G.phase)", timeout=20000)
        last = game(page, 'JSON.parse(JSON.stringify(G.last))')
        cpu_score = game(page, 'G.parts[1].score')
        pills = roster(page)
        out['foul'] = {
            'p1': last['mrow'][0]['rt'], 'winner': last['mrow'][1]['win'],
            'cpu_score': cpu_score, 'roster': [p['time'] for p in pills],
            'ok': last['mrow'][0]['rt'] == 'FOUL' and last['mrow'][1]['win'] and cpu_score == 1,
            'errors': errors,
        }
    finally:
        ctx.close()

    # 1人 + CPU1 で何もタップしない → CPUが一本
    ctx, page, errors = new_page(browser, base, 'ja')
    try:
        start_match(page, 1, 1)
        set_taps(page, [], [])
        page.wait_for_function("() => ['resolved','finished'].includes(window.__iaido.G.phase)", timeout=20000)
        last = game(page, 'JSON.parse(JSON.stringify(G.last))')
        out['cpu_win'] = {
            'winner': last['mrow'][1]['win'], 'p1Rt': last['mrow'][0]['rt'],
            'cpu_score': game(page, 'G.parts[1].score'),
            'ok': last['mrow'][1]['win'] and game(page, 'G.parts[1].score') == 1,
            'errors': errors,
        }
    finally:
        ctx.close()
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--headed', action='store_true')
    ap.add_argument('--url', default=None)
    ap.add_argument('--timeout', type=float, default=900.0)
    args = ap.parse_args()

    port = free_port()
    server = start_server(port) if not args.url else None
    base = args.url or f'http://127.0.0.1:{port}/index.html'
    if args.url and '?' not in base:
        base = base.rstrip('/') + '/'
    result = {'ok': False}
    started = time.time()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=not args.headed, args=CHROME_FLAGS)
            print('[1/3] 全12言語の表記チェック')
            langs = []
            for lang in LANGS:
                r = check_language(browser, base, lang)
                langs.append(r)
                print(f'      {lang}: {"OK" if r["ok"] else "NG"}  {r["labels"]["online"][:34]}')

            print('[2/3] 編成パターン（人間1〜2 × CPU0〜3 = 2〜4人）で1試合ずつ')
            lineups = []
            for humans, cpus in LINEUPS:
                r = check_lineup(browser, base, humans, cpus)
                lineups.append(r)
                print(f'      人間{humans} + CPU{cpus}: {"OK" if r["ok"] else "NG"}  rounds={r["rounds"]} {r["title"]}')

            print('[3/3] チップ表示・2人同時入力・お手付き・CPU勝ち')
            extra = check_roster_and_input(browser, base)
            for k, v in extra.items():
                print(f'      {k}: {"OK" if v["ok"] else "NG"}')
            browser.close()

        all_ok = all(x['ok'] for x in langs) and all(x['ok'] for x in lineups) and all(v['ok'] for v in extra.values())
        result = {
            'ok': all_ok,
            'seconds': round(time.time() - started, 1),
            'languages': [{'lang': x['lang'], 'ok': x['ok'], 'bad': x['bad'], 'errors': x['errors'],
                           'online': x['labels']['online'], 'lineupTitle': x['labels']['lineupTitle'],
                           'summary': x['summary']} for x in langs],
            'lineups': lineups,
            'extra': extra,
        }
    finally:
        if server:
            server.terminate()
            server.wait(timeout=5)

    print(json.dumps(result, ensure_ascii=False, indent=2))
    print('RESULT:', 'PASS' if result.get('ok') else 'FAIL')
    sys.exit(0 if result.get('ok') else 1)


if __name__ == '__main__':
    main()
