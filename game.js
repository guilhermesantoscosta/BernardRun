(async () => {
const $ = id => document.getElementById(id);
const C = h => new THREE.Color(h).convertSRGBToLinear();
const [T, CARS] = await Promise.all([fetch('data/track.json').then(r => r.json()), fetch('cars.json').then(r => r.json())]);
const L = T.loop, N = L.length, HW = T.width / 2;

// ---- cena ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding; document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ec9ee); scene.fog = new THREE.Fog(C(0x9ec9ee), 250, 1300);
const cam = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 1, 2500);
scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7f4a, .95));
const sun = new THREE.DirectionalLight(0xffffff, .8); sun.position.set(200, 400, 150); scene.add(sun);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });

const basic = (hex, lay = 0) => new THREE.MeshBasicMaterial({ color: C(hex), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -lay, polygonOffsetUnits: -lay });
const mx = L.reduce((a, p) => a + p[0], 0) / N, mz = L.reduce((a, p) => a + p[1], 0) / N;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), basic(0x5f8f3e)); ground.position.set(mx, 0, mz); scene.add(ground);
const flat = (poly, hex, y, lay) => {
  if (poly.length < 3) return;
  const g = new THREE.ShapeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], -p[1])))).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, basic(hex, lay)); m.position.y = y; scene.add(m);
};
T.water.forEach(p => flat(p, 0x3e7fa8, .05, 1)); T.wet.forEach(p => flat(p, 0x4f7a3a, .05, 1));
T.ceu.forEach(p => flat(p, 0xd8cfae, .08, 2)); T.pool.forEach(p => flat(p, 0x34c3e6, .1, 3)); T.pitch.forEach(p => flat(p, 0xc86a3a, .1, 3));
const pc = T.pisc, pm = new THREE.Mesh(new THREE.PlaneGeometry(pc.w, pc.d).rotateX(-Math.PI / 2), basic(0x2c5b7d, 3));
pm.position.set(pc.x, .1, pc.z); pm.rotation.y = pc.ry; scene.add(pm);   // posição aproximada do piscinão (não existe no OSM)

const ribbon = (pts, w, hex, y, lay, closed) => {
  const n = pts.length, pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)], b = pts[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
    const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, nx = -tz / l * w / 2, nz = tx / l * w / 2;
    pos.push(pts[i][0] + nx, y, pts[i][1] + nz, pts[i][0] - nx, y, pts[i][1] - nz);
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n; idx.push(2 * i, 2 * i + 1, 2 * j, 2 * i + 1, 2 * j + 1, 2 * j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  scene.add(new THREE.Mesh(g, basic(hex, lay)));
};
T.rails.forEach(r => ribbon(r, 3.2, 0x6a625a, .12, 4, false));
ribbon(L, T.width + 1.4, 0xe8e8e8, .14, 4, true);
ribbon(L, T.width, 0x3d4046, .16, 5, true);
const dg = new THREE.BufferGeometry().setFromPoints(L.concat([L[0]]).map(p => new THREE.Vector3(p[0], .3, p[1])));
const dash = new THREE.Line(dg, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 4, gapSize: 6 })); dash.computeLineDistances(); scene.add(dash);

const pal = [0xd9c3a5, 0xc98b6b, 0xb8b2a7, 0xe3d6b8, 0xa9bfc9, 0xcf9d7c];
const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), new THREE.MeshLambertMaterial({ color: C(0xffffff) }), T.bld.length);
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
T.bld.forEach((b, i) => {
  q.setFromAxisAngle(yAxis, b[4]);
  m4.compose(new THREE.Vector3(b[0], 0, b[1]), q, new THREE.Vector3(b[2], b[5], b[3]));
  bm.setMatrixAt(i, m4); bm.setColorAt(i, col.setHex(pal[i % pal.length]).convertSRGBToLinear());
});
scene.add(bm);

// ---- carro ----
const loader = new THREE.GLTFLoader(), load = url => new Promise((ok, err) => loader.load(url, ok, undefined, err));
const S = { x: 0, z: 0, h: 0, v: 0, steer: 0 };
let car = null, spec = null, wh = {}, ci = 0, lap = 1, half = false, lapT = 0, best = 0;
const reset = () => {
  Object.assign(S, { x: T.start.x, z: T.start.z, h: T.start.h, v: 0, steer: 0 }); ci = 0; lap = 1; half = false; lapT = 0;
  cam.position.set(S.x - Math.sin(S.h) * 9, 4.2, S.z - Math.cos(S.h) * 9);
};
async function pick(c) {
  try {
    const g = await load(c.file), root = g.scene; root.updateMatrixWorld(true); wh = {};
    const find = s => { let f = null; root.traverse(o => { if (o.name.endsWith(s)) f = o; }); return f; };
    for (const [k, s] of [['FL', 'FrontLeftWheel'], ['FR', 'FrontRightWheel'], ['B', 'BackWheels']]) {
      const o = find(s); if (!o) { console.warn('Roda não encontrada:', c.id, s); continue; }
      const bx = new THREE.Box3().setFromObject(o), piv = new THREE.Group();   // pivô no centro real da roda (não confia na origem do nó)
      piv.rotation.order = 'YXZ'; piv.position.copy(bx.getCenter(new THREE.Vector3())); root.add(piv); piv.updateMatrixWorld(true); piv.attach(o);
      wh[k] = { piv, r: Math.max((bx.max.y - bx.min.y) / 2, .2) };
    }
    if (car) scene.remove(car);
    car = new THREE.Group(); car.add(root); scene.add(car); spec = c; reset(); $('garage').style.display = 'none';
  } catch (e) { console.error(e); alert('Não consegui carregar ' + c.file + ' (abra por um servidor local ou GitHub Pages)'); }
}
$('garage').innerHTML = '<h1>BernardRun</h1><p>Escolha seu carro</p>';
CARS.forEach(c => { const b = document.createElement('button'); b.textContent = c.name; b.onclick = () => pick(c); $('garage').appendChild(b); });
cam.position.set(T.start.x, 70, T.start.z + 90); cam.lookAt(T.start.x, 0, T.start.z);

const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = 1;
  if (e.code === 'KeyR') reset(); if (e.code === 'KeyC') $('garage').style.display = 'flex';
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => keys[e.code] = 0);

function step(dt) {
  const up = keys.KeyW || keys.ArrowUp, dn = keys.KeyS || keys.ArrowDown, lf = keys.KeyA || keys.ArrowLeft, rt = keys.KeyD || keys.ArrowRight;
  let b2 = 1e18, bi = ci;
  for (let k = -60; k <= 60; k++) { const i = (ci + k + N) % N, dx = S.x - L[i][0], dz = S.z - L[i][1], d = dx * dx + dz * dz; if (d < b2) { b2 = d; bi = i; } }
  ci = bi; const off = Math.sqrt(b2) > HW + 1, lim = spec.max * (off ? .45 : 1);
  if (up) S.v += spec.accel * dt * (1 - Math.max(S.v, 0) / (spec.max * 1.05));
  if (dn) S.v -= (S.v > 0 ? 35 : 8) * dt;
  S.v -= S.v * (off ? 1.1 : .05) * dt;
  if (!up && !dn) S.v -= Math.sign(S.v) * Math.min(Math.abs(S.v), 4 * dt);
  if (S.v > lim) S.v += (lim - S.v) * Math.min(1, 3 * dt);
  S.v = Math.max(S.v, -10);
  const tgt = ((lf ? 1 : 0) - (rt ? 1 : 0)) * .6 / (1 + Math.abs(S.v) * .12);
  S.steer += (tgt - S.steer) * Math.min(1, 8 * dt);
  S.h += S.v / 2.6 * Math.tan(S.steer) * dt;
  S.x += Math.sin(S.h) * S.v * dt; S.z += Math.cos(S.h) * S.v * dt;
  lapT += dt;
  if (ci > N * .5 && ci < N * .9) half = true;
  if (half && ci < N * .1) { best = best ? Math.min(best, lapT) : lapT; lap++; lapT = 0; half = false; }
}
function draw(dt) {
  car.position.set(S.x, .25, S.z); car.rotation.y = S.h;
  for (const k in wh) { const w = wh[k]; w.piv.rotation.x = (w.piv.rotation.x + S.v * dt / w.r) % (2 * Math.PI); if (k !== 'B') w.piv.rotation.y = S.steer; }
  const fx = Math.sin(S.h), fz = Math.cos(S.h), k = Math.min(1, 5 * dt);
  cam.position.x += (S.x - fx * 9 - cam.position.x) * k; cam.position.z += (S.z - fz * 9 - cam.position.z) * k; cam.position.y = 4.2;
  cam.lookAt(S.x + fx * 6, 1.6, S.z + fz * 6);
  $('kmh').textContent = Math.round(Math.abs(S.v) * 3.6) + ' km/h';
  $('lap').textContent = 'Volta ' + lap + ' · ' + lapT.toFixed(1) + 's' + (best ? ' · melhor ' + best.toFixed(1) + 's' : '');
  const m = T.marks.find(m => Math.hypot(m.x - S.x, m.z - S.z) < 130); $('place').textContent = m ? '📍 ' + m.n : '';
}
let last = performance.now();
(function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (t - last) / 1000); last = t;
  if (car && $('garage').style.display === 'none') { step(dt); draw(dt); }
  renderer.render(scene, cam);
})(last);
})();
