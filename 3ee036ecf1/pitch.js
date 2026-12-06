// Drawing: the match on grass. Pitch coordinates are meters, x 0-105, y 0-68. The engine's y points up:
// a team attacking +x has its right back at small y, so y 0 is drawn at the bottom (and right when upright).
const L = 105, W = 68;
export const STRIDE = 69;
const C = { grass: '#2c6e49', stripe: '#296845', surround: '#1d4a33', line: 'rgba(255,255,255,.82)', home: '#d6332b', away: '#2452c7', keep: ['#e8912d', '#15a3a3'], pick: '#f6c915' };

/** Fit the pitch to a canvas; stands it upright when the canvas is taller than wide. */
export function layout(w, h, dpr) {
  const up = h > w * 1.05, m = 3;
  const [PL, PW] = up ? [W, L] : [L, W];
  const s = Math.min(w / (PL + 2 * m), h / (PW + 2 * m));
  return { up, s, w, h, dpr, ox: (w - PL * s) / 2, oy: (h - PW * s) / 2 };
}
// upright: our left goal at the bottom
const X = (o, x, y) => (o.up ? o.ox + (W - y) * o.s : o.ox + x * o.s);
const Y = (o, x, y) => (o.up ? o.oy + (L - x) * o.s : o.oy + (W - y) * o.s);

function field(g, o) {
  g.fillStyle = C.surround;
  g.fillRect(0, 0, o.w, o.h);
  for (let k = 0; k < 14; k++) {
    g.fillStyle = k % 2 ? C.stripe : C.grass;
    box(g, o, (k * L) / 14, 0, L / 14 + 0.05, W, true);
  }
  g.strokeStyle = C.line;
  g.lineWidth = Math.max(1, 0.12 * o.s);
  box(g, o, 0, 0, L, W);
  seg(g, o, 52.5, 0, 52.5, W);
  circle(g, o, 52.5, 34, 9.15);
  dot(g, o, 52.5, 34, 0.3, C.line);
  for (const e of [0, 1]) {
    const x = (d) => (e ? L - d : 0);
    box(g, o, x(16.5), 13.84, 16.5, 40.32);
    box(g, o, x(5.5), 24.84, 5.5, 18.32);
    box(g, o, e ? L : -2, 30.34, 2, 7.32);
    const c = e ? L - 11 : 11;
    dot(g, o, c, 34, 0.3, C.line);
    g.beginPath();
    for (let k = -18; k <= 18; k++) {
      const a = (k / 18) * 0.926 + (e ? Math.PI : 0);
      const px = c + 9.15 * Math.cos(a), py = 34 + 9.15 * Math.sin(a);
      g[k === -18 ? 'moveTo' : 'lineTo'](X(o, px, py), Y(o, px, py));
    }
    g.stroke();
  }
}
function box(g, o, x, y, w, h, filled) {
  const x0 = Math.min(X(o, x, y), X(o, x + w, y + h)), y0 = Math.min(Y(o, x, y), Y(o, x + w, y + h));
  const bw = o.up ? h * o.s : w * o.s, bh = o.up ? w * o.s : h * o.s;
  if (filled) g.fillRect(x0, y0, bw + 0.5, bh + 0.5); else g.strokeRect(x0, y0, bw, bh);
}
function seg(g, o, x1, y1, x2, y2) { g.beginPath(); g.moveTo(X(o, x1, y1), Y(o, x1, y1)); g.lineTo(X(o, x2, y2), Y(o, x2, y2)); g.stroke(); }
function circle(g, o, x, y, r) { g.beginPath(); g.arc(X(o, x, y), Y(o, x, y), r * o.s, 0, 7); g.stroke(); }
function dot(g, o, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(X(o, x, y), Y(o, x, y), Math.max(1.5, r * o.s), 0, 7); g.fill(); }

/** Positions at a tick, between recorded frames. */
export function sample(m, tick) {
  const n = m.frames.length / STRIDE, f = Math.max(0, Math.min(n - 1.001, tick / m.meta.frame_every));
  const a = Math.floor(f), t = f - a, F = m.frames, p = a * STRIDE, q = Math.min(n - 1, a + 1) * STRIDE;
  const mix = (k) => {
    const u = F[p + k], v = F[q + k];
    return (Math.abs(v - u) > 900 ? (t < 0.5 ? u : v) : u + (v - u) * t) / 100; // a jump is a restart, not a run
  };
  const men = [];
  for (let i = 0; i < 22; i++) men.push({ x: mix(i * 3), y: mix(i * 3 + 1), face: F[p + i * 3 + 2] });
  return { men, ball: { x: mix(66), y: mix(67), z: mix(68) } };
}

/** Half-time, w s after the whistle: the engine's frame at the half tick already holds the second half's kick-off,
 * so the men are drawn leaving from where the whistle found them (frame k, the last of the first half) for the
 * tunnel by the near touchline at halfway: each stands a beat (0.5-2 s), then walks at 1.3-1.7 m/s, the two teams
 * either side of the tunnel (E, broadcast footage). Men 22-24 are the officials (O: their frames, 9 values a
 * frame), off last. Gives position, velocity, facing (radians) and off: down the tunnel, not drawn. */
export function walkOff(F, k, i, w, o = {}, O = null) {
  const ref = i >= 22, p = ref ? k * 9 + (i - 22) * 3 : k * STRIDE + i * 3, A = ref ? O : F;
  const x0 = A[p] / 100, y0 = A[p + 1] / 100, h1 = (i * 0.618034) % 1, h2 = (i * 0.414214 + 0.3) % 1;
  const side = ref ? 0 : i < 11 ? -1 : 1, beat = ref ? 3 : 0.5 + 1.5 * h1, v = 1.3 + 0.4 * h2;
  const gx = 52.5 + side * 1.2 + Math.max(-6, Math.min(6, (x0 - 52.5) * 0.15)), tx = 52.5 + side * 0.9, ty = -3.2;
  const L1 = Math.hypot(gx - x0, y0), L2 = Math.hypot(tx - gx, ty);
  // he eases into the walk over about 0.4 s
  const u = Math.max(0, w - beat), s = v * (u - 0.4 * (1 - Math.exp(-u / 0.4))), sp = v * (1 - Math.exp(-u / 0.4));
  let dx, dy, a;
  if (s < L1) { dx = (gx - x0) / (L1 || 1); dy = -y0 / (L1 || 1); a = s; o.x = x0 + dx * a; o.y = y0 + dy * a; }
  else { dx = (tx - gx) / (L2 || 1); dy = ty / (L2 || 1); a = Math.min(s - L1, L2); o.x = gx + dx * a; o.y = dy * a; }
  o.vx = s < L1 + L2 ? dx * sp : 0; o.vy = s < L1 + L2 ? dy * sp : 0;
  o.f = u > 0 ? Math.atan2(dy, dx) : (A[p + 2] * Math.PI) / 180;
  o.off = s >= L1 + L2;
  return o;
}
/** Positions w s into half-time (see walkOff): the ball lies where it was when the whistle went. */
export function halfTime(m, w) {
  const k = Math.round(m.meta.half_tick / m.meta.frame_every) - 1, F = m.frames, b = k * STRIDE + 66;
  const men = [];
  for (let i = 0; i < 22; i++) { const q = walkOff(F, k, i, w); men.push({ x: q.x, y: q.y, face: (q.f * 180) / Math.PI, off: q.off }); }
  return { men, ball: { x: F[b] / 100, y: F[b + 1] / 100, z: (F[b + 2] / 100) * Math.max(0, 1 - w / 0.4) ** 2 } };
}

export function draw(g, o, m, tick, { who, selected = -1, off: gone = () => false, names = true, walk = null }) {
  field(g, o);
  const S = walk === null ? sample(m, tick) : halfTime(m, walk), off = (i) => gone(i) || !!S.men[i].off;
  // discs stay big enough to read and to tap on a phone (21 css px across at least)
  const r = Math.max(10.5 * o.dpr, 1.15 * o.s);
  // on a small pitch only the man nearest the ball is named
  const near = S.men.reduce((b, p, i) => { const d = (p.x - S.ball.x) ** 2 + (p.y - S.ball.y) ** 2; return !off(i) && d < b[0] ? [d, i] : b; }, [1e9, -1])[1];
  const labels = [], nums = [];
  // ball trail
  g.lineCap = 'round';
  for (let k = 10; k > 0 && walk === null; k--) {
    const a = sample(m, tick - k * 3).ball, b = sample(m, tick - (k - 1) * 3).ball;
    if (Math.hypot(a.x - b.x, a.y - b.y) > 5) continue;
    g.strokeStyle = `rgba(255,255,255,${0.3 * (1 - k / 11)})`;
    g.lineWidth = 0.35 * o.s;
    seg(g, o, a.x, a.y, b.x, b.y);
  }
  S.men.forEach((p, i) => {
    if (off(i)) return;
    const cx = X(o, p.x, p.y), cy = Y(o, p.x, p.y), t = i < 11 ? 0 : 1, w = who(i);
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.beginPath(); g.ellipse(cx + r * 0.15, cy + r * 0.25, r, r * 0.9, 0, 0, 7); g.fill();
    g.fillStyle = w.gk ? C.keep[t] : t ? C.away : C.home;
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.lineWidth = i === selected ? 3 * o.dpr : 1.5 * o.dpr;
    g.strokeStyle = i === selected ? C.pick : 'rgba(255,255,255,.9)';
    g.stroke();
    const a = ((o.up ? -90 : 0) - p.face) * Math.PI / 180;
    g.strokeStyle = 'rgba(255,255,255,.95)';
    g.lineWidth = 2 * o.dpr;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * r * 1.45, cy + Math.sin(a) * r * 1.45); g.stroke();
    nums.push({ cx, cy, x: cx, y: cy, n: w.shirt, fill: w.gk ? C.keep[t] : t ? C.away : C.home, k: nums.length });
    if (names && (r > 11.5 * o.dpr || i === selected || i === near)) labels.push([cx, cy, w.name]);
  });
  // numbers go on after every disc, so none is drawn over; in a crowded box they are nudged apart until none sits on
  // another (5 Dec QA: at corners a third of them were under a later disc on a phone, a sixth on a desktop)
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(r * 1.1)}px "Avenir Next Condensed","Roboto Condensed",sans-serif-condensed,"Arial Narrow",sans-serif`;
  const pad = r * 0.12, nh = r * 0.8 + 2 * pad;
  for (const q of nums) q.w = g.measureText(q.n).width + 2 * pad;
  for (let it = 0; it < 40; it++) {
    let moved = false;
    for (let a = 0; a < nums.length; a++) for (let b = a + 1; b < nums.length; b++) {
      const p = nums[a], q = nums[b], dx = q.x - p.x, dy = q.y - p.y, ox = (p.w + q.w) / 2 - Math.abs(dx), oy = nh - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      // apart the short way, half each; two on the same spot split across
      if (ox < oy) { const s = dx ? Math.sign(dx) : p.k < q.k ? 1 : -1; p.x -= (s * ox) / 2; q.x += (s * ox) / 2; } else { const s = dy ? Math.sign(dy) : 1; p.y -= (s * oy) / 2; q.y += (s * oy) / 2; }
    }
    // never more than a disc across from his own
    for (const q of nums) { const d = Math.hypot(q.x - q.cx, q.y - q.cy), m = r * 2.5; if (d > m) { q.x = q.cx + ((q.x - q.cx) * m) / d; q.y = q.cy + ((q.y - q.cy) * m) / d; } }
    if (!moved) break;
  }
  for (const q of nums) {
    // one moved off his disc, or partly on a team-mate's or an opponent's, sits on a tag of his own team's color
    const on = (u) => Math.hypot(u.cx - Math.min(Math.max(u.cx, q.x - q.w / 2), q.x + q.w / 2), u.cy - Math.min(Math.max(u.cy, q.y - nh / 2), q.y + nh / 2)) < r;
    const away = Math.hypot(q.x - q.cx, q.y - q.cy) > r * 0.2 || nums.some((u) => u !== q && on(u));
    if (away) {
      g.fillStyle = q.fill;
      g.strokeStyle = 'rgba(255,255,255,.9)';
      g.lineWidth = 1.2 * o.dpr;
      g.beginPath(); g.rect(q.x - q.w / 2, q.y - nh / 2, q.w, nh); g.fill(); g.stroke();
    }
    g.fillStyle = '#fff';
    g.fillText(q.n, q.x, q.y + r * 0.06);
  }
  // names go on after every disc, so a team-mate's disc never covers one
  g.font = `600 ${Math.round(Math.max(10 * o.dpr, r * 0.82))}px "Avenir Next Condensed","Roboto Condensed",sans-serif-condensed,"Arial Narrow",sans-serif`;
  g.fillStyle = '#fff';
  g.lineWidth = 3 * o.dpr;
  g.strokeStyle = 'rgba(10,40,26,.75)';
  const fh = Math.max(10 * o.dpr, r * 0.82) * 0.6;
  for (const [cx, cy, name] of labels) {
    // the ball at his feet below him would sit on his name: then it goes above
    let ny = Y(o, S.ball.x, S.ball.y) > cy - r * 0.2 && Math.abs(X(o, S.ball.x, S.ball.y) - cx) < r * 1.6 ? cy - r * 1.95 : cy + r * 1.95;
    // a man on the top or bottom edge keeps it on the inside, one on the touchline keeps it whole
    if (ny - fh < 0) ny = cy + r * 1.95; else if (ny + fh > g.canvas.height) ny = cy - r * 1.95;
    const half = g.measureText(name).width / 2 + 2 * o.dpr, nx = Math.min(Math.max(cx, half), g.canvas.width - half);
    g.strokeText(name, nx, ny);
    g.fillText(name, nx, ny);
  }
  const b = S.ball;
  let bx = X(o, b.x, b.y), by = Y(o, b.x, b.y);
  // a ball at a man's feet is drawn at the edge of his disc, not over his number
  S.men.forEach((p, i) => {
    if (off(i)) return;
    const dx = bx - X(o, p.x, p.y), dy = by - Y(o, p.x, p.y), d = Math.hypot(dx, dy);
    if (d < r * 0.95) { const k = d > 0.5 ? r / d : 0; bx = k ? X(o, p.x, p.y) + dx * k : bx + r * 0.7; by = k ? Y(o, p.x, p.y) + dy * k : by + r * 0.7; }
  });
  const br = Math.max(3 * o.dpr, 0.42 * o.s) * (1 + Math.min(b.z, 8) * 0.07);
  g.fillStyle = 'rgba(0,0,0,.35)';
  g.beginPath(); g.ellipse(bx + b.z * o.s * 0.15, by + br * 0.5, br, br * 0.6, 0, 0, 7); g.fill();
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(bx, by - b.z * o.s * 0.35, br, 0, 7); g.fill();
  g.lineWidth = 1.2 * o.dpr; g.strokeStyle = '#1b1b1b'; g.stroke();
}

/** The man nearest a canvas point, or -1. */
export function pick(o, m, tick, x, y, off, walk = null) {
  let best = -1, bd = (Math.max(16 * o.dpr, 2.2 * o.s)) ** 2;
  (walk === null ? sample(m, tick) : halfTime(m, walk)).men.forEach((p, i) => {
    const d = (X(o, p.x, p.y) - x) ** 2 + (Y(o, p.x, p.y) - y) ** 2;
    if (!off(i) && !p.off && d < bd) { bd = d; best = i; }
  });
  return best;
}
