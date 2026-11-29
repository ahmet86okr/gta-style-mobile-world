import * as THREE from 'three';

// ---------- constants ----------
const B = 76, N = 6, ROAD = 16, BLOCK = 60, LANE = 6, SIZE = N * B;
const mobile = matchMedia('(pointer:coarse)').matches;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
let seed = 20240607;
function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const R = (a, b) => a + rnd() * (b - a);
const pick = a => a[Math.floor(rnd() * a.length)];
const rr = (a, b) => a + Math.random() * (b - a);
const rpick = a => a[Math.floor(Math.random() * a.length)];

if (document.body.classList) { if (mobile || 'ontouchstart' in window) document.body.classList.add('touch'); }

// ---------- renderer / scene ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.75 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xe8a070, 0.0016);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.4, 1000);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ---------- sky + environment ----------
const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, .2, -1) }, sunCol: { value: new THREE.Color() } };
const skyMat = new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 vP;uniform vec3 top,mid,hor,sunDir,sunCol;
  float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
  void main(){vec3 d=normalize(vP);float h=clamp(d.y,0.,1.);
  vec3 c=mix(hor,mid,smoothstep(0.,.22,h));c=mix(c,top,smoothstep(.15,.85,h));
  float s=max(dot(d,sunDir),0.);c+=sunCol*(pow(s,900.)*6.+pow(s,60.)*.5+pow(s,6.)*.28);
  if(d.y>0.02){vec2 uv=d.xz/(d.y+.25)*2.2;float cl=vn(uv*1.3)*.6+vn(uv*3.1)*.3+vn(uv*7.)*.1;cl=smoothstep(.5,.85,cl);
   c=mix(c,mix(hor,sunCol,.5)*(.55+.6*pow(s,3.)),cl*.55*smoothstep(0.02,.3,d.y));}
  if(d.y<0.)c=hor*.7;
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), skyMat);
sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
let envRT = null;

const hemi = new THREE.HemisphereLight(0xffb98a, 0x3a2c3a, 0.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffb070, 3); sun.castShadow = true;
sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 1, far: 400 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
const headSpot = new THREE.SpotLight(0xfff0cc, 0, 70, 0.5, 0.6, 1.3); headSpot.visible = false; scene.add(headSpot, headSpot.target);

const glow = []; // {mat, key}
const PRESETS = {
  sunset: { top: 0x2a3f7a, mid: 0xc47a6a, hor: 0xffa14a, sunCol: 0xffb070, sunInt: 3.2, el: 0.2, az: 0.15, hemiSky: 0xffb98a, hemiGnd: 0x3a2c3a, hemiInt: 0.7, fog: 0xe39a68, fogD: 0.0017, exp: 1.0, win: 0.8, sign: 1.0, lamp: 0.8, env: 0.9 },
  night: { top: 0x02040c, mid: 0x0a1230, hor: 0x24336a, sunCol: 0x9fb4ff, sunInt: 0.7, el: 0.55, az: 0.8, hemiSky: 0x4a60a8, hemiGnd: 0x10121c, hemiInt: 0.35, fog: 0x0e1635, fogD: 0.0026, exp: 1.15, win: 1.5, sign: 2.0, lamp: 5.0, env: 0.5 },
  noon: { top: 0x2e72d8, mid: 0x7fb2ee, hor: 0xcfe6ff, sunCol: 0xfff2dc, sunInt: 3.6, el: 0.85, az: 0.3, hemiSky: 0xbfd8ff, hemiGnd: 0x8a8070, hemiInt: 0.8, fog: 0xbfd8f0, fogD: 0.0011, exp: 0.95, win: 0.0, sign: 0.35, lamp: 0.0, env: 0.9 },
};
let preset = 'sunset', night = false;
function applyPreset(k) {
  preset = k; const p = PRESETS[k]; night = k === 'night';
  skyU.top.value.setHex(p.top); skyU.mid.value.setHex(p.mid); skyU.hor.value.setHex(p.hor); skyU.sunCol.value.setHex(p.sunCol);
  skyU.sunDir.value.set(Math.cos(p.el) * Math.sin(Math.PI + p.az), Math.sin(p.el), Math.cos(p.el) * Math.cos(Math.PI + p.az)).normalize();
  sun.color.setHex(p.sunCol); sun.intensity = p.sunInt;
  hemi.color.setHex(p.hemiSky); hemi.groundColor.setHex(p.hemiGnd); hemi.intensity = p.hemiInt;
  scene.fog.color.setHex(p.fog); scene.fog.density = p.fogD; renderer.toneMappingExposure = p.exp;
  for (const g of glow) g.mat.emissiveIntensity = g.base * p[g.key];
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0, 1, 200); scene.environment = envRT.texture; scene.environmentIntensity = p.env;
  headSpot.visible = night;
}
const reg = (mat, key, base = 1) => { glow.push({ mat, key, base }); return mat; };

// ---------- textures ----------
function canvasTex(w, h, fn, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
const KINDS = [
  { wall: '#c9b8a2', glass: '#5a7694', lit: 1 }, { wall: '#9a5a48', glass: '#3a4658', lit: 1 }, { wall: '#4a6a8c', glass: '#8cb4d8', lit: 0.8 },
  { wall: '#262c38', glass: '#5a7898', lit: 1 }, { wall: '#d6a6a0', glass: '#6a7488', lit: 1 }, { wall: '#a8a8a0', glass: '#48607a', lit: 1 },
];
const bMats = KINDS.map(k => {
  const base = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = k.wall; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .05})`; g.fillRect(Math.random() * w, Math.random() * h, 6, 6); }
    for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) { g.fillStyle = k.glass; g.fillRect(c * 16 + 3, r * 16 + 3, 10, 10); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(c * 16 + 3, r * 16 + 3, 10, 3); }
  });
  seed = 777 + KINDS.indexOf(k) * 31;
  const em = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) if (rnd() < 0.38 * k.lit) { g.fillStyle = pick(['#ffd9a0', '#ffe9c4', '#a8d4ff', '#ffc080', '#ffb060']); g.fillRect(c * 16 + 3, r * 16 + 3, 10, 10); }
  });
  const m = new THREE.MeshStandardMaterial({ map: base, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.55, metalness: 0.1 });
  return reg(m, 'win');
});
const SIGN_TXT = ['AZUL', 'ARCADE', 'PARADISE', 'DINER', 'MOTEL', '24H', 'PIZZA', 'BAR', 'SUSHI', 'HOTEL', 'CAFE', 'BANK', 'NEON', 'CLUB'];
const SIGN_COL = ['#ff3d81', '#35e0ff', '#ffd23d', '#7dff6a', '#ff8a2a', '#b46bff'];
const signMats = SIGN_TXT.map((t, i) => {
  const col = SIGN_COL[i % SIGN_COL.length];
  const tex = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#10121a'; g.fillRect(0, 0, w, h); g.strokeStyle = col; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = col; g.font = 'bold 38px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = col; g.shadowBlur = 10; g.fillText(t, w / 2, h / 2 + 2); });
  return reg(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1, roughness: .5 }), 'sign');
});
const asphaltMap = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#2b2b31'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const v = 30 + Math.random() * 40; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
const asphaltRough = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) { const x = Math.random() * w, y = Math.random() * h, r = 40 + Math.random() * 90; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(10,10,10,.95)'); gr.addColorStop(1, 'rgba(10,10,10,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
}, false);
for (const t of [asphaltMap, asphaltRough]) t.repeat.set(2600 / 16, 2600 / 16);
const road = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), new THREE.MeshStandardMaterial({ map: asphaltMap, roughnessMap: asphaltRough, roughness: 0.9, metalness: 0.15, color: 0xffffff }));
road.rotation.x = -Math.PI / 2; road.position.set(SIZE / 2, 0, SIZE / 2); road.receiveShadow = true; scene.add(road);

// ---------- city ----------
const _o = new THREE.Object3D();
function inst(geo, mat, arr, fn, shadow = false) { const m = new THREE.InstancedMesh(geo, mat, arr.length); arr.forEach((d, i) => { _o.position.set(0, 0, 0); _o.rotation.set(0, 0, 0); _o.scale.set(1, 1, 1); fn(_o, d); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); }); m.instanceMatrix.needsUpdate = true; m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; }
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const blockCol = new Map();
const key = (a, b) => a + ',' + b;
function addCollider(bi, bj, c) { const k = key(bi, bj); if (!blockCol.has(k)) blockCol.set(k, []); blockCol.get(k).push(c); }
function addBuilding(bi, bj, cx, cz, w, d, h, mi) {
  const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv; const ou = rnd(), ov = rnd();
  for (let i = 0; i < 24; i++) { const f = Math.floor(i / 4); let su = 1, sv = 1; if (f < 2) { su = d / 24; sv = h / 56; } else if (f >= 4) { su = w / 24; sv = h / 56; } else { su = w / 24; sv = d / 24; } uv.setXY(i, uv.getX(i) * su + ou, uv.getY(i) * sv + ov); }
  const m = new THREE.Mesh(g, bMats[mi]); m.position.set(cx, h / 2 + 0.3, cz); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  addCollider(bi, bj, { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 });
  if (rnd() < 0.5) { const rb = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: 0x555a60, roughness: .8 })); rb.scale.set(w * .3, 2, d * .3); rb.position.set(cx + R(-w * .2, w * .2), h + 1.3, cz + R(-d * .2, d * .2)); rb.castShadow = true; scene.add(rb); }
}
const slabMat = new THREE.MeshStandardMaterial({ color: 0x8c8780, roughness: 0.85 });
const grassMat = new THREE.MeshStandardMaterial({ color: 0x3f6b35, roughness: 1 });
const slabs = [], palmSpots = [], lamps = [], parks = [];
for (let bi = -1; bi <= N; bi++) for (let bj = -1; bj <= N; bj++) {
  const cx = (bi + 0.5) * B, cz = (bj + 0.5) * B; const ring = bi < 0 || bj < 0 || bi >= N || bj >= N;
  const park = !ring && rnd() < 0.1;
  slabs.push({ x: cx, z: cz, park });
  const dist = Math.hypot(cx - SIZE / 2, cz - SIZE / 2) / (SIZE * 0.7);
  if (park) { parks.push({ x: cx, z: cz }); }
  else {
    const ax = R(20, 34), az = R(20, 34); const xs = [[-28, -28 + ax], [-28 + ax, 28]], zs = [[-28, -28 + az], [-28 + az, 28]];
    for (let qx = 0; qx < 2; qx++) for (let qz = 0; qz < 2; qz++) {
      const x0 = xs[qx][0] + 0.4, x1 = xs[qx][1] - 0.4, z0 = zs[qz][0] + 0.4, z1 = zs[qz][1] - 0.4; const w = x1 - x0, d = z1 - z0;
      let h = ring ? R(40, 100) : R(12, 36) + clamp(1 - dist, 0, 1) * R(0, 55); if (rnd() < .12) h *= .45;
      const mi = Math.floor(rnd() * bMats.length);
      addBuilding(bi, bj, cx + (x0 + x1) / 2, cz + (z0 + z1) / 2, w, d, h, mi);
      if (!ring && rnd() < 0.7) { // storefront sign on an outer face
        const sm = pick(signMats), sw = Math.min(8, w * 0.7), sg = new THREE.PlaneGeometry(sw, sw / 4); const s = new THREE.Mesh(sg, sm);
        const onX = rnd() < 0.5; const side = onX ? (qx === 0 ? -1 : 1) : (qz === 0 ? -1 : 1);
        if (onX) { s.position.set((side < 0 ? cx + x0 : cx + x1) + side * 0.06, 4.6, cz + (z0 + z1) / 2); s.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; }
        else { s.position.set(cx + (x0 + x1) / 2, 4.6, (side < 0 ? cz + z0 : cz + z1) + side * 0.06); s.rotation.y = side > 0 ? 0 : Math.PI; }
        scene.add(s);
      }
    }
  }
  if (!ring) {
    for (let side = 0; side < 4; side++) for (const t of [-20, 0, 20]) { const along = side % 2 === 0; const sgn = side < 2 ? -1 : 1; palmSpots.push({ x: cx + (along ? t : sgn * 28.6), z: cz + (along ? sgn * 28.6 : t) }); }
    for (let side = 0; side < 4; side++) for (const t of [-10, 10]) { const along = side % 2 === 0; const sgn = side < 2 ? -1 : 1; lamps.push({ x: cx + (along ? t : sgn * 29.4), z: cz + (along ? sgn * 29.4 : t) }); }
  }
}
inst(new THREE.BoxGeometry(BLOCK, 0.3, BLOCK), slabMat, slabs, (o, d) => o.position.set(d.x, 0.15, d.z));
inst(new THREE.BoxGeometry(BLOCK - 3, 0.34, BLOCK - 3), grassMat, slabs.filter(s => s.park), (o, d) => o.position.set(d.x, 0.17, d.z));
// road markings
const lineMat = new THREE.MeshStandardMaterial({ color: 0xe9c43a, roughness: 0.5 });
const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.5 });
const yel = [], wht = [];
for (let i = 0; i <= N; i++) for (let k = 0; k < N; k++) {
  const m = (k + 0.5) * B;
  for (const off of [-0.25, 0.25]) { yel.push({ x: m, z: i * B + off, w: 58, l: 0.16 }); yel.push({ x: i * B + off, z: m, w: 0.16, l: 58 }); }
  for (const off of [-7.5, 7.5]) { wht.push({ x: m, z: i * B + off, w: 58, l: 0.18 }); wht.push({ x: i * B + off, z: m, w: 0.18, l: 58 }); }
  for (const off of [-3.8, 3.8]) for (let d = -27; d < 28; d += 6) { wht.push({ x: m + d, z: i * B + off, w: 3, l: 0.14 }); wht.push({ x: i * B + off, z: m + d, w: 0.14, l: 3 }); }
}
for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
  const cx = i * B, cz = j * B;
  for (let s = -7; s <= 7; s += 2) {
    if (i < N) wht.push({ x: cx + 9.6, z: cz + s, w: 2.6, l: 1 }); if (i > 0) wht.push({ x: cx - 9.6, z: cz + s, w: 2.6, l: 1 });
    if (j < N) wht.push({ x: cx + s, z: cz + 9.6, w: 1, l: 2.6 }); if (j > 0) wht.push({ x: cx + s, z: cz - 9.6, w: 1, l: 2.6 });
  }
}
const setLine = (o, d) => { o.position.set(d.x, 0.03, d.z); o.scale.set(d.w, 0.02, d.l); };
inst(unitBox, lineMat, yel, setLine); inst(unitBox, whiteMat, wht, setLine);
// palms
const trunkG = new THREE.CylinderGeometry(0.17, 0.3, 9, 6); trunkG.translate(0, 4.5, 0);
const frondG = new THREE.ConeGeometry(0.7, 5, 4); frondG.translate(0, 2.5, 0);
const trunk = inst(trunkG, new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 1 }), palmSpots, (o, d) => { o.position.set(d.x, 0.3, d.z); o.rotation.set(R(-.08, .08), 0, R(-.08, .08)); }, true);
const fronds = []; for (const p of palmSpots) for (let k = 0; k < 7; k++) fronds.push({ x: p.x, z: p.z, a: k / 7 * Math.PI * 2 + R(0, .5), t: R(1.2, 1.9) });
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), yAx = new THREE.Vector3(0, 1, 0), zAx = new THREE.Vector3(0, 0, 1);
inst(frondG, new THREE.MeshStandardMaterial({ color: 0x2f6b2a, roughness: 0.9, side: THREE.DoubleSide }), fronds, (o, d) => { o.position.set(d.x, 9.2, d.z); qa.setFromAxisAngle(yAx, d.a); qb.setFromAxisAngle(zAx, -d.t); o.quaternion.copy(qa.multiply(qb)); o.scale.set(1, 1, 0.25); }, true);
// lamps
const lampMat = reg(new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffd9a0, emissiveIntensity: 1, roughness: .4 }), 'lamp');
const poleG = new THREE.CylinderGeometry(0.08, 0.12, 7, 6); poleG.translate(0, 3.5, 0);
inst(poleG, new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: .6 }), lamps, (o, d) => o.position.set(d.x, 0.3, d.z));
inst(new THREE.SphereGeometry(0.35, 8, 6), lampMat, lamps, (o, d) => o.position.set(d.x, 7.3, d.z));

// ---------- vehicles ----------
const paintCache = {};
const paint = c => paintCache[c] || (paintCache[c] = new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }));
const glassMat = new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.05, metalness: 0.9 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1010, emissiveIntensity: 1.3 });
const headMat = new THREE.MeshStandardMaterial({ color: 0xffffee, emissive: 0xfff2c0, emissiveIntensity: 1.2 });
const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 16); wheelGeo.rotateZ(Math.PI / 2);
function box(m, w, h, d, x, y, z, parent) { const b = new THREE.Mesh(unitBox, m); b.scale.set(w, h, d); b.position.set(x, y, z); b.castShadow = true; parent.add(b); return b; }
const CT = {
  sport: { L: 4.3, W: 1.95, bh: 0.5, ch: 0.45, cl: 1.8, cz: -0.25, maxF: 54 },
  muscle: { L: 4.9, W: 1.9, bh: 0.62, ch: 0.55, cl: 2.0, cz: -0.55, maxF: 48 },
  sedan: { L: 4.5, W: 1.85, bh: 0.72, ch: 0.62, cl: 2.4, cz: -0.3, maxF: 42 },
  police: { L: 4.6, W: 1.88, bh: 0.72, ch: 0.62, cl: 2.4, cz: -0.3, maxF: 40 },
};
function makeCar(type, color) {
  const t = CT[type], root = new THREE.Group(), body = new THREE.Group(); root.add(body); const pm = paint(color);
  box(pm, t.W, t.bh, t.L, 0, 0.35 + t.bh / 2, 0, body);
  box(glassMat, t.W - 0.22, t.ch, t.cl, 0, 0.35 + t.bh + t.ch / 2, t.cz, body);
  box(pm, t.W - 0.3, 0.07, t.cl - 0.3, 0, 0.35 + t.bh + t.ch + 0.03, t.cz, body);
  box(blackMat, t.W + 0.05, 0.2, 0.2, 0, 0.5, t.L / 2, body); box(blackMat, t.W + 0.05, 0.2, 0.2, 0, 0.5, -t.L / 2, body);
  for (const s of [-1, 1]) { box(headMat, 0.5, 0.14, 0.06, s * (t.W / 2 - 0.4), 0.72, t.L / 2 + 0.02, body); box(tailMat, 0.55, 0.14, 0.06, s * (t.W / 2 - 0.4), 0.72, -t.L / 2 - 0.02, body); }
  if (type === 'sport') box(blackMat, t.W - .2, 0.06, 0.4, 0, 1.25, -t.L / 2 + 0.2, body);
  const wheels = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = new THREE.Mesh(wheelGeo, blackMat); w.position.set(sx * (t.W / 2 - 0.12), 0.38, sz * (t.L / 2 - 0.9)); w.castShadow = true; root.add(w); wheels.push(w); }
  let bars = null;
  if (type === 'police') {
    const red = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff0000, emissiveIntensity: 2 }), blue = new THREE.MeshStandardMaterial({ color: 0x000030, emissive: 0x0040ff, emissiveIntensity: 2 });
    box(red, 0.6, 0.14, 0.3, -0.4, 1.78, t.cz, body); box(blue, 0.6, 0.14, 0.3, 0.4, 1.78, t.cz, body); bars = [red, blue];
    box(new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: .4 }), t.W + 0.02, 0.3, 1.4, 0, 0.78, 0.2, body);
  }
  return { root, body, wheels, bars };
}
const cars = [];
function spawnCar(type, color, x, z, h, kind) {
  const m = makeCar(type, color); scene.add(m.root);
  const c = { mesh: m.root, body: m.body, wheels: m.wheels, bars: m.bars, x, z, h, speed: 0, kind, type, steer: 0, accel: 0, roll: 0, pitch: 0, maxF: CT[type].maxF, hold: 0, stuck: 0, rev: 0 };
  m.root.position.set(x, 0, z); m.root.rotation.y = h; cars.push(c); return c;
}
const CAR_COLORS = [0xd8d8dc, 0x1c1c20, 0x8aa89a, 0xb3252a, 0x2a4f9a, 0xe0b030, 0x7a7e84, 0xf07818, 0x2e6e4e, 0x6a3a7a];
const aiPos = c => c.axis === 'x' ? [c.t, c.line * B + c.lat] : [c.line * B + c.lat, c.t];
const aiHead = c => c.axis === 'x' ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (c.dir > 0 ? 0 : Math.PI);
const aiLane = c => c.axis === 'x' ? c.dir * LANE : -c.dir * LANE;
function spawnAI(awayFrom) {
  for (let tries = 0; tries < 20; tries++) {
    const axis = Math.random() < 0.5 ? 'x' : 'z', line = Math.floor(Math.random() * (N + 1)), dir = Math.random() < 0.5 ? 1 : -1, t = Math.random() * SIZE;
    const c = { axis, line, dir, t, lat: 0 }; c.lat = aiLane(c); const p = aiPos(c);
    if (awayFrom && Math.hypot(p[0] - awayFrom.x, p[1] - awayFrom.z) < 45) continue;
    const type = rpick(['sedan', 'sedan', 'muscle', 'sport', 'sedan']);
    const car = spawnCar(type, rpick(CAR_COLORS), p[0], p[1], aiHead(c), 'ai');
    Object.assign(car, { axis, line, dir, t, lat: c.lat, cruise: rr(8, 15) }); return car;
  }
}
function placeCar(c) { c.mesh.position.set(c.x, 0, c.z); c.mesh.rotation.y = c.h; }
function collideCircle(p, r) {
  let hit = null; const bi = Math.floor(p.x / B), bj = Math.floor(p.z / B);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const a = blockCol.get(key(bi + di, bj + dj)); if (!a) continue; for (const c of a) {
    const cx = clamp(p.x, c.x0, c.x1), cz = clamp(p.z, c.z0, c.z1); let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 < r * r) { let d = Math.sqrt(d2); if (d < 1e-4) { dx = 1; dz = 0; d = 1; } const pen = r - d; p.x += dx / d * pen; p.z += dz / d * pen; hit = { nx: dx / d, nz: dz / d }; } } }
  return hit;
}
let shake = 0;
function driveCar(c, thr, st, hand, dt) {
  const maxF = c.maxF; let a = 0;
  if (thr > 0.05) a = c.speed < -0.5 ? 45 : 21 * (1 - Math.max(0, c.speed) / (maxF * 1.05)) * thr;
  else if (thr < -0.05) a = c.speed > 0.5 ? -50 : -14 * (1 - (-c.speed) / 15);
  else a = -Math.sign(c.speed) * Math.min(Math.abs(c.speed) / dt, 5.5);
  if (hand) a = -Math.sign(c.speed) * Math.min(Math.abs(c.speed) / dt, 36);
  a -= c.speed * Math.abs(c.speed) * 0.0035; c.speed += a * dt; c.accel += (a - c.accel) * Math.min(1, dt * 6);
  const maxSt = 0.62 / (1 + Math.abs(c.speed) * 0.05);
  c.steer += (st * maxSt - c.steer) * Math.min(1, dt * 8);
  c.h += -(c.speed / 2.8) * Math.tan(c.steer) * (hand ? 1.5 : 1) * dt;
  c.x += Math.sin(c.h) * c.speed * dt; c.z += Math.cos(c.h) * c.speed * dt;
  const lim = SIZE + B - 8; c.x = clamp(c.x, -B + 8, lim); c.z = clamp(c.z, -B + 8, lim);
  let worst = 0;
  for (const off of [-1.5, 0, 1.5]) {
    const p = { x: c.x + Math.sin(c.h) * off, z: c.z + Math.cos(c.h) * off }, ox = p.x, oz = p.z; const hit = collideCircle(p, 1.15);
    if (hit) { c.x += p.x - ox; c.z += p.z - oz; const imp = -(Math.sin(c.h) * hit.nx + Math.cos(c.h) * hit.nz) * c.speed; worst = Math.max(worst, Math.abs(imp)); }
  }
  if (worst > 2) { c.speed *= worst > 8 ? 0.4 : 0.8; if (c === curCar) { shake = Math.min(1, worst * 0.04); if (worst > 6) thud(); } }
}
function carVisuals(c, dt) {
  placeCar(c);
  for (const w of c.wheels) w.rotation.x += c.speed * dt / 0.38;
  c.roll += (-c.steer * c.speed * 0.012 - c.roll) * Math.min(1, dt * 6); c.pitch += (clamp(-c.accel * 0.0035, -.06, .06) - c.pitch) * Math.min(1, dt * 6);
  c.body.rotation.z = clamp(c.roll, -.07, .07); c.body.rotation.x = c.pitch;
}
function updateAI(c, dt) {
  const fx = Math.sin(c.h), fz = Math.cos(c.h); let gap = 99;
  const check = (ox, oz) => { const dx = ox - c.x, dz = oz - c.z, f = dx * fx + dz * fz; if (f < 0 || f > 14) return; if (Math.abs(dx * fz - dz * fx) < 2.7 && f < gap) gap = f; };
  for (const o of cars) if (o !== c) check(o.x, o.z); if (mode === 'foot') check(me.x, me.z);
  c.hold -= dt; const tgt = c.hold > 0 ? 0 : Math.min(c.cruise, Math.max(0, (gap - 6) * 1.8));
  c.speed += clamp(tgt - c.speed, -26 * dt, 8 * dt);
  const prev = c.t; c.t += c.dir * c.speed * dt;
  const k = Math.round(c.t / B), ctr = k * B;
  if (k >= 0 && k <= N && (prev - ctr) * (c.t - ctr) < 0 && Math.random() < 0.35) {
    const oldLine = c.line; let nd = Math.random() < 0.5 ? 1 : -1; if (oldLine === 0) nd = 1; if (oldLine === N) nd = -1;
    const p = aiPos(c); c.axis = c.axis === 'x' ? 'z' : 'x'; c.line = k; c.dir = nd; c.t = c.axis === 'x' ? p[0] : p[1];
    c.lat = c.axis === 'x' ? p[1] - oldLine * B : p[0] - oldLine * B; // keep continuity
    c.t = c.axis === 'x' ? p[0] : p[1];
    // new lateral offset measured from the new road line
    const cur = aiPos({ axis: c.axis, line: c.line, lat: 0, t: c.t }); c.lat = c.axis === 'x' ? p[1] - cur[1] : p[0] - cur[0];
  }
  if (c.t < 0 || c.t > SIZE) { c.dir *= -1; c.t = clamp(c.t, 0, SIZE); }
  c.lat += (aiLane(c) - c.lat) * Math.min(1, dt * 1.6);
  const p = aiPos(c); c.x = p[0]; c.z = p[1];
  c.h += wrap(aiHead(c) - c.h) * Math.min(1, dt * 3.5);
}
function updatePolice(c, dt) {
  const tg = mode === 'car' ? curCar : me; const dx = tg.x - c.x, dz = tg.z - c.z, d = Math.hypot(dx, dz); const diff = wrap(Math.atan2(dx, dz) - c.h);
  let thr = 1, st = clamp(-diff * 2, -1, 1);
  if (c.rev > 0) { c.rev -= dt; thr = -1; st = -st; } else {
    if (Math.abs(c.speed) < 1.5 && d > 8) { c.stuck += dt; if (c.stuck > 1.2) { c.rev = 1.1; c.stuck = 0; } } else c.stuck = 0;
    if (d < 14 && c.speed > 12) thr = 0;
  }
  driveCar(c, thr, st, false, dt);
  if (c.bars) { const f = Math.floor(performance.now() / 160) % 2; c.bars[0].emissiveIntensity = f ? 3 : 0.1; c.bars[1].emissiveIntensity = f ? 0.1 : 3; }
}

// ---------- people ----------
const skinCols = [0xe0b090, 0xc58c64, 0x8d5a3a, 0xf0c8a8];
function makePerson(shirt, pants) {
  const g = new THREE.Group(); const mS = new THREE.MeshStandardMaterial({ color: shirt, roughness: .8 }), mP = new THREE.MeshStandardMaterial({ color: pants, roughness: .8 }), mK = new THREE.MeshStandardMaterial({ color: pick(skinCols), roughness: .7 });
  box(mS, 0.5, 0.7, 0.28, 0, 1.15, 0, g); const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mK); head.position.y = 1.72; head.castShadow = true; g.add(head);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const l = new THREE.Group(); l.position.set(s * 0.13, 0.8, 0); box(mP, 0.2, 0.8, 0.22, 0, -0.4, 0, l); g.add(l); legs.push(l);
    const a = new THREE.Group(); a.position.set(s * 0.34, 1.45, 0); box(mS, 0.14, 0.6, 0.16, 0, -0.28, 0, a); g.add(a); arms.push(a);
  }
  g.userData = { legs, arms }; return g;
}
function animPerson(g, ph, amp) { const u = g.userData; u.legs[0].rotation.x = Math.sin(ph) * amp; u.legs[1].rotation.x = -Math.sin(ph) * amp; u.arms[0].rotation.x = -Math.sin(ph) * amp * .8; u.arms[1].rotation.x = Math.sin(ph) * amp * .8; }
const H = 29.2, PER = 8 * H;
function loopPos(s) { const side = Math.floor(s / (2 * H)), u = s % (2 * H); if (side === 0) return [-H + u, -H, 1, 0]; if (side === 1) return [H, -H + u, 0, 1]; if (side === 2) return [H - u, H, -1, 0]; return [-H, H - u, 0, -1]; }
const peds = [];
const shirts = [0xc04040, 0x3a6ab0, 0xe0c040, 0x40a070, 0xf0f0f0, 0x202020, 0xb060c0, 0xff8040];
function resetPed(p) {
  p.bi = Math.floor(Math.random() * N); p.bj = Math.floor(Math.random() * N); p.s = Math.random() * PER; p.dir = Math.random() < 0.5 ? 1 : -1; p.state = 'walk'; p.mesh.rotation.set(0, 0, 0); p.mesh.scale.setScalar(1); p.mesh.position.y = 0.3; p.t = 0;
}
for (let i = 0; i < (mobile ? 32 : 56); i++) { const m = makePerson(rpick(shirts), rpick([0x23303f, 0x40382c, 0x555555, 0x1a1a1a])); scene.add(m); const p = { mesh: m, ph: Math.random() * 6, vx: 0, vz: 0, vy: 0, t: 0 }; resetPed(p); peds.push(p); }
const me = { x: 3 * B + LANE, z: 4.4 * B, h: Math.PI, speed: 0, ph: 0, mesh: makePerson(0xf0f0f0, 0x2a3f6a) };
me.mesh.scale.setScalar(1.05); me.mesh.visible = false; scene.add(me.mesh);

// ---------- state ----------
let mode = 'car', curCar = null, started = false, cash = 0, heat = 0, bustT = 0, policeSpawnT = 0, camYaw = Math.PI, camDrag = 0, fov = 62;
curCar = spawnCar('sport', 0xf07818, me.x, me.z, Math.PI, 'player');
spawnCar('muscle', 0x7fa090, me.x + 9, me.z - 14, Math.PI, 'free');
for (let i = 0; i < (mobile ? 18 : 30); i++) spawnAI(me);
document.body.className = (document.body.className.replace(/\b(car|foot)\b/g, '') + ' car').trim();

// ---------- input ----------
const keys = {}; const inp = { mx: 0, my: 0, gas: false, brake: false, hand: false, run: false, horn: false };
addEventListener('keydown', e => { if (e.repeat) return; keys[e.code] = true; if (e.code === 'KeyE' || e.code === 'Enter') toggleCar(); if (e.code === 'KeyT') cycleTime(); if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', e => keys[e.code] = false);
function readInput() {
  const k = c => keys[c];
  const kx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0), ky = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
  const mx = Math.abs(inp.mx) > Math.abs(kx) ? inp.mx : kx, my = Math.abs(inp.my) > Math.abs(ky) ? inp.my : ky;
  return { mx, my, gas: inp.gas || ky > 0 || inp.my > 0.45, brake: inp.brake || ky < 0 || inp.my < -0.45, hand: inp.hand || k('Space'), run: inp.run || k('ShiftLeft') || k('ShiftRight'), horn: inp.horn || k('KeyH') };
}
// joystick
const zone = $('stickZone'), stick = $('stick'), knob = stick.firstElementChild; let sid = null, sox = 0, soy = 0;
zone.addEventListener('pointerdown', e => { if (sid !== null) return; sid = e.pointerId; zone.setPointerCapture(sid); sox = e.clientX; soy = e.clientY; stick.style.display = 'block'; stick.style.left = sox + 'px'; stick.style.top = soy + 'px'; knob.style.transform = ''; });
zone.addEventListener('pointermove', e => { if (e.pointerId !== sid) return; let dx = (e.clientX - sox) / 50, dy = (e.clientY - soy) / 50; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } inp.mx = dx; inp.my = -dy; knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`; });
const endStick = e => { if (e.pointerId !== sid) return; sid = null; inp.mx = inp.my = 0; stick.style.display = 'none'; };
zone.addEventListener('pointerup', endStick); zone.addEventListener('pointercancel', endStick);
// camera drag
let cid = null, clx = 0;
canvas.addEventListener('pointerdown', e => { if (cid !== null) return; cid = e.pointerId; clx = e.clientX; canvas.setPointerCapture(cid); });
canvas.addEventListener('pointermove', e => { if (e.pointerId !== cid) return; camYaw -= (e.clientX - clx) * 0.006; clx = e.clientX; camDrag = performance.now(); });
const endCam = e => { if (e.pointerId === cid) cid = null; }; canvas.addEventListener('pointerup', endCam); canvas.addEventListener('pointercancel', endCam);
// buttons
function hold(id, prop) { const b = $(id); const on = e => { e.preventDefault(); inp[prop] = true; b.classList.add('on'); }, off = e => { inp[prop] = false; b.classList.remove('on'); }; b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); }
hold('bGas', 'gas'); hold('bBrake', 'brake'); hold('bHand', 'hand'); hold('bRun', 'run'); hold('bHorn', 'horn');
$('bAct').addEventListener('pointerdown', e => { e.preventDefault(); toggleCar(); });
$('bTime').addEventListener('pointerdown', e => { e.preventDefault(); cycleTime(); });
function cycleTime() { const o = ['sunset', 'night', 'noon']; applyPreset(o[(o.indexOf(preset) + 1) % 3]); toast({ sunset: 'Gün batımı', night: 'Gece', noon: 'Öğle' }[preset]); }
function toast(t) { const d = document.createElement('div'); d.textContent = t; $('toasts').appendChild(d); setTimeout(() => d.remove(), 1800); }
function nearestCar(maxD) { let best = null, bd = maxD; for (const c of cars) { const d = Math.hypot(c.x - me.x, c.z - me.z); if (d < bd) { bd = d; best = c; } } return best; }
function setMode(m) { mode = m; document.body.classList.remove('car', 'foot'); document.body.classList.add(m); $('bAct').textContent = m === 'car' ? 'İN' : 'BİN'; }
function toggleCar() {
  if (!started) return;
  if (mode === 'car') {
    const c = curCar; me.x = c.x + Math.cos(c.h) * 2.7; me.z = c.z - Math.sin(c.h) * 2.7; me.h = c.h; c.kind = 'free'; curCar = null; me.mesh.visible = true; setMode('foot');
  } else {
    const c = nearestCar(5); if (!c) { toast('Yakında araba yok'); return; }
    if (c.kind === 'police') heat += 1; if (c.kind === 'ai') { toast('Araç kaptın!'); heat += 0.4; }
    c.kind = 'player'; c.speed = 0; curCar = c; me.mesh.visible = false; setMode('car');
  }
}
// ---------- audio ----------
let actx, engO, engG, hornG;
function initAudio() {
  if (actx) return; try {
    actx = new (window.AudioContext || window.webkitAudioContext)(); engO = actx.createOscillator(); engO.type = 'sawtooth'; const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; engG = actx.createGain(); engG.gain.value = 0; engO.connect(f); f.connect(engG); engG.connect(actx.destination); engO.start();
    hornG = actx.createGain(); hornG.gain.value = 0; for (const fr of [392, 494]) { const o = actx.createOscillator(); o.type = 'square'; o.frequency.value = fr; o.connect(hornG); o.start(); } hornG.connect(actx.destination);
  } catch (e) { actx = null; }
}
function thud() { if (!actx) return; const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 90; o.type = 'triangle'; g.gain.setValueAtTime(0.3, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.3); o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.35); }

// ---------- simulation ----------
function updatePlayer(dt, inn) {
  if (mode === 'car') {
    const thr = (inn.gas ? 1 : 0) - (inn.brake ? 1 : 0);
    driveCar(curCar, thr, inn.mx, inn.hand, dt);
    me.x = curCar.x; me.z = curCar.z;
  } else {
    const f = [Math.sin(camYaw), Math.cos(camYaw)], r = [-Math.cos(camYaw), Math.sin(camYaw)];
    const dx = f[0] * inn.my + r[0] * inn.mx, dz = f[1] * inn.my + r[1] * inn.mx, m = Math.min(1, Math.hypot(dx, dz));
    const spd = (inn.run ? 8.5 : 4.2) * m; me.speed += (spd - me.speed) * Math.min(1, dt * 10);
    if (m > 0.05) { me.h += wrap(Math.atan2(dx, dz) - me.h) * Math.min(1, dt * 12); me.x += Math.sin(me.h) * me.speed * dt; me.z += Math.cos(me.h) * me.speed * dt; }
    me.x = clamp(me.x, -B + 8, SIZE + B - 8); me.z = clamp(me.z, -B + 8, SIZE + B - 8);
    const p = { x: me.x, z: me.z }; collideCircle(p, 0.5); me.x = p.x; me.z = p.z;
    for (const c of cars) { const cx = me.x - c.x, cz = me.z - c.z, d = Math.hypot(cx, cz); if (d < 2.3 && d > 0.01) { me.x += cx / d * (2.3 - d); me.z += cz / d * (2.3 - d); } }
    me.ph += me.speed * dt * 1.8; animPerson(me.mesh, me.ph, Math.min(1, me.speed / 4) * 0.8);
    me.mesh.position.set(me.x, 0.3, me.z); me.mesh.rotation.y = me.h;
  }
}
function updatePeds(dt) {
  const cc = mode === 'car' ? curCar : null;
  for (const p of peds) {
    if (p.state === 'walk') {
      const flee = cc && Math.abs(cc.speed) > 8 && Math.hypot(p.mesh.position.x - cc.x, p.mesh.position.z - cc.z) < 14;
      p.s = (p.s + p.dir * (flee ? 3.6 : 1.5) * dt + PER) % PER;
      const q = loopPos(p.s); const ox = (p.bi + 0.5) * B, oz = (p.bj + 0.5) * B; p.mesh.position.set(ox + q[0], 0.3, oz + q[1]); p.mesh.rotation.y = Math.atan2(q[2] * p.dir, q[3] * p.dir);
      p.ph += dt * (flee ? 12 : 6); animPerson(p.mesh, p.ph, flee ? 1 : 0.6);
      if (cc && Math.abs(cc.speed) > 3.5) {
        for (const off of [-1.4, 0, 1.4]) { const px = cc.x + Math.sin(cc.h) * off, pz = cc.z + Math.cos(cc.h) * off;
          if (Math.hypot(p.mesh.position.x - px, p.mesh.position.z - pz) < 1.5) { p.state = 'fly'; p.vx = Math.sin(cc.h) * cc.speed * 0.8 + rr(-2, 2); p.vz = Math.cos(cc.h) * cc.speed * 0.8 + rr(-2, 2); p.vy = 4 + Math.abs(cc.speed) * 0.15; p.t = 0; cash += 25; heat += 0.6; toast('+$25'); cc.speed *= 0.93; thud(); break; } }
      }
    } else if (p.state === 'fly') {
      const m = p.mesh; p.vy -= 18 * dt; m.position.x += p.vx * dt; m.position.z += p.vz * dt; m.position.y += p.vy * dt; m.rotation.x += 7 * dt; m.rotation.z += 5 * dt;
      if (m.position.y <= 0.3) { m.position.y = 0.3; p.state = 'down'; p.t = 0; m.rotation.set(-Math.PI / 2, m.rotation.y, 0); m.position.y = 0.45; }
    } else { p.t += dt; if (p.t > 3) p.mesh.scale.setScalar(Math.max(0.01, 1 - (p.t - 3) * 1.5)); if (p.t > 3.7) resetPed(p); }
  }
}
function updateWanted(dt) {
  const stars = heat >= 3 ? 3 : heat >= 1.5 ? 2 : heat >= 0.5 ? 1 : 0;
  const pol = cars.filter(c => c.kind === 'police'); const tg = mode === 'car' ? curCar : me;
  if (stars > 0) {
    policeSpawnT -= dt;
    if (pol.length < stars && policeSpawnT <= 0) {
      policeSpawnT = 2.5;
      for (let tries = 0; tries < 12; tries++) {
        const i = Math.floor(Math.random() * (N + 1)), j = Math.floor(Math.random() * (N + 1)), d = Math.hypot(i * B - tg.x, j * B - tg.z);
        if (d > 120 && d < 260) { const c = spawnCar('police', 0x151a24, i * B + LANE, j * B, Math.atan2(tg.x - i * B, tg.z - j * B), 'police'); c.maxF = 38; break; }
      }
    }
    const near = pol.some(c => Math.hypot(c.x - tg.x, c.z - tg.z) < 8), slow = mode === 'foot' || Math.abs(curCar.speed) < 5;
    if (near && slow) bustT += dt; else bustT = Math.max(0, bustT - dt * 0.5);
    if (bustT > 2.5) { bustT = 0; heat = 0; cash = Math.max(0, cash - 200); toast('YAKALANDIN! -$200'); for (const c of pol) removeCar(c); }
    if (!pol.some(c => Math.hypot(c.x - tg.x, c.z - tg.z) < 70)) heat -= dt * 0.12;
  } else { for (const c of pol) removeCar(c); }
  heat = Math.max(0, heat);
  $('stars').innerHTML = [1, 2, 3].map(i => i <= stars ? '<b>★</b>' : '★').join('');
}
function removeCar(c) { scene.remove(c.mesh); cars.splice(cars.indexOf(c), 1); }
function carCollisions() {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j]; if (a.kind === 'ai' && b.kind === 'ai') continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d < 3.6 && d > 0.01) {
      const ov = 3.6 - d, nx = dx / d, nz = dz / d;
      const pa = a.kind !== 'ai', pb = b.kind !== 'ai';
      if (pa) { a.x -= nx * ov * (pb ? 0.5 : 1); a.z -= nz * ov * (pb ? 0.5 : 1); } if (pb) { b.x += nx * ov * (pb && pa ? 0.5 : 1); b.z += nz * ov * (pb && pa ? 0.5 : 1); }
      if (a.kind === 'ai') a.hold = 1.2; if (b.kind === 'ai') b.hold = 1.2;
      const rel = Math.abs(a.speed) + Math.abs(b.speed);
      if (rel > 8) { if (a.kind !== 'ai') a.speed *= 0.7; if (b.kind !== 'ai') b.speed *= 0.7; if (a === curCar || b === curCar) { shake = Math.min(1, rel * 0.03); thud(); } }
    }
  }
}
// ---------- camera / minimap ----------
const mini = $('mini'), mg = mini.getContext('2d'); let mframe = 0;
function drawMini() {
  const s = 0.9, W = 260, tg = me; mg.clearRect(0, 0, W, W); mg.save(); mg.beginPath(); mg.arc(W / 2, W / 2, W / 2, 0, 7); mg.clip(); mg.fillStyle = '#1c2230'; mg.fillRect(0, 0, W, W);
  mg.translate(W / 2, W / 2); mg.rotate(-Math.PI / 2 - Math.atan2(Math.cos(camYaw), Math.sin(camYaw))); mg.scale(s, s); mg.translate(-tg.x, -tg.z);
  mg.fillStyle = '#3a3f4a'; for (let i = -1; i <= N; i++) for (let j = -1; j <= N; j++) mg.fillRect(i * B + ROAD / 2, j * B + ROAD / 2, BLOCK, BLOCK);
  mg.fillStyle = '#2f5a2f'; for (const p of parks) mg.fillRect(p.x - 28, p.z - 28, 56, 56);
  for (const c of cars) { if (c.kind === 'police') { mg.fillStyle = Math.floor(performance.now() / 200) % 2 ? '#f33' : '#38f'; mg.fillRect(c.x - 3, c.z - 3, 6, 6); } else if (c !== curCar && c.kind === 'free') { mg.fillStyle = '#ffd24a'; mg.fillRect(c.x - 2, c.z - 2, 4, 4); } }
  mg.restore(); mg.fillStyle = '#fff'; mg.beginPath(); mg.moveTo(W / 2, W / 2 - 12); mg.lineTo(W / 2 + 8, W / 2 + 8); mg.lineTo(W / 2 - 8, W / 2 + 8); mg.fill();
}
const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3(); let camInit = false;
function updateCamera(dt) {
  const tg = mode === 'car' ? curCar : me; let dist, hgt, lookY;
  if (mode === 'car') {
    dist = 8.2 + Math.abs(curCar.speed) * 0.05; hgt = 3.1 + Math.abs(curCar.speed) * 0.012; lookY = 1.3;
    if (performance.now() - camDrag > 1500) camYaw += wrap((curCar.speed >= -1 ? curCar.h : curCar.h + Math.PI) - camYaw) * Math.min(1, dt * 2.6);
  } else { dist = 5; hgt = 2.4; lookY = 1.5; }
  const tf = clamp(Math.abs(mode === 'car' ? curCar.speed : 0) / 50, 0, 1); fov += (62 + tf * 20 - fov) * Math.min(1, dt * 3); camera.fov = fov; camera.updateProjectionMatrix();
  const want = new THREE.Vector3(tg.x - Math.sin(camYaw) * dist, hgt + (mode === 'car' ? 0 : 0.3), tg.z - Math.cos(camYaw) * dist);
  if (!camInit) { camPos.copy(want); camInit = true; } else camPos.lerp(want, Math.min(1, dt * (mode === 'car' ? 9 : 14)));
  shake = Math.max(0, shake - dt * 2.5); const sx = (Math.random() - 0.5) * shake * 0.5, sy = (Math.random() - 0.5) * shake * 0.5;
  camera.position.set(camPos.x + sx, camPos.y + sy, camPos.z); camTarget.set(tg.x, lookY, tg.z); camera.lookAt(camTarget);
  sky.position.copy(camera.position);
  sun.position.set(tg.x + skyU.sunDir.value.x * 150, skyU.sunDir.value.y * 150, tg.z + skyU.sunDir.value.z * 150); sun.target.position.set(tg.x, 0, tg.z);
  if (night && curCar) { const c = curCar; headSpot.position.set(c.x + Math.sin(c.h) * 2, 1, c.z + Math.cos(c.h) * 2); headSpot.target.position.set(c.x + Math.sin(c.h) * 20, 0, c.z + Math.cos(c.h) * 20); headSpot.intensity = mode === 'car' ? 180 : 0; }
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const inn = started ? readInput() : { mx: 0, my: 0, gas: false, brake: false, hand: true, run: false, horn: false };
  if (!started) camYaw += dt * 0.12;
  updatePlayer(dt, inn);
  for (const c of cars.slice()) { if (c.kind === 'ai') updateAI(c, dt); else if (c.kind === 'police') updatePolice(c, dt); else if (c.kind === 'free') driveCar(c, 0, 0, true, dt); }
  carCollisions();
  for (const c of cars) carVisuals(c, dt);
  updatePeds(dt); if (started) updateWanted(dt);
  updateCamera(dt);
  if (mode === 'car') { $('spd').textContent = Math.round(Math.abs(curCar.speed) * 3.6); }
  if (started && mode === 'foot') { const c = nearestCar(5); const h = $('hint'); h.style.display = c ? 'block' : 'none'; h.textContent = c ? 'E / BİN : arabaya bin' : ''; } else $('hint').style.display = 'none';
  $('cash').textContent = '$' + cash;
  if (actx && engG) { const t = actx.currentTime; engG.gain.setTargetAtTime(mode === 'car' && started ? 0.05 + Math.abs(curCar.speed) * 0.0012 : 0, t, 0.1); engO.frequency.setTargetAtTime(48 + Math.abs(curCar.speed || 0) * 5.5, t, 0.1); hornG.gain.setTargetAtTime(inn.horn && mode === 'car' ? 0.12 : 0, t, 0.02); }
  if ((mframe++ & 1) === 0) drawMini();
  renderer.render(scene, camera);
}
window.__game = { scene, camera, renderer, cars, me, get mode() { return mode; }, applyPreset, start: () => $('go').click() };
applyPreset('sunset');
$('go').disabled = false; $('go').textContent = 'OYNA';
$('go').addEventListener('click', () => { started = true; initAudio(); actx && actx.resume(); $('start').style.display = 'none'; camYaw = curCar.h; camInit = false; try { (document.documentElement.requestFullscreen || (() => { })).call(document.documentElement); screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => { }); } catch (e) { } });
requestAnimationFrame(frame);
