// A match being watched: the clock, the orders you give, the AI coach's changes, and what has happened
// so far. The engine plays all 90 minutes up front. A change at some minute plays the match again with
// the same seed and the new order: everything before that minute is identical, so only the future moves.
import { matchInput, react } from './ai.js';
import { ASKS, askOf, answerText, report } from './asks.js';
import { measure } from './measure.js';
import { FORMATIONS, PLANS, instrEngine, labels, planOf, toSetup } from './team.js';

const HZ = 30;
const CHECKS = [45, 60, 75];
export const SUB_BENCH = 100;

export class Match {
  /** extra(meta, setup): orders the match owes before anyone's (a career's injuries), worked out against the match as
   * last played, with the feed notes that go with them: { orders, notes }. */
  constructor(D, you, ai, { venue, seed, play, second, opponent, extra }) {
    Object.assign(this, { D, you: structuredClone(you), ai: structuredClone(ai), venue, seed, play, opponent, extra });
    this.mine = venue === 'away' ? 1 : 0;
    this.base = [toSetup(D, this.you), toSetup(D, this.ai, { ai: true, name: ai.name })];
    this.orders = []; // engine orders, yours and the AI's
    this.notes = []; // [tick, side, text] for the feed
    this.aiState = { second };
    this.checked = new Set();
    this.pending = 0;
    this.tick = 0;
    this.tactics = { formation: you.formation, plan: [...you.plan], instr: {} };
    this.cards = (you.cards || []).map((c) => ({ ...c }));
    this.roles = [this.base[0], this.base[1]].map((s) => s.players.map((p) => p.role));
    if (this.mine) this.roles.reverse();
    labels(D, you.formation).forEach((l, k) => { this.tactics.instr[k] = you.instr[l] || ''; });
    this.lineup = [this.base[0], this.base[1]].map((s) => s.players.map((p) => p));
  }
  async start() { await this.simulate(); }
  async simulate() {
    // the extra orders depend on the match (a man already off is spared), so play until they stop changing
    let x = { orders: [], notes: [] }, r;
    for (let pass = 0; pass < 3; pass++) {
      r = await this.play(matchInput(this.base[0], this.base[1], this.venue, [...this.orders, ...x.orders].sort((a, b) => a.tick - b.tick), this.seed), true);
      if (!this.extra) break;
      const next = this.extra(r.meta, this.base[0]), same = JSON.stringify(next.orders) === JSON.stringify(x.orders);
      x = next;
      if (same) break;
    }
    this.extraOut = x;
    this.meta = r.meta;
    this.frames = r.frames;
    const K = (n) => this.meta.kinds.indexOf(n);
    this.k = { goal: K('goal'), own: K('own goal'), shot: K('shot'), save: K('save'), block: K('block'), sub: K('substitution'), yellow: K('yellow card'), red: K('red card'), ht: K('half-time'), ft: K('full time'), corner: K('out: corner'), off: K('offside') };
    this.windows = this.highlightWindows();
  }
  /** Give orders for a tick and play the rest again. The clock waits at that tick if it gets there first. */
  async order(team, kinds, tick, note) {
    for (const kind of kinds) this.orders.push({ tick, team, kind });
    this.orders.sort((a, b) => a.tick - b.tick);
    if (note) this.notes.push([tick, team, note]);
    this.hold = Math.min(this.hold ?? Infinity, tick);
    this.pending++;
    this.version = (this.version || 0) + 1;
    // several changes in a row play once, with all of them
    this.queue = (this.queue || Promise.resolve()).then(async () => {
      if (this.played === this.version) return;
      const v = this.version;
      await this.simulate();
      this.played = v;
    });
    try {
      await this.queue;
    } finally {
      if (--this.pending === 0) this.hold = null;
    }
  }
  /** The furthest tick that may be shown now. */
  get limit() { return Math.min(this.meta.ticks - 1, this.hold ?? Infinity); }
  get over() { return this.tick >= this.meta.ticks - 1 && !this.pending; }
  clockTick(min) { return min <= 45 ? min * 60 * HZ : this.meta.half_tick + (min - 45) * 60 * HZ; }
  minute(t = this.tick) {
    const h = this.meta.half_tick;
    const s = h && t >= h ? 2700 + (t - h) / HZ : t / HZ;
    if ((!h || t < h) && s >= 2700) return `45+${Math.floor((s - 2700) / 60) + 1}`;
    if (s >= 5400) return `90+${Math.floor((s - 5400) / 60) + 1}`;
    return String(Math.floor(s / 60) + 1);
  }
  clock(t = this.tick) {
    const h = this.meta.half_tick;
    let s = Math.floor(h && t >= h ? 2700 + (t - h) / HZ : t / HZ), pre = '';
    if ((!h || t < h) && s >= 2700) { pre = '45+'; s -= 2700; } else if (s >= 5400) { pre = '90+'; s -= 5400; }
    return `${pre}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  /** Tick of the AI coach's next look at the match, once. Plays its changes if it makes any. */
  async aiCheck() {
    for (const min of CHECKS) {
      const at = min === 45 ? this.meta.half_tick + 2 : this.clockTick(min);
      // a minute early, so the second run is ready when the clock gets there
      if (this.checked.has(min) || this.tick < at - 45 * HZ) continue;
      this.checked.add(min);
      const them = 1 - this.mine, sc = this.scoreAt(at), st = this.statsAt(at);
      const scorers = {};
      for (const e of this.meta.events) if (e[0] < at && e[1] === this.k.goal && Math.floor(e[2] / 11) === this.mine) scorers[e[2] % 11] = (scorers[e[2] % 11] || 0) + 1;
      const moves = react(this.D, this.ai, this.aiState, { minute: min, gd: sc[them] - sc[this.mine], shots: [st[them][1], st[this.mine][1]], scorers });
      if (moves.length) {
        const text = moves.map((m) => (m.mark !== undefined ? `puts a man on ${this.nameAt(this.mine * 11 + m.mark, at)}` : m.text)).join(', and ');
        await this.order(them, moves.flatMap((m) => m.kinds), Math.max(at, Math.ceil(this.tick) + 2), `AI coach ${text}`);
      }
    }
  }

  // ---- your changes ----
  when() { return Math.max(1, Math.ceil(this.tick) + HZ); }
  /** The next time the ball is dead after `tick`, or in 90 seconds: when a point you give can be taken in. */
  nextStop(tick) {
    const out = new Set(['out: throw-in', 'out: goal kick', 'out: corner', 'goal', 'own goal', 'foul', 'offside', 'half-time'].map((n) => this.meta.kinds.indexOf(n)));
    const e = this.meta.events.find((x) => x[0] >= tick && out.has(x[1]));
    return Math.min(e ? e[0] + 15 : Infinity, tick + 90 * HZ);
  }
  nameOfTheirs(k) { return this.nameAt((1 - this.mine) * 11 + k); }
  /** Ask a thing of the team. It reaches them at the next stoppage (half-time at once). */
  setAsk(k, v) {
    const a = ASKS.find((x) => x.k === k);
    this.tactics.plan[k] = v;
    const now = this.when();
    const at = this.tick <= this.meta.half_tick + HZ && this.tick >= this.meta.half_tick - HZ ? this.meta.half_tick + 2 : this.nextStop(now);
    return this.order(this.mine, [{ SetAsk: [k, v] }], at, `You: ${a.ask.toLowerCase()}: ${answerText(a, v, (n) => this.nameOfTheirs(n)).toLowerCase()}`);
  }
  /** Change several at once (a plan, a card): the asks that differ, at the next stoppage. */
  setAsks(plan, text, at = this.nextStop(this.when())) {
    const kinds = ASKS.filter((a) => (this.tactics.plan[a.k] || 0) !== (plan[a.k] || 0)).map((a) => ({ SetAsk: [a.k, plan[a.k] || 0] }));
    this.tactics.plan = [...plan];
    return kinds.length ? this.order(this.mine, kinds, at, `You: ${text}`) : null;
  }
  /** A short call from the line: it reaches the near men at once and holds three minutes. */
  call(c, text) { return this.order(this.mine, [{ Call: c }], this.when(), `You shout: ${text}`); }
  /** Your cards written before the match: at their minute, in their score, they come into play once. */
  async cardCheck() {
    for (const c of this.cards) {
      const at = this.clockTick(c.min);
      if (c.done || this.tick < at - 45 * HZ) continue;
      c.done = true;
      const sc = this.scoreAt(at), d = Math.sign(sc[this.mine] - sc[1 - this.mine]);
      if (d !== { losing: -1, level: 0, leading: 1 }[c.when]) continue;
      const tick = Math.max(at, Math.ceil(this.tick) + 2);
      if (c.do.startsWith('shape:')) { this.tactics.formation = c.do.slice(6); await this.order(this.mine, [{ SetFormation: FORMATIONS.indexOf(c.do.slice(6)) }], tick, `Your plan B: ${c.do.slice(6)}`); } else await this.setAsks(planOf(c.do), `plan B: ${c.do.toLowerCase()}`, tick);
    }
  }
  /** Your plans over the match: [{at, plan}] from kick-off, a new one at each tick your asks changed (plan B's cards
   * and half-time talks included); a change that put the plan back as it was is no change. */
  planSpans() {
    const all = [{ at: 0, plan: [...this.you.plan] }];
    for (const o of this.orders) {
      if (o.team !== this.mine || !o.kind.SetAsk) continue;
      if (all.at(-1).at !== o.tick) all.push({ at: o.tick, plan: [...all.at(-1).plan] });
      all.at(-1).plan[o.kind.SetAsk[0]] = o.kind.SetAsk[1];
    }
    const out = [];
    for (const s of all) if (!out.length || s.plan.some((v, k) => (v || 0) !== (out.at(-1).plan[k] || 0))) out.push(s);
    return out;
  }
  /** Your asks against what was measured, from `from` up to a tick, each plan over its own minutes (the v1 report judged
   * the plan in place at the end over the whole match): [{from, to, plan, rows}]. A plan in place under 3 minutes there
   * is left out. The half-time and full-time report. */
  didTheyDoIt(tick = this.tick, from = 0) {
    const P = this.planSpans(), out = [];
    const part = (a, b, plan) => {
      const m = measure({ meta: this.meta, frames: this.frames }, this.mine, this.roles, a, b, plan[askOf('free').k]);
      return { from: a, to: b, plan, rows: report(plan, m, (n) => this.nameOfTheirs(n), Math.min(1, (b - a) / this.meta.ticks)) };
    };
    P.forEach((s, i) => {
      const a = Math.max(from, s.at), b = Math.min(tick, P[i + 1]?.at ?? Infinity);
      if (b - a >= 3 * 60 * HZ) out.push(part(a, b, s.plan));
    });
    return out.length ? out : [part(from, tick, P.filter((s) => s.at <= tick).at(-1).plan)];
  }
  setFormation(f) {
    this.tactics.formation = f;
    return this.order(this.mine, [{ SetFormation: FORMATIONS.indexOf(f) }], this.when(), `You change to ${f}`);
  }
  setInstr(k, v, text) {
    this.tactics.instr[k] = v;
    return this.order(this.mine, [{ SetInstr: [k, instrEngine(v)] }], this.when(), `You: ${text}`);
  }
  sub(k, b) {
    const off = this.nameAt(this.mine * 11 + k, Infinity), on = this.base[0].bench[b].name;
    return this.order(this.mine, [{ Sub: [k, b] }], this.when(), `You call ${on} to come on for ${off}`);
  }

  // ---- what has happened ----
  side(i) { return Math.floor(i / 11); }
  setupOf(team) { return this.base[team === this.mine ? 0 : 1]; }
  /** The man in line-up place i at a tick: name, shirt, keeper. */
  manAt(i, tick = this.tick) {
    const s = this.setupOf(this.side(i));
    let p = s.players[i % 11];
    for (const e of this.meta.events) {
      if (e[0] > tick) break;
      if (e[1] === this.k.sub && e[2] === i && e[6] >= SUB_BENCH && s.bench[e[6] - SUB_BENCH]) p = s.bench[e[6] - SUB_BENCH];
    }
    return p;
  }
  nameAt(i, tick = this.tick) { return this.manAt(i, tick).name; }
  subsMade(team, tick = this.tick) { return this.meta.events.filter((e) => e[0] <= tick && e[1] === this.k.sub && this.side(e[2]) === team); }
  scoreAt(tick = this.tick) {
    const s = [0, 0];
    for (const e of this.meta.events) {
      if (e[0] > tick) break;
      if (e[1] === this.k.goal) s[this.side(e[2])]++;
      else if (e[1] === this.k.own) s[1 - this.side(e[2])]++;
    }
    return s;
  }
  statsAt(tick = this.tick) {
    let lo = 0;
    const S = this.meta.snaps;
    if (tick >= this.meta.ticks - 1) return this.meta.stats;
    for (let k = 0; k < S.length && S[k][0] <= tick; k++) lo = k;
    return [S[lo][1], S[lo][2]];
  }
  energyAt(i, tick = this.tick) {
    let lo = 0;
    const S = this.meta.snaps;
    for (let k = 0; k < S.length && S[k][0] <= tick; k++) lo = k;
    return S[lo][3][i];
  }
  goneAt(i, tick = this.tick) { return this.meta.sent_off.some(([t, a]) => a === i && t <= tick); }
  /** Feed lines up to a tick, newest first: {tick, team, kind, text}. */
  feed(tick = this.tick) {
    const out = [], K = this.k, ev = this.meta.events;
    ev.forEach((e, n) => {
      if (e[0] > tick) return;
      const t = this.side(e[2]), nm = () => this.nameAt(e[2], e[0] - 1);
      if (e[1] === K.goal) out.push({ tick: e[0], team: t, kind: 'goal', text: `Goal: ${nm()}` });
      else if (e[1] === K.own) out.push({ tick: e[0], team: 1 - t, kind: 'goal', text: `Own goal: ${nm()}` });
      else if (e[1] === K.yellow) out.push({ tick: e[0], team: t, kind: 'yellow', text: `Booked: ${nm()}` });
      else if (e[1] === K.red) out.push({ tick: e[0], team: t, kind: 'red', text: `Sent off: ${nm()}` });
      else if (e[1] === K.sub) out.push({ tick: e[0], team: t, kind: 'sub', text: `On: ${this.nameAt(e[2], e[0])}. Off: ${nm()}` });
      else if (e[1] === K.shot) {
        const after = ev.slice(n + 1, n + 12).find((x) => [K.goal, K.save, K.block].includes(x[1]) && x[0] - e[0] < 120);
        if (after?.[1] === K.save) out.push({ tick: e[0], team: t, kind: 'shot', text: `${nm()} shoots, saved` });
        else if (after?.[1] === K.block) out.push({ tick: e[0], team: t, kind: 'shot', text: `${nm()} shoots, blocked` });
        else if (!after) out.push({ tick: e[0], team: t, kind: 'shot', text: `${nm()} shoots wide` });
      } else if (e[1] === K.off) out.push({ tick: e[0], team: t, kind: 'offside', text: `Offside: ${nm()}` });
      else if (e[1] === K.ht) out.push({ tick: e[0], team: -1, kind: 'whistle', text: 'Half-time' });
    });
    for (const [tk, t, k] of this.meta.shapes) if (tk <= tick) out.push({ tick: tk, team: t, kind: 'order', text: `AI coach changes to ${FORMATIONS[k]}` });
    for (const [tk, t, text] of [...this.notes, ...(this.extraOut?.notes ?? [])]) if (tk <= tick) out.push({ tick: tk, team: t, kind: 'order', text });
    return out.sort((a, b) => b.tick - a.tick);
  }
  highlightWindows() {
    const w = [];
    for (const e of this.meta.events) {
      const big = e[1] === this.k.goal || e[1] === this.k.own || e[1] === this.k.red;
      if (!big && e[1] !== this.k.shot) continue;
      w.push([e[0] - 7 * HZ, e[0] + (big ? 5 : 2) * HZ]);
    }
    w.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const x of w) if (out.length && x[0] <= out[out.length - 1][1] + HZ) out[out.length - 1][1] = Math.max(out[out.length - 1][1], x[1]); else out.push([...x]);
    return out;
  }
  /** Playing speed now: in highlights, fast between chances and slow through them. */
  speed(mode) {
    if (mode !== 'highlights') return Number(mode);
    const next = this.windows.find((x) => x[1] >= this.tick);
    if (!next) return 45;
    if (this.tick >= next[0]) return 1.5;
    return Math.min(45, 4 + ((next[0] - this.tick) / HZ) * 1.5); // ease in to the chance
  }
}
