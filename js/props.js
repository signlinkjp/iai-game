import * as THREE from '../vendor/three.module.js';

// ------------------------------------------------------------------ materials
export function makeMaterials(env) {
  const steel = new THREE.MeshStandardMaterial({
    color: 0xeaf2ff, metalness: 0.85, roughness: 0.2, envMap: env, envMapIntensity: 2.6,
    emissive: new THREE.Color(0x3f6288), emissiveIntensity: 0.75,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffc76a, metalness: 1.0, roughness: 0.3, envMap: env, envMapIntensity: 1.3,
  });
  const lacquer = new THREE.MeshStandardMaterial({
    color: 0x120d0c, metalness: 0.5, roughness: 0.3, envMap: env, envMapIntensity: 1.0,
  });
  const tsuka = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: tsukaTexture(), metalness: 0.15, roughness: 0.72, envMap: env, envMapIntensity: 0.5,
  });
  return { steel, gold, lacquer, tsuka };
}

function tsukaTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#0d1016'; g.fillRect(0, 0, 128, 256);
  // diamond ito wrap
  g.strokeStyle = '#2b3345'; g.lineWidth = 9;
  for (let y = -64; y < 320; y += 64) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(128, y + 64); g.stroke();
    g.beginPath(); g.moveTo(128, y); g.lineTo(0, y + 64); g.stroke();
  }
  g.strokeStyle = 'rgba(210,190,150,.35)'; g.lineWidth = 2;
  for (let y = -64; y < 320; y += 64) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(128, y + 64); g.stroke();
    g.beginPath(); g.moveTo(128, y); g.lineTo(0, y + 64); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ------------------------------------------------------------------ blade
const SEG = 26;

function bladeCurveZ(t, sori) { return sori * Math.pow(t, 1.7); }

function profileRing(t, len, w0, thick, sori) {
  const y = t * len;
  const z = bladeCurveZ(t, sori);
  // taper toward the kissaki
  const taper = t < 0.88 ? 1 : Math.max(0.06, 1 - (t - 0.88) / 0.12 * 0.94);
  const w = w0 * taper;
  const th = thick * taper;
  return [
    new THREE.Vector3(0, y, z - w * 0.5),      // mune (spine)
    new THREE.Vector3(th * 0.5, y, z),          // side
    new THREE.Vector3(0, y, z + w * 0.5),      // ha (edge)
    new THREE.Vector3(-th * 0.5, y, z),         // side
  ];
}

/** Blade running +Y from y=0, edge toward +Z, gentle sori. */
export function bladeGeometry(len = 0.58, w0 = 0.032, thick = 0.0075, sori = 0.028) {
  const rings = [];
  for (let i = 0; i <= SEG; i++) rings.push(profileRing(i / SEG, len, w0, thick, sori));
  const pos = [];
  const idx = [];
  const push = (v) => { pos.push(v.x, v.y, v.z); return pos.length / 3 - 1; };
  for (let i = 0; i < SEG; i++) {
    const a = rings[i], b = rings[i + 1];
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      const i0 = push(a[k]), i1 = push(a[k2]), i2 = push(b[k2]), i3 = push(b[k]);
      idx.push(i0, i1, i2, i0, i2, i3);
    }
  }
  // tip point
  const tipT = 1.0;
  const tipZ = bladeCurveZ(tipT, sori);
  const tip = push(new THREE.Vector3(0, len, tipZ));
  const last = rings[SEG];
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    const i0 = push(last[k]), i1 = push(last[k2]);
    idx.push(i0, i1, tip);
  }
  // base cap
  const first = rings[0];
  const c0 = push(new THREE.Vector3(0, 0.0, bladeCurveZ(0, sori)));
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    const i0 = push(first[k]), i1 = push(first[k2]);
    idx.push(i1, i0, c0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Scabbard: hollow-looking tube following the same curve. */
export function sayaGeometry(len = 0.58, mouthY = 0.245, w = 0.04, thick = 0.026, sori = 0.028) {
  const pos = [];
  const idx = [];
  const N = 22;
  const ring = (t) => {
    const y = mouthY + t * (len + 0.012);
    const z = bladeCurveZ(t, sori) * 1.0;
    const taper = t < 0.9 ? 1 : Math.max(0.5, 1 - (t - 0.9) / 0.1 * 0.5);
    const ww = w * taper, tt = thick * taper;
    // rounded rect (8 points)
    const pts = [
      [0, z - ww * 0.5], [tt * 0.35, z - ww * 0.38], [tt * 0.5, z], [tt * 0.35, z + ww * 0.38],
      [0, z + ww * 0.5], [-tt * 0.35, z + ww * 0.38], [-tt * 0.5, z], [-tt * 0.35, z - ww * 0.38],
    ];
    return pts.map(([x, zz]) => new THREE.Vector3(x, y, zz));
  };
  const push = (v) => { pos.push(v.x, v.y, v.z); return pos.length / 3 - 1; };
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const r = ring(i / N);
    if (prev) {
      for (let k = 0; k < 8; k++) {
        const k2 = (k + 1) % 8;
        const a0 = push(prev[k]), a1 = push(prev[k2]), b0 = push(r[k]), b1 = push(r[k2]);
        idx.push(a0, b0, b1, a0, b1, a1);
      }
    }
    prev = r;
  }
  // mouth cap ring
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Full katana: origin at the kashira (pommel), +Y toward the tip, edge +Z. */
export function buildKatana(mats, opt = {}) {
  const bladeLen = opt.bladeLen ?? 0.60;
  const tsukaLen = opt.tsukaLen ?? 0.225;
  const sori = opt.sori ?? 0.035;
  const g = new THREE.Group();
  g.name = 'katana';

  const blade = new THREE.Mesh(bladeGeometry(bladeLen, 0.050, 0.009, sori), mats.steel);
  blade.position.y = tsukaLen;
  blade.frustumCulled = false;
  g.add(blade);

  // habaki (collar)
  const habaki = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.024, 0.016), mats.gold);
  habaki.position.set(0, tsukaLen - 0.006, 0.001);
  g.add(habaki);

  // tsuba (guard)
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.007, 20), mats.lacquer);
  tsuba.rotation.x = Math.PI / 2;
  tsuba.scale.z = 0.82;
  tsuba.position.y = tsukaLen - 0.02;
  g.add(tsuba);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.0035, 6, 22), mats.gold);
  rim.position.y = tsukaLen - 0.02;
  rim.rotation.x = Math.PI / 2;
  rim.scale.y = 0.82;
  g.add(rim);

  // tsuka (grip)
  const tsuka = new THREE.Mesh(new THREE.BoxGeometry(0.026, tsukaLen - 0.03, 0.036), mats.tsuka);
  tsuka.position.y = (tsukaLen - 0.03) / 2 + 0.004;
  g.add(tsuka);
  // kashira
  const kashira = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.014, 0.038), mats.gold);
  kashira.position.xx = 0;
  kashira.position.y = 0.006;
  g.add(kashira);
  // fuchi
  const fuchi = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.014, 0.04), mats.gold);
  fuchi.position.y = tsukaLen - 0.034;
  g.add(fuchi);

  g.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  return g;
}

export function buildSaya(mats, opt = {}) {
  const bladeLen = opt.bladeLen ?? 0.60;
  const tsukaLen = opt.tsukaLen ?? 0.225;
  const sori = opt.sori ?? 0.035;
  const g = new THREE.Group();
  g.name = 'saya';
  const body = new THREE.Mesh(sayaGeometry(bladeLen, tsukaLen + 0.01, 0.058, 0.034, sori), mats.lacquer);
  g.add(body);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.02, 0.032), mats.gold);
  mouth.position.y = tsukaLen + 0.018;
  g.add(mouth);
  const endZ = bladeCurveZ(1, sori);
  const end = new THREE.Mesh(new THREE.SphereGeometry(0.030, 8, 6), mats.lacquer);
  end.position.set(0, tsukaLen + 0.01 + bladeLen + 0.012, endZ);
  end.scale.set(1.0, 1.3, 0.7);
  g.add(end);
  g.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  return g;
}

// ------------------------------------------------------------------ slash arc
export function buildSlashArc() {
  const seg = 40;
  const geo = new THREE.BufferGeometry();
  const pos = [], uvs = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    pos.push(1, 0, 0);   // inner
    pos.push(1, 1, 0);   // outer
    uvs.push(t, 0); uvs.push(t, 1);
  }
  const idx = [];
  for (let i = 0; i < seg; i++) {
    const a = i * 2, b = i * 2 + 1, c = a + 2, d = b + 2;
    idx.push(a, c, d, a, d, b);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uProgress: { value: 0 }, uOpacity: { value: 0 }, uTime: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: `
      uniform float uProgress; uniform float uOpacity; uniform float uTime;
      varying vec2 vUv;
      void main(){
        float t = vUv.x;
        float edge = vUv.y;
        // the head of the slash is at uProgress
        float head = smoothstep(uProgress + 0.045, uProgress - 0.08, t) * step(t, uProgress + 0.001);
        float tail = pow(1.0 - clamp((uProgress - t) / 0.55, 0.0, 1.0), 1.4);
        float core = pow(edge, 2.6);
        float glow = pow(1.0 - abs(edge - 0.75), 6.0) * 0.8;
        vec3 col = mix(vec3(0.45,0.72,1.0), vec3(1.0,0.97,0.86), core);
        float a = (core * 1.2 + glow) * head * tail * uOpacity;
        a += 0.12 * head * tail * uOpacity;
        gl_FragColor = vec4(col * (1.4 + 2.4 * core), a);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

// ------------------------------------------------------------------ sparks
export function buildSparks(count = 90) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffe6b0, size: 0.045, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true, opacity: 0,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  const state = { vel: [], life: [], max: 1, t: 0, active: false };
  for (let i = 0; i < count; i++) { state.vel.push(new THREE.Vector3()); state.life.push(0); }
  return { points: pts, state, count };
}

export function burstSparks(spark, origin, dir, n = 60, power = 1) {
  const { state, count } = spark;
  const arr = spark.points.geometry.attributes.position.array;
  for (let i = 0; i < count; i++) {
    if (i < n) {
      const r = () => (Math.random() - 0.5);
      arr[i * 3] = origin.x + r() * 0.02;
      arr[i * 3 + 1] = origin.y + r() * 0.02;
      arr[i * 3 + 2] = origin.z + r() * 0.02;
      state.vel[i].set(
        dir.x * (0.6 + Math.random() * 1.4) + r() * 2.4 * power,
        dir.y * (0.4 + Math.random() * 1.2) + Math.random() * 2.2 * power,
        dir.z * (0.6 + Math.random() * 1.4) + r() * 2.4 * power,
      ).multiplyScalar(power);
      state.life[i] = 0.25 + Math.random() * 0.5;
    } else {
      state.life[i] = 0;
      arr[i * 3 + 1] = -999;
    }
  }
  state.t = 0;
  state.active = true;
  spark.points.material.opacity = 1;
  spark.points.geometry.attributes.position.needsUpdate = true;
}

export function updateSparks(spark, dt) {
  const { state, count } = spark;
  if (!state.active) return;
  const arr = spark.points.geometry.attributes.position.array;
  let alive = 0;
  for (let i = 0; i < count; i++) {
    if (state.life[i] <= 0) continue;
    state.life[i] -= dt;
    if (state.life[i] <= 0) { arr[i * 3 + 1] = -999; continue; }
    alive++;
    state.vel[i].y -= 9.0 * dt;
    state.vel[i].multiplyScalar(1 - 2.2 * dt);
    arr[i * 3] += state.vel[i].x * dt;
    arr[i * 3 + 1] += state.vel[i].y * dt;
    arr[i * 3 + 2] += state.vel[i].z * dt;
  }
  spark.points.material.opacity = Math.max(0, spark.points.material.opacity - dt * 2.2);
  spark.points.geometry.attributes.position.needsUpdate = true;
  if (!alive) state.active = false;
}
