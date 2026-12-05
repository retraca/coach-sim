// The match in 3D: three.js draws the men and the ball that motion3d.js poses from the tape. The page loads this
// only when the coach turns 3D on; it draws into its own canvas over the 2D one, on the match's clock (its tick).
// Tape meters (x, y, z) are three's (x - 52.5, z, 34 - y): the near touchline (y 0) is on the main camera's side.
import * as THREE from './three.module.min.js';
import { Motion, PARTS, MEN, bodyOf } from './motion3d.js';

const KIT = { shirt: ['#d6332b', '#2452c7'], shorts: ['#f4f3ee', '#17224a'], keep: ['#e8912d', '#15a3a3'], keepShorts: '#202326', glove: '#f2f5df', boot: '#151515', pick: '#f6c915' };
// one neutral look for every man until the coach sets his own in the player card (or a photo gives it, design 10
// decision 13): never guessed from a nationality, a name or at random
const LOOK = { skin: '#c69c78', hair: '#3b2a20', style: 'short' };
const GRASS = ['#3e8b4f', '#377f47'];
const R = bodyOf(181); // the man the meshes are modeled on
const BALL = 0.11;
// how far from the middle the TV camera lets the ball go across the frame, as a share of the half-width (`aim`)
const EDGE = 0.6;
// and the tactical camera, either way (its frame shows more, so the ball may go further out)
const EDGE_TOP = 0.75;
// and up and down on TV on a phone, where a lofted ball over the far side left the top of the frame
const EDGE_UP = 0.7;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Where the foot and the top of the frame meet the grass, for a camera at pos looking at at with C meters across
 * there: distances along the ground from under the camera, the way it looks (negative: behind it; Infinity: the sky). */
function reach(pos, at, C, asp) {
  const dh = Math.hypot(at.x - pos.x, at.z - pos.z), dy = pos.y - at.y, a = Math.atan2(dy, dh);
  // half the angle of view up and down, as aim sets the fov (12 to 60 degrees)
  const half = clamp(Math.atan(C / 2 / Math.hypot(dh, dy) / asp), Math.PI / 30, Math.PI / 6);
  const g = (b) => (b <= 1e-3 ? Infinity : pos.y / Math.tan(b));
  return [g(a + half), g(a - half)];
}
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const tex = (c, repeat) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

// ---- the men: one instanced mesh per piece, posed by each part's matrix ----
// piece: mesh, body part, one per man or a left and a right, which kit color
const PIECES = [
  ['shorts', 0, 1, 'shorts'], ['shirt', 1, 1, 'shirt'], ['head', 2, 1, 'skin'],
  // one hair piece per style: a man shows only his own (bald shows none)
  ['hair', 2, 1, 'hair', 'short'], ['hairShaved', 2, 1, 'hair', 'shaved'], ['hairFull', 2, 1, 'hair', 'full'], ['hairLong', 2, 1, 'hair', 'long'],
  ['sleeve', 3, 2, 'shirt'], ['arm', 3, 2, 'arm'], ['fore', 5, 2, 'arm'], ['hand', 5, 2, 'hand'],
  ['leg', 7, 2, 'shorts'], ['thigh', 7, 2, 'skin'], ['sock', 9, 2, 'sock'], ['boot', 11, 2, 'boot'],
];
// per part: the reference man's length along it (0: a unit axis that scales with height) and whether build widens it
const SPAN = [[0, 1], [R.spine, 1], [0, 0], [R.upper, 1], [R.upper, 1], [R.fore, 1], [R.fore, 1], [R.thigh, 1], [R.thigh, 1], [R.shin, 1], [R.shin, 1], [0, 0], [0, 0]];
// the referee and his assistants (places 22-24): all in black, with the one neutral look, as nobody chose theirs
const OFFICIALS = [{ cm: 183, kg: 78, style: 'shaved' }, { cm: 179, kg: 74, style: 'short' }, { cm: 181, kg: 76, style: 'short' }];
const REF_KIT = { shirt: '#1c1d21', shorts: '#141518', skin: LOOK.skin, hair: LOOK.hair, arm: LOOK.skin, hand: LOOK.skin, sock: '#1c1d21', boot: KIT.boot };
// keepers wear long sleeves and gloves
function kitOf(team, gk, look) {
  const shirt = gk ? KIT.keep[team] : KIT.shirt[team], skin = look.skin || LOOK.skin;
  return { shirt, shorts: gk ? KIT.keepShorts : KIT.shorts[team], skin, hair: look.hair || LOOK.hair, arm: gk ? shirt : skin, hand: gk ? KIT.glove : skin, sock: shirt, boot: KIT.boot };
}

function geo(pos, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** A closed tube up +y through sections [y, half width (x), half depth (z), shift in z]; round 2 is an ellipse, more is boxier. */
function tube(secs, seg = 10, round = 2) {
  const pos = [], idx = [], n = secs.length, e = 2 / round;
  for (const [y, w, d, f = 0] of secs) for (let j = 0; j < seg; j++) { const a = (j / seg) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); pos.push(w * Math.sign(c) * Math.abs(c) ** e, y, d * Math.sign(s) * Math.abs(s) ** e + f); }
  for (let r = 0; r + 1 < n; r++) for (let j = 0; j < seg; j++) { const a = r * seg + j, b = r * seg + ((j + 1) % seg); idx.push(a, a + seg, b, b, a + seg, b + seg); }
  for (const [r, up] of [[0, false], [n - 1, true]]) {
    const c = pos.length / 3, [y, , , f = 0] = secs[r];
    pos.push(0, y, f);
    for (let j = 0; j < seg; j++) { const a = r * seg + j, b = r * seg + ((j + 1) % seg); idx.push(...(up ? [c, b, a] : [c, a, b])); }
  }
  return geo(pos, idx);
}
/** Hair: a cap over the head, down to the brow in front and below the ears at the back. Angle 0 is the front (+z). */
function hairCap(rx, ry, rz, cy, cz) {
  const S = 16, N = 6, pos = [], idx = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= S; j++) {
    const th = (j / S) * 2 * Math.PI, back = (1 - Math.cos(th)) / 2, ph = ((0.36 + 0.3 * back) * Math.PI * i) / N;
    pos.push(rx * Math.sin(ph) * Math.sin(th), cy + ry * Math.cos(ph), cz + rz * Math.sin(ph) * Math.cos(th));
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + 1, c = a + S + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  return geo(pos, idx);
}
/** Several indexed geometries as one (positions and normals); the inputs are freed. */
function merge(list) {
  const pos = [], nor = [], idx = [];
  let n = 0;
  for (const g of list) {
    const p = g.attributes.position.array, q = g.attributes.normal.array, ix = g.index.array;
    for (let k = 0; k < p.length; k++) { pos.push(p[k]); nor.push(q[k]); }
    for (let k = 0; k < ix.length; k++) idx.push(ix[k] + n);
    n += p.length / 3;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
// Each piece in its part's frame for the 1.81 m man, meters: x his left, y along the part. z is his front on the
// pelvis, chest, head and feet, his back on a hanging arm or leg (a bone's frame turns over with it).
function bodyGeos() {
  // the boot is built along y heel to toe and laid down: its sole 7.1 cm under the ankle
  const BY = [-0.075, -0.03, 0.05, 0.14, 0.215], BW = [0.036, 0.045, 0.048, 0.038, 0.025], BH = [0.042, 0.036, 0.027, 0.018, 0.012];
  return {
    shorts: tube([[-0.13, 0.15, 0.1], [-0.04, 0.175, 0.115], [0.05, 0.17, 0.11], [0.115, 0.155, 0.1]], 12, 2.4),
    // the hem a little wider than the shorts' waist under it, so the shorts never poke through it (5 Dec close-ups)
    shirt: tube([[-0.045, 0.18, 0.118], [0.03, 0.172, 0.112], [0.12, 0.163, 0.106], [0.27, 0.185, 0.115, 0.01], [0.38, 0.2, 0.11], [0.44, 0.17, 0.09], [0.48, 0.07, 0.06]], 14, 2.6),
    head: merge([new THREE.SphereGeometry(1, 14, 10).scale(0.08, 0.112, 0.097), new THREE.CylinderGeometry(0.05, 0.056, 0.14, 10, 1, true).translate(0, -0.11, -0.008)]),
    hair: hairCap(0.086, 0.118, 0.104, 0.006, -0.004),
    hairShaved: hairCap(0.0815, 0.1135, 0.0985, 0.002, -0.002),
    hairFull: hairCap(0.104, 0.138, 0.12, 0.022, -0.01),
    // long: the cap and hair down the back of the neck to the shoulders
    hairLong: merge([hairCap(0.088, 0.12, 0.106, 0.006, -0.006), tube([[-0.18, 0.07, 0.028, -0.072], [-0.1, 0.082, 0.036, -0.074], [-0.02, 0.086, 0.044, -0.064], [0.02, 0.08, 0.04, -0.05]], 12, 2.2)]),
    sleeve: tube([[-0.04, 0.055, 0.055], [0.06, 0.054, 0.052], [0.15, 0.05, 0.048], [0.16, 0.05, 0.048]], 8),
    arm: tube([[0.13, 0.043, 0.043], [0.25, 0.04, 0.038], [0.34, 0.036, 0.035]], 8),
    fore: tube([[-0.02, 0.036, 0.035], [0.08, 0.038, 0.034], [0.2, 0.03, 0.026], [0.265, 0.026, 0.022]], 8),
    hand: tube([[0.255, 0.015, 0.03], [0.3, 0.016, 0.042], [0.34, 0.014, 0.038], [0.37, 0.012, 0.025]], 8),
    leg: tube([[-0.02, 0.09, 0.095], [0.1, 0.088, 0.09], [0.2, 0.085, 0.085]], 10),
    thigh: tube([[0.17, 0.07, 0.072], [0.3, 0.062, 0.064], [0.42, 0.05, 0.052], [0.46, 0.048, 0.05]], 10),
    sock: tube([[-0.02, 0.05, 0.052], [0.1, 0.052, 0.058, 0.008], [0.25, 0.042, 0.045], [0.4, 0.032, 0.034], [0.46, 0.03, 0.032]], 10),
    boot: tube(BY.map((y, k) => [y, BW[k], BH[k], 0.071 - BH[k]]), 10, 2.6).rotateX(Math.PI / 2),
  };
}
/** One part's matrix into an instance slot: the tape basis turned into three's axes, scaled for this man. */
function put(arr, slot, P, o, kx, ky) {
  const d = slot * 16;
  arr[d] = P[o] * kx; arr[d + 1] = P[o + 2] * kx; arr[d + 2] = -P[o + 1] * kx; arr[d + 3] = 0;
  arr[d + 4] = P[o + 3] * ky; arr[d + 5] = P[o + 5] * ky; arr[d + 6] = -P[o + 4] * ky; arr[d + 7] = 0;
  arr[d + 8] = P[o + 6] * kx; arr[d + 9] = P[o + 8] * kx; arr[d + 10] = -P[o + 7] * kx; arr[d + 11] = 0;
  arr[d + 12] = P[o + 9] - 52.5; arr[d + 13] = P[o + 11]; arr[d + 14] = 34 - P[o + 10]; arr[d + 15] = 1;
}

// ---- the ground and the stadium, all drawn here: nothing to download ----
function pitchTexture(W, aniso) {
  const H = Math.round((W * 74) / 111), s = W / 111, c = cv(W, H), g = c.getContext('2d');
  const X = (x) => (x + 3) * s, Y = (y) => (71 - y) * s;
  for (let k = -1; k < 15; k++) { g.fillStyle = GRASS[(k + 2) % 2]; g.fillRect(Math.floor(X(k * 7.5)), 0, Math.ceil(7.5 * s) + 1, H); }
  // a little grain so the grass is not flat paint
  const n = cv(128, 128), ng = n.getContext('2d'), rnd = rng(11);
  for (let k = 0; k < 2600; k++) {
    ng.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${0.05 + 0.06 * rnd()})` : `rgba(255,255,255,${0.03 + 0.04 * rnd()})`;
    ng.fillRect((rnd() * 128) | 0, (rnd() * 128) | 0, 1 + ((rnd() * 2) | 0), 1 + ((rnd() * 2) | 0));
  }
  g.fillStyle = g.createPattern(n, 'repeat');
  g.fillRect(0, 0, W, H);
  g.strokeStyle = g.fillStyle = 'rgba(255,255,255,.92)';
  g.lineWidth = 0.12 * s;
  const box = (x0, y0, x1, y1) => g.strokeRect(X(x0), Y(y1), (x1 - x0) * s, (y1 - y0) * s);
  const arc = (x, y, r, a0, a1) => { g.beginPath(); g.arc(X(x), Y(y), r * s, a0, a1); g.stroke(); };
  const spot = (x, y) => { g.beginPath(); g.arc(X(x), Y(y), 0.13 * s, 0, 7); g.fill(); };
  box(0, 0, 105, 68);
  g.beginPath(); g.moveTo(X(52.5), Y(0)); g.lineTo(X(52.5), Y(68)); g.stroke();
  arc(52.5, 34, 9.15, 0, 7);
  spot(52.5, 34);
  for (const [x0, sx] of [[0, 1], [105, -1]]) {
    box(Math.min(x0, x0 + sx * 16.5), 13.84, Math.max(x0, x0 + sx * 16.5), 54.16);
    box(Math.min(x0, x0 + sx * 5.5), 24.84, Math.max(x0, x0 + sx * 5.5), 43.16);
    spot(x0 + sx * 11, 34);
    // the part of the arc outside the box
    if (sx > 0) arc(11, 34, 9.15, -0.9257, 0.9257); else arc(94, 34, 9.15, Math.PI - 0.9257, Math.PI + 0.9257);
  }
  for (const [x, y, a] of [[0, 0, -Math.PI / 2], [105, 0, Math.PI], [105, 68, Math.PI / 2], [0, 68, 0]]) arc(x, y, 1, a, a + Math.PI / 2);
  const t = tex(c);
  t.anisotropy = aniso;
  return t;
}
function ballTexture() {
  // dark patches on the twelve corners of an icosahedron, so the roll shows
  const W = 256, H = 128, c = cv(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), p = 1.618034;
  const V = [[0, 1, p], [0, -1, p], [0, 1, -p], [0, -1, -p], [1, p, 0], [-1, p, 0], [1, -p, 0], [-1, -p, 0], [p, 0, 1], [-p, 0, 1], [p, 0, -1], [-p, 0, -1]].map((v) => v.map((x) => x / Math.hypot(...v)));
  for (let r = 0; r < H; r++) for (let k = 0; k < W; k++) {
    // three's sphere: u turns about y from -x, v runs from the top
    const th = ((r + 0.5) / H) * Math.PI, ph = ((k + 0.5) / W) * 2 * Math.PI, x = -Math.cos(ph) * Math.sin(th), y = Math.cos(th), z = Math.sin(ph) * Math.sin(th);
    let best = -1;
    for (const q of V) best = Math.max(best, q[0] * x + q[1] * y + q[2] * z);
    const o = (r * W + k) * 4, dark = clamp((best - 0.935) / 0.02, 0, 1), val = Math.round(246 - 212 * dark);
    img.data[o] = img.data[o + 1] = img.data[o + 2] = val;
    img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}
// an assistant's flag: red and yellow squares
function flagTexture() {
  const c = cv(64, 48), g = c.getContext('2d');
  for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) { g.fillStyle = (a + b) % 2 ? '#f2d21b' : '#d8261c'; g.fillRect(a * 16, b * 16, 16, 16); }
  return tex(c);
}
function blobTexture() {
  const c = cv(64, 64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,.65)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return tex(c);
}
function netTexture() {
  const c = cv(32, 32), g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 32, 2);
  g.fillRect(0, 0, 2, 32);
  return tex(c, true);
}
function skyTexture() {
  const c = cv(2, 256), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#8db5df'); gr.addColorStop(1, '#dbe6ef');
  g.fillStyle = gr;
  g.fillRect(0, 0, 2, 256);
  return tex(c);
}
function crowdTexture(W) {
  // rows of seated fans; at match distance they read as a crowd, not as people. One neutral tone for every head.
  const H = W / 4, c = cv(W, H), g = c.getContext('2d'), rnd = rng(7), cols = 64, rows = 16, cw = W / cols, rh = H / rows;
  const shirts = ['#d6332b', '#b8291f', '#ececec', '#2452c7', '#1d3d8f', '#40464f', '#f0c419', '#1f1f1f', '#8a8f98', '#ececec'];
  g.fillStyle = '#2a2f36';
  g.fillRect(0, 0, W, H);
  for (let r = 0; r < rows; r++) {
    g.fillStyle = '#21252b';
    g.fillRect(0, r * rh + rh * 0.86, W, rh * 0.14);
    for (let k = 0; k < cols; k++) {
      if (rnd() < 0.12) continue; // an empty seat
      const x = k * cw + cw * (0.12 + 0.16 * rnd()), y = r * rh;
      g.fillStyle = shirts[(rnd() * shirts.length) | 0];
      g.fillRect(x, y + rh * 0.42, cw * 0.66, rh * 0.44);
      g.fillStyle = '#a08a78';
      g.beginPath(); g.arc(x + cw * 0.33, y + rh * 0.3, Math.min(cw, rh) * 0.2, 0, 7); g.fill();
    }
  }
  return tex(c, true);
}
function boardTexture() {
  // plain panels, no names: 24 m a turn
  const c = cv(256, 16), g = c.getContext('2d'), P = ['#173a63', '#0f2a46', '#1e5a86', '#0f2a46'];
  for (let k = 0; k < 4; k++) { g.fillStyle = P[k]; g.fillRect(k * 64, 0, 64, 16); }
  g.fillStyle = 'rgba(255,255,255,.7)';
  g.fillRect(0, 0, 256, 2);
  return tex(c, true);
}
/** A quad a b (bottom left, right), c d (top left, right), facing (b - a) x (c - a), its texture repeated U by V. */
function quad(a, b, c, d, U = 1, V = 1) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, U, 0, 0, V, U, V], 2));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  g.computeVertexNormals();
  return g;
}
function goals(scene, net) {
  const parts = [];
  for (const sx of [-1, 1]) {
    for (const z of [-3.72, 3.72]) parts.push(new THREE.CylinderGeometry(0.06, 0.06, 2.56, 12).translate(sx * 52.5, 1.28, z));
    parts.push(new THREE.CylinderGeometry(0.06, 0.06, 7.56, 12).rotateX(Math.PI / 2).translate(sx * 52.5, 2.5, 0));
  }
  scene.add(new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ color: '#f4f4f4', emissive: '#4a4a4a' })));
  // the net: a roof sloping back, a back down to the grass, two sides; its mesh 12 cm
  const pos = [], uv = [], q = 0.12, W = 3.66;
  const tri = (a, b, c, ua, ub, uc) => { pos.push(...a, ...b, ...c); uv.push(...ua, ...ub, ...uc); };
  for (const sx of [-1, 1]) {
    const P = (d, h, z) => [sx * (52.5 + d), h, z];
    let v0 = 0;
    for (const [[d0, h0], [d1, h1]] of [[[0, 2.44], [1.2, 2.2]], [[1.2, 2.2], [2, 0]]]) {
      const v1 = v0 + Math.hypot(d1 - d0, h1 - h0) / q, u = (2 * W) / q;
      tri(P(d0, h0, -W), P(d0, h0, W), P(d1, h1, -W), [0, v0], [u, v0], [0, v1]);
      tri(P(d0, h0, W), P(d1, h1, W), P(d1, h1, -W), [u, v0], [u, v1], [0, v1]);
      v0 = v1;
    }
    const side = [[0, 0], [0, 2.44], [1.2, 2.2], [2, 0]], U = ([d, h]) => [d / q, h / q];
    for (const z of [-W, W]) for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) tri(P(...side[a], z), P(...side[b], z), P(...side[c], z), U(side[a]), U(side[b]), U(side[c]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: net, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })));
}
function stands(scene, crowd) {
  const seats = new THREE.MeshLambertMaterial({ map: crowd }), wall = new THREE.MeshLambertMaterial({ color: '#2b3138' }), out = [];
  // outward (x, z), front and back distance from the center spot, half length, front and back height
  for (const [nx, nz, d0, d1, half, h0, h1] of [[0, 1, 43, 67, 62, 2, 16], [0, -1, 43, 67, 62, 2, 16], [1, 0, 62.5, 82.5, 43, 2, 13], [-1, 0, 62.5, 82.5, 43, 2, 13]]) {
    const at = (d, l, y) => [nx * d - nz * l, y, nz * d + nx * l], V = Math.hypot(d1 - d0, h1 - h0) / 12.8, U = (2 * half) / 34;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(quad(at(d0, -half, h0), at(d0, half, h0), at(d1, -half, h1), at(d1, half, h1), U, V), seats));
    g.add(new THREE.Mesh(quad(at(d0, -half, 0), at(d0, half, 0), at(d0, -half, h0), at(d0, half, h0)), wall));
    g.userData = { nx, nz, d0 };
    scene.add(g);
    out.push(g);
  }
  return out;
}
function boards(scene, t) {
  const pos = [], uv = [], idx = [];
  for (const [x0, z0, x1, z1] of [[-55, 38.5, 55, 38.5], [-55, -38.5, 55, -38.5], [57.5, -30, 57.5, 30], [-57.5, -30, -57.5, 30]]) {
    const L = Math.hypot(x1 - x0, z1 - z0) / 24, n = pos.length / 3;
    pos.push(x0, 0, z0, x1, 0, z1, x0, 0.9, z0, x1, 0.9, z1);
    uv.push(0, 0, L, 0, 0, 1, L, 1);
    idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide })));
}

/**
 * Open the 3D view in host (the div around the 2D canvas) for match m. look(player) gives { foot, kg, skin, hair,
 * style } when known (style: short, shaved, full, long or bald); who(i) gives { name } for the name tags. Returns the view: frame(tick, sel) draws a moment, cycle()
 * swaps the camera, pick(x, y) finds the man at a point (css px in the canvas, or -1), dispose() frees it all.
 */
export function open(host, m, { look = () => ({}), who = null, phone = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'c3d';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'The match in 3D');
  const flat2d = host.querySelector('canvas');
  host.insertBefore(canvas, flat2d ? flat2d.nextSibling : host.firstChild); // under the overlays that follow it
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    canvas.remove();
    throw e;
  }
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 1, 700);
  scene.background = skyTexture();
  scene.fog = new THREE.Fog('#d3dee8', 170, 440);
  scene.add(new THREE.HemisphereLight('#e2efff', '#47613f', 1.5));
  const sun = new THREE.DirectionalLight('#fff3df', 2.4);
  sun.position.set(-40, 80, 30);
  scene.add(sun);
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(111, 74).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: pitchTexture(phone ? 2048 : 4096, renderer.capabilities.getMaxAnisotropy()) })));
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(340, 280).rotateX(-Math.PI / 2).translate(0, -0.03, 0), new THREE.MeshLambertMaterial({ color: '#336f42' })));
  goals(scene, netTexture());
  const tiers = stands(scene, crowdTexture(phone ? 512 : 1024));
  boards(scene, boardTexture());

  const shared = new THREE.MeshLambertMaterial(), G = bodyGeos(), col = new THREE.Color();
  const pieces = PIECES.map(([name, part, sides, key, style]) => {
    const mesh = new THREE.InstancedMesh(G[name], shared, MEN * sides);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.setColorAt(0, col.set('#fff'));
    scene.add(mesh);
    return { mesh, part, sides, key, style };
  });
  // blob shadows: one soft disc under each man and under the ball
  const blob = blobTexture(), ground = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const onGround = (o) => Object.assign({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, o);
  const shadows = new THREE.InstancedMesh(ground, new THREE.MeshBasicMaterial(onGround({ map: blob, opacity: 0.3 })), MEN);
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.frustumCulled = false;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL, 24, 16), new THREE.MeshLambertMaterial({ map: ballTexture(), emissive: '#3a3a3a' }));
  const ballShadow = new THREE.Mesh(ground, new THREE.MeshBasicMaterial(onGround({ map: blob })));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial(onGround({ color: KIT.pick, opacity: 0.95, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })));
  ring.visible = false;
  scene.add(shadows, ball, ballShadow, ring);
  // the assistants' flags: a 0.5 m stick from the fist, the cloth on its far half
  const stick = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.009, 0.5, 6).translate(0, 0.25, 0), new THREE.MeshLambertMaterial({ color: '#d9d9d9' }), 2);
  const cloth = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.24).translate(0.15, 0.37, 0), new THREE.MeshLambertMaterial({ map: flagTexture(), side: THREE.DoubleSide }), 2);
  for (const f of [stick, cloth]) { f.instanceMatrix.setUsage(THREE.DynamicDrawUsage); f.frustumCulled = false; scene.add(f); }
  const flagHand = [1, 0]; // the hand each assistant holds it in (0 left, 1 right)
  // name tags for the man picked and the man nearest the ball, as the 2D view names them
  const tags = who ? [0, 1].map(() => { const d = document.createElement('div'); d.className = 'tag3d'; d.hidden = true; host.append(d); return d; }) : [];

  let frames = null, meta = null, motion = null, menKey = null, raf = 0, lastCall = -1e9, lastDraw = performance.now(), settle = 0, tick = m.tick, sel = -1, fixed = null, walk = null;
  const gone = new Array(MEN).fill(false), hairOf = new Array(MEN).fill(LOOK.style), v = new THREE.Vector3(), dq = new THREE.Quaternion(), axis = new THREE.Vector3(), spin = new THREE.Vector3(), was = { x: 0, y: 0 }, wo = {};
  const view = { mode: 'tv', pos: new THREE.Vector3(), at: new THREE.Vector3(), C: 42, ready: false, vPos: new THREE.Vector3(), vAt: new THREE.Vector3() };
  const want = { pos: new THREE.Vector3(), at: new THREE.Vector3(), C: 42 };
  // a critically damped spring toward `to` over about T seconds: the pan's speed carries from frame to frame, so a pass
  // struck, which moves the aim point ahead of the ball at once, starts a pan instead of jerking one
  const damp = (cur, vel, to, T, dt) => {
    const w = 2 / T, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    for (const c of ['x', 'y', 'z']) {
      const ch = cur[c] - to[c], tmp = (vel[c] + w * ch) * dt;
      vel[c] = (vel[c] - w * tmp) * e;
      cur[c] = to[c] + (ch + tmp) * e;
    }
  };
  const perf = { n: 0, cpu: 0 };

  /** Who is on: the men in each place at this tick (substitutes), their sizes and kits, and who is sent off. */
  function refresh() {
    let key = '';
    const kSub = m.k?.sub ?? -1;
    for (const e of meta.events) { if (e[0] > tick) break; if (e[1] === kSub) key += `${e[0]}.${e[2]},`; }
    gone.fill(false);
    for (const [t, a] of meta.sent_off || []) if (t <= tick) { gone[a] = true; key += `x${a}`; }
    if (key === menKey) return;
    menKey = key;
    const men = [];
    for (let i = 0; i < 22; i++) {
      const p = m.manAt(i, tick), L = look(p) || {}, kit = kitOf(i < 11 ? 0 : 1, p.role === 'GK', L);
      hairOf[i] = L.style || LOOK.style;
      men.push({ cm: p.attrs?.height, strength: p.attrs?.strength, kg: L.kg, foot: L.foot, seed: p.id ?? p.name });
      for (const pc of pieces) for (let f = 0; f < pc.sides; f++) pc.mesh.setColorAt(i * pc.sides + f, col.set(kit[pc.key]));
    }
    OFFICIALS.forEach((o, j) => {
      const i = 22 + j;
      hairOf[i] = o.style;
      men.push({ cm: o.cm, strength: 0.5, kg: o.kg, foot: 'right', seed: `official ${j}` });
      for (const pc of pieces) for (let f = 0; f < pc.sides; f++) pc.mesh.setColorAt(i * pc.sides + f, col.set(REF_KIT[pc.key]));
    });
    for (const pc of pieces) pc.mesh.instanceColor.needsUpdate = true;
    if (motion) motion.setMen(men); else motion = new Motion(meta, frames, men);
  }

  /** Where the camera wants to be: mostly on the ball, a quarter on the men around it, a little ahead of a pass. */
  // k: how far the zoom (and off TV, the whole camera) closes on its target this frame; dt: the seconds that stand for
  function aim(k, snap, dt = 0) {
    // while a goal is celebrated the camera stays on the scorer, not on the ball waiting on the center spot
    const fc = !view.replay && motion.focus(motion.t), b = fc ? { x: fc.m.x, y: fc.m.y, z: 0, vx: 0, vy: 0 } : motion.ballAt, P = motion.parts, asp = cam.aspect, tall = asp < 1;
    const ck = !view.replay && !fc ? motion.tape.corners.find((c) => motion.t >= c.a && motion.t < c.b) : null; // a corner about to be taken
    // thin: a phone on its side (the 3D view is 844x284 at 844x390); cf: a corner these frames are set for
    const thin = asp > 2.2, cf = ck && (tall || thin);
    let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < 22; i++) {
      const o = i * PARTS * 12 + 9;
      if (!gone[i] && (P[o] - b.x) ** 2 + (P[o + 1] - b.y) ** 2 < 400) { sx += P[o]; sy += P[o + 1]; n++; }
    }
    let fx = b.x + clamp(b.vx * 0.25, -8, 8), fy = b.y + clamp(b.vy * 0.25, -8, 8);
    if (n) { fx = 0.75 * fx + 0.25 * (sx / n); fy = 0.75 * fy + 0.25 * (sy / n); }
    const x = clamp(fx - 52.5, -50, 50), z = clamp(34 - fy, -30, 30), speed = Math.hypot(b.vx, b.vy);
    if (view.replay) {
      // the goal again: high in the stand behind the goal it went in, a little off center, closing in as the ball comes
      const sg = view.replay.right ? 1 : -1;
      want.pos.set(sg * 70, 14, sg * -6);
      want.at.set(x, 0.35 * clamp(b.z, 0, 8), z);
      want.C = clamp(12 + 0.3 * Math.hypot(x - want.pos.x, z - want.pos.z), 20, 36) * (tall ? 0.75 : 1);
    } else if (view.mode === 'tv') {
      // the gantry on the main stand: high on the halfway line, it slides a little along and zooms out on long balls.
      // Upright on a phone higher (40 m, was 27): the frame is tall, and from 27 m its top reached 70 m past the far
      // touchline, so the stand took 40-50% of it (5 Dec QA, 390x844)
      want.pos.set(0.55 * x, tall ? 40 : 22, tall ? 58 : 66);
      want.at.set(x, 0.35 * clamp(b.z, 0, 8), z);
      // meters across at the ball: tighter on a phone held upright, so the men stay big enough to read
      want.C = (tall ? 12 + 12 * asp : clamp(24 + 12 * asp, 32, 54)) * (1 + 0.2 * clamp((speed - 8) / 15, 0, 1)) * (fc && fc.i >= 0 ? 0.6 : 1); // in on a celebration
      // the lead on a pass and the men around it never take the ball out of the middle of the frame: on a phone held
      // upright the frame is 17 m across, and an 8 m lead put the ball on its edge (5 Dec QA)
      const off = 0.3 * want.C;
      want.at.x = clamp(x, b.x - 52.5 - off, b.x - 52.5 + off);
      want.pos.x = 0.55 * want.at.x;
      // a corner on a phone held upright: the taker, the goal mouth and the six-yard box in one frame (5 Dec QA: the
      // frame was the flag and the stand, the box off it). From 10-16 m higher and 29-32 m across, so the stand behind
      // the goal takes 14% of it (it took 30% from 40 m up at 34 m across), and the taker a step behind the flag and
      // the six-yard box stay inside 90% of the half-frame; from the far flag the whole box fits too
      if (ck && tall) {
        const gx = ck.x > 52.5 ? 52.5 : -52.5, near = ck.y < 34;
        want.at.set(gx * (near ? 0.92 : 0.84), 0, near ? 19.5 : 5);
        want.pos.set(0.55 * want.at.x, near ? 56 : 50, 58);
        want.C = near ? 29 : 32;
      }
      // on its side the frame is short: the flag to the six-yard box is 43 m deep. Set nearer the box and 52-56 m
      // across, the whole box is in and the stand behind the goal takes 15% of it (28% set halfway at 54 m)
      if (ck && thin) {
        const gx = ck.x > 52.5 ? 52.5 : -52.5, near = ck.y < 34;
        want.at.set(gx * (near ? 0.84 : 0.72), 0, near ? 13 : -1);
        want.pos.x = 0.55 * want.at.x;
        want.C = near ? 52 : 56;
      }
      // play near this side tilts the camera only until the near touchline reaches the foot of the frame (not at a
      // corner set for a phone: the taker stands on that line)
      for (let k = 0; k < 3 && !cf; k++) {
        const foot = want.pos.z - reach(want.pos, want.at, want.C, asp)[0];
        if (foot <= 35.5) break;
        want.at.z -= foot - 35.5;
      }
      // and on a phone, play on the far side only until the frame's top reaches the far boards: past them is the stand
      // (5 Dec QA: 40-50% of the frame upright); a ball in the air beyond that is kept in by EDGE_UP
      if ((tall || thin) && !ck) for (let k = 0; k < 8; k++) {
        const top = want.pos.z - reach(want.pos, want.at, want.C, asp)[1];
        if (top >= -40.5) break;
        want.at.z += Math.min(4, 0.5 * (-40.5 - top));
      }
    } else {
      // tactical: high and steep, upright on a phone held upright (the end at x 0 at the bottom, as in 2D)
      // meters across: on a wide screen most of the pitch, so both lines and the shape between them are in view (5 Dec QA:
      // 53 m showed half the men); upright on a phone tighter, as the men are small there already. The camera backs off
      // in step (s), so the angle of view stays the one the view was tuned with and the far side does not stretch.
      want.C = tall ? clamp(26 + 18 * asp, 36, 50) : clamp(34 + 24 * asp, 50, 80);
      // and it keeps the pitch's width in frame: it slides across only as far as the touchlines allow (a ball on the far
      // touchline put a third of the frame on the stands)
      const m = Math.max(0, 34 - (tall ? want.C / 2 : (0.65 * want.C) / asp)), zc = clamp(z, -m, m);
      // on a wide screen it slides along only as far as the goal lines allow, plus the boards (5 Dec QA: a ball near the
      // far goal put the stand behind it in a sixth of the frame)
      let xc = tall ? x : clamp(x, -Math.max(0, 57.5 - want.C / 2), Math.max(0, 57.5 - want.C / 2)), zt = zc;
      // a corner upright on a phone: the taker, the goal mouth and the box across (5 Dec QA: the taker was cut off one
      // edge and the goal off the other)
      let s = Math.max(1, want.C / 53), lim = 60;
      if (ck && tall) {
        // the flag to the far side of the six-yard box is 43 m across, so the camera stands back 1.4 times and may show a
        // strip of the stand behind the goal
        want.C = 52;
        s = 1.4;
        lim = 66;
        xc = ck.x > 52.5 ? 46 : -46;
        zt = ck.y < 34 ? 12.5 : -12.5;
      }
      // on its side the frame is 27 m deep at 80 m across: at a corner it stands back to 100 m across and lower (36
      // degrees, was 57), so the flag to the far side of the six-yard box is in one frame
      if (ck && thin) {
        want.C = 100;
        s = want.C / 53;
        xc = ck.x > 52.5 ? 22 : -22;
        zt = ck.y < 34 ? 16 : -10;
      }
      // a corner on a wider screen: the whole box and the taker in one frame. Across it backs off to 51 m a unit of
      // aspect (76.5 m at 3:2, was 70), set so the goal line sits 37% of that from the middle; the box and the taker
      // then stay inside 91% of the half-frame (5 Dec QA: the pull toward the ball dragged it to the flag, and the box
      // was whole at none of 26 corners)
      if (ck && !tall && !thin) {
        want.C = Math.max(want.C, 51 * asp);
        s = want.C / 53;
        xc = (ck.x > 52.5 ? 1 : -1) * (52.5 - 0.37 * want.C);
        zt = ck.y < 34 ? 13 : -2;
      }
      // upright on a phone steeper (72 degrees, was 57): the frame is tall, and from 57 degrees its top reached 52 m
      // ahead, so near an end a third of it was the stand behind the goal (5 Dec QA, 390x844). The look point slides
      // along only until the frame's top or foot reaches the stand at that end.
      if (tall) {
        want.pos.set(xc - 16 * s, 50 * s, zt);
        want.at.set(xc, 0, zt);
        const [near, far] = reach(want.pos, want.at, want.C, asp), lo = -lim - (near - 16 * s), hi = lim - (far - 16 * s);
        xc = lo <= hi ? clamp(xc, lo, hi) : (lo + hi) / 2;
        want.pos.set(xc - 16 * s, 50 * s, zt);
      } else if (ck && thin) want.pos.set(xc, 30 * s, zt + 42 * s);
      else want.pos.set(xc, 45 * s, zt + 29.2 * s);
      want.at.set(xc, 0, zt);
    }
    const tv = view.mode === 'tv' && !view.replay;
    if (snap || !view.ready || view.cut) {
      view.pos.copy(want.pos); view.at.copy(want.at); view.C = want.C; view.ready = true; view.cut = false;
      view.vPos.set(0, 0, 0); view.vAt.set(0, 0, 0);
    } else if (tv) {
      // on TV the gantry pans after the ball on a spring of 0.3 s, twice as fast as it zooms: at the zoom's pace the ball
      // sat on the edge of the middle a tenth of the time through the chances (5 Dec QA)
      damp(view.pos, view.vPos, want.pos, 0.3, dt);
      damp(view.at, view.vAt, want.at, 0.3, dt);
      view.C += (want.C - view.C) * k;
    } else { view.pos.lerp(want.pos, k); view.at.lerp(want.at, k); view.C += (want.C - view.C) * k; view.vPos.set(0, 0, 0); view.vAt.set(0, 0, 0); }
    if (fixed) { cam.position.fromArray(fixed.pos); cam.lookAt(v.fromArray(fixed.at)); cam.fov = fixed.fov; }
    else {
      cam.position.copy(view.pos);
      cam.lookAt(view.at);
      // C meters across at the point watched
      cam.fov = clamp((2 * Math.atan(view.C / 2 / view.pos.distanceTo(view.at) / asp) * 180) / Math.PI, 12, 60);
      // the ball stays in the middle of the frame: the camera eases after it, and a ball about to leave the middle
      // (EDGE of the half-width) pulls it along at once. 5 Dec QA, phone held upright, TV, highlights speed: the
      // ball was off the screen 18% of the time through the chances, the camera running 0.6 s behind a frame 20 m
      // across
      if (view.mode === 'tv' && !view.replay && !fc && !cf) {
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        v.set(b.x - 52.5, b.z, 34 - b.y).project(cam);
        const nx = v.x, over = Math.abs(nx) - EDGE;
        if (over > 0 && v.z < 1) {
          const d = cam.position.distanceTo(v.set(b.x - 52.5, b.z, 34 - b.y));
          const shift = Math.sign(nx) * over * d * Math.tan((cam.fov * Math.PI) / 360) * asp;
          view.at.x += shift;
          view.pos.x += 0.55 * shift;
          // and pans with it from there
          view.vAt.x = b.vx;
          view.vPos.x = 0.55 * b.vx;
          cam.position.copy(view.pos);
          cam.lookAt(view.at);
        }
        // on a phone, a ball past EDGE_UP of the half-height tilts the camera toward it (a ball in the air is drawn
        // beyond the grass under it, so the tilt is found in steps)
        for (let k = 0; (tall || thin) && k < 3; k++) {
          cam.updateMatrixWorld();
          v.set(b.x - 52.5, b.z, 34 - b.y).project(cam);
          const up = Math.abs(v.y) - EDGE_UP;
          if (up <= 0 || v.z >= 1) break;
          view.at.z -= Math.sign(v.y) * Math.max(2, Math.abs(34 - b.y - view.at.z) * (up / Math.abs(v.y))); // the top is the far side
          view.vAt.z = -b.vy;
          cam.lookAt(view.at);
        }
      }
      // tactical eases after the ball over 0.6 s, so a long ball left the frame: 5 Dec QA, phone held upright, the ball
      // was off it in 2.9-9.8% of the fast-ball frames. A ball past EDGE_TOP of the half-width or half-height pulls the
      // camera along the ground toward it, either way. Not at a corner: those frames hold the taker already.
      if (view.mode === 'top' && !view.replay && !fc && !ck) {
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        v.set(b.x - 52.5, b.z, 34 - b.y).project(cam);
        const n = Math.max(Math.abs(v.x), Math.abs(v.y)), over = n - EDGE_TOP;
        if (over > 0 && v.z < 1) {
          const f = over / n, sx = (b.x - 52.5 - view.at.x) * f, sz = (34 - b.y - view.at.z) * f;
          view.at.x += sx; view.at.z += sz; view.pos.x += sx; view.pos.z += sz;
          cam.position.copy(view.pos);
          cam.lookAt(view.at);
        }
      }
    }
    cam.updateProjectionMatrix();
  }

  function draw() {
    const c0 = performance.now(), dtReal = Math.min(0.1, (c0 - lastDraw) / 1000);
    lastDraw = c0;
    if (m.frames !== frames) { frames = m.frames; meta = m.meta; motion = null; menKey = null; } // played again from an order
    refresh();
    // half-time: the men walk off (Tape.man), on a clock of their own past the tape's end
    const t = walk === null ? tick / meta.hz : motion.tape.iv + walk, t0 = motion.t, dtGame = t0 === null ? 0 : Math.max(0, t - t0);
    let snap = false;
    if (t0 === null || t < t0 || t - t0 > 1.5) {
      motion.update(t, t0 === null ? 0 : t - t0);
      snap = t0 === null || t < t0 || t - t0 > 3;
    } else if (t > t0) {
      // fast play steps the men in tenths, so they still run rather than glide
      const n = Math.ceil((t - t0) / 0.1 - 1e-9);
      for (let k = 1; k <= n; k++) motion.update(t0 + ((t - t0) * k) / n, (t - t0) / n);
    }
    if (walk !== null) for (let i = 0; i < MEN; i++) if (motion.tape.man(i, t, wo).off) gone[i] = true;
    const b = motion.ballAt, P = motion.parts, fc = !view.replay && motion.focus(t);
    // the ball put back on the spot is a cut, unless the camera is on a celebration; when that ends far from the ball, cut
    if (Math.hypot(b.x - was.x, b.y - was.y) > 25 && !fc) snap = true;
    if (view.fc && !fc && Math.hypot(b.x - view.fc.x, b.y - view.fc.y) > 25) snap = true;
    view.fc = fc ? { x: fc.m.x, y: fc.m.y } : null;
    // the camera's time runs at real time, or at half the match's when that is faster (fast play)
    const dte = Math.max(dtReal, dtGame / 2);
    aim(1 - Math.exp(-dte / 0.6), snap, dte);

    // the ball: drawn a little bigger when it would be under 5 px across, and rolled by how far it went
    const d = cam.position.distanceTo(v.set(b.x - 52.5, b.z, 34 - b.y)), ppm = canvas.clientHeight / (2 * d * Math.tan((cam.fov * Math.PI) / 360));
    const big = clamp(5 / (2 * BALL * ppm), 1, 2.5);
    ball.scale.setScalar(big);
    ball.position.set(b.x - 52.5, b.z + BALL * big, 34 - b.y);
    if (dtGame > 0 && !snap && !b.jump && !b.held) {
      if (b.z < 0.03) spin.set(-(b.y - was.y), 0, -(b.x - was.x)).divideScalar(BALL * dtGame);
      const w = Math.min(spin.length(), 160); // in the air it keeps the spin it left the grass with
      if (w > 1e-3) { dq.setFromAxisAngle(axis.copy(spin).normalize(), w * dtGame); ball.quaternion.premultiply(dq); }
    } else if (b.held) spin.set(0, 0, 0);
    was.x = b.x; was.y = b.y;
    const r = (0.13 + 0.03 * b.z) * 2 * big;
    ballShadow.position.set(b.x - 52.5, 0.02, 34 - b.y);
    ballShadow.scale.set(r, 1, r);
    ballShadow.material.opacity = 0.5 * Math.max(0.15, 1 - b.z / 12);

    for (const pc of pieces) {
      const arr = pc.mesh.instanceMatrix.array;
      for (let i = 0; i < MEN; i++) for (let f = 0; f < pc.sides; f++) {
        const slot = i * pc.sides + f, p = pc.part + f;
        if (gone[i] || (pc.style && pc.style !== hairOf[i])) { arr.fill(0, slot * 16, slot * 16 + 16); continue; }
        const bd = motion.st[i].b, [L, wide] = SPAN[p];
        put(arr, slot, P, (i * PARTS + p) * 12, bd.k * (wide ? bd.build / R.build : 1), L ? 1 / L : bd.k);
      }
      pc.mesh.instanceMatrix.needsUpdate = true;
    }
    const sa = shadows.instanceMatrix.array;
    for (let i = 0; i < MEN; i++) {
      const o = i * PARTS * 12 + 9, s = gone[i] ? 0 : 0.9 * motion.st[i].b.k;
      sa.fill(0, i * 16, i * 16 + 16);
      sa[i * 16] = sa[i * 16 + 10] = s; sa[i * 16 + 5] = 1; sa[i * 16 + 15] = 1;
      sa[i * 16 + 12] = P[o] - 52.5; sa[i * 16 + 13] = 0.015; sa[i * 16 + 14] = 34 - P[o + 1];
    }
    shadows.instanceMatrix.needsUpdate = true;
    // each flag in the hand on the pitch side (the other hand takes it once that one is clearly nearer the pitch),
    // pointing down and a little forward, the cloth trailing behind him
    for (let j = 0; j < 2; j++) {
      const i = 23 + j, toPitch = j ? -1 : 1, fore = (f) => (i * PARTS + 5 + f) * 12, wristY = (f) => P[fore(f) + 10] + P[fore(f) + 4];
      if ((wristY(1 - flagHand[j]) - wristY(flagHand[j])) * toPitch > 0.12) flagHand[j] = 1 - flagHand[j];
      const o = fore(flagHand[j]), c = (i * PARTS + 1) * 12, yl = Math.hypot(P[o + 3], P[o + 4], P[o + 5]) || 1;
      const yn = [P[o + 3] / yl, P[o + 4] / yl, P[o + 5] / yl], fw = [P[c + 6], P[c + 7], P[c + 8]];
      let d = [0.35 * yn[0] + 0.2 * fw[0], 0.35 * yn[1] + 0.2 * fw[1], 0.35 * yn[2] + 0.2 * fw[2] - 0.9];
      const dl = Math.hypot(...d); d = d.map((u) => u / dl);
      let x = [-fw[0], -fw[1], -fw[2]];
      const xd = x[0] * d[0] + x[1] * d[1] + x[2] * d[2];
      x = [x[0] - d[0] * xd, x[1] - d[1] * xd, x[2] - d[2] * xd];
      const xl = Math.hypot(...x);
      x = xl > 1e-3 ? x.map((u) => u / xl) : [d[1], -d[0], 0].map((u) => u / (Math.hypot(d[0], d[1]) || 1));
      const z = [x[1] * d[2] - x[2] * d[1], x[2] * d[0] - x[0] * d[2], x[0] * d[1] - x[1] * d[0]];
      const h = [P[o + 9] + P[o + 3] + yn[0] * 0.05, P[o + 10] + P[o + 4] + yn[1] * 0.05, P[o + 11] + P[o + 5] + yn[2] * 0.05];
      for (const fm of [stick, cloth]) {
        const a = fm.instanceMatrix.array, s = j * 16;
        a[s] = x[0]; a[s + 1] = x[2]; a[s + 2] = -x[1]; a[s + 3] = 0;
        a[s + 4] = d[0]; a[s + 5] = d[2]; a[s + 6] = -d[1]; a[s + 7] = 0;
        a[s + 8] = z[0]; a[s + 9] = z[2]; a[s + 10] = -z[1]; a[s + 11] = 0;
        a[s + 12] = h[0] - 52.5; a[s + 13] = h[2]; a[s + 14] = 34 - h[1]; a[s + 15] = 1;
        fm.instanceMatrix.needsUpdate = true;
      }
    }
    ring.visible = sel >= 0 && sel < 22 && !gone[sel];
    if (ring.visible) { const o = sel * PARTS * 12 + 9; ring.position.set(P[o] - 52.5, 0.02, 34 - P[o + 1]); ring.scale.setScalar(motion.st[sel].b.k); }
    // a stand the camera is over or behind would only block the view
    for (const g of tiers) { const u = g.userData; g.visible = cam.position.x * u.nx + cam.position.z * u.nz < u.d0 - 2; }
    renderer.render(scene, cam);
    label();
    perf.n++;
    perf.cpu += performance.now() - c0;
  }

  function label() {
    if (!tags.length) return;
    const b = motion.ballAt, w = canvas.clientWidth, h = canvas.clientHeight, fc = !view.replay && motion.focus(motion.t);
    let near = fc && !gone[fc.i] ? fc.i : -1, nd = near >= 0 ? -1 : Infinity; // the scorer, while his goal is celebrated
    for (let i = 0; i < 22; i++) { const o = i * PARTS * 12 + 9, d = (motion.parts[o] - b.x) ** 2 + (motion.parts[o + 1] - b.y) ** 2; if (!gone[i] && d < nd) { nd = d; near = i; } }
    const list = [sel >= 0 && sel < 22 && !gone[sel] ? sel : -1, near !== sel ? near : -1];
    tags.forEach((el, k) => {
      const i = list[k], hc = i >= 0 && motion.st[i].Hc;
      if (!hc) { el.hidden = true; return; }
      v.set(hc[0] - 52.5, hc[2] + 0.3, 34 - hc[1]).project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) { el.hidden = true; return; }
      const name = who(i)?.name || '';
      if (el.textContent !== name) el.textContent = name;
      el.classList.toggle('on', i === sel);
      el.hidden = false;
      el.style.transform = `translate(${clamp(((v.x + 1) / 2) * w, 30, w - 30).toFixed(1)}px, ${(((1 - v.y) / 2) * h).toFixed(1)}px) translate(-50%, -100%)`;
    });
  }

  function resize() {
    const w = Math.max(2, host.clientWidth), h = Math.max(2, host.clientHeight);
    // a phone draws at most 1.5 pixels per css pixel: sharp enough, and a quarter of the work of 3x; read each time,
    // as the window may have moved to another screen
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1.5 : 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    settle = Math.max(settle, 2);
    draw();
  }
  const watch = new ResizeObserver(() => resize());
  watch.observe(host);
  // the page draws a frame while it plays; when it stops, this keeps the camera easing to rest
  const idle = () => {
    raf = requestAnimationFrame(idle);
    // until the camera has arrived: a half-turned camera tilts the lines
    const moving = view.pos.distanceToSquared(want.pos) + view.at.distanceToSquared(want.at) > 1e-4;
    if ((settle > 0 || moving) && performance.now() - lastCall > 60) { settle--; draw(); }
  };
  raf = requestAnimationFrame(idle);

  const api = {
    canvas,
    get mode() { return view.mode; },
    /** For checks: the camera as drawn. */
    get camera() { return cam; },
    /** walk: seconds into half-time (the men walk off), or null. */
    frame(at, picked = -1, w = null) { tick = at; sel = picked; walk = w; lastCall = performance.now(); settle = 90; draw(); },
    resize,
    cycle() { view.mode = view.mode === 'tv' ? 'top' : 'tv'; view.cut = true; settle = 120; return view.mode; },
    /** The replay camera for the goal at this tick (behind the goal the ball went in), or null to go back. */
    replay(goalTick) {
      const b = goalTick === null || goalTick === undefined || !motion ? null : motion.tape.ball(goalTick / meta.hz, {});
      view.replay = b ? { right: b.x > 52.5 } : null;
      view.cut = true;
      settle = 90;
    },
    pick(x, y) {
      if (!motion) return -1;
      const w = canvas.clientWidth, h = canvas.clientHeight, P = motion.parts, c = motion.chest;
      let best = -1, bd = 32 * 32;
      for (let i = 0; i < 22; i++) {
        if (gone[i]) continue;
        const o = i * PARTS * 12 + 9;
        // his chest and his waist, so a tap anywhere on him counts
        for (const [px, py, pz] of [[c[i * 3], c[i * 3 + 1], c[i * 3 + 2] - 0.2], [P[o], P[o + 1], P[o + 2] * 0.6]]) {
          v.set(px - 52.5, pz, 34 - py).project(cam);
          if (v.z > 1) continue;
          const dd = (((v.x + 1) / 2) * w - x) ** 2 + (((1 - v.y) / 2) * h - y) ** 2;
          if (dd < bd) { bd = dd; best = i; }
        }
      }
      return best;
    },
    /** For checks: hold the camera at pos looking at at (three's meters), or null to let it follow again. */
    fix(f) { fixed = f; settle = 2; draw(); },
    /** For checks: where a spot on the pitch (x along, y across, z up, m) is on the screen, -1 to 1 each way (y up). */
    project(x, y, z) { v.set(x - 52.5, z, 34 - y).project(cam); return [v.x, v.y, v.z]; },
    stats() {
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return { renderer: (ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER), frames: perf.n, cpu: perf.n ? perf.cpu / perf.n : 0,
        calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio: renderer.getPixelRatio(), size: [canvas.width, canvas.height], mode: view.mode,
        cam: { pos: cam.position.toArray(), fov: cam.fov, C: view.C }, motion };
    },
    dispose() {
      cancelAnimationFrame(raf);
      watch.disconnect();
      scene.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        o.geometry?.dispose();
        for (const mt of [].concat(o.material || [])) { mt.map?.dispose(); mt.dispose(); }
      });
      scene.background.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      for (const t of tags) t.remove();
      delete canvas.view3d;
    },
  };
  canvas.view3d = api;
  resize();
  return api;
}
