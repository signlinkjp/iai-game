import * as THREE from '../vendor/three.module.js';

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  return renderer;
}

function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#05070f');
  grad.addColorStop(0.35, '#0b1220');
  grad.addColorStop(0.62, '#1a2437');
  grad.addColorStop(0.80, '#39405a');
  grad.addColorStop(0.92, '#6a5a63');
  grad.addColorStop(1.0, '#2a2228');
  g.fillStyle = grad; g.fillRect(0, 0, 32, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function envCanvas() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#121a2c');
  grad.addColorStop(0.45, '#33415c');
  grad.addColorStop(0.55, '#6b5a55');
  grad.addColorStop(0.7, '#241d1b');
  grad.addColorStop(1, '#0a0908');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
  // warm lantern smear
  const rg = g.createRadialGradient(60, 66, 2, 60, 66, 46);
  rg.addColorStop(0, 'rgba(255,190,120,0.9)');
  rg.addColorStop(1, 'rgba(255,190,120,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 256, 128);
  const rg2 = g.createRadialGradient(200, 40, 2, 200, 40, 56);
  rg2.addColorStop(0, 'rgba(170,200,255,0.85)');
  rg2.addColorStop(1, 'rgba(170,200,255,0)');
  g.fillStyle = rg2; g.fillRect(0, 0, 256, 128);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function groundTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#221f1c'; g.fillRect(0, 0, 512, 512);
  // gravel noise
  for (let i = 0; i < 24000; i++) {
    const v = 20 + Math.random() * 46;
    g.fillStyle = `rgba(${v + 10},${v + 6},${v},${0.35 + Math.random() * 0.5})`;
    const s = Math.random() * 2.4 + 0.4;
    g.fillRect(Math.random() * 512, Math.random() * 512, s, s);
  }
  // large stone slabs
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, w = 40 + Math.random() * 90, h = 28 + Math.random() * 60;
    g.fillStyle = `rgba(${52 + Math.random() * 24},${50 + Math.random() * 22},${46 + Math.random() * 20},0.5)`;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w, y + Math.random() * 6);
    g.lineTo(x + w - Math.random() * 6, y + h);
    g.lineTo(x + Math.random() * 6, y + h - Math.random() * 6);
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 9);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.25, 'rgba(210,225,255,0.55)');
  rg.addColorStop(1, 'rgba(180,200,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  rg.addColorStop(0, 'rgba(0,0,0,0.75)');
  rg.addColorStop(0.55, 'rgba(0,0,0,0.35)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildWorld(scene) {
  const pmrem = new THREE.PMREMGenerator(renderer0());
  const envTex = envCanvas();
  const env = pmrem.fromEquirectangular(envTex).texture;
  pmrem.dispose();

  scene.fog = new THREE.FogExp2(0x0c1220, 0.032);
  scene.background = skyTexture();
  scene.environment = env;

  // sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(70, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: new THREE.Color(0x05070f) }, uMid: { value: new THREE.Color(0x16203a) }, uBot: { value: new THREE.Color(0x2b2a38) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot; varying vec3 vP;
        void main(){
          float h = clamp(normalize(vP).y * 0.5 + 0.5, 0.0, 1.0);
          vec3 c = mix(uBot, uMid, smoothstep(0.42, 0.56, h));
          c = mix(c, uTop, smoothstep(0.55, 0.95, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  sky.frustumCulled = false;
  scene.add(sky);

  // moon
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(1.7, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff4dd, fog: false }),
  );
  moon.position.set(-8.5, 9.5, -26);
  moon.lookAt(0, 1, 0);
  scene.add(moon);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xaec6ff, transparent: true, opacity: 0.55, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  glow.position.copy(moon.position);
  glow.scale.setScalar(16);
  scene.add(glow);

  // ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60, 1, 1),
    new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 0.95, metalness: 0.0, color: 0xa39c93 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = false;
  scene.add(ground);

  // torii gates (silhouettes for depth)
  const toriiMat = new THREE.MeshStandardMaterial({ color: 0x1a1416, roughness: 0.9, metalness: 0.1 });
  const makeTorii = (x, z, s, rotY = 0) => {
    const g = new THREE.Group();
    const pillarGeo = new THREE.CylinderGeometry(0.16, 0.2, 4.6, 10);
    const p1 = new THREE.Mesh(pillarGeo, toriiMat); p1.position.set(-1.75, 2.3, 0);
    const p2 = new THREE.Mesh(pillarGeo, toriiMat); p2.position.set(1.75, 2.3, 0);
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.26, 0.34), toriiMat); beam1.position.set(0, 4.35, 0);
    const beam2 = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.2, 0.28), toriiMat); beam2.position.set(0, 3.6, 0);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.16), toriiMat); plate.position.set(0, 3.95, 0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.16, 0.5), toriiMat); top.position.set(0, 4.58, 0);
    g.add(p1, p2, beam1, beam2, plate, top);
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    g.rotation.y = rotY;
    return g;
  };
  scene.add(makeTorii(0, -11, 1.0));
  scene.add(makeTorii(2.4, -19, 1.25, 0.12));

  // lights
  scene.add(new THREE.HemisphereLight(0x9cb4d8, 0x241c16, 1.15));
  const moonLight = new THREE.DirectionalLight(0xc6d9ff, 2.9);
  moonLight.position.set(-6, 9, -7);
  scene.add(moonLight);
  const lantern = new THREE.PointLight(0xffa864, 16, 12, 2.0);
  lantern.position.set(2.3, 2.0, 2.6);
  scene.add(lantern);
  const rim = new THREE.DirectionalLight(0x5f7bff, 1.35);
  rim.position.set(4.5, 3.2, -6);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffe7cf, 0.9);
  fill.position.set(0, 2.4, 6);
  scene.add(fill);

  // drifting dust
  const dustCount = 220;
  const dustGeo = new THREE.BufferGeometry();
  const dpos = new Float32Array(dustCount * 3);
  const dphase = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dpos[i * 3] = (Math.random() - 0.5) * 16;
    dpos[i * 3 + 1] = Math.random() * 4;
    dpos[i * 3 + 2] = (Math.random() - 0.5) * 16;
    dphase[i] = Math.random() * Math.PI * 2;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0xcfd8ee, size: 0.022, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dust.frustumCulled = false;
  scene.add(dust);

  const shadowTex = shadowTexture();

  return {
    env,
    dust,
    dphase,
    shadowTex,
    update(time) {
      const arr = dust.geometry.attributes.position.array;
      for (let i = 0; i < dustCount; i++) {
        arr[i * 3] += Math.sin(time * 0.25 + dphase[i]) * 0.0016;
        arr[i * 3 + 1] += Math.sin(time * 0.4 + dphase[i] * 1.7) * 0.0012;
        arr[i * 3 + 2] += Math.cos(time * 0.2 + dphase[i]) * 0.0016;
      }
      dust.geometry.attributes.position.needsUpdate = true;
      lantern.intensity = 8.6 + Math.sin(time * 7.3) * 0.5 + Math.sin(time * 3.1) * 0.3;
    },
  };
}

// PMREM needs a renderer; lazily create a throwaway one
let _r0 = null;
function renderer0() {
  if (!_r0) {
    const c = document.createElement('canvas');
    _r0 = new THREE.WebGLRenderer({ canvas: c, antialias: false });
    _r0.setSize(8, 8);
  }
  return _r0;
}
