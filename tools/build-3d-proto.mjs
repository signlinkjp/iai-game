#!/usr/bin/env node
/**
 * Build 3d-proto/index.html from the shipping app (index.html).
 *
 * The 3D build is the *same app* — every rule, timer, language, voice, setting
 * and the QR/online transport stay untouched — plus a WebGL duel stage.
 * This script injects the hooks so the two never drift apart: run it after
 * changing the app, never edit 3d-proto/index.html by hand.
 *
 *   node tools/build-3d-proto.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, '3d-proto', 'index.html');

let html = fs.readFileSync(SRC, 'utf8');
const applied = [];

function replaceOnce(name, from, to) {
  const n = html.split(from).length - 1;
  if (n !== 1) throw new Error(`anchor "${name}" found ${n} times (expected 1)`);
  html = html.replace(from, to);
  applied.push(name);
}

/** insert `code` right after the unique anchor */
function after(name, anchor, code) {
  replaceOnce(name, anchor, anchor + code);
}

// ---------------------------------------------------------------- QR invite stays on this build
// On the web the guest should open *this* page (the 3D one), not the 2D app at the
// site root. A native build keeps the public Pages URL.
replaceOnce('qr-base', "const QR_BASE_URL = 'https://signlinkjp.github.io/iai-game/';",
  "const QR_BASE_URL = /^https?:$/.test(location.protocol) ? location.href.split('?')[0].split('#')[0] : 'https://signlinkjp.github.io/iai-game/';");

// ---------------------------------------------------------------- trial unlock
// The preview builds on GitHub Pages have no StoreKit, so the existing (normally
// disabled) Safari trial flag is switched on: every character, all seven colours
// and every mode can be tried, and the app shows its own "試遊版" notice.
// A native build (`window.Capacitor.isNativePlatform()`) still requires PRO.
replaceOnce('trial', "  const SAFARI_TRIAL = false && !window.Capacitor?.isNativePlatform?.();",
  "  const SAFARI_TRIAL = true && !window.Capacitor?.isNativePlatform?.();");

// ---------------------------------------------------------------- 2D art is not shipped
// The 3D build carries no per-colour sprite sheets (15 MB). If the WebGL stage ever
// fails, the game still runs on one static drawing instead of 404-ing 252 images.
replaceOnce('sprite-fallback', "  function fighterFrame(profile, pose=0) {\n    return 'assets/fighters/'+spriteFighter(profile.fighter)+'/'+profile.armor+'-'+pose+'.webp';\n  }",
  "  function fighterFrame(profile, pose=0) {\n    if (window.IAI3D_SPRITES === false) return 'assets/samurai-blue.webp';\n    return 'assets/fighters/'+spriteFighter(profile.fighter)+'/'+profile.armor+'-'+pose+'.webp';\n  }");
replaceOnce('sprite-right', '<img src="assets/fighters/samurai/red-0.webp" alt="紅侍" />', '<img src="assets/samurai-red.webp" alt="紅侍" />');

// ---------------------------------------------------------------- <title>
replaceOnce('title', '<title>IAI!! ｜ 居合早抜きバトル</title>',
  '<title>IAI!! 3D ｜ 居合早抜きバトル</title>');

// ---------------------------------------------------------------- 3D css
replaceOnce('style', '</style>\n</head>', `
  /* ===== 3D duel stage (3d-proto) ===== */
  #stage3d{position:absolute;inset:0;width:100%;height:100%;display:none;z-index:3;background:#05060a;}
  body.iai3d #stage3d{display:block;}
  body.iai3d #battleScreen{background:#05060a;}
  body.iai3d #battleScreen .arena{background:#05060a;}
  body.iai3d #battleScreen .samurai-wrap{visibility:hidden;}
  body.iai3d #impact{display:none;}
  body.iai3d #victoryFx{display:none!important;}
  body.iai3d .signal-banner{z-index:13;}
  .iai-portrait-3d{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;
    border-radius:14px;background:radial-gradient(72% 78% at 50% 34%,#33405e 0%,#1a2237 52%,#0b0e17 100%);}
  .wardrobe-preview{position:relative;overflow:hidden;}

  /* ===== 3D title / opening: the moonlit ground behind the real title screen ===== */
  #stage3dLayer{position:absolute;inset:0;z-index:2;pointer-events:none;opacity:0;visibility:hidden;
    transition:opacity .8s ease;}
  #stage3dLayer::after{content:'';position:absolute;inset:0;pointer-events:none;
    background:linear-gradient(180deg,rgba(4,7,14,.04) 0%,rgba(4,7,14,.10) 26%,rgba(4,7,14,.30) 44%,rgba(4,7,14,.66) 62%,rgba(4,7,14,.86) 100%);}
  body.iai3d-title #stage3dLayer{opacity:1;visibility:visible;}
  /* while the opening plays, the stage covers the (already active) title screen */
  body.iai3d-opening #stage3dLayer{z-index:55;}
  /* …and the title itself waits until the logo has gone */
  body.iai3d-opening #titleScreen{opacity:0;pointer-events:none;}
  body.iai3d-title #stage3d{display:block;}
  body.iai3d-title #app{background:#05080f;}
  body.iai3d-title #opening{background:transparent;}
  /* the 2D animated ground must never peek around the live stage */
  body.iai3d #bgCanvas,body.iai3d-title #bgCanvas{visibility:hidden;}
  /* before the stage exists: the same dark ground, no old 2D art at all
     (html.iai3d-boot is set in the boot script and cleared when the stage is
     ready, or when WebGL is unavailable and the 2D display takes over) */
  html.iai3d-boot #app{background:#05080f;}
  html.iai3d-boot #bgCanvas{visibility:hidden;}
  html.iai3d-boot #titleScreen{visibility:hidden;}
  html.iai3d-boot #startupNotice{display:block;}
  html.iai3d-boot #opening{background:transparent;}
  html.iai3d-boot #opening .op-bg-img{background:radial-gradient(125% 72% at 50% 32%,rgba(4,7,14,0) 0%,rgba(4,7,14,.16) 46%,rgba(3,5,11,.74) 100%);
    filter:none;}
  html.iai3d-boot #opening .op-samurai{display:none;}
  body.iai3d-title .op-bg-img{background:radial-gradient(125% 72% at 50% 32%,rgba(4,7,14,0) 0%,rgba(4,7,14,.16) 46%,rgba(3,5,11,.74) 100%);
    filter:none;}
  body.iai3d-title .op-samurai{display:none;}
  body.iai3d-title #titleScreen{background:transparent;}
  body.iai3d-title .title-wrap{
    background:none;border-color:transparent;
    box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;}
  body.iai3d-title .title-sub,body.iai3d-title .subtitle,body.iai3d-title .mini-stats,
  body.iai3d-title .badge{text-shadow:0 2px 12px rgba(0,0,0,.95),0 1px 3px rgba(0,0,0,.9);}
</style>
</head>`);

// ---------------------------------------------------------------- canvas in the arena
replaceOnce('arena-canvas',
  '<div class="arena" id="arena">\n',
  '<div class="arena" id="arena">\n      <canvas id="stage3d" aria-hidden="true"></canvas>\n');

// ---------------------------------------------------------------- stage bridge
after('bridge', "  function goTitle() {\n", `    FX3D('title', stage3dCast());
`);
after('bridge-show', '    renderPlayerSprite();\n', `    FX3D('show', stage3dCast());
`);
after('bridge-count', "    $('samuraiRight').className = 'samurai-wrap right';\n    $('speedBoard').classList.remove('show');\n    $('shobuBanner').classList.remove('show');\n",
  `    FX3D('idle');\n`);
after('bridge-round', '    setWaitingSignal();\n    renderDots();\n', `    FX3D('idle');\n`);
after('bridge-cue', '    if (!(opts && opts.audio === false)) Audio1.cue();\n    Vib.cue();\n', `    FX3D('cue');\n`);

// opening: the same moonlit ground, the blades cross on the logo's flash
after('bridge-opening', "    openingEl.style.display = 'block';\n", `    FX3D('opening', stage3dCast());\n`);
after('bridge-opening-clash', "      bangs.classList.add('morph');\n      cross.classList.add('in');\n", `      FX3D('clash');\n`);
after('bridge-opening-end', "    openingEl.classList.add('done');\n", `    FX3D('title', stage3dCast());\n`);

// resolveRound (cpu / 2p / qr)
after('bridge-duel', '    const decided = G.p1 >= 3 || G.p2 >= 3;\n', `    FX3D('round', stage3dRound(winner, decided));
`);
// resolvePro, no winner
after('bridge-pro-none', "    if (!winner) {\n", `      FX3D('round', stage3dRound('p1', false, -1));
`);
// resolvePro
after('bridge-pro', '    const decided = G.parts.some(p => p.score >= 3);\n', `    FX3D('round', stage3dRound(isP1 ? 'p1' : 'p2', decided, G.parts.indexOf(winner)));
`);
// online duel
after('bridge-onl-duel', "    try { IaiDiag.verdict.push({ role: ONL.role, round: G.round, winner: iWon ? 'me' : 'rival', p1Rt: myT, p2Rt: opT, foul: !!p.foul, seq: Number(p.seq), at: Date.now() }); } catch (_) {}\n",
  `    FX3D('round', stage3dRound(iWon ? 'p1' : 'p2', !!p.end, iWon ? ONL.mySeat : (1 - ONL.mySeat)));
`);
// online 4 players
after('bridge-onl-multi', "    try { IaiDiag.verdict.push({ role: ONL.role, round: G.round, winner: win === me ? 'me' : 'rival', times: p.times, foul: !!p.foul, seq: Number(p.seq), at: Date.now() }); } catch (_) {}\n",
  `    FX3D('round', stage3dRound(win === me ? 'p1' : 'p2', !!p.end, win));
`);
// qr guest
after('bridge-qr-guest', "  IaiDiag.verdict.push({ role: 'guest', round: Number(m.round) || G.round, winner: winnerIsMe ? 'guest' : 'host', p1Rt: p1t, p2Rt: p2t, foul: !!m.foulBy, at: Date.now() });\n",
  `  FX3D('round', stage3dRound(winnerIsMe ? 'p1' : 'p2', !!end, winnerIsMe ? 0 : 1));
`);

// ---------------------------------------------------------------- the opening starts on the stage
// The startup notice stays up until the stage (or its 2D fallback) is on screen.
replaceOnce('boot-ready', '  document.documentElement.dataset.gameReady = "1";\n', '');
after('bridge-boot-opening', "  try { playOpening(false); } catch (e) { endOpening(); }\n", `
  // The 3D build waits (briefly) for the moonlit stage before the opening, so the
  // swords cross on the 3D ground instead of the still picture. Without WebGL the
  // timeout plays the opening exactly as before.
  {
    let started = false;
    const startOpening = () => {
      if (started) return;
      started = true;
      document.documentElement.dataset.gameReady = '1';
      try { playOpening(false); } catch (e) { endOpening(); }
    };
    const giveUp = () => {
      // WebGL (or the models) never arrived: hand the opening back to the 2D art
      document.documentElement.classList.remove('iai3d-boot');
      document.documentElement.dataset.gameReady = '1';
      startOpening();
    };
    if (window.IAI3D_READY) { document.documentElement.classList.remove('iai3d-boot'); startOpening(); }
    else {
      window.addEventListener('iai3d-ready', startOpening, { once: true });
      window.addEventListener('iai3d-failed', giveUp, { once: true });
      // a slow first load must not keep the screen blank for ever
      setTimeout(() => { if (!window.IAI3D_READY) giveUp(); }, 15000);
    }
  }
`);

// ---------------------------------------------------------------- 3D wardrobe preview
// The wardrobe sheet shows the real 3D character in the chosen colour instead of
// the (not shipped) sprite sheet.
replaceOnce('bridge-wardrobe',
  "    profileSprite(p).then(src=>{if(seq===previewSeq)$('wardrobeImage').src=src;});",
  "    if (FX3D.ok() && FX3D.ok().preview(p)) return;\n    profileSprite(p).then(src=>{if(seq===previewSeq)$('wardrobeImage').src=src;});");

// ---------------------------------------------------------------- victory: 3D zanshin instead of the sprite dance
after('bridge-victory', "  function startVictoryDance(winner){\n",
`    if (FX3D.ok() && FX3D.ok().active) {
      // 3D: the stage keeps the winning fighter standing in zanshin
      const p1w = winner === 'p1';
      const profile = p1w ? (G.profile || { fighter: 'samurai', armor: 'blue' })
        : (G.cpuProfile || { fighter: 'samurai', armor: 'red' });
      ['singleSlashBtn', 'p1SlashBtn', 'p2SlashBtn'].forEach(id => $(id).classList.add('locked-out'));
      document.querySelectorAll('.modal.show').forEach(m => m.classList.remove('show'));
      clearVictoryFx();
      const seq = danceSerial;
      Audio1.stopBgm(); Audio1.win(0.055);
      if ($('voiceCheckStatus')) $('voiceCheckStatus').textContent = '';
      Voice1.play(profile.fighter);
      T.set(() => {
        if (seq !== danceSerial || !G.celebrating) return;
        G.celebrating = false; T.clear(); clearVictoryFx();
        $('battleScreen').classList.add('active'); Audio1.syncBgm(); showVictory();
      }, 2900);
      return;
    }
`);

// ---------------------------------------------------------------- helpers + module boot
replaceOnce('helpers', "  function goTitle() {\n",
`  /* ---- 3D duel stage bridge (see js/stage3d.js) ---- */
  const FX3D = (fn, arg) => {
    try {
      const s = window.IAI_STAGE;
      if (!s || !s.ready) return undefined;
      // title / opening / clash decide for themselves whether they are on screen
      const always = fn === 'show' || fn === 'hide' || fn === 'title' || fn === 'opening' || fn === 'clash';
      if (!always && !s.active) return undefined;
      return typeof s[fn] === 'function' ? s[fn](arg) : undefined;
    } catch (err) {
      try { console.warn('[IAI3D]', err); } catch (_) {}
      return undefined;
    }
  };
  // The stage loads after the app: when it is ready, put it behind whichever
  // screen the player is looking at (the opening, or the title).
  window.addEventListener('iai3d-ready', () => {
    try {
      const op = $('opening');
      const playing = op && !op.classList.contains('gone') && op.style.display !== 'none';
      if (playing) FX3D('opening', stage3dCast());
      else if ($('titleScreen').classList.contains('active')) FX3D('title', stage3dCast());
    } catch (_) {}
  });
  FX3D.ok = () => { try { const s = window.IAI_STAGE; return s && s.ready ? s : null; } catch (_) { return null; } };
  // Who is on the stage: exactly the two drawings the app would have shown.
  function stage3dCast() {
    const me = G.profile || { fighter: 'samurai', armor: 'blue' };
    if (isMultiMatch() && G.parts.length) {
      return G.parts.map((p, i) => ({
        fighter: p.fighter || (i % 2 === 0 ? 'samurai' : 'kunoichi'),
        armor: p.armor || (i === 0 ? me.armor : ['red', 'green', 'gold'][i - 1] || 'red'),
      }));
    }
    const foe = G.cpuProfile || { fighter: 'samurai', armor: 'red' };
    return [
      { fighter: me.fighter, armor: me.armor },
      { fighter: foe.fighter, armor: foe.armor },
    ];
  }
  // One round, in the stage's terms. The verdict itself is already decided above.
  function stage3dRound(side, decided, winnerIndex) {
    const last = G.last || {};
    const foul = !!last.foul;
    if (isMultiMatch()) {
      const winner = (typeof winnerIndex === 'number' && winnerIndex >= 0) ? winnerIndex
        : (typeof last.proWinner === 'number' ? last.proWinner : -1);
      return {
        winner,
        times: G.parts.map(p => p.rt),
        foulBy: -1,
        allFoul: !!(last.allFoul || (foul && !G.parts.some(p => typeof p.rt === 'number'))),
        final: !!decided,
      };
    }
    return {
      winner: side === 'p1' ? 0 : side === 'p2' ? 1 : -1,
      times: [G.p1Rt, G.p2Rt],
      foulBy: last.foulBy === 'p1' ? 0 : last.foulBy === 'p2' ? 1 : -1,
      allFoul: !!last.allFoul,
      final: !!decided,
    };
  }

  function goTitle() {
`);

replaceOnce('module-boot', '</body>',
`<script>
  // From the first painted frame this page is the 3D build: the old 2D shrine
  // ground and the 2D opening figures stay hidden until WebGL proves unavailable.
  document.documentElement.classList.add('iai3d-boot');
  // The 3D build ships no per-colour sprite sheets; the fallback is one drawing.
  window.IAI3D_SPRITES = false;
  // The 3D stage is optional: if WebGL or the models fail, the app keeps a
  // working 2D display and everything else works exactly as before.
  window.IAI3D_BOOT = import('./js/stage3d.js').then((m) => {
    const stage = new m.Stage3D({ canvas: document.getElementById('stage3d') });
    window.IAI_STAGE = stage;
    return stage.load().then(() => {
      window.IAI3D_READY = true;
      document.documentElement.classList.remove('iai3d-boot');
      try { window.dispatchEvent(new Event('iai3d-ready')); } catch (_) {}
      return stage;
    });
  }).catch((err) => {
    console.warn('[IAI3D] 3D stage unavailable, keeping the 2D display:', err && err.message);
    window.IAI3D_READY = false;
    window.IAI3D_FAILED = true;
    try { window.dispatchEvent(new Event('iai3d-failed')); } catch (_) {}
    return null;
  });
</script>
</body>`);

fs.writeFileSync(OUT, html);

// ---------------------------------------------------------------- assets
const COPY = [
  'assets/bg-shrine.webp', 'assets/title-brush.webp',
  'assets/samurai-blue.webp', 'assets/samurai-red.webp',
  'assets/cue-wait.svg', 'assets/cue-strike.svg', 'assets/cue-point.svg',
  'assets/brush', 'assets/fonts', 'assets/scenes', 'assets/voices',
];
let copied = 0;
function copyTree(from, to) {
  const st = fs.statSync(from);
  if (st.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) copyTree(path.join(from, name), path.join(to, name));
    return;
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  copied++;
}
for (const rel of COPY) {
  const from = path.join(ROOT, rel);
  if (!fs.existsSync(from)) throw new Error('missing asset ' + rel);
  copyTree(from, path.join(ROOT, '3d-proto', rel));
}

// ---------------------------------------------------------------- www/ (the app bundle)
// The native apps ship this same 3D build — the real app plus the moonlit stage.
// `npm run www` (iOS TestFlight / Android Play) goes through here, so what is
// tested in the browser is exactly what lands in the store build.
const WWW = path.join(ROOT, 'www');
fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });
fs.copyFileSync(OUT, path.join(WWW, 'index.html'));
for (const dir of ['js', 'vendor', 'assets']) {
  fs.cpSync(path.join(ROOT, '3d-proto', dir), path.join(WWW, dir), { recursive: true });
}
// not referenced by the page, but the store workflows expect the icons
for (const icon of ['assets/icon-1024.png', 'assets/icon.png']) {
  const from = path.join(ROOT, icon);
  if (fs.existsSync(from)) fs.copyFileSync(from, path.join(WWW, icon));
}

// every asset the shipped page names must really be in the bundle
{
  const page = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  const refs = new Set();
  for (const m of page.matchAll(/['"(](assets\/[A-Za-z0-9_./-]+)/g)) refs.add(m[1]);
  const missing = [...refs]
    .filter((r) => !r.endsWith('/') && !r.startsWith('assets/fighters/'))
    .filter((r) => !fs.existsSync(path.join(WWW, r)));
  if (missing.length) throw new Error('www is missing: ' + missing.join(', '));
  for (const f of ['js/stage3d.js', 'vendor/three.module.js', 'assets/samurai.glb']) {
    if (!fs.existsSync(path.join(WWW, f))) throw new Error('www is missing ' + f);
  }
}

console.log(`wrote www/ (3D build) from ${path.relative(ROOT, OUT)}`);
console.log(`wrote ${path.relative(ROOT, OUT)} with ${applied.length} hooks and ${copied} assets:`);
console.log('  ' + applied.join(', '));
