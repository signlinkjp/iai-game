import * as THREE from '../vendor/three.module.js';

// ============================================================================
// Moonlit Japanese duel ground — procedural, low draw-call, iPhone friendly.
// ============================================================================

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  return renderer;
}

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

// ============================================================================
// Four duelling grounds. One is drawn per match at random (no UI): the stage
// only swaps sky, fog, light, ground, props and particles — no extra assets.
// ============================================================================
export const STAGES = ['moon', 'sakura', 'snow', 'dawn'];
export const STAGE_NAMES = {
  moon: '月夜の竹林神社',
  sakura: '桜吹雪の夕暮れ',
  snow: '雪夜の境',
  dawn: '霧の暁',
};

const THEMES = {
  // 1) 月夜の竹林神社 — the standing ground: full moon, torii, bamboo, lanterns
  moon: {
    sky: { top: 0x04060d, mid: 0x101a31, hor: 0x2c3149, warm: 0x4a3a40 },
    fog: { color: 0x101828, density: 0.030 },
    exposure: 1.12,
    hemi: { sky: 0x93a7c9, ground: 0x241c15, intensity: 1.02 },
    key: { color: 0xbdd2ff, intensity: 2.55, pos: [-4.5, 8.5, 7.5] },
    rim: { color: 0x6f8cff, intensity: 1.65 },
    fill: { color: 0xffc793, intensity: 0.55 },
    moon: { visible: true, color: 0xfff4dc, pos: [0.95, 5.15, -31], radius: 1.55, halo: 0xbfd4ff, haloOpacity: 0.5 },
    sun: { visible: false },
    stars: 0.55,
    clouds: { colors: [0x4a5574, 0x3a4360, 0x3a4360], opacity: 0.55 },
    ground: { color: 0x8b8375, platform: 0xc0b5a1, rim: 0x26262a, blocks: 0x4a4a4c },
    wood: { torii: 0x24100f, grove: 0x22301f, pine: 0x16211a, branch: 0x101a14 },
    lantern: { stone: 0x585a58, flame: 0xffc47a, glow: 0xffa860, light: 0xffa860, intensity: 11 },
    pool: { moon: 0.20, lamp: 0.42 },
    mist: { color: 0xaebbe0, opacity: 0.20 },
    petals: { count: 90, color: 0xffd9e4, opacity: 0.9, fall: [0.20, 0.40], drift: 1 },
    snow: 0,
    fireflies: 0.85,
    cherry: 0,
    snowCaps: false,
    blade: 1.5,
  },
  // 2) 桜吹雪の夕暮れ — crimson to violet sky, lanterns, a storm of petals
  sakura: {
    sky: { top: 0x2a163c, mid: 0x6d2a52, hor: 0xff9a5e, warm: 0xff6a3d },
    fog: { color: 0x5c2f46, density: 0.026 },
    exposure: 1.18,
    hemi: { sky: 0xffc398, ground: 0x2a1622, intensity: 1.08 },
    key: { color: 0xffd0a4, intensity: 2.45, pos: [-5.0, 6.4, 7.5] },
    rim: { color: 0x9a5cff, intensity: 1.30 },
    fill: { color: 0xff9a5c, intensity: 1.30 },
    moon: { visible: false },
    sun: { visible: true, color: 0xffb070, pos: [-6.4, 2.5, -33], radius: 3.2, halo: 0xff8a4a, haloOpacity: 0.55 },
    stars: 0,
    clouds: { colors: [0x8a4a5e, 0x6a3a55, 0x5a3050], opacity: 0.5 },
    ground: { color: 0x8a6a5e, platform: 0xb08c76, rim: 0x2a1c22, blocks: 0x4a3838 },
    wood: { torii: 0x2a1013, grove: 0x35202a, pine: 0x24161c, branch: 0x1a1014 },
    lantern: { stone: 0x6a5a54, flame: 0xffd08a, glow: 0xffa860, light: 0xffa860, intensity: 15 },
    pool: { moon: 0.08, lamp: 0.55 },
    mist: { color: 0xffc4a8, opacity: 0.15 },
    petals: { count: 210, color: 0xffd0e0, opacity: 0.95, fall: [0.30, 0.58], drift: 1.6 },
    snow: 0,
    fireflies: 0.55,
    cherry: 1,
    snowCaps: false,
    blade: 1.5,
  },
  // 3) 雪夜の境 — winter night, snow-covered ground, falling snow, cold light
  snow: {
    sky: { top: 0x060b14, mid: 0x18283f, hor: 0x8fa9c4, warm: 0x6a86a8 },
    fog: { color: 0x9fb4c8, density: 0.042 },
    exposure: 1.06,
    hemi: { sky: 0xd6e6ff, ground: 0x27313f, intensity: 1.25 },
    key: { color: 0xd8e8ff, intensity: 2.30, pos: [-3.5, 7.8, 6.5] },
    rim: { color: 0x6fa8ff, intensity: 2.00 },
    fill: { color: 0xa8c0d8, intensity: 0.45 },
    moon: { visible: true, color: 0xeaf4ff, pos: [2.4, 5.4, -33], radius: 1.25, halo: 0xbfe0ff, haloOpacity: 0.62 },
    sun: { visible: false },
    stars: 0.42,
    clouds: { colors: [0x51647e, 0x445568, 0x445568], opacity: 0.42 },
    ground: { color: 0xdfe9f5, platform: 0xe8f1fb, rim: 0x5a6b7c, blocks: 0x8a98a6 },
    wood: { torii: 0x2b3540, grove: 0x5d7484, pine: 0x40566a, branch: 0x2c3e52 },
    lantern: { stone: 0x8a97a3, flame: 0xffd6a0, glow: 0xffb98a, light: 0xffb070, intensity: 7 },
    pool: { moon: 0.16, lamp: 0.30 },
    mist: { color: 0xbcd0e4, opacity: 0.26 },
    petals: { count: 0 },
    snow: 520,
    fireflies: 0,
    cherry: 0,
    snowCaps: true,
    blade: 1.6,
  },
  // 4) 霧の暁 — the hour before dawn: gold sky, morning fog, cool light
  dawn: {
    sky: { top: 0x1a2748, mid: 0x6b5a86, hor: 0xffd08a, warm: 0xffb066 },
    fog: { color: 0xd8c3bf, density: 0.048 },
    exposure: 1.16,
    hemi: { sky: 0xffe0c0, ground: 0x3a3340, intensity: 1.22 },
    key: { color: 0xffe2b0, intensity: 2.60, pos: [-6.0, 4.8, 6.0] },
    rim: { color: 0xffc98a, intensity: 1.70 },
    fill: { color: 0x9fb8d8, intensity: 0.40 },
    moon: { visible: false },
    sun: { visible: true, color: 0xffd9a0, pos: [-3.4, 2.6, -34], radius: 4.0, halo: 0xffb070, haloOpacity: 0.9 },
    stars: 0,
    clouds: { colors: [0xc09a92, 0xa08680, 0xa08680], opacity: 0.35 },
    ground: { color: 0x9a8f88, platform: 0xc0b3a2, rim: 0x3a3438, blocks: 0x5a5450 },
    wood: { torii: 0x2a1f22, grove: 0x2e3a34, pine: 0x22302a, branch: 0x1a2420 },
    lantern: { stone: 0x6a6660, flame: 0xffd8a0, glow: 0xffb070, light: 0xffb070, intensity: 6 },
    pool: { moon: 0.10, lamp: 0.25 },
    mist: { color: 0xf0dfc8, opacity: 0.32 },
    petals: { count: 46, color: 0xffe0e8, opacity: 0.75, fall: [0.16, 0.30], drift: 0.7 },
    snow: 0,
    fireflies: 0.25,
    cherry: 0,
    snowCaps: false,
    blade: 1.45,
  },
};

function cvs(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function tex(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
  }
  return t;
}

// ---------------------------------------------------------------- textures
function stoneTexture() {
  const S = 512;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#46403a';
  g.fillRect(0, 0, S, S);

  // irregular flagstone rows (seamless vertically by wrapping)
  let y = 0;
  let row = 0;
  while (y < S) {
    const rh = 84 + ((row * 37) % 36);
    let x = -((row * 137) % 180);
    while (x < S) {
      const w = 120 + ((x * 53 + row * 29) % 90);
      const px = x + 3, py = y + 3, pw = w - 6, ph = rh - 6;
      const l = 66 + ((x * 13 + row * 47) % 24);
      const warm = 10 + ((x + row * 17) % 3) * 4;
      g.fillStyle = `rgb(${l + warm},${l + warm - 7},${l - 12})`;
      g.beginPath();
      const rr = 5;
      const x0 = px, x1 = px + pw, y0 = py, y1 = py + ph;
      g.moveTo(x0 + rr, y0); g.lineTo(x1 - rr, y0); g.quadraticCurveTo(x1, y0, x1, y0 + rr);
      g.lineTo(x1, y1 - rr); g.quadraticCurveTo(x1, y1, x1 - rr, y1);
      g.lineTo(x0 + rr, y1); g.quadraticCurveTo(x0, y1, x0, y1 - rr);
      g.lineTo(x0, y0 + rr); g.quadraticCurveTo(x0, y0, x0 + rr, y0);
      g.fill();
      // top-light bevel
      g.fillStyle = 'rgba(255,255,255,.038)';
      g.fillRect(px + 4, py + 2, pw - 8, 2);
      g.fillStyle = 'rgba(0,0,0,.14)';
      g.fillRect(px + 4, py + ph - 3, pw - 8, 2);
      // speckle
      for (let i = 0; i < 26; i++) {
        const v = Math.random() * 0.16;
        g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${v})` : `rgba(255,255,255,${v * 0.6})`;
        g.fillRect(px + Math.random() * pw, py + Math.random() * ph, 1 + Math.random() * 2, 1 + Math.random() * 2);
      }
      // hairline cracks
      if (Math.random() < 0.22) {
        g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1;
        g.beginPath();
        let cx = px + Math.random() * pw, cy = py + 2;
        g.moveTo(cx, cy);
        for (let k = 0; k < 4; k++) { cx += rnd(-9, 9); cy += rnd(5, 14); g.lineTo(cx, cy); }
        g.stroke();
      }
      x += w;
    }
    y += rh;
    row++;
  }
  // moss in joints
  g.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 260; i++) {
    const v = Math.random();
    g.fillStyle = `rgba(${40 + v * 30},${52 + v * 34},${34 + v * 20},.16)`;
    g.beginPath();
    g.ellipse(Math.random() * S, Math.random() * S, rnd(3, 14), rnd(2, 7), Math.random() * TAU, 0, TAU);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  // overall noise
  for (let i = 0; i < 9000; i++) {
    const v = Math.random() * 255;
    g.fillStyle = `rgba(${v},${v},${v},.035)`;
    g.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5);
  }
  return tex(c, 7);
}

function gravelTexture() {
  const S = 256;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#1d1c1c'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const v = 16 + Math.random() * 42;
    g.fillStyle = `rgb(${v + 3},${v + 1},${v})`;
    const s = Math.random() * 2.4 + 0.5;
    g.fillRect(Math.random() * S, Math.random() * S, s, s);
  }
  return tex(c, 26);
}

function skyDome() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x04060d) },
      uMid: { value: new THREE.Color(0x101a31) },
      uHor: { value: new THREE.Color(0x2c3149) },
      uWarm: { value: new THREE.Color(0x4a3a40) },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uWarm; varying vec3 vP;
      void main(){
        vec3 n = normalize(vP);
        float h = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 c = mix(uHor, uMid, smoothstep(0.50, 0.66, h));
        c = mix(c, uTop, smoothstep(0.66, 0.96, h));
        // faint warm band sitting on the treeline, behind the torii
        float band = smoothstep(0.50, 0.545, h) * (1.0 - smoothstep(0.545, 0.60, h));
        c += uWarm * band * 0.55;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

function moonTexture() {
  const S = 256;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, S * 0.1, S / 2, S / 2, S * 0.5);
  rg.addColorStop(0, '#fffdf3');
  rg.addColorStop(0.72, '#f7f0dc');
  rg.addColorStop(1, '#e8dcc2');
  g.fillStyle = rg;
  g.beginPath(); g.arc(S / 2, S / 2, S * 0.49, 0, TAU); g.fill();
  // maria
  g.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * TAU, r = Math.random() * S * 0.30;
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const rr = rnd(6, 18);
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, 'rgba(210,204,190,.30)');
    gr.addColorStop(1, 'rgba(210,204,190,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  return tex(c);
}

function glowTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(210,225,255,.5)') {
  const S = 128;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, inner);
  rg.addColorStop(0.22, mid);
  rg.addColorStop(0.55, 'rgba(160,190,255,.10)');
  rg.addColorStop(1, 'rgba(140,170,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  return tex(c);
}

function shadowTexture() {
  const S = 128;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  rg.addColorStop(0, 'rgba(0,0,0,.80)');
  rg.addColorStop(0.5, 'rgba(0,0,0,.38)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  return tex(c);
}

function poolTexture(rgb = '255,170,90') {
  const S = 128;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  rg.addColorStop(0, `rgba(${rgb},.55)`);
  rg.addColorStop(0.4, `rgba(${rgb},.20)`);
  rg.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  return tex(c);
}

function morningMistTexture() {
  const S = 256;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * S, y = S * 0.5 + rnd(-26, 26);
    const r = rnd(24, 74);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(190,205,235,.18)');
    gr.addColorStop(1, 'rgba(190,205,235,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  return tex(c);
}

function bambooTexture() {
  const W = 512, H = 512;
  const c = cvs(W, H);
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  const culms = [];
  const n = 22;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * (W / n) + rnd(-6, 6);
    const w = rnd(3.4, 9.5);
    const lean = rnd(-18, 18);
    culms.push({ x, w, lean, shade: rnd(0.5, 1.0) });
  }
  for (const b of culms) {
    const topX = b.x + b.lean;
    const gr = g.createLinearGradient(b.x - b.w, 0, b.x + b.w, 0);
    gr.addColorStop(0, `rgba(6,13,10,${0.98 * b.shade})`);
    gr.addColorStop(0.42, `rgba(22,36,26,${0.98 * b.shade})`);
    gr.addColorStop(0.65, `rgba(44,62,42,${0.92 * b.shade})`);
    gr.addColorStop(1, `rgba(5,10,8,${0.98 * b.shade})`);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(b.x - b.w / 2, H);
    g.lineTo(topX - b.w * 0.32, 0);
    g.lineTo(topX + b.w * 0.32, 0);
    g.lineTo(b.x + b.w / 2, H);
    g.closePath(); g.fill();
    g.strokeStyle = `rgba(120,138,104,${0.30 * b.shade})`;
    g.lineWidth = 1.6;
    for (let y = H - rnd(16, 50); y > 0; y -= rnd(44, 72)) {
      const t = 1 - y / H;
      const xx = b.x + b.lean * t;
      g.beginPath(); g.moveTo(xx - b.w * 0.55, y); g.lineTo(xx + b.w * 0.55, y); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.35)';
      g.beginPath(); g.moveTo(xx - b.w * 0.5, y + 2.4); g.lineTo(xx + b.w * 0.5, y + 2.4); g.stroke();
      g.strokeStyle = `rgba(120,138,104,${0.30 * b.shade})`;
    }
  }
  // fine leaf sprays distributed along the culms
  const leaf = (x, y, rot, len, wid, alpha) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    const gr = g.createLinearGradient(0, 0, len, 0);
    gr.addColorStop(0, `rgba(9,19,13,${alpha})`);
    gr.addColorStop(1, `rgba(46,64,44,${alpha * 0.85})`);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.5, -wid, len, 0);
    g.quadraticCurveTo(len * 0.5, wid, 0, 0);
    g.fill();
    g.restore();
  };
  for (const b of culms) {
    for (let k = 0; k < 7; k++) {
      const y = rnd(H * 0.05, H * 0.72);
      const t = 1 - y / H;
      const x0 = b.x + b.lean * t;
      const side = Math.random() < 0.5 ? -1 : 1;
      const bl = rnd(10, 26);
      g.strokeStyle = `rgba(14,24,17,${0.9 * b.shade})`;
      g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x0, y);
      g.quadraticCurveTo(x0 + side * bl * 0.5, y - 5, x0 + side * bl, y - 9);
      g.stroke();
      for (let j = 0; j < 6; j++) {
        const lx = x0 + side * bl * rnd(0.3, 1.05);
        const ly = y - rnd(0, 12);
        const len = rnd(6, 15);
        leaf(lx, ly, rnd(-2.0, -0.4) * side + rnd(-0.4, 0.4), len, rnd(0.9, 2.1), 0.92);
      }
    }
  }
  return tex(c);
}

function ridgeTexture() {
  const W = 512, H = 160;
  const c = cvs(W, H);
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#0b1220';
  g.beginPath();
  g.moveTo(0, H);
  let y = H * 0.55;
  for (let x = 0; x <= W; x += 16) {
    y += rnd(-7, 7);
    y = Math.max(H * 0.30, Math.min(H * 0.72, y));
    g.lineTo(x, y);
  }
  g.lineTo(W, H); g.closePath(); g.fill();
  // a few pine crowns on the ridge
  g.fillStyle = '#0a101a';
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * W, yy = rnd(H * 0.34, H * 0.6);
    g.beginPath(); g.ellipse(x, yy, rnd(6, 16), rnd(8, 18), 0, 0, TAU); g.fill();
  }
  return tex(c);
}

function cloudTexture() {
  const W = 256, H = 128;
  const c = cvs(W, H);
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) {
    const x = rnd(10, W - 10), y = H * 0.5 + rnd(-24, 24);
    const r = rnd(14, 46);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(196,206,230,.16)');
    gr.addColorStop(1, 'rgba(196,206,230,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  return tex(c);
}

function petalTexture() {
  const S = 64;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  const gr = g.createLinearGradient(0, -22, 0, 22);
  gr.addColorStop(0, 'rgba(255,225,235,.98)');
  gr.addColorStop(0.55, 'rgba(255,183,204,.95)');
  gr.addColorStop(1, 'rgba(232,138,168,.9)');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(0, 23);
  g.bezierCurveTo(-20, 8, -18, -18, 0, -26);
  g.bezierCurveTo(18, -18, 20, 8, 0, 23);
  g.closePath(); g.fill();
  // notch
  g.fillStyle = 'rgba(0,0,0,0)';
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.moveTo(-5, 22); g.lineTo(0, 12); g.lineTo(6, 22); g.closePath(); g.fill();
  g.globalCompositeOperation = 'source-over';
  return tex(c);
}

function snowTexture() {
  const S = 512;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#eef5fd';
  g.fillRect(0, 0, S, S);
  // wind-packed drifts: soft blue-grey shading and a few sparkles
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * S, y = Math.random() * S;
    const r = rnd(12, 70);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const cool = Math.random() < 0.6;
    gr.addColorStop(0, cool ? 'rgba(178,200,228,.16)' : 'rgba(255,255,255,.22)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  for (let i = 0; i < 2600; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.5 ? 'rgba(255,255,255,.55)' : 'rgba(150,175,205,.22)';
    const s = Math.random() * 1.7 + 0.4;
    g.fillRect(Math.random() * S, Math.random() * S, s, s);
  }
  return tex(c, 9);
}

function cherryTexture() {
  const W = 512, H = 512;
  const c = cvs(W, H);
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  const baseX = W * 0.46;
  // trunk and limbs
  g.strokeStyle = '#241318';
  g.lineCap = 'round';
  const limb = (x0, y0, x1, y1, w) => {
    g.lineWidth = w;
    g.beginPath(); g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2 + rnd(-26, 26), (y0 + y1) / 2, x1, y1);
    g.stroke();
  };
  limb(baseX, H, baseX + 6, H * 0.48, 34);
  for (let i = 0; i < 6; i++) {
    const sx = baseX + rnd(-8, 8), sy = H * (0.42 + i * 0.05);
    limb(sx, sy, sx + rnd(-150, 150), sy - rnd(60, 130), rnd(9, 16));
  }
  // blossom canopy: clustered soft pink clouds
  const bloom = (x, y, r, a) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,214,228,${a})`);
    gr.addColorStop(0.55, `rgba(246,166,196,${a * 0.8})`);
    gr.addColorStop(1, 'rgba(236,140,178,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  };
  for (let i = 0; i < 150; i++) {
    const a = Math.random() * TAU;
    const rr = Math.pow(Math.random(), 0.6);
    const x = baseX + Math.cos(a) * rr * W * 0.46;
    const y = H * 0.30 + Math.sin(a) * rr * H * 0.24;
    bloom(x, y, rnd(16, 46), 0.55);
  }
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * TAU;
    const rr = Math.pow(Math.random(), 0.5);
    const x = baseX + Math.cos(a) * rr * W * 0.42;
    const y = H * 0.32 + Math.sin(a) * rr * H * 0.21;
    g.fillStyle = `rgba(255,${200 + Math.random() * 40 | 0},${222 + Math.random() * 30 | 0},.8)`;
    g.beginPath(); g.arc(x, y, rnd(1.6, 4.2), 0, TAU); g.fill();
  }
  return tex(c);
}

function flakeTexture() {
  const S = 64;
  const c = cvs(S, S);
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.45, 'rgba(244,250,255,.75)');
  rg.addColorStop(1, 'rgba(230,242,255,0)');
  g.fillStyle = rg;
  g.beginPath(); g.arc(32, 32, 30, 0, TAU); g.fill();
  return tex(c);
}
function mergeGeos(list) {
  // simple merge for non-indexed/indexed BufferGeometry with position+normal+uv
  let total = 0, itotal = 0;
  for (const g of list) {
    total += g.attributes.position.count;
    itotal += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const idx = new Uint32Array(itotal);
  let vo = 0, io = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    pos.set(p.array, vo * 3);
    if (n) nor.set(n.array, vo * 3);
    if (u) uv.set(u.array, vo * 2);
    const gi = g.index ? g.index.array : null;
    if (gi) { for (let i = 0; i < gi.length; i++) idx[io++] = gi[i] + vo; }
    else { for (let i = 0; i < p.count; i++) idx[io++] = i + vo; }
    vo += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

function xform(geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  g.applyMatrix4(m);
  return g;
}

function toriiGeometry(H = 5.0, span = 4.4) {
  const parts = [];
  const beam = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const p = (r, h) => new THREE.CylinderGeometry(r * 0.92, r, h, 10);
  // pillars (slight inward lean)
  parts.push(xform(p(0.20, H), -span / 2, H / 2, 0, 0, 0, 0.045));
  parts.push(xform(p(0.20, H), span / 2, H / 2, 0, 0, 0, -0.045));
  // nuki (lower beam)
  parts.push(xform(beam(span + 1.0, 0.24, 0.30), 0, H * 0.72, 0));
  // shimaki + kasagi (top double beam)
  parts.push(xform(beam(span + 1.35, 0.20, 0.42), 0, H * 0.905, 0));
  const kasagi = new THREE.BoxGeometry(span + 2.0, 0.24, 0.56);
  // lift the ends of the top beam
  {
    const pos = kasagi.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setY(i, pos.getY(i) + Math.pow(Math.abs(x) / (span / 2 + 1), 2) * 0.22);
    }
    kasagi.computeVertexNormals();
  }
  parts.push(xform(kasagi, 0, H * 0.985, 0));
  // gakuzuka (central plaque)
  parts.push(xform(beam(0.36, 0.9, 0.18), 0, H * 0.82, 0.06));
  // base stones
  parts.push(xform(new THREE.CylinderGeometry(0.34, 0.42, 0.34, 10), -span / 2, 0.17, 0));
  parts.push(xform(new THREE.CylinderGeometry(0.34, 0.42, 0.34, 10), span / 2, 0.17, 0));
  return mergeGeos(parts);
}

function lanternGeometry() {
  const parts = [];
  parts.push(xform(new THREE.CylinderGeometry(0.34, 0.40, 0.16, 8), 0, 0.08, 0));
  parts.push(xform(new THREE.CylinderGeometry(0.13, 0.16, 0.78, 10), 0, 0.55, 0));
  parts.push(xform(new THREE.CylinderGeometry(0.26, 0.20, 0.14, 8), 0, 1.00, 0));
  // light chamber: four corner posts, open in between
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    parts.push(xform(new THREE.BoxGeometry(0.055, 0.36, 0.055), sx * 0.155, 1.25, sz * 0.155));
  }
  parts.push(xform(new THREE.BoxGeometry(0.40, 0.05, 0.40), 0, 1.435, 0));
  parts.push(xform(new THREE.ConeGeometry(0.48, 0.30, 4), 0, 1.60, 0, 0, Math.PI / 4));
  parts.push(xform(new THREE.SphereGeometry(0.075, 8, 6), 0, 1.79, 0));
  return mergeGeos(parts);
}

// ---------------------------------------------------------------- world
export function buildWorld(scene, renderer, initial = 'moon') {
  let starField = null;
  let blockMat = null;
  let themeId = initial;
  // environment reflection (tiny PMREM)
  const envC = cvs(256, 128);
  {
    const g = envC.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#0b1222');
    grad.addColorStop(0.48, '#2c3a56');
    grad.addColorStop(0.56, '#4a4038');
    grad.addColorStop(0.75, '#1a1512');
    grad.addColorStop(1, '#070605');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
    const rg = g.createRadialGradient(66, 70, 2, 66, 70, 40);
    rg.addColorStop(0, 'rgba(255,182,110,.85)');
    rg.addColorStop(1, 'rgba(255,182,110,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 128);
    const rg2 = g.createRadialGradient(190, 34, 2, 190, 34, 50);
    rg2.addColorStop(0, 'rgba(180,205,255,.9)');
    rg2.addColorStop(1, 'rgba(180,205,255,0)');
    g.fillStyle = rg2; g.fillRect(0, 0, 256, 128);
  }
  const envTex = new THREE.CanvasTexture(envC);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(envTex).texture;
  pmrem.dispose();
  envTex.dispose();

  scene.environment = env;

  // fog: deep indigo, dense enough to fade the grove
  scene.fog = new THREE.FogExp2(0x101828, 0.030);

  // ---- sky dome
  const skyMat = skyDome();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 16), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // ---- stars
  {
    const N = 140;
    const pos = new Float32Array(N * 3);
    const size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * TAU;
      const el = Math.random() * 0.85 + 0.05;
      const r = 70;
      pos[i * 3] = Math.cos(a) * Math.cos(el) * r;
      pos[i * 3 + 1] = Math.sin(el) * r * 0.9 + 6;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(el) * r;
      size[i] = Math.random() * 1.6 + 0.4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xcfe0ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.55,
      depthWrite: false, fog: false,
    });
    const stars = new THREE.Points(g, starMat);
    stars.frustumCulled = false;
    stars.renderOrder = -9;
    scene.add(stars);
    starField = stars;
  }

  // ---- moon / sun + halos + clouds
  const moonMat = new THREE.MeshBasicMaterial({
    map: moonTexture(), color: 0xfff4dc, fog: false, transparent: true, toneMapped: false,
  });
  const moon = new THREE.Mesh(new THREE.CircleGeometry(1, 48), moonMat);
  moon.renderOrder = -8;
  scene.add(moon);

  const haloMat = new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,250,235,.95)', 'rgba(205,222,255,.42)'),
    color: 0xbfd4ff, transparent: true, opacity: 0.5, depthWrite: false, fog: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.renderOrder = -8;
  scene.add(halo);

  // the low sun of the sunset / dawn grounds
  const sunMat = new THREE.MeshBasicMaterial({
    map: moonTexture(), color: 0xffb070, fog: false, transparent: true, toneMapped: false, opacity: 0.95,
  });
  const sun = new THREE.Mesh(new THREE.CircleGeometry(1, 48), sunMat);
  sun.renderOrder = -8;
  sun.visible = false;
  scene.add(sun);
  const sunHaloMat = new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,225,180,.95)', 'rgba(255,150,80,.5)'),
    color: 0xff9a5c, transparent: true, opacity: 0.8, depthWrite: false, fog: false,
    blending: THREE.AdditiveBlending,
  });
  const sunHalo = new THREE.Sprite(sunHaloMat);
  sunHalo.renderOrder = -8;
  sunHalo.visible = false;
  scene.add(sunHalo);

  const cloudTex = cloudTexture();
  const cloudMats = [];
  const clouds = [];
  for (let i = 0; i < 3; i++) {
    const cm = new THREE.MeshBasicMaterial({
      map: cloudTex, transparent: true, opacity: 0.55, depthWrite: false,
      color: i === 0 ? 0x4a5574 : 0x3a4360, blending: THREE.NormalBlending, fog: false,
    });
    cloudMats.push(cm);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(46, 15), cm);
    m.position.set(-6 + i * 9, 5.4 + i * 1.7, -27 + i * 4);
    m.renderOrder = -7;
    scene.add(m);
    clouds.push(m);
  }

  // ---- ground: outer gravel + raised stone duel platform
  const groundMap = stoneTexture();
  groundMap.repeat.set(34, 34);
  const groundMat = new THREE.MeshStandardMaterial({ map: groundMap, color: 0x8b8375, roughness: 0.62, metalness: 0.04, envMap: env, envMapIntensity: 0.35 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.16;
  scene.add(ground);

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTexture(), color: 0xc0b5a1, roughness: 0.5, metalness: 0.05,
    envMap: env, envMapIntensity: 0.45,
  });
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(8.0, 8.15, 0.17, 64), stoneMat);
  platform.position.y = -0.085;
  scene.add(platform);

  // platform rim — darker stone ring
  const rimStone = new THREE.Mesh(
    new THREE.CylinderGeometry(8.12, 8.22, 0.20, 64, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x26262a, roughness: 0.85, metalness: 0.05, envMap: env, envMapIntensity: 0.2 }),
  );
  rimStone.position.y = -0.09;
  scene.add(rimStone);
  const rimMat = rimStone.material;

  // stone border blocks around the rim (8, low draw calls via merge)
  {
    const blocks = [];
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const b = new THREE.BoxGeometry(0.62, 0.30, 0.4);
      blocks.push(xform(b, Math.cos(a) * 8.22, 0.05, Math.sin(a) * 8.22, 0, -a + Math.PI / 2, 0));
    }
    const mesh = new THREE.Mesh(mergeGeos(blocks), new THREE.MeshStandardMaterial({
      color: 0x4a4a4c, roughness: 0.85, metalness: 0.04, envMap: env, envMapIntensity: 0.25,
    }));
    scene.add(mesh);
    blockMat = mesh.material;
  }

  // ---- snow cover (snow ground only): fallen snow on the platform and the yard
  const snowMat = new THREE.MeshStandardMaterial({
    map: snowTexture(), color: 0xe8f1fb, roughness: 0.86, metalness: 0.0,
    envMap: env, envMapIntensity: 0.30, bumpMap: groundMap, bumpScale: 0.035,
  });
  const capSnowMat = snowMat.clone();
  capSnowMat.map = groundMap;
  capSnowMat.color.set(0xe6f0fb);
  const snowCap = new THREE.Mesh(new THREE.CircleGeometry(8.05, 56), capSnowMat);
  snowCap.rotation.x = -Math.PI / 2;
  snowCap.position.y = 0.004;
  snowCap.visible = false;
  scene.add(snowCap);
  const yardSnow = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), snowMat.clone());
  yardSnow.material.map = groundMap;
  yardSnow.material.color.set(0xdfe9f5);
  yardSnow.rotation.x = -Math.PI / 2;
  yardSnow.position.y = -0.148;
  yardSnow.visible = false;
  scene.add(yardSnow);

  // moon pool on the stone
  const moonPoolMat = new THREE.MeshBasicMaterial({ map: poolTexture('160,180,235'), transparent: true, opacity: 0.20, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const moonPool = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), moonPoolMat);
  moonPool.rotation.x = -Math.PI / 2;
  moonPool.position.set(-0.6, 0.012, -1.2);
  moonPool.renderOrder = 1;
  scene.add(moonPool);

  // subtle wet reflection streaks (additive) — cheap fake
  const streakTex = (() => {
    const S = 128;
    const c = cvs(S, S);
    const g = c.getContext('2d');
    g.clearRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * S;
      const w = rnd(1.5, 5);
      const h = rnd(30, 120);
      const gr = g.createLinearGradient(0, 0, 0, S);
      gr.addColorStop(0, 'rgba(170,195,255,0)');
      gr.addColorStop(0.5, 'rgba(170,195,255,.16)');
      gr.addColorStop(1, 'rgba(170,195,255,0)');
      g.fillStyle = gr;
      g.fillRect(x, S / 2 - h / 2, w, h);
    }
    return tex(c);
  })();
  const streaks = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 10),
    new THREE.MeshBasicMaterial({ map: streakTex, transparent: true, opacity: 0.30, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  streaks.rotation.x = -Math.PI / 2;
  streaks.position.set(0, 0.014, 0.4);
  streaks.renderOrder = 1;
  scene.add(streaks);

  // ---- distant ridges, behind the shrine gate
  // ---- torii at the far end, framing the moon
  const toriiMat = new THREE.MeshStandardMaterial({
    color: 0x24100f, roughness: 0.8, metalness: 0.08, envMap: env, envMapIntensity: 0.3,
  });
  const torii = new THREE.Mesh(toriiGeometry(6.15, 5.6), toriiMat);
  torii.position.set(0, 0, -20);
  scene.add(torii);

  // distant second torii (small, left)
  const torii2 = new THREE.Mesh(toriiGeometry(5.1, 4.6), toriiMat);
  torii2.position.set(-13.5, 0, -26);
  torii2.scale.setScalar(0.85);
  torii2.rotation.y = 0.25;
  scene.add(torii2);

  // ---- stone lanterns
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0x585a58, roughness: 0.82, metalness: 0.04, envMap: env, envMapIntensity: 0.25,
  });  const lantGeo = lanternGeometry();
  const lantL = new THREE.Mesh(lantGeo, lanternMat);
  lantL.position.set(-2.35, 0, -5.6);
  lantL.rotation.y = 0.18;
  scene.add(lantL);
  const lantR = new THREE.Mesh(lantGeo, lanternMat);
  lantR.position.set(2.38, 0, -5.6);
  lantR.rotation.y = -0.12;
  scene.add(lantR);

  // warm light windows
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc47a, fog: false, toneMapped: false });
  const glowMat = new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,220,160,.95)', 'rgba(255,170,80,.4)'),
    color: 0xffa860, transparent: true, opacity: 0.9, depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flames = [];
  const lampPools = [];
  for (const p of [lantL.position, lantR.position]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.26, 0.235), flameMat);
    f.position.set(p.x, 1.25, p.z);
    scene.add(f);
    const s = new THREE.Sprite(glowMat.clone());
    s.position.set(p.x, 1.26, p.z);
    s.scale.setScalar(2.1);
    scene.add(s);
    flames.push(f, s);

    const poolMat = new THREE.MeshBasicMaterial({ map: poolTexture('255,166,92'), transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(p.x, 0.016, p.z + 0.1);
    pool.renderOrder = 1;
    scene.add(pool);
    lampPools.push(pool);
    }

  // ---- snow caps on the lantern roofs (snow ground only)
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.9, metalness: 0.0 });
  const caps = [];
  for (const p of [lantL.position, lantR.position]) {
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.50, 0.16, 4), capMat);
    cap.position.set(p.x, 1.735, p.z);
    cap.rotation.y = Math.PI / 4;
    cap.visible = false;
    scene.add(cap);
    caps.push(cap);
  }

  // ---- cherry trees for the sunset ground (two billboards, one texture)
  const cherryTex = cherryTexture();
  const cherryMat = new THREE.MeshBasicMaterial({
    map: cherryTex, transparent: true, alphaTest: 0.18, depthWrite: true,
    side: THREE.DoubleSide, color: 0xffc0d8, fog: true,
  });
  const cherries = [];
  for (const [x, z, ry, s] of [[-5.6, -14.5, 0.55, 1.0], [5.9, -16.5, -0.55, 0.9], [-1.2, -26, 0.2, 1.15]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 9.5), cherryMat);
    m.position.set(x, 4.0 * s - 0.2, z);
    m.rotation.y = ry;
    m.scale.setScalar(s);
    m.visible = false;
    scene.add(m);
    cherries.push(m);
  }

  // ---- bamboo grove (billboard layers, alpha-tested so fog & sort stay clean)
  const bambooTex = bambooTexture();
  const bambooMat = new THREE.MeshBasicMaterial({
    map: bambooTex, transparent: true, alphaTest: 0.22, depthWrite: true, side: THREE.DoubleSide,
    color: 0x2c3a30, fog: true,
  });
  const grove = [];
  const groveMats = [];
  const layerDef = [
    { x: -4.6, z: -16, w: 3.2, h: 9.2, ry: 0.50, s: 1.0 },
    { x: 4.7, z: -16, w: 3.2, h: 9.2, ry: -0.50, s: 0.95 },
    { x: -6.3, z: -24, w: 4.6, h: 11.5, ry: 0.62, s: 0.8 },
    { x: 6.4, z: -24, w: 4.6, h: 11.5, ry: -0.62, s: 0.8 },
  ];
  for (const L of layerDef) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L.w, L.h), bambooMat.clone());
    m.material.color = new THREE.Color(0x22301f).multiplyScalar(L.s * 0.9 + 0.12);
    m.position.set(L.x, L.h / 2 - 0.05, L.z);
    m.rotation.y = L.ry;
    scene.add(m);
    grove.push(m);
    groveMats.push({ mat: m.material, s: L.s });
  }

  // ---- pine silhouette, right side
  const pineMat = new THREE.MeshBasicMaterial({
    map: bambooTex, transparent: true, alphaTest: 0.3, depthWrite: true,
    color: 0x16211a, side: THREE.DoubleSide,
  });
  const pine = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 4.6), pineMat);
  pine.position.set(5.1, 2.4, -13.5);
  pine.rotation.y = -0.55;
  scene.add(pine);

  // ---- close pine branch overhanging the top-left corner
  const branchMat = new THREE.MeshBasicMaterial({
    map: bambooTex, transparent: true, alphaTest: 0.25, depthWrite: false,
    color: 0x101a14, side: THREE.DoubleSide,
  });
  const branch = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.6), branchMat);
  branch.position.set(-1.55, 3.35, 2.6);
  branch.rotation.set(0, 0.55, -0.35);
  branch.renderOrder = 3;
  scene.add(branch);

  // ---- low mist bands
  const mistTex = morningMistTexture();
  const mists = [];
  const mistMats = [];
  for (let i = 0; i < 3; i++) {
    const mm = new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: 0.20 - i * 0.03, depthWrite: false, color: 0xaebbe0, fog: false });
    mistMats.push(mm);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(34, 5.5), mm);
    m.position.set(0, 0.55 + i * 0.55, -8 + i * 3.6);
    m.renderOrder = 2;
    scene.add(m);
    mists.push(m);
  }

  // ---- falling sakura petals (single instanced draw call)
  const PET = 240;
  let petalCount = 90;
  const petalGeo = new THREE.PlaneGeometry(0.062, 0.082);
  const petalMat = new THREE.MeshBasicMaterial({
    map: petalTexture(), transparent: true, opacity: 0.9, depthWrite: false,
    side: THREE.DoubleSide, color: 0xffd9e4, fog: true,
  });
  const petals = new THREE.InstancedMesh(petalGeo, petalMat, PET);
  petals.count = petalCount;
  petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  petals.frustumCulled = false;
  petals.renderOrder = 4;
  scene.add(petals);
  const petalData = [];
  const _m4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _s = new THREE.Vector3(1, 1, 1);
  const _p = new THREE.Vector3();
  for (let i = 0; i < PET; i++) {
    petalData.push({
      x: rnd(-6.5, 6.5), y: rnd(0.4, 5.2), z: rnd(-7.5, 2.5),
      fall: rnd(0.20, 0.40), sp: Math.random(), sway: rnd(0.3, 1.1), phase: rnd(0, TAU),
      rx: rnd(0, TAU), ry: rnd(0, TAU), rz: rnd(0, TAU),
      wx: rnd(-1.6, 1.6), wy: rnd(-1.6, 1.6), wz: rnd(-1.2, 1.2),
    });
  }

  // ---- falling snow (snow ground): one instanced draw call, count 0 elsewhere
  const SNOW = 520;
  const flakeMat = new THREE.MeshBasicMaterial({
    map: flakeTexture(), transparent: true, opacity: 0.92, depthWrite: false,
    side: THREE.DoubleSide, color: 0xffffff, fog: true,
  });
  const flakes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.045, 0.045), flakeMat, SNOW);
  flakes.count = 0;
  flakes.visible = false;
  flakes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flakes.frustumCulled = false;
  flakes.renderOrder = 5;
  scene.add(flakes);
  const flakeData = [];
  for (let i = 0; i < SNOW; i++) {
    flakeData.push({
      x: rnd(-7.5, 7.5), y: rnd(0.2, 7.0), z: rnd(-8.5, 3.0),
      fall: rnd(0.42, 0.95), sway: rnd(0.25, 0.85), phase: rnd(0, TAU), size: rnd(0.6, 1.5),
      rx: rnd(0, TAU), ry: rnd(0, TAU), rz: rnd(0, TAU),
      wx: rnd(-1.2, 1.2), wy: rnd(-1.2, 1.2), wz: rnd(-1.0, 1.0),
    });
  }

  // ---- fireflies
  const FF = 22;
  const ffGeo = new THREE.BufferGeometry();
  const ffPos = new Float32Array(FF * 3);
  const ffData = [];
  for (let i = 0; i < FF; i++) {
    const d = {
      x: rnd(-4.5, 4.5), y: rnd(0.25, 2.0), z: rnd(-4.5, 1.8),
      ph: rnd(0, TAU), sp: rnd(0.3, 0.8), a: rnd(0.3, 0.9),
    };
    ffData.push(d);
    ffPos[i * 3] = d.x; ffPos[i * 3 + 1] = d.y; ffPos[i * 3 + 2] = d.z;
  }
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({
    map: glowTexture('rgba(255,230,150,1)', 'rgba(255,180,60,.55)'),
    color: 0xffc46a, size: 0.16, transparent: true, opacity: 0.85, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // ---- lights
  const hemi = new THREE.HemisphereLight(0x93a7c9, 0x241c15, 1.02);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xbdd2ff, 2.55);
  key.position.set(-4.5, 8.5, 7.5);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x6f8cff, 1.65);
  rim.position.set(3.5, 4.2, -8);
  scene.add(rim);

  const warmFill = new THREE.DirectionalLight(0xffc793, 0.55);
  warmFill.position.set(0, 2.2, 6);
  scene.add(warmFill);

  const lampL = new THREE.PointLight(0xffa860, 11, 9, 2.0);
  lampL.position.set(lantL.position.x, 1.35, lantL.position.z);
  scene.add(lampL);
  const lampR = new THREE.PointLight(0xffa860, 11, 9, 2.0);
  lampR.position.set(lantR.position.x, 1.35, lantR.position.z);
  scene.add(lampR);

  const shadowTex = shadowTexture();

  // ---------------------------------------------------------------- theme
  // One ground is picked per match. No new geometry is loaded: sky, fog, light,
  // colours and two particle systems do all the work.
  let lampBase = 11;
  let petalSpeed = [0.20, 0.40];
  let petalDrift = 1;
  let poolMoon = 0.20;
  const setTheme = (id) => {
    const t = THEMES[id] || THEMES.moon;
    themeId = THEMES[id] ? id : 'moon';

    // sky, fog, exposure
    skyMat.uniforms.uTop.value.set(t.sky.top);
    skyMat.uniforms.uMid.value.set(t.sky.mid);
    skyMat.uniforms.uHor.value.set(t.sky.hor);
    skyMat.uniforms.uWarm.value.set(t.sky.warm);
    scene.fog.color.set(t.fog.color);
    scene.fog.density = t.fog.density;
    renderer.toneMappingExposure = t.exposure;

    // lights
    hemi.color.set(t.hemi.sky);
    hemi.groundColor.set(t.hemi.ground);
    hemi.intensity = t.hemi.intensity;
    key.color.set(t.key.color);
    key.intensity = t.key.intensity;
    key.position.set(t.key.pos[0], t.key.pos[1], t.key.pos[2]);
    rim.color.set(t.rim.color);
    rim.intensity = t.rim.intensity;
    warmFill.color.set(t.fill.color);
    warmFill.intensity = t.fill.intensity;

    // moon / sun
    moon.visible = !!t.moon.visible;
    halo.visible = !!t.moon.visible;
    if (t.moon.visible) {
      moon.position.set(t.moon.pos[0], t.moon.pos[1], t.moon.pos[2]);
      moon.scale.setScalar(t.moon.radius);
      moon.lookAt(0, 1.2, 0);
      moonMat.color.set(t.moon.color);
      halo.position.copy(moon.position);
      halo.scale.setScalar(t.moon.radius * 13);
      haloMat.color.set(t.moon.halo);
      haloMat.opacity = t.moon.haloOpacity;
    }
    sun.visible = !!t.sun.visible;
    sunHalo.visible = !!t.sun.visible;
    if (t.sun.visible) {
      sun.position.set(t.sun.pos[0], t.sun.pos[1], t.sun.pos[2]);
      sun.scale.setScalar(t.sun.radius);
      sun.lookAt(0, 1.2, 0);
      sunMat.color.set(t.sun.color);
      sunHalo.position.copy(sun.position);
      sunHalo.scale.setScalar(t.sun.radius * 9);
      sunHaloMat.color.set(t.sun.halo);
      sunHaloMat.opacity = t.sun.haloOpacity;
    }
    if (starField) starField.material.opacity = t.stars;
    if (starField) starField.visible = t.stars > 0.01;

    // clouds
    cloudMats.forEach((m, i) => {
      m.color.set(t.clouds.colors[i] || t.clouds.colors[0]);
      m.opacity = t.clouds.opacity;
    });

    // ground and stone
    groundMat.color.set(t.ground.color);
    stoneMat.color.set(t.ground.platform);
    rimMat.color.set(t.ground.rim);
    if (blockMat) blockMat.color.set(t.ground.blocks);
    const snowy = t.snowCaps;
    snowCap.visible = snowy;
    yardSnow.visible = snowy;
    if (snowy) {
      groundMat.color.set(t.ground.color);
      groundMat.map = snowMat.map;
      groundMat.needsUpdate = true;
    } else {
      groundMat.map = groundMap;
      groundMat.needsUpdate = true;
    }

    // trees, torii, lanterns
    toriiMat.color.set(t.wood.torii);
    groveMats.forEach(({ mat, s }) => mat.color.set(t.wood.grove).multiplyScalar(s * 0.9 + 0.12));
    pineMat.color.set(t.wood.pine);
    branchMat.color.set(t.wood.branch);
    lanternMat.color.set(t.lantern.stone);
    flameMat.color.set(t.lantern.flame);
    flames.forEach((f) => {
      if (f.isSprite) f.material.color.set(t.lantern.glow);
      else f.material.color.set(t.lantern.flame);
    });
    lampPools.forEach((p) => { p.material.opacity = t.pool.lamp; });
    lampL.color.set(t.lantern.light);
    lampR.color.set(t.lantern.light);
    lampBase = t.lantern.intensity;
    lampL.intensity = lampBase;
    lampR.intensity = lampBase;
    caps.forEach((c) => {
      c.visible = t.snowCaps;
    });
    cherries.forEach((c) => { c.visible = t.cherry > 0; });
    cherryMat.opacity = t.cherry;

    // mist
    mistMats.forEach((m, i) => {
      m.color.set(t.mist.color);
      m.opacity = Math.max(0, t.mist.opacity - i * 0.03);
    });

    // particles
    petalCount = Math.min(PET, t.petals.count || 0);
    petals.count = petalCount;
    petals.visible = petalCount > 0;
    if (t.petals.color) petalMat.color.set(t.petals.color);
    if (t.petals.opacity != null) petalMat.opacity = t.petals.opacity;
    petalSpeed = t.petals.fall || [0.20, 0.40];
    petalDrift = t.petals.drift || 1;

    flakes.count = Math.min(SNOW, t.snow || 0);
    flakes.visible = flakes.count > 0;

    poolMoon = t.pool.moon;
    moonPool.material.opacity = poolMoon;

    // characters keep a cold gleam at phone size; snow/dawn lift the steel
    ffMat.opacity = t.fireflies > 0 ? 0.75 : 0;
    fireflies.visible = t.fireflies > 0.01;

    return t;
  };

  // ---------------------------------------------------------------- update
  const update = (time, dt) => {
    // petals
    for (let i = 0; i < petalCount; i++) {
      const d = petalData[i];
      const speed = petalSpeed[0] + (petalSpeed[1] - petalSpeed[0]) * d.sp;
      d.y -= speed * dt;
      d.x += Math.sin(time * d.sway + d.phase) * 0.22 * petalDrift * dt;
      d.z += Math.cos(time * d.sway * 0.8 + d.phase) * 0.14 * petalDrift * dt;
      if (d.y < 0.05) {
        d.y = rnd(4.4, 6.0); d.x = rnd(-6.5, 6.5); d.z = rnd(-7.5, 2.5);
      }
      d.rx += d.wx * dt; d.ry += d.wy * dt; d.rz += d.wz * dt;
      _e.set(d.rx, d.ry, d.rz);
      _q.setFromEuler(_e);
      _p.set(d.x, d.y, d.z);
      _m4.compose(_p, _q, _s);
      petals.setMatrixAt(i, _m4);
    }
    if (petalCount) petals.instanceMatrix.needsUpdate = true;

    // snow
    for (let i = 0; i < flakes.count; i++) {
      const d = flakeData[i];
      d.y -= d.fall * dt;
      d.x += Math.sin(time * d.sway + d.phase) * 0.26 * dt;
      d.z += Math.cos(time * d.sway * 0.7 + d.phase) * 0.16 * dt;
      if (d.y < 0.02) {
        d.y = rnd(5.6, 7.4); d.x = rnd(-7.5, 7.5); d.z = rnd(-8.5, 3.0);
      }
      d.rx += d.wx * 0.6 * dt; d.ry += d.wy * 0.6 * dt;
      _e.set(d.rx, d.ry, d.rz);
      _q.setFromEuler(_e);
      _p.set(d.x, d.y, d.z);
      _s.set(d.size, d.size, d.size);
      _m4.compose(_p, _q, _s);
      flakes.setMatrixAt(i, _m4);
    }
    if (flakes.count) flakes.instanceMatrix.needsUpdate = true;
    _s.set(1, 1, 1);

    // fireflies
    const fp = fireflies.geometry.attributes.position.array;
    for (let i = 0; i < FF; i++) {
      const d = ffData[i];
      fp[i * 3] = d.x + Math.sin(time * d.sp + d.ph) * 0.55;
      fp[i * 3 + 1] = d.y + Math.sin(time * d.sp * 1.7 + d.ph * 1.3) * 0.18;
      fp[i * 3 + 2] = d.z + Math.cos(time * d.sp * 0.8 + d.ph) * 0.45;
    }
    fireflies.geometry.attributes.position.needsUpdate = true;
    ffMat.opacity = 0.55 + Math.sin(time * 1.3) * 0.12;

    // lantern flicker
    const fl = 0.86 + Math.sin(time * 7.1) * 0.07 + Math.sin(time * 3.3 + 1.2) * 0.05;
    lampL.intensity = lampBase * fl;
    lampR.intensity = lampBase * fl;
    flames.forEach((f, i) => { if (f.isSprite) f.material.opacity = 0.72 * fl + (i % 2) * 0.05; });

    // clouds drift
    clouds.forEach((c, i) => {
      c.position.x += (0.20 + i * 0.05) * dt;
      if (c.position.x > 26) c.position.x = -26;
    });

    // mist drift
    mists.forEach((m, i) => {
      m.position.x = Math.sin(time * 0.06 + i) * 1.6;
    });

    // moon pool shimmer
    moonPool.material.opacity = poolMoon + Math.sin(time * 0.7) * 0.02;
  };

  setTheme(initial);

  return {
    env, shadowTex, update, setTheme,
    theme: () => themeId,
    moonPos: moon.position, torii, lanterns: [lantL, lantR],
  };
}
