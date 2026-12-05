// The 3D match's motion: the tape's men and ball turned into poses each frame. Plain math with no three.js, so
// node can check it (apps/web/check3d.mjs): a planted foot stays put, the ball lands on the grass between frames
// and meets the kicker's foot. Tape space: meters, x 0-105 along the pitch, y 0-68 across, z up.
import { STRIDE, walkOff } from './pitch.js';

const G = 9.81, EPS = 0.005;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const frac = (x) => x - Math.floor(x);
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const table = (T, x) => {
  if (x <= T[0][0]) return T[0][1];
  for (let k = 1; k < T.length; k++) if (x <= T[k][0]) return T[k - 1][1] + ((T[k][1] - T[k - 1][1]) * (x - T[k - 1][0])) / (T[k][0] - T[k - 1][0]);
  return T[T.length - 1][1];
};
// 0 outside [a, d], easing up over [a, b], 1 over [b, c], easing down over [c, d]
const env = (t, a, b, c, d) => (t <= a || t >= d ? 0 : t < b ? ease((t - a) / (b - a)) : t <= c ? 1 : 1 - ease((t - c) / (d - c)));
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** v turned about the unit axis k by angle a (right hand). */
const rot = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
const UP = [0, 0, 1];

// Steps per second for a 1.81 m man by speed (m/s): walking 1.7-2.1, jogging 2.6, running 3, sprinting 4. Other
// men keep the same Froude number (speed over the root of leg length), so a taller man strides longer and slower.
const CAD = [[0, 1.6], [1, 1.75], [1.5, 1.95], [2, 2.15], [2.5, 2.45], [3, 2.6], [4, 2.75], [5, 2.85], [6, 3.0], [7, 3.3], [8, 3.65], [9, 3.95], [11, 4.4]];
// The share of a stride each foot is down: over half is a walk (both down for a moment), under half a run.
// Men break into a jog near 2 m/s.
const DUTY = [[0, 0.64], [1, 0.62], [1.8, 0.58], [2.2, 0.4], [3, 0.34], [5, 0.28], [7, 0.23], [9, 0.2]];
// A foot lands ahead of the hips and leaves behind them, and the body passes over it a little before the middle
// of its time down; it lands no further ahead than a straight leg reaches with the hips about 7% down (1.81 m man).
const AIM = 0.44, REACH = 0.4, SPAN = 0.95;
const OFF = [0, 0.5]; // left foot, right foot: half a stride apart
const CEL_H = 0.1; // s between the samples of a celebration's paths
export const PARTS = 13; // pelvis, chest, head, upper arm L R, forearm L R, thigh L R, shin L R, foot L R
export const MEN = 25; // the 22 men, then the referee and his assistants on the near and the far touchline (Tape.officials)

/** A man's measures from his height (cm) and strength (0-1); a weight in kg, when known, sets the build instead. */
export function bodyOf(cm, strength = 0.55, kg) {
  const H = clamp((cm || 181) / 100, 1.55, 2.08), k = H / 1.81;
  const build = kg ? clamp(Math.sqrt(kg / (H * H) / 23.5), 0.86, 1.2) : clamp(0.9 + (0.2 * (strength - 0.34)) / 0.43, 0.88, 1.12);
  const foot = 0.152 * H;
  return { H, k, build, sc: Math.sqrt(k), ankleH: 0.039 * H, thigh: 0.245 * H, shin: 0.246 * H, leg: 0.491 * H, hipH: 0.53 * H, hipW: 0.05 * H,
    spine: 0.258 * H, waist: 0.06 * H, shoulderW: 0.105 * H * build, neck: 0.085 * H, upper: 0.186 * H, fore: 0.146 * H, foot, heel: 0.25 * foot, ballF: 0.5 * foot };
}

/** A man's own way of moving, fixed by his id so the same man always runs the same way (design 10, decision 14):
 * cadence, trunk lean, arm swing, elbow bend and carriage, head carriage, and his goal celebration. No public data
 * names these, so they come from a seed, within the spread of ordinary runners; no seed (a test) is the plain style. */
export const CELEBRATIONS = 5;
export function styleOf(seed) {
  if (seed === undefined || seed === null) return { cad: 1, lean: 0, swing: 1, elbow: 0, ab: 0.1, twist: 1, head: 0, cel: 0 };
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const r = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  const n = () => (r() + r() + r() - 1.5) / 0.5; // about normal, sd 1, never past 3
  // cadence only +-3% at most: height already sets it (tall men stride longer and slower), and that must still show
  return { cad: 1 + 0.01 * n(), lean: 0.02 * n(), swing: clamp(1 + 0.15 * n(), 0.7, 1.35), elbow: 0.12 * n(), ab: clamp(0.1 + 0.035 * n(), 0.02, 0.2), twist: clamp(1 + 0.15 * n(), 0.7, 1.3), head: 0.03 * n(), cel: Math.floor(r() * CELEBRATIONS) };
}

/** The recorded match: men by Catmull-Rom through the frames, the ball by a fit of each flight. */
export class Tape {
  constructor(meta, frames) {
    // the engine plays a tick in order: on-ball choices and kicks, then the men and the ball move and the ball meets
    // whoever it reaches (traps, interceptions, saves, blocks, headers), then the frame is written. So frame k holds
    // the match at the end of tick k x frame_every (lag: one tick after its own time), a kick happens at the start of
    // its tick and a contact at its end (5 Dec: read one tick early, the foot met the ball 13-20 mm off and the ball
    // jumped 46-54 m/s in a frame at a kick)
    Object.assign(this, { meta, F: frames, n: frames.length / STRIDE, dt: meta.frame_every / meta.hz, hz: meta.hz, lag: 1 / meta.hz });
    const K = (k) => meta.kinds.indexOf(k);
    this.contact = new Set(['pass complete', 'interception', 'save', 'block', 'deflection', 'loose ball won', 'bad touch', 'header', 'goal', 'own goal'].map(K).filter((k) => k >= 0));
    this.offHead = new Set(['shot', 'pass', 'cross', 'clearance'].map(K).filter((k) => k >= 0));
    this.fitBall();
    this.celebrations();
    this.officials();
    // half-time, drawn on a clock of its own past the tape's end (see `man`): the frame at the half tick already holds
    // the second half's kick-off, so the men walk off from the last frame of the first half instead
    this.iv = (this.n + 100) * this.dt;
    this.hk = clamp(Math.round((meta.half_tick || 0) / meta.frame_every) - 1, 0, this.n - 1);
  }
  /** The referee and his two assistants (places 22-24), whom the engine does not play: paths worked out from the tape
   * the way officials follow play under the diagonal system. The referee reads play (the ball over about a second),
   * trails it toward the middle and keeps to the side away from the assistant who has it, so play is between them;
   * he changes sides only once play is 5 m into the other half. The near assistant runs the left half of the near
   * touchline and the far one the right half of the far one, each level with the second-last defender, or with the
   * ball when it is nearer the goal line, and at halfway when that line is in the other half. Both face the pitch and
   * side-step, and turn to run when they have far to go. Sized against time-motion studies (check3d): a referee runs
   * 9-12 km a match and is 5-30 m from the ball over 80% of the time; an assistant runs 5.8-8.2 km, about 1.2 km of
   * it sideways. Kept like the men's frames: cm, cm, degrees, three officials a frame. */
  officials() {
    const { F, n, dt, meta } = this, O = (this.O = new Float32Array(n * 9)), fe = meta.frame_every;
    const half = meta.half_tick ? Math.round(meta.half_tick / fe) : -1, out = new Map((meta.sent_off || []).map(([t, a]) => [a, t / fe]));
    let lean = 0;
    for (let i = 0; i < 11; i++) lean += F[i * 3] - F[(i + 11) * 3];
    const first = lean < 0 ? 0 : 11; // the side defending the left goal (x 0) in the first half
    const R = { x: 0, y: 0, vx: 0, vy: 0, d: 0, s: 0 }, A = [{ x: 0, y: -1, vx: 0, vy: 0 }, { x: 0, y: 69, vx: 0, vy: 0 }], play = { x: 52.5, y: 34 };
    // toward (tx, ty): as fast as the gap asks, up to vmax, changing speed by at most acc a second
    // and, for the referee (b: the frame), around the men in his way
    const steer = (o, tx, ty, vmax, acc, gain, snap, b = -1) => {
      if (snap) { o.x = tx; o.y = ty; o.vx = o.vy = 0; return; }
      // no faster than he can stop from by the place (v = sqrt(2 a d)), so he does not run past it
      const dx = tx - o.x, dy = ty - o.y, d = Math.hypot(dx, dy), want = d > 0.3 ? Math.min(vmax, gain * (d - 0.3), Math.sqrt(2 * acc * (d - 0.3))) / d : 0;
      let wx = dx * want, wy = dy * want;
      if (b >= 0) for (let i = 0; i < 22; i++) {
        const mx = o.x - F[b + i * 3] / 100, my = o.y - F[b + i * 3 + 1] / 100, m = Math.hypot(mx, my);
        if (m < 2 && m > 1e-3) { wx += (mx / m) * 3 * (2 - m); wy += (my / m) * 3 * (2 - m); }
      }
      const wl = Math.hypot(wx, wy);
      if (wl > vmax) { wx *= vmax / wl; wy *= vmax / wl; }
      let ax = wx - o.vx, ay = wy - o.vy;
      const a = Math.hypot(ax, ay), lim = acc * dt;
      if (a > lim) { ax *= lim / a; ay *= lim / a; }
      o.vx += ax; o.vy += ay; o.x += o.vx * dt; o.y += o.vy * dt;
    };
    // facing: (ux, uy) when slow, the way he runs from v0 to v1 m/s
    const face = (o, ux, uy, v0, v1) => {
      const v = Math.hypot(o.vx, o.vy), w = clamp((v - v0) / (v1 - v0), 0, 1), fx = lerp(ux, o.vx / (v || 1), w), fy = lerp(uy, o.vy / (v || 1), w);
      return (Math.atan2(fy, fx) * 180) / Math.PI;
    };
    const put = (k, j, o, f) => { O[k * 9 + j * 3] = o.x * 100; O[k * 9 + j * 3 + 1] = o.y * 100; O[k * 9 + j * 3 + 2] = f; };
    // set pieces: from the whistle until a second after the kick he takes his place for it, the ball where the
    // restart is taken (5 Dec QA: trailing play, he stood by the corner flag next to the taker)
    const KN = (s) => meta.kinds.indexOf(s), kCorner = KN('out: corner'), kFoul = KN('foul'), kTaken = KN('restart taken');
    const stopK = new Set(['out: throw-in', 'out: goal kick', 'out: corner', 'foul', 'offside'].map(KN)), sets = [];
    let stop = null, si = 0;
    for (const e of meta.events) {
      if (stopK.has(e[1])) stop = e;
      else if (e[1] === kTaken && stop) {
        const kt = clamp(Math.round(e[0] / fe), 0, n - 1);
        if (stop[1] === kCorner || stop[1] === kFoul) sets.push({ k0: stop[0] / fe, k1: kt + 1 / dt, corner: stop[1] === kCorner, x: F[kt * STRIDE + 66] / 100, y: F[kt * STRIDE + 67] / 100 });
        stop = null;
      }
    }
    // for the camera (match3d `aim`): each corner from 4 s before the kick, the ball on the flag, to half a second after
    this.corners = sets.filter((s) => s.corner).map((s) => ({ a: Math.max(s.k0 * dt + 1, s.k1 * dt - 5), b: s.k1 * dt - 0.5, x: s.x, y: s.y }));
    for (let k = 0; k < n; k++) {
      const b = k * STRIDE, bx = F[b + 66] / 100, by = F[b + 67] / 100, snap = k === 0 || k === half;
      const L = half >= 0 && k >= half ? 11 - first : first, Rt = 11 - L, on = (i) => !(out.get(i) <= k);
      // the second-last defender at each end (the keeper is usually the last)
      let l1 = Infinity, l2 = Infinity, r1 = -Infinity, r2 = -Infinity;
      for (let j = 0; j < 11; j++) {
        if (on(L + j)) { const x = F[b + (L + j) * 3] / 100; if (x < l1) { l2 = l1; l1 = x; } else if (x < l2) l2 = x; }
        if (on(Rt + j)) { const x = F[b + (Rt + j) * 3] / 100; if (x > r1) { r2 = r1; r1 = x; } else if (x > r2) r2 = x; }
      }
      steer(A[0], clamp(Math.min(l2, bx), 0, 52.5), -1, 7.5, 5, 2, snap);
      steer(A[1], clamp(Math.max(r2, bx), 52.5, 105), 69, 7.5, 5, 2, snap);
      // halfway is the end of his beat: running at it, he stops there (5 Dec: braking at 5 m/s2, the far one ran
      // 0.9 m into the other half, seed 29)
      if (A[0].x > 52.5) { A[0].x = 52.5; A[0].vx = Math.min(0, A[0].vx); }
      if (A[1].x < 52.5) { A[1].x = 52.5; A[1].vx = Math.max(0, A[1].vx); }
      const w = snap ? 1 : 1 - Math.exp(-dt / 1.0);
      play.x += (bx - play.x) * w; play.y += (by - play.y) * w;
      if (play.x < 47.5) R.d = 1; else if (play.x > 57.5) R.d = -1; else if (!R.d) R.d = play.x < 52.5 ? 1 : -1;
      // on his diagonal's side of play, unless play is by that touchline: then inside it, until there is room again
      const yd = play.y + 12 * R.d;
      if (R.s !== R.d && R.s !== -R.d) R.s = R.d;
      if (R.s === R.d && (yd > 66 || yd < 2)) R.s = -R.d; else if (R.s !== R.d && yd < 62 && yd > 6) R.s = R.d;
      let tx = clamp(play.x + clamp((52.5 - play.x) * 0.3, -12, 12), 3, 102), ty = clamp(play.y + 12 * R.s, 3, 65);
      while (si < sets.length && sets[si].k1 < k) si++;
      const sp = si < sets.length && k >= sets[si].k0 ? sets[si] : null;
      if (sp) {
        const gx = sp.x > 52.5 ? 105 : 0, toGoal = Math.hypot(gx - sp.x, 34 - sp.y);
        if (sp.corner) {
          // a corner: by the edge of the penalty area on the far side, on his diagonal, watching the box (IFAB
          // guidance for referees: about 16-18 m out, the far side of the area)
          tx = gx ? gx - 17 : 17; ty = sp.y < 34 ? 44 : 24;
        } else if (toGoal < 35) {
          // a free kick in range: about 12 m from the ball, off its line to the goal, toward the goal so he sees the
          // wall and the box
          const ux = (gx - sp.x) / toGoal, uy = (34 - sp.y) / toGoal, al = clamp(toGoal * 0.4, 0, 8), sd = Math.sqrt(144 - al * al);
          const a = [sp.x + ux * al - uy * sd, sp.y + uy * al + ux * sd], c = [sp.x + ux * al + uy * sd, sp.y + uy * al - ux * sd];
          const pick = Math.abs(a[1] - 34) + Math.max(0, Math.abs(a[0] - 52.5) - 50) * 3 < Math.abs(c[1] - 34) + Math.max(0, Math.abs(c[0] - 52.5) - 50) * 3 ? a : c;
          tx = clamp(pick[0], 2, 103); ty = clamp(pick[1], 2, 66);
        }
      }
      // and not on top of a man
      for (let i = 0; i < 22; i++) {
        if (!on(i)) continue;
        const mx = F[b + i * 3] / 100, my = F[b + i * 3 + 1] / 100, dx = tx - mx, dy = ty - my, d = Math.hypot(dx, dy);
        if (d < 3 && d > 1e-3) { tx = mx + (dx / d) * 3; ty = my + (dy / d) * 3; }
      }
      steer(R, tx, ty, 7, 3, 0.38, snap, b);
      const ux = play.x - R.x, uy = play.y - R.y, ul = Math.hypot(ux, uy) || 1;
      put(k, 0, R, face(R, ux / ul, uy / ul, 3, 5));
      put(k, 1, A[0], face(A[0], 0, 1, 1.5, 2.5));
      put(k, 2, A[1], face(A[1], 0, -1, 1.5, 2.5));
    }
  }
  /** Man i at time t (s) as drawn: the tape, or his part in a goal's celebration (see `celebrations`). */
  man(i, t, o = {}) {
    if (t >= this.iv) { o.off = false; return walkOff(this.F, this.hk, i, t - this.iv, o, this.O); } // half-time
    for (const c of this.cel) {
      const k = t >= c.g && t < c.last ? c.who.indexOf(i) : -1;
      if (k < 0 || t > c.end[k]) continue;
      // path sample s is written after the step from g + s H, so it holds g + (s + 1) H; before the first sample he
      // runs on from the tape at the goal (5 Dec: read as g + s H, the scorer jumped 0.5-0.9 m as the ball went in)
      const P = c.path[k], u = (t - c.g) / CEL_H - 1;
      if (u < 0) {
        const r = this.raw(i, c.g, {}), w = u + 1;
        o.x = lerp(r.x, P[0], w); o.y = lerp(r.y, P[1], w); o.vx = (P[0] - r.x) / CEL_H; o.vy = (P[1] - r.y) / CEL_H; o.f = r.f + wrap(P[2] - r.f) * w;
        return o;
      }
      const a = Math.min(Math.floor(u), c.n - 2), s = u - a, A = a * 3, B = A + 3;
      o.x = lerp(P[A], P[B], s); o.y = lerp(P[A + 1], P[B + 1], s);
      o.vx = (P[B] - P[A]) / CEL_H; o.vy = (P[B + 1] - P[A + 1]) / CEL_H; o.f = P[A + 2] + wrap(P[B + 2] - P[A + 2]) * s;
      // the last second eases back onto the tape, so the hand-over moves him by nothing
      const w = clamp(c.end[k] - t, 0, 1);
      if (w < 1) { const r = this.raw(i, t, {}); o.x = lerp(r.x, o.x, w); o.y = lerp(r.y, o.y, w); o.vx = lerp(r.vx, o.vx, w); o.vy = lerp(r.vy, o.vy, w); o.f = r.f + wrap(o.f - r.f) * w; }
      return o;
    }
    return this.raw(i, t, o);
  }
  /** After a goal (not an own goal) the tape has every man walk straight back to his half for the minute until the
   * kick-off. Drawn instead: the scorer runs off toward the corner flag on his side, the outfield team-mates within
   * 40 m of him run after him a beat later and hold him for a few seconds, then everyone walks back and falls in with
   * the tape well before the kick-off. Only the drawing changes, never the match: the ball is dead all minute. Sizes
   * are E, from broadcast footage (a run of 6-18 m, team-mates there in 2-5 s, the huddle broken up 8-10 s after the
   * goal, a walk back at 1.5-2 m/s). `who[0]` is the scorer; `hug[k]` is when man k has his arms round the others. */
  celebrations() {
    const { meta, hz } = this, ev = meta.events, kGoal = meta.kinds.indexOf('goal'), H = CEL_H;
    this.cel = [];
    if (kGoal < 0) return;
    for (let j = 0; j < ev.length; j++) {
      const e = ev[j];
      if (e[1] !== kGoal || !(e[2] >= 0 && e[2] < 22)) continue;
      const g = this.when(e), sc = e[2], team = sc < 11 ? 0 : 1;
      const nx = ev.find((x) => x[0] > e[0] + hz && x[1] !== kGoal); // the kick-off, a minute or so later
      const last = (nx ? nx[0] / hz : g + 60) - 8;
      if (last - g < 20) continue;
      let h = (e[0] * 2654435761) >>> 0;
      const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
      const P = this.raw(sc, g, {}), gx = P.x > 52.5 ? 105 : 0, cx = gx ? gx - 3 : 3, cy = P.y < 34 ? 3 : 65;
      const dl = Math.hypot(cx - P.x, cy - P.y) || 1, run = clamp(dl - 2, 6, 18), T0 = [P.x + ((cx - P.x) / dl) * run, P.y + ((cy - P.y) / dl) * run];
      const near = [];
      for (let i = team * 11 + 1; i < team * 11 + 11; i++) {
        if (i === sc) continue;
        const m = this.raw(i, g, {});
        if (m.x < -1 || m.x > 106 || m.y < -1 || m.y > 69) continue; // off the pitch: sent off
        const d = Math.hypot(m.x - T0[0], m.y - T0[1]);
        if (d < 40) near.push([d, i]);
      }
      near.sort((a, b) => a[0] - b[0]);
      const who = [sc, ...near.map((x) => x[1])], N = who.length, n = Math.ceil((last - g) / H) + 2;
      const vmax = who.map((_, k) => (k ? 5.4 + 1.4 * rnd() : 7)), beat = who.map((_, k) => (k ? 0.4 + 0.9 * rnd() : 0)), walk = who.map(() => 1.5 + 0.5 * rnd());
      // places round him, shoulder to shoulder (0.6 m apart), on the side he came from: the first five there close in,
      // the rest a step further out. On each ring the men take the places in the order they come in round him, the
      // places that leave the least turning, so nobody crosses the huddle (5 Dec: given the free place nearest his way
      // in one man at a time, the last one there went round the backs of two others to the far side)
      const face = Math.atan2(P.y - T0[1], P.x - T0[0]), rings = [[0.75, [-1.6, -0.8, 0, 0.8, 1.6]], [1.35, [-0.96, -0.48, 0, 0.48, 0.96]]];
      const slot = who.map(() => [0, 0]), from = who.map((i) => { const m = this.raw(i, g, {}); return [Math.atan2(m.y - T0[1], m.x - T0[0]), Math.hypot(m.x - T0[0], m.y - T0[1])]; });
      const order = who.map((_, k) => k).slice(1).sort((a, b) => beat[a] + from[a][1] / vmax[a] - beat[b] - from[b][1] / vmax[b]);
      rings.forEach(([r, places], ri) => {
        const men = order.slice(ri * 5, ri * 5 + 5).sort((a, b) => wrap(from[a][0] - face) - wrap(from[b][0] - face));
        let best = [], cost = Infinity;
        for (let mask = 0; mask < 32; mask++) {
          const pick = places.filter((_, j) => (mask >> j) & 1);
          if (pick.length !== men.length) continue;
          const c = men.reduce((sum, k, j) => sum + Math.abs(wrap(face + pick[j] - from[k][0])), 0);
          if (c < cost) { cost = c; best = pick; }
        }
        men.forEach((k, j) => { slot[k] = [r * Math.cos(face + best[j]), r * Math.sin(face + best[j])]; });
      });
      // the huddle breaks up 8-10 s after the goal, man by man, the scorer last
      // (or sooner: see home below)
      const base = g + 8 + 2 * rnd(), hold = who.map((_, k) => base + (k ? 1.5 * rnd() : 1.5));
      const st = who.map((i) => { const m = this.raw(i, g, {}); return { x: m.x, y: m.y, vx: m.vx, vy: m.vy, f: m.f }; });
      const home = who.map((i) => this.raw(i, last - 1, {}));
      const path = who.map(() => new Float32Array(n * 3)), end = who.map(() => last), there = who.map(() => null), tmp = {};
      for (let s = 0; s < n; s++) {
        const t = g + s * H;
        for (let k = 0; k < N; k++) {
          const q = st[k];
          if (t > end[k]) { path[k].set([q.x, q.y, q.f], s * 3); continue; }
          let tx = q.x, ty = q.y, vm = 0, tv = null;
          // he leaves the huddle in time to jog back to his place by 1 s before the kick-off at 4 m/s at most (the tape
          // jogs them back at 3.6), and once the scorer has left nobody runs on into it: with a quick kick-off (30 s
          // after the goal, 5 Dec, seed 2) men 45-58 m from their places stayed to g+10 and sprinted the last seconds
          // at 7.5-9 m/s
          if (t < hold[k] && (t > last - 2.5 - Math.hypot(home[k].x - q.x, home[k].y - q.y) / 4 || (k && t >= hold[0]))) hold[k] = t;
          if (t < hold[k]) {
            if (!k) { tx = T0[0]; ty = T0[1]; vm = vmax[0]; } else if (t >= g + beat[k]) { tx = st[0].x + slot[k][0]; ty = st[0].y + slot[k][1]; vm = vmax[k]; }
          } else if (t < last - 2) {
            // walking, or at the even pace that has him where his place will be 1 s before the kick-off (a full back
            // who ran 40 m to the corner flag jogs part of the way back). Not after the tape's man: he jogs off at
            // 3.6 m/s the moment the goal goes in, and chasing him ran men up to 6.8 m/s (5 Dec, seed 2)
            tx = home[k].x; ty = home[k].y;
            vm = Math.max(walk[k], Math.hypot(tx - q.x, ty - q.y) / (last - 1 - t));
          } else {
            // the last 2 s: onto the tape's man, there or nearly, and back on the tape
            tv = this.raw(who[k], t, tmp); tx = tv.x; ty = tv.y;
            vm = Math.max(walk[k], Math.hypot(tx - q.x, ty - q.y) / Math.max(1, last - t - 1));
          }
          const dx = tx - q.x, dy = ty - q.y, d = Math.hypot(dx, dy);
          let wx = 0, wy = 0;
          if (tv) { wx = tv.vx + 0.8 * dx; wy = tv.vy + 0.8 * dy; const sp = Math.hypot(wx, wy); if (sp > vm) { wx *= vm / sp; wy *= vm / sp; } }
          else if (d > 1e-3) { const sp = Math.min(vm, 1.6 * d); wx = (dx / d) * sp; wy = (dy / d) * sp; }
          // nobody runs through a team-mate on the way in: a man coming from the far side goes round the others
          // (shoulder to shoulder is 0.58 m; a man at a sprint needs to see them sooner)
          if (t < hold[k] && k) {
            const r = 0.5 + 0.12 * Math.hypot(q.vx, q.vy);
            for (let z = 0; z < N; z++) {
              if (z === k) continue;
              const ox = q.x - st[z].x, oy = q.y - st[z].y, od = Math.hypot(ox, oy);
              if (od < r && od > 1e-4) { const p = (5 * (r - od)) / r; wx += (ox / od) * p; wy += (oy / od) * p; }
            }
          }
          let ax = (wx - q.vx) / H, ay = (wy - q.vy) / H;
          const al = Math.hypot(ax, ay), amax = t < hold[k] || ax * q.vx + ay * q.vy < 0 ? 5.5 : 2.5; // he pulls up as hard as he set off
          if (al > amax) { ax *= amax / al; ay *= amax / al; }
          q.vx += ax * H; q.vy += ay * H; q.x += q.vx * H; q.y += q.vy * H;
          if (Math.hypot(q.vx, q.vy) > 0.8) q.f = Math.atan2(q.vy, q.vx);
          else if (t < hold[k]) {
            // in the huddle each faces the middle of it; the scorer faces the men round him
            const o = k ? st[0] : st.reduce((m, p, z) => (z && there[z] ? [m[0] + p.x, m[1] + p.y, m[2] + 1] : m), [0, 0, 0]);
            if (k) q.f = Math.atan2(o.y - q.y, o.x - q.x); else if (o[2]) q.f = Math.atan2(o[1] / o[2] - q.y, o[0] / o[2] - q.x);
          }
          if (k && t < hold[k] && there[k] === null && d < 1.2 && t >= g + beat[k]) there[k] = t;
          path[k].set([q.x, q.y, q.f], s * 3);
          if (tv && end[k] === last && d < 0.25 && Math.hypot(q.vx - tv.vx, q.vy - tv.vy) < 0.4) end[k] = Math.min(last, t + 1);
        }
        // and never inside each other in the huddle: 0.5 m apart at the least, each pair pushed apart in turn, a few
        // times over (the push above is soft: the last man in, going round the back of another to his place, passed
        // 0.34 m from him, 5 Dec, seed 99). The scorer stands his ground.
        for (let it = 0; it < 4; it++) for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
          if (t >= hold[a] || t >= hold[b]) continue;
          const A = st[a], B = st[b], ox = B.x - A.x, oy = B.y - A.y, od = Math.hypot(ox, oy);
          if (od >= 0.5 || od < 1e-4) continue;
          const p = (0.5 - od) / od, wa = a ? 0.5 : 0;
          A.x -= ox * p * wa; A.y -= oy * p * wa; B.x += ox * p * (1 - wa); B.y += oy * p * (1 - wa);
        }
        for (let k = 0; k < N; k++) path[k].set([st[k].x, st[k].y, st[k].f], s * 3);
      }
      const first = Math.min(...there.filter((x) => x !== null), Infinity);
      const hug = who.map((_, k) => (k ? (there[k] === null ? null : [there[k] - 0.2, hold[k] + 0.4]) : first < hold[0] ? [Math.max(g + 4.6, first), hold[0] + 0.4] : null));
      this.cel.push({ g, last, n, who, path, end, hug, hold: hold[0] });
    }
  }
  /** When event e happened (s): a contact at the end of its tick, a kick at its start. A shot, pass or clearance off
   * the head is struck inside the contact; off the foot, the ball was at his feet in the frame before. */
  when(e) {
    let end = this.contact.has(e[1]);
    if (!end && this.offHead.has(e[1])) end = this.F[clamp(Math.floor((e[0] - 1) / this.meta.frame_every), 0, this.n - 1) * STRIDE + 68] > 50;
    return (e[0] + (end ? 1 : 0)) / this.hz;
  }
  /** Man i on the tape at time t (s): position, velocity and facing (radians). A move faster than any man runs is a
   * restart: it snaps at the middle, like the 2D view. */
  raw(i, t, o = {}) {
    const { n } = this, f = clamp((t - this.lag) / this.dt, 0, n - 1.0001), a = Math.floor(f), s = f - a, ref = i >= 22;
    const F = ref ? this.O : this.F, W = ref ? 9 : STRIDE, k = ref ? (i - 22) * 3 : i * 3;
    const at = (j) => (j < 0 ? 0 : j >= n ? n - 1 : j) * W + k;
    const p0 = at(a - 1), p1 = at(a), p2 = at(a + 1), p3 = at(a + 2);
    const jump = (p, q) => Math.hypot(F[p] - F[q], F[p + 1] - F[q + 1]) > 1500 * this.dt; // no man runs 15 m/s
    const f1 = (F[p1 + 2] * Math.PI) / 180, f2 = (F[p2 + 2] * Math.PI) / 180;
    if (jump(p1, p2)) {
      const p = s < 0.5 ? p1 : p2;
      o.x = F[p] / 100; o.y = F[p + 1] / 100; o.vx = 0; o.vy = 0; o.f = s < 0.5 ? f1 : f2;
      return o;
    }
    const q0 = jump(p0, p1) ? p1 : p0, q3 = jump(p2, p3) ? p2 : p3, s2 = s * s, s3 = s2 * s, dt = this.dt;
    for (const [c, key, vkey] of [[0, 'x', 'vx'], [1, 'y', 'vy']]) {
      const P0 = F[q0 + c] / 100, P1 = F[p1 + c] / 100, P2 = F[p2 + c] / 100, P3 = F[q3 + c] / 100;
      const b = -P0 + P2, cc = 2 * P0 - 5 * P1 + 4 * P2 - P3, d = -P0 + 3 * P1 - 3 * P2 + P3;
      o[key] = 0.5 * (2 * P1 + b * s + cc * s2 + d * s3);
      o[vkey] = (0.5 * (b + 2 * cc * s + 3 * d * s2)) / dt;
    }
    o.f = f1 + wrap(f2 - f1) * s;
    return o;
  }
  /** Knots for the ball: every frame, every touch between frames (from the events) and every bounce between frames.
   * x and y run as Hermite curves through them; z runs as a falling parabola from knot to knot, so a lofted pass keeps
   * its arc and a bounce touches the grass even when it falls between two frames. */
  fitBall() {
    const { F, n, dt, meta } = this, fe = meta.frame_every;
    const P = (k, c) => F[k * STRIDE + 66 + c] / 100;
    const kinds = new Set(['kickoff', 'pass', 'pass complete', 'interception', 'tackle won', 'shot', 'save', 'block', 'restart taken', 'clearance', 'cross', 'header', 'loose ball won', 'bad touch', 'deflection'].map((k) => meta.kinds.indexOf(k)).filter((k) => k >= 0));
    const soft = new Set(['pass complete', 'interception', 'tackle won', 'loose ball won', 'bad touch'].map((k) => meta.kinds.indexOf(k)));
    const brk = new Float64Array(n).fill(-1), kink = new Uint8Array(n), ctl = new Uint8Array(n);
    for (const e of meta.events) {
      if (!kinds.has(e[1])) continue;
      const u = Math.round(this.when(e) * meta.hz) - 1, a = Math.floor(u / fe), tau = (u - a * fe) / meta.hz; // ticks after frame 0's
      if (a < 0 || a >= n - 1) continue;
      if (tau < 0.004) kink[a] = 1;
      else if (brk[a] < 0) { brk[a] = tau; ctl[a] = soft.has(e[1]) ? 1 : 0; }
    }
    // shots top out near 40 m/s; a faster move is the ball put down for a restart. So is any sudden change of pace
    // while the ball is dead, from a stop (out, a foul, offside, a goal) to the kick that restarts play (5 Dec: a ball
    // 3.7 m over the touchline put on it for a throw-in was drawn sliding there at 53 m/s)
    const K = (k) => meta.kinds.indexOf(k), stopK = new Set(STOPS.map(K).filter((k) => k >= 0)), kickK = new Set(KICKS.map(K).filter((k) => k >= 0));
    const dead = new Uint8Array(n);
    let from = -1;
    for (const e of meta.events) {
      if (stopK.has(e[1])) { if (from < 0) from = Math.floor(e[0] / fe); }
      else if (kickK.has(e[1]) && from >= 0) { dead.fill(1, from, clamp(Math.floor((e[0] - 1) / fe) + 1, from, n)); from = -1; }
    }
    if (from >= 0) dead.fill(1, from);
    const step = (k, c) => P(k + 1, c) - P(k, c);
    const jumpAt = (k) => k < 0 || k >= n - 1 || Math.hypot(step(k, 0), step(k, 1)) > 44 * dt ||
      // (from the stop's first frame: a foul whistled with the ball 2.15 m up has it on the grass in the next frame,
      // seed 18, 5 Dec; that is the ball put down, not a 64 m/s fall)
      (dead[k + 1] && Math.hypot(step(k, 0) - (k > 0 ? step(k - 1, 0) : 0), step(k, 1) - (k > 0 ? step(k - 1, 1) : 0), step(k, 2) - (k > 0 ? step(k - 1, 2) : 0)) > 1);
    // velocities at each frame, from the side with no touch in it
    const vin = new Float64Array(2 * n), vout = new Float64Array(2 * n);
    for (let k = 0; k < n; k++) {
      for (let c = 0; c < 2; c++) {
        const back = k > 0 && !jumpAt(k - 1) ? (P(k, c) - P(k - 1, c)) / dt : null, fwd = !jumpAt(k) ? (P(k + 1, c) - P(k, c)) / dt : null;
        const before = k > 0 && brk[k - 1] >= 0, after = brk[k] >= 0;
        let vi, vo;
        if (kink[k]) { vi = back ?? fwd ?? 0; vo = fwd ?? back ?? 0; }
        else if (before && !after) vi = vo = fwd ?? back ?? 0;
        else if (after && !before) vi = vo = back ?? fwd ?? 0;
        else vi = vo = back !== null && fwd !== null ? (back + fwd) / 2 : back ?? fwd ?? 0;
        vin[2 * k + c] = vi; vout[2 * k + c] = vo;
      }
    }
    // knots in time order: frames and touches (a touch sits where the ball's way in and way out meet)
    const T = [], X = [], Y = [], Z = [], VI = [], VO = [], J = [], B = [];
    const push = (t, x, y, z, vix, viy, vox, voy, jump, isBreak) => { T.push(t); X.push(x); Y.push(y); Z.push(z); VI.push(vix, viy); VO.push(vox, voy); J.push(jump); B.push(isBreak); };
    for (let k = 0; k < n; k++) {
      const jump = jumpAt(k) && k < n - 1;
      push(k * dt + this.lag, P(k, 0), P(k, 1), P(k, 2), vin[2 * k], vin[2 * k + 1], vout[2 * k], vout[2 * k + 1], jump ? 1 : 0, kink[k]);
      if (k < n - 1 && !jump && brk[k] >= 0) {
        const tau = brk[k], r = dt - tau, q = [];
        for (let c = 0; c < 2; c++) q.push(0.5 * (P(k, c) + vout[2 * k + c] * tau + P(k + 1, c) - vin[2 * k + 2 + c] * r));
        push(k * dt + this.lag + tau, q[0], q[1], NaN, vout[2 * k], vout[2 * k + 1], vin[2 * k + 2], vin[2 * k + 3], 0, ctl[k] ? 2 : 1);
      }
    }
    // z: a touch is as high as the ball came in; a bounce goes in where the falling ball would pass under the grass
    const out = { T: [], X: [], Y: [], Z: [], VI: [], VO: [], J: [], B: [] };
    const put = (t, x, y, z, vix, viy, vox, voy, j, b) => { out.T.push(t); out.X.push(x); out.Y.push(y); out.Z.push(z); out.VI.push(vix, viy); out.VO.push(vox, voy); out.J.push(j); out.B.push(b); };
    let vz = null; // vertical speed arriving at the knot, when known
    for (let j = 0; j < T.length; j++) {
      if (Number.isNaN(Z[j])) {
        const m = out.T.length - 1, t0 = out.T[m], z0 = out.Z[m], h = T[j] - t0;
        Z[j] = vz === null || (z0 <= EPS && vz <= 0) ? z0 : Math.max(0, z0 + vz * h - (G / 2) * h * h);
        // a ball brought down from the air sits at his feet in the next frame: let it fall from the frame before,
        // not drop a meter in a few hundredths of a second
        if (B[j] === 2 && Z[j] > 0.5 && Z[j + 1] < 0.15) continue;
      }
      put(T[j], X[j], Y[j], Z[j], VI[2 * j], VI[2 * j + 1], VO[2 * j], VO[2 * j + 1], J[j], B[j]);
      if (j === T.length - 1) break;
      const t0 = T[j], t1 = T[j + 1], z0 = Z[j];
      if (J[j]) { vz = null; continue; }
      // the vertical speed at this knot, from the piece that ended here
      const m = out.T.length - 1;
      if (B[j]) vz = null;
      else if (m > 0 && !out.J[m - 1]) { const tp = out.T[m - 1], zp = out.Z[m - 1], hp = t0 - tp; vz = zp <= EPS && z0 <= EPS ? 0 : (z0 - zp) / hp - (G / 2) * hp; }
      else vz = null;
      if (vz !== null && z0 > EPS) {
        const tg = t0 + (vz + Math.sqrt(vz * vz + 2 * G * z0)) / G;
        if (tg < t1 - 0.003 && !Number.isNaN(Z[j + 1])) {
          const h = t1 - t0, s = (tg - t0) / h, x = herm(X[j], VO[2 * j], X[j + 1], VI[2 * j + 2], h, s), y = herm(Y[j], VO[2 * j + 1], Y[j + 1], VI[2 * j + 3], h, s);
          put(tg, x[0], y[0], 0, x[1], y[1], x[1], y[1], 0, 0);
        }
      }
      // the speed arriving at the next knot follows from the last piece; worked out at the top of the next turn
      if (Number.isNaN(Z[j + 1])) {
        const m2 = out.T.length - 1, tA = out.T[m2], zA = out.Z[m2];
        if (m2 > 0 && !out.J[m2 - 1] && !out.B[m2]) { const tp = out.T[m2 - 1], zp = out.Z[m2 - 1], hp = tA - tp; vz = zp <= EPS && zA <= EPS ? 0 : (zA - zp) / hp - (G / 2) * hp; }
        else vz = out.B[m2] ? null : vz;
      }
    }
    this.k = { T: Float64Array.from(out.T), X: Float64Array.from(out.X), Y: Float64Array.from(out.Y), Z: Float64Array.from(out.Z), VI: Float64Array.from(out.VI), VO: Float64Array.from(out.VO), J: Uint8Array.from(out.J), B: Uint8Array.from(out.B) };
  }
  /** The ball at time t (s): position and velocity. */
  ball(t, o = {}) {
    if (t >= this.iv) {
      // half-time: the ball drops where the whistle found it and lies there
      const b = this.hk * STRIDE + 66, w = Math.max(0, 1 - (t - this.iv) / 0.4) ** 2;
      o.x = this.F[b] / 100; o.y = this.F[b + 1] / 100; o.z = (this.F[b + 2] / 100) * w; o.vx = o.vy = o.vz = 0; o.jump = false;
      return o;
    }
    const { T, X, Y, Z, VI, VO, J } = this.k, last = T.length - 1;
    t = clamp(t, 0, T[last]);
    let lo = 0, hi = last;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
    const j = lo, h = T[j + 1] - T[j] || 1e-6, s = clamp((t - T[j]) / h, 0, 1);
    o.jump = !!J[j];
    if (J[j]) {
      const q = s < 0.5 ? j : j + 1;
      o.x = X[q]; o.y = Y[q]; o.z = Z[q]; o.vx = o.vy = o.vz = 0;
      return o;
    }
    const x = herm(X[j], VO[2 * j], X[j + 1], VI[2 * j + 2], h, s), y = herm(Y[j], VO[2 * j + 1], Y[j + 1], VI[2 * j + 3], h, s);
    o.x = x[0]; o.vx = x[1]; o.y = y[0]; o.vy = y[1];
    const z0 = Z[j], z1 = Z[j + 1], u = t - T[j];
    if (z0 <= EPS && z1 <= EPS) { o.z = 0; o.vz = 0; }
    else { o.z = Math.max(0, z0 + ((z1 - z0) * u) / h + (G / 2) * u * (h - u)); o.vz = (z1 - z0) / h + (G / 2) * (h - 2 * u); }
    return o;
  }
}
/** Cubic Hermite from p0 (speed v0) to p1 (speed v1) over h seconds, at s in 0-1: [position, speed]. */
function herm(p0, v0, p1, v1, h, s) {
  const s2 = s * s, s3 = s2 * s;
  return [(2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * v0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * v1,
    ((6 * s2 - 6 * s) * p0) / h + (3 * s2 - 4 * s + 1) * v0 + ((-6 * s2 + 6 * s) * p1) / h + (3 * s2 - 2 * s) * v1];
}
/** Through keyframes [t, x, y, z, pitch], Catmull-Rom with still ends. */
function keyed(K, t) {
  if (t <= K[0][0]) return K[0].slice(1);
  if (t >= K[K.length - 1][0]) return K[K.length - 1].slice(1);
  let j = 0;
  while (K[j + 1][0] < t) j++;
  const A = K[j], B = K[j + 1], h = B[0] - A[0], s = (t - A[0]) / h;
  const tan = (q, c) => (q <= 0 || q >= K.length - 1 ? 0 : (K[q + 1][c] - K[q - 1][c]) / (K[q + 1][0] - K[q - 1][0]));
  const o = [];
  for (let c = 1; c < 5; c++) o.push(herm(A[c], tan(j, c), B[c], tan(j + 1, c), h, s)[0]);
  return o;
}
/** Two-bone reach from root r to target t (lengths a, b), bending toward pole: [joint, end]. */
function reach(r, t, a, b, pole) {
  let d = sub(t, r), l = len(d);
  const dir = l > 1e-6 ? mul(d, 1 / l) : [0, 0, -1];
  l = clamp(l, Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const ca = clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1), sa = Math.sqrt(1 - ca * ca);
  let p = sub(pole, mul(dir, dot(pole, dir)));
  if (len(p) < 1e-4) p = Math.abs(dir[2]) < 0.9 ? cross(dir, UP) : [1, 0, 0];
  p = norm(p);
  return [add(add(r, dir, a * ca), p, a * sa), add(r, dir, l)];
}
/** Where the ankle sits for a foot whose flat spot is g, turned to yaw, toes up by pitch, lifted h off the grass;
 * a raised toe rolls on the heel and a raised heel on the ball of the foot. */
function ankle(b, g, yaw, p, h) {
  const fx = Math.cos(yaw), fy = Math.sin(yaw), cp = Math.cos(p), sp = Math.sin(p);
  const fwd = [fx * cp, fy * cp, sp], up = [-fx * sp, -fy * sp, cp];
  let o;
  if (h > 0) o = add([g[0], g[1], h], up, b.ankleH);
  else if (p >= 0) o = add(add([g[0] - fx * b.heel, g[1] - fy * b.heel, 0], fwd, b.heel), up, b.ankleH);
  else o = add(add([g[0] + fx * b.ballF, g[1] + fy * b.ballF, 0], fwd, -b.ballF), up, b.ankleH);
  return { o, fwd, up };
}

const KICKS = ['kickoff', 'pass', 'shot', 'clearance', 'cross', 'restart taken'];
const TOUCHES = ['pass complete', 'interception', 'loose ball won', 'bad touch', 'deflection', 'block'];
const STOPS = ['out: throw-in', 'out: goal kick', 'out: corner', 'foul', 'offside', 'goal', 'own goal', 'half-time'];
const RANK = { kick: 3, head: 3, slide: 3, dive: 3, fall: 4, touch: 1 };

/** Every man's pose and the ball, frame by frame, from one tape. men: per line-up place, { cm, strength, kg, foot }. */
export class Motion {
  constructor(meta, frames, men) {
    this.tape = new Tape(meta, frames);
    this.st = Array.from({ length: MEN }, (_, i) => ({ i, init: false, feet: [{}, {}] }));
    this.parts = new Float32Array(MEN * PARTS * 12);
    this.chest = new Float32Array(MEN * 3);
    this.ballAt = { x: 52.5, y: 34, z: 0, vx: 0, vy: 0, vz: 0 };
    this.t = null;
    this.forced = 0; // feet the hips could not reach, lifted early (check3d counts them)
    this.log = null; // check3d: every foot landing
    this.setMen(men);
    this.plan();
  }
  /** New men in some places (substitutes): new measures, steps start again. */
  setMen(men) {
    const feet = this.men && men.some((m, i) => m?.foot !== this.men[i]?.foot);
    this.men = men;
    for (const s of this.st) {
      const m = men[s.i] || {}, key = `${m.cm}|${m.strength}|${m.kg}|${m.seed}`;
      if (s.key !== key) { s.key = key; s.b = bodyOf(m.cm, m.strength, m.kg); s.sty = styleOf(m.seed); s.init = false; }
    }
    // a substitute who prefers the other foot kicks with it: plan the one-shots again from where the clock is
    if (feet && this.legs) {
      this.plan();
      const t = this.t ?? -1;
      for (const s of this.st) {
        const L = this.legs[s.i], U = this.arms[s.i];
        s.li = 0; while (s.li < L.length && L[s.li].b <= t) s.li++;
        s.ui = 0; while (s.ui < U.length && U[s.ui].b <= t) s.ui++;
      }
    }
  }
  /** One-shots from the events: kicks meet the ball on the event's tick, headers, tackles, saves, throw-ins, falls. */
  plan() {
    const T = this.tape, meta = T.meta, K = (n) => meta.kinds.indexOf(n), set = (l) => new Set(l.map(K).filter((k) => k >= 0));
    const kick = set(KICKS), touch = set(TOUCHES), tackle = set(['tackle won', 'tackle lost']), stops = set(STOPS);
    const kHead = K('header'), kSave = K('save'), kGoal = K('goal'), kFoul = K('foul'), kThrow = K('out: throw-in'), kRestart = K('restart taken'), kShot = K('shot'), kClear = K('clearance'), kCross = K('cross'), kKickoff = K('kickoff');
    const legs = Array.from({ length: MEN }, () => []), arms = Array.from({ length: MEN }, () => []);
    // throw-ins first: the pass logged with one is thrown, not kicked
    const thrown = Array.from({ length: 22 }, () => []);
    let stop = -1;
    for (const e of meta.events) {
      if (stops.has(e[1])) stop = e[1];
      if (e[1] !== kRestart) continue;
      if (stop === kThrow && e[2] >= 0 && e[2] < 22) thrown[e[2]].push(T.when(e));
      stop = -1;
    }
    // the beaten keepers first: a penalty's flight (`pens`) is the ball its kick meets
    this.beaten(legs, arms, new Set([...kick, ...touch, kHead, kSave]));
    const q = {}, m = {}, q2 = {};
    for (const e of meta.events) {
      const [tick, kind, i, , , , other] = e, t0 = T.when(e);
      if (i < 0 || i > 21) continue;
      this.flight(t0, q); T.man(i, t0, m);
      const far = Math.hypot(q.x - m.x, q.y - m.y), throwing = thrown[i].some((x) => Math.abs(x - t0) < 0.35);
      if (kind === kRestart && throwing) { arms[i].push({ k: 'throw', a: t0 - 1.0, t0, b: t0 + 0.45 }); continue; }
      // a keeper meets a high ball in his box with his hands: he catches or punches it, never heads it
      const hands = i % 11 === 0 && q.z > 0.75 && (q.x < 16.5 || q.x > 88.5) && Math.abs(q.y - 34) < 20.16 && (touch.has(kind) || kind === kHead);
      if (!hands && (kick.has(kind) || touch.has(kind) || kind === kHead)) {
        if (far > 2.2 || throwing) continue;
        // the engine heads a ball from 1.6 m up and meets a lower one with his chest or thigh (world.rs reach)
        if (q.z > 1.5 || kind === kHead) { legs[i].push(this.head(i, t0, q, m)); continue; }
        if (q.z > 0.75) continue; // chest and thigh control: not drawn yet
        this.flight(t0 + 0.06, q2);
        const speed = Math.hypot(q2.vx, q2.vy);
        const pow = touch.has(kind) ? 0.25 : kind === kShot || kind === kClear ? 1 : kind === kCross ? 0.9 : kind === kKickoff ? 0.4 : clamp((speed - 8) / 14, 0.35, 1);
        legs[i].push(this.kick(i, t0, q, m, q2, pow, touch.has(kind) ? 'touch' : 'kick'));
      } else if (tackle.has(kind) || kind === kFoul) {
        if (kind === kFoul && other >= 0 && other < 22) legs[other].push({ k: 'fall', a: t0, t0, b: t0 + 2.6, yaw: null });
        const tgt = far < 1.6 ? q : (other >= 0 && other < 22 ? T.man(other, t0, {}) : q);
        const v = Math.hypot(m.vx, m.vy);
        if (v > 2.8) legs[i].push({ k: 'slide', a: t0 - 0.3, t0, b: t0 + 1.5, q: [tgt.x, tgt.y, 0], yaw: null });
        else legs[i].push(this.kick(i, t0, { x: tgt.x, y: tgt.y, z: 0 }, m, { vx: tgt.x - m.x, vy: tgt.y - m.y }, 0.2, 'touch'));
      } else if (kind === kSave || hands) {
        // a catch the keeper keeps: the ball stays at his feet in the tape until he plays it
        T.ball(t0 + 0.5, q2); const m2 = T.man(i, t0 + 0.5, {});
        const kept = Math.hypot(q2.x - m2.x, q2.y - m2.y) < 1.1 && q2.z < 0.1;
        const fx = Math.cos(m.f), fy = Math.sin(m.f), lat = -(q.x - m.x) * fy + (q.y - m.y) * fx;
        if (Math.abs(lat) > 0.75 && !kept) { legs[i].push({ k: 'dive', a: t0 - 0.35, t0, b: t0 + 1.8, q: [q.x, q.y, q.z], side: Math.sign(lat), lat: Math.abs(lat), yaw: m.f }); continue; }
        // one window from the reach to letting go: the hands meet the ball, then (kept) bring it up to his chest and
        // hold it until his next touch or until the ball leaves him; a parry only meets it (two windows, a catch and
        // a hold, pulled the hands down and back up and the ball with them, 5 Dec)
        let b = t0 + 0.35, keep = false;
        if (kept) {
          const next = meta.events.find((x) => x[0] > tick && x[2] === i);
          let end = next ? T.when(next) : t0 + 6;
          for (let t = t0 + 0.5; t < end; t += 0.1) { T.ball(t, q2); T.man(i, t, m2); if (Math.hypot(q2.x - m2.x, q2.y - m2.y) > 1.3 || q2.z > 0.2) { end = t; break; } }
          if (next && kick.has(next[1])) end -= 0.3; // a drop kick: let go just before the foot comes through
          if (end > t0 + 0.6) { b = end; keep = true; }
        }
        arms[i].push({ k: 'catch', a: t0 - 0.3, t0, b, q: [q.x, q.y, q.z], keep });
      } else if (kind === kGoal) arms[i].push({ k: 'celebrate', a: t0 + 0.3, t0, b: t0 + 4.5 });
    }
    // overlapping windows: the later one cuts the earlier short, or one is dropped if a contact would be lost
    const tidy = (L) => {
      L.sort((a, b) => a.a - b.a);
      const kept = [];
      for (const A of L) {
        let P = kept[kept.length - 1];
        while (P && P.b > A.a) {
          if (P.t0 + 0.1 <= A.a && P.k !== 'fall') { P.b = A.a; break; }
          if ((RANK[A.k] || 0) > (RANK[P.k] || 0)) { kept.pop(); P = kept[kept.length - 1]; } else { P = null; A.drop = true; }
        }
        if (!A.drop) kept.push(A);
      }
      return kept;
    };
    this.legs = legs.map(tidy);
    // a goal's huddle: arms round each other from when each man gets there (see Tape.celebrations)
    for (const c of T.cel) c.who.forEach((i, k) => { if (c.hug[k]) arms[i].push({ k: 'hug', a: c.hug[k][0], t0: c.hug[k][0], b: c.hug[k][1] }); });
    this.arms = arms.map((L) => L.sort((a, b) => a.a - b.a));
  }
  /** The beaten keeper at each goal, which the engine does not play (5 Dec QA: he stood upright 4 m off his line as
   * every goal went in). From the last touch before the goal he sets, then goes for the ball as it passes him: a dive
   * at a ball wide of him (reaching for its way, short of it when it is out of reach, and late when far), down on his
   * side for a low one at him, his hands up for a high one; he moves no sooner than 0.25 s after the strike (a
   * keeper's reaction time is about 0.2 s, E). A penalty's shot and goal share a tick and the tape never has the ball
   * fly: it is drawn flying from the spot to a place in the goal (`pens`), and the keeper guesses a side as it is
   * struck, right about half the time. Also sets `nets`: the goal's ball rests in the net instead of jumping to the
   * center. */
  beaten(legs, arms, strikes) {
    const T = this.tape, meta = T.meta, ev = meta.events, K = (n) => meta.kinds.indexOf(n), kGoal = K('goal'), kOwn = K('own goal'), kShot = K('shot');
    this.pens = [];
    this.nets = [];
    const goals = ev.filter((e) => e[1] === kGoal || e[1] === kOwn);
    for (const e of goals) {
      const tg = T.when(e), gk = (1 - e[3]) * 11, j = ev.indexOf(e);
      let st = null;
      for (let z = j - 1; z >= 0 && ev[z][0] >= e[0] - 3 * meta.hz; z--) if (strikes.has(ev[z][1]) && ev[z][2] >= 0 && ev[z][2] < 22) { st = ev[z]; break; }
      const ts = st ? T.when(st) : tg - 0.5, gx = e[4] > 5250 ? 105 : 0, o = T.ball(ts, {});
      let h = (e[0] * 2654435761) >>> 0;
      const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
      if (st && st[1] === kShot && st[0] === e[0]) {
        // a penalty: 0.4-0.5 s to the line (25 m/s over 11 m), placed 1.2-3.4 m off the middle, 0.15-2 m up
        // (the tape has the ball on the spot, then cuts to the goal mouth half a frame before the kick)
        o.x = st[4] / 100; o.y = st[5] / 100; o.z = 0;
        const sgn = rnd() < 0.5 ? -1 : 1, to = [gx, 34 + sgn * (1.2 + 2.2 * rnd()), 0.15 + 1.85 * rnd()], dur = 0.4 + 0.1 * rnd();
        this.pens.push({ ts, dur, from: [o.x, o.y, o.z], to });
        this.nets.push(ts + dur + 0.12);
        const k = T.man(gk, ts, {}), yaw = Math.atan2(o.y - k.y, o.x - k.x), right = rnd() < 0.5;
        const gy = right ? to[1] : 34 - sgn * (1.5 + 1.5 * rnd()), lat = (gy - k.y) * Math.cos(yaw);
        if (Math.abs(lat) < 0.75) arms[gk].push({ k: 'catch', a: ts, t0: ts + dur, b: ts + dur + 0.35, q: [...to], keep: false });
        else legs[gk].push({ k: 'dive', a: ts - 0.1, t0: ts + 0.25, b: ts + 2.1, q: [k.x, gy, right ? to[2] : 0.6], side: Math.sign(lat), lat: Math.abs(lat), yaw });
        continue;
      }
      this.nets.push(tg);
      if (!st) continue;
      // the ball's way past him: from the strike until it passes him (along the way he faces, to the strike) or
      // crosses the line
      const k = T.man(gk, ts, {}), yaw = Math.atan2(o.y - k.y, o.x - k.x), fx = Math.cos(yaw), fy = Math.sin(yaw), b = {}, m = {};
      let tc = null, tl = null, q = null;
      for (let t = ts; t < tg + 0.6 && tl === null; t += 1 / 60) {
        this.drawn(t, b); T.man(gk, t, m);
        if (tc === null && (b.x - m.x) * fx + (b.y - m.y) * fy <= 0) { tc = t; q = { ...b, kx: m.x, ky: m.y }; }
        if (gx ? b.x > 105 : b.x < 0) tl = t;
      }
      tl ??= tg;
      if (tc === null || tc > tl) { tc = tl; this.drawn(tl, b); T.man(gk, tl, m); q = { ...b, kx: m.x, ky: m.y }; }
      // within 3 m of his line he dives along it rather than square to a shooter at an angle, and his hands go no
      // further than the line: across his facing, a dive from 1 m out went 0.2-0.8 m into the net (5 Dec)
      const out = gx ? Math.PI : 0, near = clamp((Math.abs(gx - q.kx) - 1) / 2, 0, 1), yd = out + wrap(yaw - out) * near, dx = Math.cos(yd), dy = Math.sin(yd);
      const lat = -(q.x - q.kx) * dy + (q.y - q.ky) * dx, far = Math.abs(lat) > 3;
      q.x = gx ? Math.min(q.x, gx - 0.3) : Math.max(q.x, 0.3);
      const t0 = Math.min(Math.max(tc + (far ? 0.08 : 0), ts + 0.25), tl + 0.1);
      if (Math.abs(lat) >= 0.75) legs[gk].push({ k: 'dive', a: t0 - 0.35, t0, b: t0 + 1.8, q: [q.x, q.y, q.z], side: Math.sign(lat), lat: Math.abs(lat), yaw: yd });
      else if (q.z < 0.5) legs[gk].push({ k: 'dive', a: t0 - 0.35, t0, b: t0 + 1.6, q: [q.x, q.y, q.z], side: rnd() < 0.5 ? -1 : 1, lat: 1, yaw: yd });
      else arms[gk].push({ k: 'catch', a: t0 - 0.3, t0, b: t0 + 0.35, q: [q.x, q.y, q.z], keep: false });
    }
  }
  /** The ball as drawn, before any hands: a penalty's flight, its rest in the net after a goal, else the tape. */
  drawn(t, o = {}) {
    this.flight(t, o);
    for (const g of this.nets) if (t >= g - 0.12 && t <= g + 3) { this.inNet_(g, t, o); break; }
    return o;
  }
  /** The tape's ball, or a penalty in flight from the spot (see `beaten`). */
  flight(t, o = {}) {
    for (const p of this.pens) {
      // the net takes over at ts + dur, read back from (ts + dur + 0.12) - 0.12: a hair past the end by rounding,
      // which fell through to the tape's ball, already on the center spot (5 Dec: 52 m in a frame, seed 7)
      if (t < p.ts - 0.2 || t > p.ts + p.dur + 1e-6) continue;
      const s = clamp((t - p.ts) / p.dur, 0, 1);
      const [x0, y0, z0] = p.from, [x1, y1, z1] = p.to, arc = 0.25;
      o.x = lerp(x0, x1, s); o.y = lerp(y0, y1, s); o.z = lerp(z0, z1, s) + 4 * arc * s * (1 - s);
      o.vx = (x1 - x0) / p.dur; o.vy = (y1 - y0) / p.dur; o.vz = (z1 - z0 + 4 * arc * (1 - 2 * s)) / p.dur; o.jump = false;
      return o;
    }
    return this.tape.ball(t, o);
  }
  /** A goal's ball at t, within 3 s of the goal at g: it carries on into the net from where it was just before. */
  inNet_(g, t, o) {
    // from a moment before the goal's tick: the tape may already have the ball back on the spot
    const q = this.flight(g - 0.12, {}), d = t - g + 0.12, slow = (1 - Math.exp(-5 * d)) / 5;
    // the net stops it behind the line; in front of the line it just flies on
    const gx = q.x < 52.5 ? 0 : 105, depth = 1.8, x = q.x + q.vx * slow, past = gx ? x > gx : x < 0;
    o.x = gx ? Math.min(x, gx + depth) : Math.max(x, -depth);
    o.y = past ? clamp(q.y + q.vy * slow, 30.5, 37.5) : q.y + q.vy * slow;
    o.z = clamp(q.z + q.vz * slow - (G / 2) * d * d, 0, past ? 2.3 : 9);
    o.vx = o.vy = o.vz = 0; o.jump = false;
    return o;
  }
  kick(i, t0, q, m, q2, pow, k) {
    const ux0 = q2.vx, uy0 = q2.vy, ul = Math.hypot(ux0, uy0) || 1;
    // swing along the ball's new way, unless that is behind him: then along his facing
    let ux = ux0 / ul, uy = uy0 / ul;
    const fx = Math.cos(m.f), fy = Math.sin(m.f);
    if (ux * fx + uy * fy < -0.2) { ux = fx; uy = fy; } else { const sx = ux + fx * 0.6, sy = uy + fy * 0.6, sl = Math.hypot(sx, sy); ux = sx / sl; uy = sy / sl; }
    const lat = -(q.x - m.x) * fy + (q.y - m.y) * fx; // the ball's side of him, + left
    const pref = this.men[i]?.foot;
    const f = pref === 'left' ? 0 : pref === 'right' ? 1 : pref === 'both' ? (lat > 0 ? 0 : 1) : 1;
    const pre = k === 'touch' ? 0.2 : 0.3 + 0.06 * pow, post = k === 'touch' ? 0.22 : 0.3 + 0.12 * pow;
    return { k, a: t0 - pre, t0, b: t0 + post, q: [q.x, q.y, q.z], u: [ux, uy], f, pow, yaw: null };
  }
  head(i, t0, q, m) {
    const b = this.st[i].b, top = b.hipH + b.waist + b.spine + b.neck; // head center standing
    // the leaning nod carries the head about 5 cm under its standing height; past a 0.72 m jump the ball is just out
    // of reach and grazes the top of his head
    // a ball at head height more than half a meter off him is met with a leap, so his feet go with him
    const zc = q.z + 0.11, far = Math.hypot(q.x - m.x, q.y - m.y) > 0.5 && zc + 0.05 - top > -0.15;
    const J = clamp(Math.max(zc + 0.05 - top, far ? 0.15 : 0), 0, 0.72), Tu = Math.sqrt((2 * Math.max(J, 0.02)) / G);
    const e = zc - (top + J - 0.05), R = 0.1 + 0.11 * b.k, back = Math.sqrt(Math.max(R * R - e * e, 0.0025)); // forehead to ball
    // the hips come back under him over 0.3-0.5 s (5 Dec: over 0.15-0.3 s, a man who leant 1 m for a header moved
    // 0.5-0.6 m in a frame on the way back)
    return { k: 'head', a: t0 - Tu - 0.18, t0, b: t0 + Tu + 0.4, q: [q.x, q.y, q.z], J, Tu, back, yaw: null };
  }

  /** What the camera and the name tag follow instead of the ball while a goal is celebrated: the scorer, from just
   * after the ball hits the net until the huddle breaks up (the ball sits on the center spot by then). */
  focus(t) {
    for (const c of this.tape.cel) if (t >= c.g + 0.8 && t < c.hold + 1) return { i: c.who[0], m: this.tape.man(c.who[0], t, this.tmpF || (this.tmpF = {})) };
    if (t >= this.tape.iv) {
      // half-time: the men still walking off, not the ball (i -1: nobody named, no close-up)
      const m = this.tmpF || (this.tmpF = {}), q = {};
      let x = 0, y = 0, n = 0;
      for (let i = 0; i < 22; i++) { this.tape.man(i, t, q); if (!q.off) { x += q.x; y += q.y; n++; } }
      if (!n) { x = 52.5; y = 0; n = 1; }
      Object.assign(m, { x: x / n, y: y / n, vx: 0, vy: 0, f: 0 });
      return { i: -1, m };
    }
    return null;
  }
  /** Move everything to time t (s); dt is the game time since the last call. */
  update(t, dt) {
    const fast = dt > 0.125 || dt < -1e-6 || this.t === null;
    for (const s of this.st) this.stepMan(s, t, dt, fast);
    this.stepBall(t);
    this.t = t;
  }
  reset(s, t, m) {
    s.init = true; s.x = m.x; s.y = m.y; s.v = Math.hypot(m.vx, m.vy); s.yaw = m.f; s.yawRate = 0; s.accF = 0; s.vF = 0;
    s.phi = 0.55; s.frozen = false; s.act = null; s.up = null; s.headYaw = 0;
    const L = this.legs[s.i];
    s.li = 0; while (s.li < L.length && L[s.li].b <= t) s.li++;
    s.ui = 0; const U = this.arms[s.i]; while (s.ui < U.length && U[s.ui].b <= t) s.ui++;
    for (let f = 0; f < 2; f++) {
      const ft = s.feet[f], side = f ? -1 : 1, w = 0.11 * s.b.k;
      Object.assign(ft, { st: 0, g: [m.x - Math.sin(m.f) * side * w, m.y + Math.cos(m.f) * side * w, 0], yaw: m.f, pitch: 0, h: 0, own: false });
    }
  }
  /** Where a foot lifting now should land: under the hips a little before the middle of its next time on the
   * ground, and never further from the hips at touchdown than the leg reaches. */
  plant(s, f, tLand, cyc, D, o = {}) {
    const run = s.run || 0, at = tLand + ((AIM - 0.04 * run) * D) / Math.max(cyc, 0.3);
    const m = this.tape.man(s.i, at, this.tmpP || (this.tmpP = {})), m0 = this.tape.man(s.i, tLand, this.tmpQ || (this.tmpQ = {}));
    const side = f ? -1 : 1, w = lerp(0.11, 0.06, clamp(Math.hypot(m.vx, m.vy) / 1.8, 0, 1)) * s.b.k;
    let dx = m.x - m0.x, dy = m.y - m0.y;
    const d = Math.hypot(dx, dy), R = (REACH + 0.05 * run) * s.b.k;
    if (d > R) { dx *= R / d; dy *= R / d; }
    o[0] = m0.x + dx - Math.sin(m.f) * side * w; o[1] = m0.y + dy + Math.cos(m.f) * side * w; o[2] = 0;
    return o;
  }
  stepMan(s, t, dt, fast) {
    const T = this.tape, b = s.b, m = T.man(s.i, t, this.tmpM || (this.tmpM = {}));
    if (!s.init || dt < -1e-6 || Math.hypot(m.x - s.x, m.y - s.y) > Math.max(1.5, 12 * Math.abs(dt))) this.reset(s, t, m);
    const vel = Math.hypot(m.vx, m.vy), k = dt > 0 ? 1 - Math.exp(-dt / 0.1) : 1;
    s.x = m.x; s.y = m.y; s.vx = m.vx; s.vy = m.vy;
    s.v += (vel - s.v) * k;
    // facing turns at a man's pace, not in one frame
    const was = s.yaw, turn = wrap(m.f - s.yaw), maxTurn = (fast ? 100 : 11) * Math.max(dt, 0);
    s.yaw = wrap(s.yaw + clamp(turn, -maxTurn, maxTurn) * (fast ? 1 : Math.min(1, k * 3)));
    if (dt > 0) s.yawRate += (wrap(s.yaw - was) / dt - s.yawRate) * (1 - Math.exp(-dt / 0.2));
    const fx = Math.cos(s.yaw), fy = Math.sin(s.yaw), vF = m.vx * fx + m.vy * fy;
    if (dt > 0) { s.accF += ((vF - s.vF) / dt - s.accF) * (1 - Math.exp(-dt / 0.25)); s.vF = vF; }
    // the one-shots on now
    const L = this.legs[s.i], U = this.arms[s.i];
    while (s.li < L.length && L[s.li].b <= t) s.li++;
    while (s.ui < U.length && U[s.ui].b <= t) s.ui++;
    const A = s.li < L.length && L[s.li].a <= t ? L[s.li] : null, Up = s.ui < U.length && U[s.ui].a <= t ? U[s.ui] : null;
    if (s.act && s.act !== A) this.finish(s, s.act, t);
    if (A && s.act !== A) this.start(s, A, t);
    s.act = fast ? null : A;
    s.fast = fast;
    if (fast && A) { this.finish(s, A, t); }
    this.gait(s, t, dt, fast);
    this.pose(s, t, s.act, Up);
  }
  start(s, A, t) {
    s.act = A;
    const b = s.b;
    A.cap = s.feet.map((ft) => ({ g: ft.g.slice(), h: ft.st === 1 ? ft.h : 0, yaw: ft.yaw, pitch: ft.pitch }));
    for (const ft of s.feet) ft.own = true;
    const m0 = this.tape.man(s.i, A.t0, {});
    if (A.yaw === null) A.yaw = s.v > 1 && A.k !== 'fall' ? s.yaw : Math.hypot(m0.vx, m0.vy) > 1 ? Math.atan2(m0.vy, m0.vx) : m0.f;
    if (A.k === 'kick' || A.k === 'touch') {
      // the body moves up to the ball so the foot can reach it; the planted foot goes beside the ball
      const [ux, uy] = A.u, lx = -uy, ly = ux, side = A.f ? -1 : 1, sideS = -side;
      const Q = A.q, c = [Q[0] - ux * 0.12 * b.k, Q[1] - uy * 0.12 * b.k, clamp(Q[2] + 0.06, b.ankleH, 0.75 * b.leg)];
      const want = [Q[0] - ux * 0.3 * b.k + lx * side * 0.14 * b.k, Q[1] - uy * 0.3 * b.k + ly * side * 0.14 * b.k];
      let ox = want[0] - m0.x, oy = want[1] - m0.y; const ol = Math.hypot(ox, oy), lim = A.k === 'touch' ? 0.45 : 0.8;
      if (ol > lim) { ox *= lim / ol; oy *= lim / ol; }
      A.off = [ox, oy];
      const S = [Q[0] - ux * 0.1 * b.k + lx * sideS * 0.24 * b.k, Q[1] - uy * 0.1 * b.k + ly * sideS * 0.24 * b.k, 0];
      const pw = A.pow, L0 = b.leg, yawU = Math.atan2(uy, ux);
      const back = [c[0] - ux * (0.25 + 0.3 * pw) * L0, c[1] - uy * (0.25 + 0.3 * pw) * L0, c[2] + (0.12 + 0.25 * pw) * L0];
      const follow = [c[0] + ux * (0.25 + 0.35 * pw) * L0, c[1] + uy * (0.25 + 0.35 * pw) * L0, c[2] + (0.08 + 0.45 * pw) * L0];
      const land = this.plant(s, A.f, A.b, 1.2, 0.5, []);
      const cap = A.cap[A.f], ca = ankle(b, cap.g, cap.yaw, cap.pitch, cap.h).o;
      const tb = A.k === 'touch' ? 0.08 : 0.1 + 0.05 * pw, tf = A.k === 'touch' ? 0.08 : 0.1 + 0.06 * pw;
      A.keys = [[A.a, ...ca, cap.pitch], [A.t0 - tb, ...back, -0.7], [A.t0, ...c, A.k === 'touch' ? -0.1 : -0.45], [A.t0 + tf, ...follow, -0.35], [A.b, land[0], land[1], b.ankleH, 0]];
      if (A.b - A.t0 < tf + 0.06) A.keys.splice(3, 1);
      A.footYaw = yawU;
      const sc = A.cap[1 - A.f], near = Math.hypot(sc.g[0] - S[0], sc.g[1] - S[1]) < 0.12 && !sc.h;
      A.sup = { from: sc.g, h0: sc.h, to: near ? sc.g : S, yaw0: sc.yaw, yaw1: yawU, tLand: Math.max(A.a + 0.06, A.t0 - (A.k === 'touch' ? 0.02 : 0.1)) };
    } else if (A.k === 'head') {
      const bk = 0.08 + A.back; // the head rides about 8 cm ahead of the hips at the nod
      let ox = A.q[0] - Math.cos(A.yaw) * bk - m0.x, oy = A.q[1] - Math.sin(A.yaw) * bk - m0.y; const ol = Math.hypot(ox, oy);
      if (ol > 0.8) { ox *= 0.8 / ol; oy *= 0.8 / ol; }
      A.off = [ox, oy];
    } else if (A.k === 'slide') {
      const fx = Math.cos(A.yaw), fy = Math.sin(A.yaw);
      let ox = A.q[0] - fx * 0.95 * b.leg - m0.x, oy = A.q[1] - fy * 0.95 * b.leg - m0.y; const ol = Math.hypot(ox, oy);
      if (ol > 1.2) { ox *= 1.2 / ol; oy *= 1.2 / ol; }
      A.off = [ox, oy];
    } else A.off = [0, 0];
  }
  finish(s, A, t) {
    // the feet go back to walking where they are, the last one down just landed
    for (let f = 0; f < 2; f++) {
      const ft = s.feet[f];
      if (ft.own && A.endFeet) { ft.g = [A.endFeet[f][0], A.endFeet[f][1], 0]; ft.yaw = A.endYaw ?? s.yaw; }
      Object.assign(ft, { st: 0, h: 0, pitch: 0, own: false });
    }
    const last = A.k === 'kick' || A.k === 'touch' ? A.f : 0;
    s.phi = frac(0.02 - OFF[last]);
    s.frozen = false;
    s.act = null;
  }

  gait(s, t, dt, fast) {
    const b = s.b, vr = s.v / b.sc, fx = Math.cos(s.yaw), fy = Math.sin(s.yaw);
    const dirDot = s.v > 0.3 ? (s.vx * fx + s.vy * fy) / Math.max(s.v, 1e-3) : 1;
    // backpedaling and side steps are shorter and quicker
    const cad = (table(CAD, vr) / b.sc) * s.sty.cad * (1 + (0.3 * clamp(0.4 - dirDot, 0, 1.4)) / 1.4), cyc = Math.max(cad, 1.6) / 2;
    // the ground a foot covers while down stays within what the leg spans, so a short man steps off sooner
    const D = Math.max(Math.min(table(DUTY, vr), (SPAN * b.k * cyc) / Math.max(s.v, 0.1)), 0.18);
    s.D = D; s.cyc = cyc; s.run = ease((vr - 1.8) / 1.0);
    const own = s.feet[0].own;
    if (fast) {
      // too quick to see a step land: legs cycle under the body, nothing planted
      s.phi = frac(s.phi + Math.min(cyc * Math.max(dt, 0), 0.2));
      const cl = (s.v * D) / cyc;
      for (let f = 0; f < 2; f++) {
        const ft = s.feet[f], psi = frac(s.phi + OFF[f]), side = f ? -1 : 1, w = 0.08 * b.k;
        const mx = s.v > 0.2 ? s.vx / s.v : fx, my = s.v > 0.2 ? s.vy / s.v : fy;
        const st = psi < D, sp = st ? 0.5 - psi / D : -0.5 + ease((psi - D) / (1 - D));
        Object.assign(ft, { st: 0, g: [s.x + mx * cl * sp - fy * side * w, s.y + my * cl * sp + fx * side * w, 0], yaw: s.yaw, pitch: 0, own: false,
          h: st ? 0 : Math.min((0.08 + 0.06 * s.v) * b.k, 0.45 * b.leg) * Math.sin((Math.PI * (psi - D)) / (1 - D)) });
      }
      s.frozen = false;
      return;
    }
    if (own) return;
    // standing still: stop stepping once both feet are flat near where they belong
    const still = s.v < 0.25;
    let err = 0, yawErr = 0;
    for (let f = 0; f < 2; f++) {
      const ft = s.feet[f], side = f ? -1 : 1, w = 0.11 * b.k;
      err = Math.max(err, Math.hypot(ft.g[0] - (s.x - fy * side * w), ft.g[1] - (s.y + fx * side * w)) + (ft.st ? 1 : 0));
      yawErr = Math.max(yawErr, Math.abs(wrap(ft.yaw - s.yaw)));
    }
    if (still && err < 0.1 && yawErr < 0.5) s.frozen = true;
    if (s.frozen && (!still || err > 0.16 || yawErr > 0.6)) s.frozen = false;
    const phi0 = s.phi;
    if (!s.frozen) s.phi = frac(s.phi + Math.min(cyc * Math.max(dt, 0), 0.24));
    const moving = clamp(s.v / 1.0, 0, 1), landP = (0.28 * (1 - s.run) + 0.1 * s.run) * moving, toeP = -0.6 * moving;
    // landings first, so a foot stepping off knows whether the other one is down
    for (let f = 0; f < 2; f++) {
      const ft = s.feet[f], psi = frac(s.phi + OFF[f]), psi0 = frac(phi0 + OFF[f]);
      if (ft.st === 1) {
        if (psi < psi0) { ft.st = 0; ft.g = ft.b.slice(); ft.h = 0; ft.yaw = s.yaw; if (this.log) this.log.push([s.i, f, t, ft.g[0], ft.g[1], s.v]); }
        else {
          const sp = clamp((psi - ft.psiLift) / (1 - ft.psiLift), 0, 1), tLand = t + (1 - psi) / cyc;
          ft.b = this.plant(s, f, tLand, cyc, D, ft.b || []);
          const e = ease(sp);
          ft.g = [lerp(ft.a[0], ft.b[0], e), lerp(ft.a[1], ft.b[1], e), 0];
          ft.h = ft.lift * Math.sin(Math.PI * sp);
          ft.yaw = ft.yaw0 + wrap(s.yaw - ft.yaw0) * e;
          ft.pitch = lerp(ft.pitch0, landP, ease(sp * 1.25 - 0.25));
        }
      }
    }
    for (let f = 0; f < 2; f++) {
      const ft = s.feet[f], psi = frac(s.phi + OFF[f]);
      if (ft.st === 0) {
        // slowing down or turning stretches the time a foot is down: one left as far from its hip as a toe-off steps
        // off early (a walk keeps the other foot down meanwhile)
        const side = f ? -1 : 1, hx = s.x - fy * side * b.hipW, hy = s.y + fx * side * b.hipW;
        const behind = (s.feet[1 - f].st === 0 || s.run > 0.5) && psi >= 0.5 * D && Math.hypot(ft.g[0] - hx, ft.g[1] - hy) > (SPAN - REACH) * b.k;
        if ((psi >= D || behind) && !s.frozen) {
          Object.assign(ft, { st: 1, a: ft.g.slice(), psiLift: psi, lift: Math.min((0.08 + 0.06 * s.v) * b.k, 0.45 * b.leg), yaw0: ft.yaw, pitch0: ft.pitch, b: ft.g.slice() });
        } else {
          const u = psi / D;
          ft.pitch = s.frozen ? ft.pitch * 0.8 : u < 0.15 ? landP * (1 - u / 0.15) : u > 0.6 ? toeP * ((u - 0.6) / 0.4) ** 2 : 0;
        }
      }
    }
  }

  pose(s, t, A, Up) {
    const b = s.b, k = A ? A.k : '', out = this.parts, base = s.i * PARTS * 12;
    let yaw = s.yaw, px = s.x, py = s.y;
    // body moves for the one-shot: toward the ball, down for a slide, a fall or a dive
    let wBody = 0, dz = 0, pitchB = 0, rollB = 0, nod = 0, lean2 = 0;
    // the trunk's lean with speed and push (more below), and a header's nod and lean, here because the hips' place at a
    // header needs them
    const moving = clamp(s.v / 1.2, 0, 1);
    const leanB = clamp(0.03 + 0.025 * Math.max(0, s.vF || 0) + 0.035 * clamp(s.accF || 0, -3, 5), -0.15, 0.35) + s.sty.lean * moving;
    if (A && k === 'head') { nod = -0.35 * env(t, A.t0 - 0.32, A.t0 - 0.14, A.t0 - 0.1, A.t0) + 0.5 * env(t, A.t0 - 0.06, A.t0 + 0.03, A.t0 + 0.1, A.t0 + 0.32); lean2 = -0.2 * env(t, A.t0 - 0.35, A.t0 - 0.12, A.t0 - 0.1, A.t0) + 0.25 * env(t, A.t0 - 0.05, A.t0 + 0.05, A.t0 + 0.12, A.t0 + 0.35); }
    if (A) {
      const w = env(t, A.a, A.t0 - 0.05, A.t0 + 0.12, A.b);
      if (k === 'head') {
        // the hips go to the ball less the head's lead along the way he faces now (worked out at the start along
        // another facing, the head met the ball 0.2-0.5 m off when he turned in between, 5 Dec); up to 1.3 m, a
        // leap at a ball going by
        // the head's lead over the hips is the trunk's lean and the nod as they are now (0.09-0.31 m at the contact; a
        // fixed 0.08 m put the head 4-12 cm into the ball, check3d seed 99, 5 Dec)
        const bk = b.spine * Math.sin(leanB + lean2) + b.neck * Math.sin(leanB + lean2 + nod) + A.back;
        let ox = A.q[0] - Math.cos(yaw) * bk - px, oy = A.q[1] - Math.sin(yaw) * bk - py; const ol = Math.hypot(ox, oy);
        if (ol > 1.3) { ox *= 1.3 / ol; oy *= 1.3 / ol; }
        px += ox * w; py += oy * w;
      } else { px += A.off[0] * w; py += A.off[1] * w; }
      if (k === 'slide' || k === 'fall' || k === 'dive') {
        // up off the grass over at least 0.35 s, also when the next one-shot cuts this one short (5 Dec: a slide cut
        // by the pass after it threw the hips 0.7 m up in a frame)
        const up = (c, d) => Math.max(c, Math.min(d, A.b - 0.35));
        wBody = k === 'slide' ? env(t, A.a, A.t0 - 0.02, up(A.t0 - 0.02, A.t0 + 0.9), A.b) : k === 'fall' ? env(t, A.a, A.t0 + 0.45, A.t0 + 1.7, A.b) : env(t, A.t0 - 0.2, A.t0, up(A.t0, A.t0 + 1.1), A.b);
        yaw = A.yaw + wrap(s.yaw - A.yaw) * (1 - wBody);
      }
    }
    const F = [Math.cos(yaw), Math.sin(yaw), 0], Lf = [-F[1], F[0], 0], vr = s.v / b.sc, run = s.run || 0;
    // the hips: a walk rides over the planted leg, a run sinks into it, a planted foot is always within reach
    let hp = b.hipH * (1 - 0.03 * run - 0.02 * clamp(vr / 8, 0, 1));
    hp += b.k * (0.012 * (1 - run) - 0.03 * run) * moving * Math.cos(4 * Math.PI * (s.phi - (s.D || 0.6) / 2));
    // feet, from the steps or from the one-shot
    const feet = [0, 1].map((f) => this.footPose(s, f, t, A, px, py, F, Lf));
    if (A && k === 'head' && A.J > 0.06) dz += this.jumpZ(A, t);
    if (A && (k === 'kick' || k === 'touch')) lean2 = -0.14 * A.pow * env(t, A.t0 - 0.15, A.t0, A.t0 + 0.05, A.t0 + 0.3);
    if (k === 'slide') { hp = lerp(hp, 0.2 * b.k, wBody); pitchB = -1.0 * wBody; }
    if (k === 'fall') { hp = lerp(hp, 0.16 * b.k, wBody); pitchB = 1.42 * wBody; }
    if (k === 'dive') {
      const up = env(t, A.t0 - 0.2, A.t0 - 0.02, A.t0, A.t0 + 0.42), hd = clamp(A.q[2] * 0.55 + 0.35, 0.3, 1.25);
      // across to the ball, and back under him as he gets up (5 Dec: kept to the end, the hips jumped back up to
      // 1.4 m in a frame)
      const shift = Math.min(Math.max(A.lat - 1.0, 0), 1.4) * ease((t - A.t0 + 0.2) / 0.2) * (1 - ease((t - A.b + 0.7) / 0.7));
      px += -F[1] * A.side * shift; py += F[0] * A.side * shift;
      hp = lerp(lerp(hp, 0.2 * b.k, wBody), hd, up * wBody);
      hp -= 0.1 * env(t, A.a, A.t0 - 0.25, A.t0 - 0.22, A.t0 - 0.15);
      rollB = -A.side * 1.35 * wBody;
    }
    if (s.i % 11 === 0) {
      // a keeper stays out of his goal's frame and net: the tape walks him along the line and through a post after a
      // goal (5 Dec: 4 of 36 goals had him 0.1-0.6 m into the net or the post), and a dive needs more room
      const gx = px < 52.5 ? 0 : 105, dir = gx ? -1 : 1, room = 0.3 + 0.55 * wBody, off = Math.abs(py - 34);
      if (off < 3.66 + room) px = gx + dir * Math.max((px - gx) * dir, room * Math.sqrt(1 - clamp((off - 3.66) / room, 0, 1) ** 2));
    }
    // a low ball: he stoops for it, knees bent and chest over it, and straightens as he gathers it
    if (Up && Up.k === 'catch' && !wBody) {
      const wS = env(t, Up.a, Up.t0 - 0.05, Up.t0 + 0.15, Up.t0 + 0.6) * clamp((0.7 - Up.q[2]) / 0.5, 0, 1);
      lean2 += 0.85 * wS; hp -= 0.18 * b.k * wS;
    }
    // the trunk: leans with speed and push, into turns, twists against the stride
    const lean = leanB * (1 - wBody) + lean2;
    const square = k === 'head' ? env(t, A.a, A.t0 - 0.15, A.t0 + 0.1, A.b) : 0; // square to the ball, not leaning into a turn
    const roll = clamp(-0.02 * s.v * (s.yawRate || 0), -0.3, 0.3) * (1 - wBody) * (1 - square) + rollB;
    const twist = (s.feet[0].own ? 0 : -Math.min(0.06 + 0.02 * s.v, 0.18) * s.sty.twist * moving * Math.cos(2 * Math.PI * s.phi));
    const frame = (yw, pitch, rl) => {
      let f = [Math.cos(yw), Math.sin(yw), 0], l = [-f[1], f[0], 0], u = UP;
      if (pitch) { u = rot(u, l, pitch); f = rot(f, l, pitch); }
      if (rl) { u = rot(u, f, rl); l = cross(u, f); }
      return { f, l, u };
    };
    const pf = frame(yaw + twist, pitchB, rollB), cf = frame(yaw - 0.6 * twist, pitchB + lean, roll); // roll holds rollB already (5 Dec: added twice, a diving keeper's chest turned 155 degrees and his head went 0.36 m into the grass)
    // planted feet within reach of the hips: the hips come down rather than a foot sliding
    const hp0 = hp;
    for (let f = 0; f < 2; f++) {
      const ft = feet[f];
      if (!ft.planted) continue;
      const side = f ? -1 : 1, hx = px + pf.l[0] * side * b.hipW, hy = py + pf.l[1] * side * b.hipW, r = 0.995 * b.leg;
      const q = r * r - (ft.o[0] - hx) ** 2 - (ft.o[1] - hy) ** 2;
      const need = q > 0 ? ft.o[2] + Math.sqrt(q) - dz - pf.l[2] * side * b.hipW : -1;
      if (need < 0.8 * b.hipH && !s.feet[f].own && s.feet[f].st === 0 && !wBody) { this.liftNow(s, f, t); feet[f] = this.footPose(s, f, t, A, px, py, F, Lf); }
      else if (s.feet[f].own && !wBody) {
        // a kick's standing foot: the hips give at most 12 cm over the kick, easing in and out with it (5 Dec: taken
        // all the way down to the foot, they sank up to 0.5 m in a frame and sprang back up when it went out of reach,
        // 1260 drops over 0.3 m in 1/30 s a match)
        const lo = hp0 - 0.12 * b.k * (A ? env(t, A.a, A.t0 - 0.05, A.t0 + 0.12, A.b) : 0);
        hp = Math.min(hp, need > 0 ? Math.max(need, lo) : lo);
      } else if (need > 0) hp = Math.min(hp, need);
    }
    s.drop = hp0 - hp;
    const P = [px, py, hp + dz];
    const Wst = add(P, pf.u, b.waist), C = add(Wst, cf.u, b.spine);
    // legs
    const hips = [add(P, pf.l, b.hipW), add(P, pf.l, -b.hipW)], knees = [], ank = [];
    for (let f = 0; f < 2; f++) {
      const pole = add(add(cf.f, pf.f), pf.l, (f ? -1 : 1) * 0.15);
      const [kn, an] = reach(hips[f], feet[f].o, b.thigh, b.shin, pole);
      knees.push(kn); ank.push(an);
    }
    // arms: a swing against the legs, or reaching for something
    const sh = [add(add(C, cf.u, -0.03 * b.H), cf.l, b.shoulderW), add(add(C, cf.u, -0.03 * b.H), cf.l, -b.shoulderW)];
    const swing = Math.min(0.12 + 0.1 * s.v, 0.85) * moving * s.sty.swing, elbow = Math.max(0.15, 0.3 + (1.2 + s.sty.elbow) * run);
    const hands = [0, 1].map((f) => {
      const side = f ? -1 : 1, th = (s.feet[0].own ? 0 : 1) * swing * (f ? 1 : -1) * Math.cos(2 * Math.PI * s.phi);
      return this.fk(sh[f], cf, side, th, s.sty.ab, elbow, b);
    });
    this.armOverlay(s, t, A, Up, cf, sh, hands, C, wBody, P);
    const elbows = [], wrists = [];
    for (let f = 0; f < 2; f++) {
      const side = f ? -1 : 1, pole = add(add(mul(cf.f, -0.7), cf.u, -0.4), cf.l, side * 0.45);
      const [el, wr] = reach(sh[f], hands[f], b.upper, b.fore, pole);
      elbows.push(el); wrists.push(wr);
    }
    // the head looks at the ball
    const ball = this.ballAt, want = clamp(wrap(Math.atan2(ball.y - py, ball.x - px) - yaw), -1.1, 1.1) * (1 - wBody);
    s.headYaw += (want - s.headYaw) * 0.15;
    const hf0 = rot(cf.f, cf.u, s.headYaw), hl0 = cross(cf.u, hf0), hu = rot(cf.u, hl0, nod + (0.12 + s.sty.head) * (1 - wBody) * (k === 'head' ? 0 : 1));
    const Hc = add(C, hu, b.neck);
    // write the parts: basis left, along, front and origin per part
    const put = (p, X, Y, Z, O) => { const o = base + p * 12; out[o] = X[0]; out[o + 1] = X[1]; out[o + 2] = X[2]; out[o + 3] = Y[0]; out[o + 4] = Y[1]; out[o + 5] = Y[2]; out[o + 6] = Z[0]; out[o + 7] = Z[1]; out[o + 8] = Z[2]; out[o + 9] = O[0]; out[o + 10] = O[1]; out[o + 11] = O[2]; };
    const bone = (p, A0, B0, hint, alt) => {
      const Y = sub(B0, A0), yn = norm(Y);
      let X = sub(hint, mul(yn, dot(hint, yn)));
      if (len(X) < 0.2) X = sub(alt, mul(yn, dot(alt, yn)));
      X = norm(X);
      put(p, X, Y, cross(X, yn), A0);
    };
    put(0, pf.l, pf.u, pf.f, P);
    put(1, cf.l, sub(C, Wst), cf.f, Wst);
    put(2, hl0, hu, cross(hl0, hu), Hc); // square axes: the extra nod on hu would shear the head
    for (let f = 0; f < 2; f++) {
      bone(3 + f, sh[f], elbows[f], cf.l, cf.f);
      bone(5 + f, elbows[f], wrists[f], cf.l, cf.f);
      bone(7 + f, hips[f], knees[f], pf.l, pf.f);
      bone(9 + f, knees[f], ank[f], pf.l, pf.f);
      const fp = feet[f], fl = norm(cross(fp.up, fp.fwd));
      put(11 + f, fl, fp.up, fp.fwd, ank[f]);
    }
    const c = s.i * 3;
    this.chest[c] = C[0]; this.chest[c + 1] = C[1]; this.chest[c + 2] = C[2];
    s.P = P; s.hands = [wrists[0], wrists[1]]; s.cf = cf; s.Hc = Hc; s.ank = ank; s.tgt = [feet[0].o, feet[1].o];
  }
  /** A planted foot the hips can no longer reach goes now, and its stride starts from here. */
  liftNow(s, f, t) {
    this.forced++;
    const ft = s.feet[f];
    let psi = frac(s.phi + OFF[f]);
    // late in its time down the foot just steps off early; only a foot that just landed moves the stride along
    if (psi < 0.5 * s.D) { s.phi = frac(s.D + 0.01 - OFF[f]); psi = s.D + 0.01; }
    Object.assign(ft, { st: 1, a: ft.g.slice(), psiLift: Math.min(psi, 0.95), lift: 0.08 * s.b.k, yaw0: ft.yaw, pitch0: ft.pitch, b: ft.g.slice() });
  }
  jumpZ(A, t) {
    const u = (t - A.t0) / A.Tu;
    let z = Math.abs(u) < 1 ? A.J * (1 - u * u) : 0;
    z -= 0.08 * env(t, A.t0 - A.Tu - 0.17, A.t0 - A.Tu - 0.06, A.t0 - A.Tu - 0.05, A.t0 - A.Tu + 0.02);
    z -= 0.07 * env(t, A.t0 + A.Tu - 0.02, A.t0 + A.Tu + 0.06, A.t0 + A.Tu + 0.08, A.t0 + A.Tu + 0.2);
    return z;
  }
  /** One foot this frame: { o: ankle, fwd, up, planted }. */
  footPose(s, f, t, A, px, py, F, Lf) {
    const b = s.b, ft = s.feet[f], side = f ? -1 : 1;
    const walk = () => { const a = ankle(b, ft.g, ft.yaw, ft.pitch || 0, ft.h || 0); a.planted = ft.st === 0 && !ft.h; return a; };
    if (!A || !ft.own) return walk();
    const k = A.k, cap = A.cap[f], capA = () => ankle(b, cap.g, cap.yaw, cap.pitch, cap.h);
    const under = (h = 0) => { const g = [px + Lf[0] * side * 0.1 * b.k, py + Lf[1] * side * 0.1 * b.k, 0]; return ankle(b, g, Math.atan2(F[1], F[0]), 0, h); };
    let r;
    if (k === 'kick' || k === 'touch') {
      if (f === A.f) {
        const K = A.keys, p = keyed(K, t), yaw = A.footYaw, t1 = K[1][0], tn = K[K.length - 2][0];
        // the foot rises before it swings back and comes down after the follow-through, as in a step, so it never
        // skims the grass (the keys alone move it along the ground as fast as they lift it)
        const bump = (u) => 0.1 * b.k * Math.sin(Math.PI * clamp(u, 0, 1));
        const lift = t < t1 && t1 - K[0][0] > 1e-3 ? bump((t - K[0][0]) / (t1 - K[0][0])) : t > tn && A.b - tn > 1e-3 ? bump((t - tn) / (A.b - tn)) : 0;
        const fx = Math.cos(yaw), fy = Math.sin(yaw), cp = Math.cos(p[3]), sp = Math.sin(p[3]);
        r = { o: [p[0], p[1], Math.max(p[2], b.ankleH * 0.9, b.ankleH + lift)], fwd: [fx * cp, fy * cp, sp], up: [-fx * sp, -fy * sp, cp], planted: false };
        if (t >= A.b - 1e-3) r.planted = true;
      } else {
        const S = A.sup, u = clamp((t - A.a) / (S.tLand - A.a), 0, 1), e = ease(u), moved = Math.hypot(S.to[0] - S.from[0], S.to[1] - S.from[1]) > 1e-3;
        const g = [lerp(S.from[0], S.to[0], e), lerp(S.from[1], S.to[1], e), 0], h = moved || S.h0 ? Math.max(S.h0 * (1 - e), 0.1 * b.k * Math.sin(Math.PI * u) * (moved ? 1 : 0)) : 0;
        r = ankle(b, g, S.yaw0 + wrap(S.yaw1 - S.yaw0) * e, 0, h);
        r.planted = u >= 1;
      }
      A.endFeet = A.endFeet || [[0, 0], [0, 0]];
      A.endFeet[f] = [r.o[0], r.o[1]];
      return r;
    }
    if (k === 'head') {
      if (A.J <= 0.06) { ft.own = false; return walk(); }
      const air = env(t, A.t0 - A.Tu - 0.02, A.t0 - A.Tu + 0.08, A.t0 + A.Tu - 0.08, A.t0 + A.Tu + 0.01);
      const hip = this.jumpZ(A, t), fly = under(Math.max(0, hip + b.ankleH * 0.2 - 0.06));
      if (t < A.t0) { const c = capA(), g0 = ankle(b, cap.g, cap.yaw, 0, 0); r = { ...fly, o: mix(mix(c.o, g0.o, ease((t - A.a) / 0.12)), fly.o, air) }; }
      else {
        if (!A.landed && t >= A.t0 + A.Tu) A.landed = [0, 1].map((ff) => { const sd = ff ? -1 : 1; return [px + Lf[0] * sd * 0.1 * b.k, py + Lf[1] * sd * 0.1 * b.k]; });
        r = A.landed ? { ...fly, o: mix(ankle(b, [A.landed[f][0], A.landed[f][1], 0], Math.atan2(F[1], F[0]), 0, 0).o, fly.o, air) } : fly;
      }
      r.planted = air < 0.01;
      A.endFeet = A.endFeet || [[0, 0], [0, 0]];
      A.endFeet[f] = [r.o[0], r.o[1]];
      A.endYaw = Math.atan2(F[1], F[0]);
      return r;
    }
    // slide, fall, dive: the legs follow the body down and come back under it
    const w = k === 'slide' ? env(t, A.a, A.t0 - 0.02, A.t0 + 0.9, A.b) : k === 'fall' ? env(t, A.a, A.t0 + 0.45, A.t0 + 1.7, A.b) : env(t, A.t0 - 0.2, A.t0, A.t0 + 1.1, A.b);
    const stand = t < A.t0 ? capA() : under();
    let o;
    if (k === 'slide') {
      const lead = f === (A.f ?? 1);
      o = lead ? [px + F[0] * 0.92 * b.leg, py + F[1] * 0.92 * b.leg, 0.1 * b.k] : [px + F[0] * 0.2 * b.leg + Lf[0] * side * 0.18, py + F[1] * 0.2 * b.leg + Lf[1] * side * 0.18, 0.08 * b.k];
    } else if (k === 'fall') o = [px - F[0] * 0.85 * b.leg + Lf[0] * side * 0.13, py - F[1] * 0.85 * b.leg + Lf[1] * side * 0.13, 0.09 * b.k];
    else {
      const rollU = rot(UP, F, -A.side * 1.35 * w), lat = rot(Lf, F, -A.side * 1.35 * w);
      const hipZ = 0.2 * b.k, hip = [px + lat[0] * side * b.hipW, py + lat[1] * side * b.hipW, hipZ];
      o = add(add(hip, rollU, -0.93 * b.leg), lat, side * 0.1);
      o[2] = Math.max(o[2], 0.07);
    }
    r = { ...stand, o: mix(stand.o, o, w) };
    r.planted = w < 0.01;
    A.endFeet = A.endFeet || [[0, 0], [0, 0]];
    A.endFeet[f] = [r.o[0], r.o[1]];
    A.endYaw = Math.atan2(F[1], F[0]);
    return r;
  }
  /** Wrist target for an arm hanging from shoulder sh: flexion th forward, abduction ab out, elbow bent el. */
  fk(sh, cf, side, th, ab, el, b) {
    let d = add(mul(cf.u, -Math.cos(th)), cf.f, Math.sin(th));
    d = norm(add(mul(d, Math.cos(ab)), cf.l, side * Math.sin(ab)));
    let ax = cross(d, cf.f);
    ax = len(ax) < 1e-3 ? cf.l : norm(ax);
    const e = rot(d, ax, el);
    return add(add(sh, d, b.upper), e, b.fore);
  }
  armOverlay(s, t, A, Up, cf, sh, hands, C, wBody, P) {
    const b = s.b, k = A?.k;
    const toward = (f, T, w) => { if (w > 0) hands[f] = mix(hands[f], T, w); };
    const angles = (f, th, ab, el, w) => toward(f, this.fk(sh[f], cf, f ? -1 : 1, th, ab, el, b), w);
    if (k === 'kick' || k === 'touch') {
      const w = env(t, A.a, A.t0 - 0.1, A.t0 + 0.1, A.b) * (0.5 + 0.5 * A.pow);
      angles(1 - A.f, 0.5, 0.75, 0.6, w); angles(A.f, -0.4, 0.35, 0.5, w);
    }
    if (k === 'head') { const w = env(t, A.a, A.t0 - 0.15, A.t0 + 0.1, A.b); angles(0, 1.0, 0.6, 0.9, w); angles(1, 1.0, 0.6, 0.9, w); }
    if (k === 'slide') { angles(A.f ? 0 : 1, -0.9, 0.5, 0.2, wBody); angles(A.f ?? 1, 1.2, 0.8, 0.4, wBody); }
    if (k === 'fall') { angles(0, 1.6, 0.35, 0.3, wBody); angles(1, 1.6, 0.35, 0.3, wBody); }
    if (k === 'dive') {
      const reachW = env(t, A.t0 - 0.25, A.t0 - 0.02, A.t0 + 0.1, A.t0 + 0.6);
      for (let f = 0; f < 2; f++) {
        angles(f, 2.9, 0.15, 0.1, wBody);
        const side = f ? -1 : 1;
        toward(f, [A.q[0] + cf.f[0] * 0.08 * side, A.q[1] + cf.f[1] * 0.08 * side, A.q[2] + 0.1], reachW * 0.85);
      }
    }
    if (!Up || wBody > 0.5) return;
    const u = Up.k, ball = this.drawn(t, this.tmpB || (this.tmpB = {}));
    if (u === 'catch') {
      // to the ball; then a kept ball comes up to his chest over 0.3 s, and a parry's hands stay where they met it
      const met = [Up.q[0], Up.q[1], Up.q[2] + 0.11];
      const w = Up.keep ? env(t, Up.a, Up.t0 - 0.12, Up.b - 0.15, Up.b) : env(t, Up.a, Up.t0 - 0.12, Up.t0 + 0.12, Up.b);
      const T = t <= Up.t0 ? [ball.x, ball.y, ball.z + 0.11] : Up.keep ? mix(met, this.holdAt(s, C, cf), ease((t - Up.t0) / 0.3)) : met;
      for (let f = 0; f < 2; f++) toward(f, add(T, cf.l, (f ? -1 : 1) * 0.1), w);
    } else if (u === 'throw') {
      // pick it up, both hands behind the head, over the top, follow through
      const up = add(C, cf.u, 0.3 * b.H), behind = add(up, cf.f, -0.12), front = add(add(C, cf.u, 0.12 * b.H), cf.f, 0.45);
      const low = add(add(P, cf.f, 0.35), cf.u, 0.1);
      const T = t < Up.a + 0.3 ? mix(low, behind, ease((t - Up.a) / 0.3)) : t < Up.t0 - 0.3 ? behind : t < Up.t0 ? mix(behind, add(up, cf.f, 0.25), ease((t - Up.t0 + 0.3) / 0.3)) : mix(add(up, cf.f, 0.25), front, ease((t - Up.t0) / 0.25));
      const w = env(t, Up.a, Up.a + 0.15, Up.b - 0.15, Up.b);
      for (let f = 0; f < 2; f++) toward(f, add(T, cf.l, (f ? -1 : 1) * 0.11), w);
    } else if (u === 'celebrate') {
      // his own celebration: both arms up, one arm to the sky, the airplane, a fist pump, or hands to his ears
      const w = env(t, Up.a, Up.a + 0.35, Up.b - 0.6, Up.b), pump = 0.25 * Math.sin((t - Up.a) * 9), cel = s.sty.cel;
      const f = this.men[s.i]?.foot === 'left' ? 0 : 1; // the strong side's arm (0 left, 1 right)
      if (cel === 0) { angles(0, 2.6 + pump, 0.35, 0.5, w); angles(1, 2.6 - pump, 0.35, 0.5, w); }
      else if (cel === 1) { angles(f, 2.95, 0.12, 0.05, w); angles(1 - f, 0.25, 0.25, 0.6, w); }
      else if (cel === 2) { angles(0, 0.15, 1.45, 0.05, w); angles(1, 0.15, 1.45, 0.05, w); }
      else if (cel === 3) { angles(f, 1.0 + 1.8 * Math.max(0, pump), 0.3, 1.7, w); angles(1 - f, 0.3, 0.3, 0.8, w); }
      else { angles(0, 2.0, 1.0, 2.3, w); angles(1, 2.0, 1.0, 2.3, w); }
    } else if (u === 'hug') {
      // arms out and round the shoulders of the men either side
      const w = env(t, Up.a, Up.a + 0.4, Up.b - 0.4, Up.b);
      angles(0, 1.5, 0.8, 1.15, w); angles(1, 1.5, 0.8, 1.15, w);
    }
  }
  holdAt(s, C, cf) { return add(add(C, cf.f, 0.24), cf.u, -0.06); }

  /** The ball as drawn: the fit, held in a keeper's or thrower's hands, or resting in the net after a goal. */
  stepBall(t) {
    const o = this.flight(t, this.ballAt);
    o.held = false;
    for (const s of this.st) {
      const U = this.arms[s.i], Up = s.ui < U.length && U[s.ui].a <= t ? U[s.ui] : null;
      if (!Up || !s.hands) continue;
      const mid = mul(add(s.hands[0], s.hands[1]), 0.5), hold = (Up.k === 'catch' && Up.keep && t > Up.t0) || (Up.k === 'throw' && t <= Up.t0);
      let w = 0, at = mid;
      if (Up.k === 'throw') { at = add(mid, s.cf.f, 0.02); w = t <= Up.t0 ? ease((t - Up.a - 0.1) / 0.2) : 0; }
      else if (hold) {
        // into his hands, not a jump: from where his hands met it, not from the tape's ball, which drops to his feet
        // the frame after a save (5 Dec: blended with that drop, a ball caught 2.7 m up fell 1.3 m in 1/60 s)
        at = add(mid, s.cf.f, 0.06); w = env(t, Up.t0, Up.t0 + 0.1, Up.b - 0.3, Up.b);
        if (t < Up.t0 + 0.1) { const c = this.flight(Up.t0, this.tmpC || (this.tmpC = {})); o.x = c.x; o.y = c.y; o.z = c.z; o.vx = o.vy = o.vz = 0; }
      }
      if (w > 0) { o.x = lerp(o.x, at[0], w); o.y = lerp(o.y, at[1], w); o.z = lerp(o.z, at[2] - 0.11, w); o.vx *= 1 - w; o.vy *= 1 - w; o.vz *= 1 - w; o.held = true; s.release = { t: Up.k === 'throw' ? Up.t0 : Up.b, at: [o.x, o.y, o.z] }; }
      else if (s.release && t > s.release.t && t < s.release.t + 0.3) {
        // a throw leaves from the hands, not from the grass where the tape has it
        const r = s.release, q = this.tape.ball(r.t, {}), e = (1 - (t - r.t) / 0.3) ** 2;
        o.x += (r.at[0] - q.x) * e; o.y += (r.at[1] - q.y) * e; o.z = Math.max(0, o.z + (r.at[2] - q.z) * e);
      }
    }
    let net = false;
    for (const g of this.nets) {
      if (t < g - 0.12 || t > g + 3) continue;
      net = true;
      this.inNet_(g, t, o);
    }
    // out of the net and onto the center spot is a cut, not a flight
    if (this.inNet && !net) o.jump = true;
    this.inNet = net;
    return o;
  }
}
