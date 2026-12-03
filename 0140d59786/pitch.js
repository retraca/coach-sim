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

export function draw(g, o, m, tick, { who, selected = -1, off = () => false, names = true }) {
  field(g, o);
  const S = sample(m, tick);
  // discs stay big enough to read and to tap on a phone (21 css px across at least)
  const r = Math.max(10.5 * o.dpr, 1.15 * o.s);
  // on a small pitch only the man nearest the ball is named
  const near = S.men.reduce((b, p, i) => { const d = (p.x - S.ball.x) ** 2 + (p.y - S.ball.y) ** 2; return !off(i) && d < b[0] ? [d, i] : b; }, [1e9, -1])[1];
  const labels = [];
  // ball trail
  g.lineCap = 'round';
  for (let k = 10; k > 0; k--) {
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
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(r * 1.1)}px "Avenir Next Condensed","Roboto Condensed",sans-serif-condensed,"Arial Narrow",sans-serif`;
    g.fillText(w.shirt, cx, cy + r * 0.06);
    if (names && (r > 11.5 * o.dpr || i === selected || i === near)) labels.push([cx, cy, w.name]);
  });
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
export function pick(o, m, tick, x, y, off) {
  let best = -1, bd = (Math.max(16 * o.dpr, 2.2 * o.s)) ** 2;
  sample(m, tick).men.forEach((p, i) => {
    const d = (X(o, p.x, p.y) - x) ** 2 + (Y(o, p.x, p.y) - y) ** 2;
    if (!off(i) && d < bd) { bd = d; best = i; }
  });
  return best;
}
