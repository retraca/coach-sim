import { loadPack, NeedKey, plain } from './data.js';
import { play, clearQueue } from './engine.js';
import * as T from './team.js';
import * as A from './ai.js';
import { ASKS, MOMENTS, answerText, askOf, emptyPlan } from './asks.js';
import { Match } from './match.js';
import { layout, draw, pick } from './pitch.js';
import { MAX_MOVE, PHASES, drawBoard, moveText, phaseCount, phaseOf, words } from './whiteboard.js';
import * as SD from './stood.js';

const $ = (q, el = document) => el.querySelector(q);
const main = $('#main');
/** Element builder: h('div.cls', {attrs, on: fn}, ...children). Text is always text, never markup. */
function h(tag, props, ...kids) {
  const [t, ...cls] = tag.split('.');
  const el = document.createElement(t || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
const select = (opts, value, on, props = {}) => {
  const s = h('select', { onchange: (e) => on(e.target.value), ...props });
  for (const o of opts) {
    if (o.group) s.append(h('optgroup', { label: o.group }, o.items.map(([v, t]) => new Option(t, v))));
    else s.append(new Option(o[1], o[0]));
  }
  s.value = value;
  return s;
};
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: nothing is kept */ } } };
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.className = 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 3200);
}
const lv = (x) => (x * 100).toFixed(1);
const last = (n) => { const w = n.split(' '); return w.length > 1 ? (/^(j[uú]nior|jr\.?)$/i.test(w[1]) ? w[0] : w.slice(1).join(' ')) : n; };
const fitName = (f) => (f >= 0.85 ? 'good' : f >= 0.6 ? 'ok' : 'bad');

let D;
const S = { step: 'team', team: null, sel: null, opp: null, oppMode: 'ai', oppLevel: 'even', oppLeague: '', oppClub: 'Real Madrid', venue: 'neutral', match: null, filters: { q: '', league: '', club: '', pos: '', sort: 'level' } };
const keep = () => store.set('team-now', S.team);

// ---------- board ----------
const SPOT = {
  GK: [50, 8.5], RB: [87, 27], LB: [13, 27], RWB: [90, 42], LWB: [10, 42], RCB: [64, 20], LCB: [36, 20], CB: [50, 24],
  DM: [50, 38], RDM: [64, 40], LDM: [36, 40], RCM: [70, 53], LCM: [30, 53], AM: [50, 62],
  RW: [85, 74], LW: [15, 74], RM: [88, 57], LM: [12, 57], ST: [50, 87], RCF: [64, 85], LCF: [36, 85],
};
const SPOT_BY = {
  '4-4-2': { RCM: [62, 44], LCM: [38, 44] }, '4-4-1-1': { RCM: [62, 42], LCM: [38, 42], AM: [50, 66] },
  '4-1-4-1': { RCM: [66, 56], LCM: [34, 56] }, '3-4-3': { RCB: [74, 21], LCB: [26, 21], RW: [74, 73], LW: [26, 73] }, '3-5-2': { RCB: [74, 21], LCB: [26, 21], DM: [50, 46], RCM: [70, 61], LCM: [30, 61] },
};
const LINES = '<svg class="lines" viewBox="0 0 68 84" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".35"><rect x="1" y="1" width="66" height="82"/><path d="M1 42H67"/><circle cx="34" cy="42" r="8.5"/><rect x="14" y="68" width="40" height="15"/><rect x="25" y="78" width="18" height="5"/><rect x="14" y="1" width="40" height="15"/><rect x="25" y="1" width="18" height="5"/></g></svg>';
function board(team, { side = 'home', onslot, sel } = {}) {
  const b = h('div.board');
  b.innerHTML = LINES;
  for (const l of T.labels(D, team.formation)) {
    const [x, y] = (SPOT_BY[team.formation] || {})[l] || SPOT[l];
    const p = D.byId.get(team.slots[l]);
    const f = p ? T.fit(D, l, p) : 1;
    b.append(h(`button.magnet.${side}${l === 'GK' ? '.gk' : ''}${p ? '' : '.empty'}${sel === l ? '.sel' : ''}`, {
      style: { left: `${x}%`, bottom: `${y}%` }, disabled: !onslot, onclick: () => onslot(l),
      'aria-label': p ? `${l}: ${p.name}` : `${l}: empty`,
    }, h('span.disc', {}, p ? String(p.shirt || l) : l), h('span.tape', {}, p ? last(p.name) : 'Pick'),
    p && h(`span.sub${f < 0.85 ? `.${fitName(f)}` : ''}`, {}, `${l} ${lv(p.level)}`, f < 0.85 && h(`i.fit.${fitName(f)}`, { title: 'Not a usual position' }, f >= 0.6 ? ' off role' : ' out of position'))));
  }
  new ResizeObserver(() => fitTapes(b)).observe(b);
  return b;
}
/** A long surname shrinks a size or three before it is cut (a phone's magnets are 78 px wide); one that still does
 * not fit shows its last word ("Ruiz de Galarreta" -> "Galarreta", "Jan Paul van Hecke" -> "van Hecke"). The button's
 * label keeps the whole name. */
function fitTapes(b) {
  const shrink = (t) => { t.style.fontSize = ''; for (let f = 14; t.scrollWidth > t.clientWidth && f >= 12; f--) t.style.fontSize = `${f}px`; };
  for (const t of b.querySelectorAll('.tape')) {
    t.dataset.full ??= t.textContent;
    t.textContent = t.dataset.full; shrink(t);
    const w = t.dataset.full.split(' '), k = w.findIndex((x, i) => i === w.length - 1 || /^(van|von|den|der|ter|ten|vom)$/.test(x));
    if (t.scrollWidth > t.clientWidth && k > 0) { t.textContent = w.slice(k).join(' '); shrink(t); }
    if (t.scrollWidth > t.clientWidth) t.style.fontSize = '11px';
  }
  // a wing-back's name on a narrow board slides in from the touchline rather than being cut by it
  const B = b.getBoundingClientRect();
  for (const s of b.querySelectorAll('.tape, .magnet .sub')) {
    s.style.translate = '';
    const r = s.getBoundingClientRect(), dx = Math.max(B.left + 3 - r.left, 0) + Math.min(B.right - 3 - r.right, 0);
    if (dx) s.style.translate = `${dx}px`;
  }
}

// ---------- team ----------
const POS = { GK: 'Keeper', CB: 'Center back', RB: 'Right back', LB: 'Left back', DM: 'Holding mid', CM: 'Central mid', AM: 'Attacking mid', RM: 'Right mid', LM: 'Left mid', RW: 'Right wing', LW: 'Left wing', SS: 'Second striker', CF: 'Striker' };
const SHOW = [['Pace', 'top_speed'], ['Stamina', 'stamina'], ['Passing', 'passing'], ['First touch', 'first_touch'], ['Dribbling', 'dribbling'], ['Finishing', 'finishing'], ['Tackling', 'tackling'], ['Heading', 'heading']];
const SHOW_GK = [['Reach', 'gk_reach'], ['Handling', 'gk_handling'], ['Distribution', 'gk_distribution'], ['Composure', 'composure']];
const clubGroups = () => D.leagues.map((lg) => ({ group: D.lgname(lg), items: D.clubs.filter((c) => c.league === lg).map((c) => [c.name, c.name]).sort((a, b) => a[0].localeCompare(b[0])) }));
const takenIds = () => new Set([...Object.values(S.team.slots), ...S.team.bench].filter(Boolean));
const slotLabel = (s) => (s?.startsWith('b') && /^b\d$/.test(s) ? T.BENCH_JOBS[+s[1]][0] : s);
const inSlot = (s) => (/^b\d$/.test(s) ? S.team.bench[+s[1]] : S.team.slots[s]);
function putIn(s, id) {
  if (/^b\d$/.test(s)) S.team.bench[+s[1]] = id; else if (id) S.team.slots[s] = id; else { delete S.team.slots[s]; delete S.team.instr[s]; }
}
function viewTeam() {
  const t = S.team;
  const saved = store.get('teams', []);
  const bench = h('div.bench', {}, h('h3', {}, 'Bench'), h('div.benchrow', {}, T.BENCH_JOBS.map(([, name], k) => {
    const p = D.byId.get(t.bench[k]), s = `b${k}`;
    return h(`button.man${p ? '' : '.empty'}${S.sel === s ? '.sel' : ''}`, { onclick: () => selectSlot(s) }, h('b', {}, p ? last(p.name) : name), h('small', {}, p ? `${name} ${lv(p.level)}` : 'Pick'));
  })));
  const left = h('section.side', { 'aria-label': 'Your team' },
    h('div.bar', {},
      h('input.name', { value: t.name, maxLength: 30, 'aria-label': 'Team name', oninput: (e) => { t.name = e.target.value; keep(); } }),
      select(T.FORMATIONS.map((f) => [f, f]), t.formation, (f) => { T.reshape(D, t, f); S.sel = null; keep(); render(); }, { 'aria-label': 'Formation' }),
      h('span.level', { title: 'Mean level of your eleven' }, 'Level ', h('b', {}, lv(T.xiLevel(D, t))))),
    h('div.boardrow', {}, board(t, { onslot: selectSlot, sel: S.sel }), bench),
    h('div.bar.wrap', {},
      select([['', 'Start from a club'], ...clubGroups()], '', (c) => { S.team = T.fromClub(D, c); S.sel = null; keep(); render(); }, { 'aria-label': 'Start from a club' }),
      h('button', { onclick: () => { T.fillSlots(D, t, D.players); T.fillBench(D, t, D.players); S.sel = null; keep(); render(); } }, 'Fill the gaps'),
      h('button', { onclick: () => { S.team = T.emptyTeam(t.name, t.formation); S.sel = T.labels(D, t.formation)[0]; keep(); render(); } }, 'Clear'),
      h('button', { onclick: () => { const list = saved.filter((x) => x.name !== t.name); list.push(structuredClone(t)); store.set('teams', list); toast(`Saved ${t.name}`); render(); } }, 'Save team'),
      saved.length > 0 && select([['', 'Load a team'], ...saved.map((x, k) => [String(k), x.name])], '', (k) => { S.team = structuredClone(saved[+k]); S.team.board ??= {}; S.sel = null; keep(); render(); }, { 'aria-label': 'Load a team' }),
      h('button.go', { onclick: () => { if (!T.isFull(D, t)) return toast('Pick all eleven first, or press Fill the gaps'); T.fillBench(D, t, D.players); keep(); go('opponent'); } }, 'Choose opponent')));
  main.replaceChildren(h('div.two', {}, left, listSection()));
  drawRows();
}
function selectSlot(s) {
  S.sel = S.sel === s ? null : s;
  render();
  if (S.sel && matchMedia('(max-width: 860px)').matches) $('#players')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function card(p) {
  const rows = (p.role === 'GK' ? SHOW_GK : SHOW).map(([n, k]) => [n, p.a[D.attrs.indexOf(k)]]);
  return h('div.card', {},
    h('div.cardhead', {}, h('b', {}, p.name), h('span', {}, `${p.club}${p.age ? `, ${p.age}` : ''}${p.nat ? `, ${p.nat}` : ''}${p.foot ? `, ${p.foot} foot` : ''}, ${p.height} cm`)),
    h('div.attrs', {}, rows.map(([n, v]) => h('div.attr', {}, h('span', {}, n), h('span.track', {}, h('span.fill', { style: { width: `${Math.round(v * 100)}%` } })), h('span.num', {}, String(Math.round(v * 100)))))),
    p.league !== 'Premier League' && h('small.note', {}, 'Abilities estimated from level, position, age and height. Only Premier League players have match data.'));
}
function listSection() {
  const F = S.filters, p = S.sel && D.byId.get(inSlot(S.sel));
  const clubs = D.clubs.filter((c) => !F.league || c.league === F.league).map((c) => [c.name, c.name]).sort((a, b) => a[0].localeCompare(b[0]));
  return h('section.side.players', { id: 'players', 'aria-label': 'Players' },
    S.sel && h('div.picked', {}, h('h3', {}, p ? `${/^b\d$/.test(S.sel) ? 'Bench' : S.sel}: ${p.name}` : `Pick a player for ${/^b\d$/.test(S.sel) ? `the bench (${T.BENCH_JOBS[+S.sel[1]][1].toLowerCase()})` : S.sel}`),
      p && card(p), p && h('button', { onclick: () => { putIn(S.sel, null); keep(); render(); } }, 'Remove')),
    h('div.bar.wrap', {},
      h('input', { type: 'search', placeholder: 'Player or club', value: F.q, 'aria-label': 'Search players', oninput: (e) => { F.q = e.target.value; drawRows(); } }),
      select([['', 'All leagues'], ...D.leagues.map((x) => [x, D.lgname(x)])], F.league, (v) => { F.league = v; F.club = ''; render(); }, { 'aria-label': 'League' }),
      select([['', 'All clubs'], ...clubs], F.club, (v) => { F.club = v; drawRows(); }, { 'aria-label': 'Club' }),
      select([['', 'All positions'], ...Object.entries(POS)], F.pos, (v) => { F.pos = v; drawRows(); }, { 'aria-label': 'Position' }),
      select([['level', 'Best first'], ['young', 'Youngest first'], ...SHOW.map(([n, k]) => [k, `Most ${n.toLowerCase()}`])], F.sort, (v) => { F.sort = v; drawRows(); }, { 'aria-label': 'Sort' })),
    h('div.rows', { id: 'rows' }));
}
function drawRows() {
  const F = S.filters, q = plain(F.q.trim()), taken = takenIds(), lab = S.sel && slotLabel(S.sel);
  const both = /^b\d$/.test(S.sel || '') && lab[0] === 'R';
  const fitOf = (p) => (both ? Math.max(T.fit(D, lab, p), T.fit(D, `L${lab.slice(1)}`, p)) : T.fit(D, lab, p));
  let list = D.players.filter((p) => (!F.league || p.league === F.league) && (!F.club || p.club === F.club) && (!F.pos || p.pos[F.pos]) && (!q || p.key.includes(q)));
  const ai = D.attrs.indexOf(F.sort);
  const val = (p) => (F.sort === 'level' ? p.level : F.sort === 'young' ? 0.6 - (p.age ?? 40) / 100 : p.a[ai]);
  list = list.map((p) => { const f = lab ? fitOf(p) : 1; return [p, f, val(p) * T.suit(f)]; }).sort((a, b) => b[2] - a[2]);
  // a phone shows the list in the page, so it shows fewer at once, and more on a tap
  const sig = JSON.stringify([F, S.sel]);
  if (S.moreFor !== sig) { S.moreFor = sig; S.more = null; }
  const n = list.length, cap = phone() ? (S.more ?? 40) : 150;
  $('#rows').replaceChildren(h('p.count', {}, n ? `${n.toLocaleString('en-US')} player${n === 1 ? '' : 's'}${n > cap ? `, first ${cap} shown` : ''}` : 'No player matches. Clear a filter.'), ...list.slice(0, cap).map(([p, f]) => {
    const inTeam = taken.has(p.id);
    return h(`button.row${inTeam ? '.taken' : ''}`, { onclick: () => choose(p) },
      h('span.who', {}, h('b', {}, p.name), h('small', {}, `${p.club}${p.age ? `, ${p.age}` : ''}`)),
      h('span.pos', {}, Object.entries(p.pos).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k).join(' ')),
      lab && h(`span.fit.${fitName(f)}`, {}, f >= 0.85 ? 'Natural' : f >= 0.6 ? 'Can do' : 'Wrong role'),
      h('span.lv', {}, ai >= 0 ? String(Math.round(p.a[ai] * 100)) : lv(p.level)));
  }), ...(n > cap && phone() ? [h('button.more', { onclick: () => { S.more = cap + 40; drawRows(); } }, 'Show 40 more')] : []));
}
function choose(p) {
  const t = S.team;
  if (takenIds().has(p.id)) { // already in: take him from where he is
    const from = Object.keys(t.slots).find((k) => t.slots[k] === p.id) ?? `b${t.bench.indexOf(p.id)}`;
    if (!S.sel || S.sel === from) { S.sel = from; return render(); }
    const other = inSlot(S.sel);
    putIn(from, other || null);
    putIn(S.sel, p.id);
  } else {
    S.sel ??= T.labels(D, t.formation).find((l) => !t.slots[l]) ?? [0, 1, 2, 3, 4, 5, 6].map((k) => `b${k}`).find((s) => !inSlot(s)) ?? null;
    if (!S.sel) return toast('Your team is full. Tap a player on the board to replace.');
    putIn(S.sel, p.id);
  }
  const next = T.labels(D, t.formation).find((l) => !t.slots[l]) ?? [0, 1, 2, 3, 4, 5, 6].map((k) => `b${k}`).find((s) => !inSlot(s));
  S.sel = next ?? null;
  keep();
  const y = scrollY;
  render();
  if (matchMedia('(max-width: 860px)').matches) scrollTo(0, next ? y : 0);
}

// ---------- opponent ----------
function draftAi() {
  const off = A.LEVELS[S.oppLevel][1];
  const pool = S.oppLeague ? D.players.filter((p) => p.league === S.oppLeague) : D.players;
  S.opp = A.draft(D, { target: off === null ? null : T.xiLevel(D, S.team) + off, taken: takenIds(), pool, seed: (Math.random() * 2 ** 31) | 0 });
  S.opp.name = 'AI team';
}
function ensureOpponent() {
  const need = S.oppMode === 'ai' ? S.opp?.kind !== 'ai' : S.opp?.club !== S.oppClub;
  // a man you have since signed leaves the AI's team
  if (!need && S.oppMode === 'ai') { const mine = takenIds(); const moved = S.oppLevel !== 'best' && Math.abs(S.opp.forLevel - T.xiLevel(D, S.team)) > 0.004; if (moved || Object.values(S.opp.slots).concat(S.opp.bench).some((id) => mine.has(id))) S.opp = null; else return; }
  if (S.oppMode === 'ai') { draftAi(); S.opp.kind = 'ai'; S.opp.forLevel = T.xiLevel(D, S.team); } else if (need) {
    S.opp = T.fromClub(D, S.oppClub);
    S.opp.club = S.oppClub;
    A.setPlan(D, S.opp, 'Own game');
  } else return;
  // a mark was set against the old opponent's line-up
  for (const [l, v] of Object.entries(S.team.instr)) if (v.startsWith('mark:')) delete S.team.instr[l];
}
function viewOpponent() {
  ensureOpponent();
  const o = S.opp;
  const again = (fn) => (v) => { fn(v); S.opp = null; render(); };
  main.replaceChildren(h('div.two.even', {},
    h('section.side', {},
      h('h2', {}, 'Who do you play?'),
      h('div.seg', { role: 'group', 'aria-label': 'Opponent' }, [['ai', 'A team the AI builds'], ['club', 'A real club']].map(([v, t]) => h(`button${S.oppMode === v ? '.on' : ''}`, { 'aria-pressed': String(S.oppMode === v), onclick: () => again((x) => { S.oppMode = x; })(v) }, t))),
      S.oppMode === 'ai' ? [
        h('p.hint', {}, 'The AI coach signs its own eleven from the players you left, then tries several game plans against you on the match engine and picks the best.'),
        h('label.field', {}, 'Strength', select(Object.entries(A.LEVELS).map(([k, v]) => [k, v[0]]), S.oppLevel, again((v) => { S.oppLevel = v; }))),
        h('label.field', {}, 'Players from', select([['', 'All leagues'], ...D.leagues.map((x) => [x, D.lgname(x)])], S.oppLeague, again((v) => { S.oppLeague = v; }))),
        h('button', { onclick: () => { S.opp = null; render(); } }, 'Draft another team'),
      ] : [
        h('label.field', {}, 'Club', select(clubGroups(), S.oppClub, again((v) => { S.oppClub = v; }))),
        h('p.hint', {}, 'Their usual shape and eleven, with an AI coach in charge.'),
      ],
      h('label.field', {}, 'Where', select([['home', 'At home'], ['neutral', 'Neutral ground'], ['away', 'Away']], S.venue, (v) => { S.venue = v; })),
      h('p.versus', {}, h('b', {}, S.team.name), ` ${lv(T.xiLevel(D, S.team))} against `, h('b', {}, o.name), ` ${lv(T.xiLevel(D, o))}`),
      h('div.bar.wrap', {}, h('button', { onclick: () => go('team') }, 'Back to team'), h('button.go', { onclick: () => go('tactics') }, 'Set instructions'))),
    h('section.side', {}, h('div.bar', {}, h('h2', {}, o.name), h('span.level', {}, o.formation)), h('div.boardrow', {}, board(o, { side: 'away' }),
        h('div.bench', {}, h('h3', {}, 'Bench'), h('div.benchrow', {}, o.bench.map((id) => D.byId.get(id)).filter(Boolean).map((p) => h('div.man', {}, h('b', {}, last(p.name)), h('small', {}, `${Object.keys(p.pos)[0]} ${lv(p.level)}`)))))))));
}

// ---------- instructions ----------
const markOptions = (opp) => T.labels(D, opp.formation).map((l, k) => [`mark:${k}`, `Mark ${D.byId.get(opp.slots[l])?.name ?? l}`]).slice(1);
/** The answers to one ask, as options: 0 is always "leave it to them". */
function answers(a, oppNames) {
  return [['0', 'Leave it to them'], ...(a.who ? oppNames.slice(1).map(([v, n]) => [String(v), a.say(n)]) : a.a.map(([v, say]) => [String(v), say]))];
}
/** One row an ask; `star` marks the three points of the talk. */
function askRow(a, value, oppNames, { onchange, starred, onstar }) {
  return h('div.ask', {}, h('span.askname', {}, a.ask),
    onstar && h(`button.star${starred ? '.on' : ''}`, { 'aria-pressed': String(Boolean(starred)), title: 'One of the three points of your talk', 'aria-label': `${a.ask}: one of the three points of your talk`, disabled: !value, onclick: onstar }, starred ? '\u2605' : '\u2606'),
    select(answers(a, oppNames), String(value || 0), (v) => onchange(Number(v)), { 'aria-label': a.ask }),
    // a phone cuts a long answer off in the closed list: the whole sentence under it
    value ? h('span.said', {}, answers(a, oppNames).find(([v]) => v === String(value))?.[1] ?? '') : null);
}
function oppNames(opp) { return T.labels(D, opp.formation).map((l, k) => [k, D.byId.get(opp.slots[l])?.name ?? l]); }
// ---------- the whiteboard ----------
const TOUCH = () => matchMedia('(pointer: coarse)').matches;
// where the engine puts both sides in every phase; asked again only when something that moves them changes
let spotsKey = '', spots = null;
async function phaseSpots() {
  const t = S.team, look = PHASES.map((p) => ({ ball: [p.ball[0], S.ballY?.[p.id] ?? p.ball[1]], poss: p.poss, corner: Boolean(p.corner) }));
  const input = { ...A.matchInput(T.toSetup(D, { ...t, board: {} }), T.toSetup(D, S.opp, { ai: true }), 'neutral', [], 1), look };
  const key = JSON.stringify([t.slots, t.formation, t.plan, t.instr, S.opp.name, S.opp.slots, S.opp.formation, S.opp.plan, look]);
  if (key === spotsKey) return spots;
  const r = await play(input, true);
  spotsKey = key;
  return (spots = r.meta.spots.map((s, k) => (PHASES[k].corner ? s : [...apart(s.slice(0, 11), t.formation), ...apart(s.slice(11), S.opp.formation)])));
}
/** The engine sends two men to the same place and lets them share it out as the ball moves (in matches they stand 10 to
 *  14 m apart); on the board they stand side by side, the way the shape has them. */
function apart(ps, formation) {
  const at = T.labels(D, formation).map((l) => (SPOT_BY[formation] || {})[l] || SPOT[l]);
  const out = ps.map((p) => [...p]), GAP = 7;
  for (let n = 0; n < 30; n++) for (let a = 1; a < 11; a++) for (let b = a + 1; b < 11; b++) {
    const dx = out[b][0] - out[a][0], dy = out[b][1] - out[a][1], d = Math.hypot(dx, dy);
    if (d >= GAP) continue;
    // the way they stand, and the way the shape draws them (their board is seen from behind our goal)
    const s = [(at[b][1] - at[a][1]) / 100, -(at[b][0] - at[a][0]) / 100], sl = Math.hypot(...s) || 1;
    const u = [dx / GAP + (s[0] / sl) * 0.6, dy / GAP + (s[1] / sl) * 0.6], ul = Math.hypot(...u) || 1, push = (GAP - d) * 0.25;
    out[a] = [out[a][0] - (u[0] / ul) * push, out[a][1] - (u[1] / ul) * push];
    out[b] = [out[b][0] + (u[0] / ul) * push, out[b][1] + (u[1] / ul) * push];
  }
  return out.map(([x, y]) => [Math.max(1, Math.min(103, x)), Math.max(1.5, Math.min(66.5, y))]);
}
/** Where our men stood in the last match, by phase, as a gap from their board places (site/stood.js). Asked of the engine
 *  once a match, after full time; null when there is nothing to show. */
async function lastStood() {
  const m = S.match;
  if (!m?.meta || !m.over) return null;
  if (m.stood !== undefined) return m.stood;
  // a shape change moves every place: only the play before our first one counts
  const reshape = (m.meta.shapes || []).filter(([, t]) => t === m.mine).map(([tk]) => tk);
  const list = SD.samples(m, m.mine, Math.min(Infinity, ...reshape));
  if (list.length < 200) return (m.stood = null);
  const { looks, idx } = SD.looks(list);
  const r = await play({ ...A.matchInput(T.toSetup(D, { ...m.you, board: {} }), m.base[1], 'neutral', [], 1), look: looks }, true);
  const off = SD.offsets(list, idx, r.meta.spots, T.labels(D, m.you.formation), m.you.board, (ps) => apart(ps, m.you.formation));
  return (m.stood = { team: m.you.name, opp: m.ai.name, formation: m.you.formation, board: m.you.board || {}, off });
}
/** The rings for this phase: board place + the match's drawing + the mean gap, for men seen 30 s or more. */
function ringsOf(st, ph, spots, t) {
  const off = st && ph.move !== undefined && st.team === t.name && st.formation === t.formation && st.off[ph.id];
  if (!off) return null;
  const lim = (v) => Math.max(-MAX_MOVE, Math.min(MAX_MOVE, v)), out = {};
  T.labels(D, t.formation).forEach((l, k) => {
    const a = off[l];
    if (!a || a[2] < 60) return;
    const mv = (st.board[l]?.[ph.id] || [0, 0]).map(lim);
    out[l] = [spots[k][0] + mv[0] + a[0], spots[k][1] + mv[1] + a[1]];
  });
  return Object.keys(out).length ? out : null;
}
// one board, kept between redraws of the page
const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
svg.setAttribute('class', 'wboard');
svg.setAttribute('role', 'group');
svg.setAttribute('aria-label', 'Whiteboard: our men in red, theirs in blue');
function whiteboard(onphase) {
  const tabs = h('div.phases', { role: 'tablist', 'aria-label': 'Phase of the game' }), cap = h('div.caption');
  const t = S.team;
  const men = (team) => { const sh = T.shirter(); return D.formations[team.formation].map(([label, role]) => { const p = D.byId.get(team.slots[label]); return { label, role, shirt: String(p ? sh(p.shirt) : label), name: p ? last(p.name) : label, full: p?.name ?? label }; }); };
  async function paint(focus) {
    const ph = PHASES.find((p) => p.id === S.phase);
    tabs.replaceChildren(...[...new Set(PHASES.map((p) => p.group))].map((g) => h('div.phgroup', {}, h('span', {}, g), h('div', {}, PHASES.filter((p) => p.group === g).map((p) => {
      const n = phaseCount(p, t.plan, t.board);
      return h(`button${p === ph ? '.on' : ''}`, { role: 'tab', 'aria-selected': String(p === ph), 'aria-label': `${p.group}: ${p.name}`, onclick: () => { S.phase = p.id; S.manSel = null; onphase(); } }, p.tab ?? p.name, n > 0 && h('b', {}, String(n)));
    })))));
    const on = tabs.querySelector('.on');
    if (on && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = on.offsetLeft - tabs.clientWidth / 2 + on.offsetWidth / 2;
    let sp;
    try { sp = await phaseSpots(); } catch (e) { if (e.message !== 'dropped') cap.replaceChildren(h('p.hint', {}, `The board could not be drawn: ${e.message}`)); return; }
    const st = await lastStood().catch(() => null);
    if (PHASES.find((p) => p.id === S.phase) !== ph) return;
    const names = oppNames(S.opp), ball = [ph.ball[0], S.ballY?.[ph.id] ?? ph.ball[1]], rings = ringsOf(st, ph, sp[PHASES.indexOf(ph)], t);
    drawBoard(svg, ph, {
      spots: sp[PHASES.indexOf(ph)], me: men(t), them: men(S.opp), board: t.board, plan: t.plan, instr: t.instr, ball, selected: S.manSel, stood: rings,
      onselect: (l) => { S.manSel = S.manSel === l ? null : l; paint(l); },
      onmove: (l, d) => {
        const b = (t.board[l] ??= {});
        if (d) b[ph.id] = d; else delete b[ph.id];
        if (!Object.keys(b).length) delete t.board[l];
        keep();
        paint(l);
      },
      onball: ph.corner ? null : (y) => { (S.ballY ??= {})[ph.id] = Math.round(y); paint(); },
    });
    if (focus) svg.querySelector(`[data-man="${focus}"]`)?.focus({ preventScroll: true });
    const nameOf = (l) => last(D.byId.get(t.slots[l])?.name ?? l);
    const w = words(ph, { plan: t.plan, instr: t.instr, board: t.board, nameOf, theirName: (v) => names[v]?.[1] ?? 'their man' });
    const here = Object.keys(t.board).filter((l) => t.board[l][ph.id]);
    cap.replaceChildren(
      ph.move !== undefined ? h('p.hint', {}, S.manSel && TOUCH() ? `Now drag ${nameOf(S.manSel)} to where you want him; tap him again to let go.` : w.moved.length ? '' : TOUCH() ? 'Tap a man, then drag him to where you want him. Drag the ball sideways to see them slide.' : 'Drag a man to where you want him. Drag the ball sideways to see them slide.') : h('p.hint', {}, 'Where they stand here follows from what you ask.'),
      ...here.map((l) => h('p.moved', {}, h('b', {}, nameOf(l)), ` ${moveText(t.board[l][ph.id])}`, h('button', { 'aria-label': `Put ${nameOf(l)} back`, onclick: () => { delete t.board[l][ph.id]; if (!Object.keys(t.board[l]).length) delete t.board[l]; keep(); paint(); } }, 'Put back'))),
      ...(here.length < 2 ? [] : [h('button', { onclick: () => { for (const l of here) { delete t.board[l][ph.id]; if (!Object.keys(t.board[l]).length) delete t.board[l]; } keep(); paint(); } }, 'Put all back')]),
      rings && h('p.hint.stood', {}, h('i', { 'aria-hidden': 'true' }), `Grey rings: where each man stood on average in the last match (v ${st.opp}) with the ball in this part of the pitch.`));
  }
  return { tabs, node: h('div.wbwrap', {}, svg, h('div.key', { 'aria-hidden': 'true' }, h('span.k1', {}, 'run'), h('span.k2', {}, 'pass'), h('span.k3', {}, 'carry'), h('span.k4', {}, 'moved from here'), h('span.k5', {}, 'theirs')), cap), paint };
}

function viewTactics() {
  ensureOpponent();
  const t = S.team, names = oppNames(S.opp), labels = T.labels(D, t.formation);
  t.board ??= {};
  S.phase ??= 'build';
  const ph = PHASES.find((p) => p.id === S.phase), count = t.plan.filter(Boolean).length;
  const rows = ph.asks.map((id) => askOf(id)).map((a) => askRow(a, t.plan[a.k], names, {
    onchange: (v) => { t.plan[a.k] = v; if (!v) t.key = t.key.filter((x) => x !== a.k); keep(); viewTactics(); },
    starred: t.key.includes(a.k),
    onstar: () => { if (t.key.includes(a.k)) t.key = t.key.filter((x) => x !== a.k); else if (t.key.length >= 3) return toast('Three points are enough: take one off first'); else t.key.push(a.k); keep(); viewTactics(); },
  }));
  const cardRow = (c, n) => h('div.card2', {}, 'If we are', select([['losing', 'losing'], ['level', 'level'], ['leading', 'leading']], c.when, (v) => { c.when = v; keep(); }, { 'aria-label': 'Score' }), 'at', select([['45', "half-time"], ['60', "60'"], ['70', "70'"], ['80', "80'"]], String(c.min), (v) => { c.min = Number(v); keep(); }, { 'aria-label': 'Minute' }), 'then',
    select([...Object.keys(T.PLANS).map((n) => [n, `play ${n.toLowerCase()}`]), { group: 'Change shape to', items: T.FORMATIONS.filter((f) => f !== t.formation).map((f) => [`shape:${f}`, f]) }], c.do, (v) => { c.do = v; keep(); }, { 'aria-label': 'Then' }),
    h('button', { 'aria-label': 'Remove this card', onclick: () => { t.cards.splice(n, 1); keep(); viewTactics(); } }, 'Remove'));
  const wb = whiteboard(() => viewTactics()), at = PHASES.indexOf(ph);
  const step = (k) => { S.phase = PHASES[k].id; S.manSel = null; viewTactics(); if (matchMedia('(max-width: 860px)').matches) document.querySelector('.phases')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  const asked = ASKS.filter((a) => t.plan[a.k]);
  const y = scrollY;
  main.replaceChildren(
    h('section.side.talk', {},
      h('div.bar.top', {}, h('h2', {}, 'The whiteboard'), h('span.hint', {}, 'Go through the game phase by phase: say what you want, see it drawn, put each man where you want him.')),
      h('div.chips', { role: 'group', 'aria-label': 'Start from a plan' }, Object.keys(T.PLANS).map((n) => h(`button${T.planName(t.plan) === n ? '.on' : ''}`, { 'aria-pressed': String(T.planName(t.plan) === n), onclick: () => { t.plan = T.planOf(n); t.key = ASKS.filter((a) => t.plan[a.k]).slice(0, 3).map((a) => a.k); keep(); viewTactics(); } }, n))),
      wb.tabs,
      h('div.wbrow', {}, wb.node,
        h('div.phase', {},
          h('h3', {}, ph.group === ph.name ? ph.name : `${ph.group}: ${ph.name.toLowerCase()}`),
          rows,
          h('p.hint', {}, 'Anything you leave, they play their own game.'),
          h('div.bar.wrap', {}, at > 0 && h('button', { onclick: () => step(at - 1) }, 'Back'), at < PHASES.length - 1 && h('button.go', { onclick: () => step(at + 1) }, `Next: ${PHASES[at + 1].group === PHASES[at + 1].name ? PHASES[at + 1].name.toLowerCase() : `${PHASES[at + 1].group.toLowerCase()}, ${PHASES[at + 1].name.toLowerCase()}`}`)),
          h('h3', {}, 'The talk'),
          h('p.points', {}, count > 6 ? `You ask ${count} things. Past about six, less of each gets done; the starred three always reach them.` : 'Star up to three: every player remembers those.'),
          h('ul.talklist', {}, asked.length ? asked.map((a) => h('li', {}, h('button.link', { onclick: () => { S.phase = phaseOf(a.id).id; viewTactics(); } }, `${t.key.includes(a.k) ? '★ ' : ''}${a.ask}: ${answerText(a, t.plan[a.k], (v) => names[v]?.[1] ?? 'their man').toLowerCase()}`))) : h('li.hint', {}, 'Nothing asked yet.'))))),
    h('div.two.even', {},
      h('section.side', {}, h('h3', {}, 'One man, one job'),
        h('div.duties', {}, labels.map((l) => {
        const p = D.byId.get(t.slots[l]);
        return h('label.duty', {}, h('span.lab', {}, l), h('b', {}, p?.name ?? 'Empty'),
          select([['', 'Own game'], ...T.instrFor(D, t.formation, l), ...(l === 'GK' ? [] : [{ group: 'Man-mark', items: markOptions(S.opp) }])], t.instr[l] || '', (v) => { if (v) t.instr[l] = v; else delete t.instr[l]; keep(); }));
      }))),
      h('section.side', {}, h('h3', {}, 'Plan B'), h('p.hint', {}, 'Decide now what you change later. They know it before they need it.'),
        t.cards.map(cardRow),
        t.cards.length < 4 && h('button', { onclick: () => { t.cards.push({ when: 'losing', min: 60, do: 'Press high' }); keep(); viewTactics(); } }, 'Add a card'),
        h('div.bar.wrap', {}, h('button', { onclick: () => go('opponent') }, 'Back to opponent')))),
    // kick-off stays in reach wherever the coach is on this long page
    h('div.kickbar', {}, h('span', {}, h('b', {}, `${t.name} v ${S.opp.name}`), h('small', {}, `${t.formation}, ${T.planName(t.plan)?.toLowerCase() || `${count} asks`}`)), h('button.go', { onclick: () => kickOff() }, 'Kick off')));
  scrollTo(0, y);
  wb.paint();
}

// ---------- kick-off ----------
async function kickOff(opts = {}) {
  if (!T.isFull(D, S.team)) { toast('Pick all eleven first'); return go('team'); }
  ensureOpponent();
  // the same match again: same seed, same AI plan, so only your instructions differ
  if (S.replay && S.match && S.replay.opp === S.opp && S.replay.venue === S.venue) opts = { seed: S.replay.seed, sameAi: true };
  S.replay = null;
  const bar = h('progress', { max: 1, value: 0 }), line = h('p.hint', {}, 'It looks at your eleven, your shape and how you play.');
  const ov = h('div.overlay', { role: 'dialog', 'aria-label': 'Preparing' }, h('div.sheet', {}, h('h2', {}, 'The AI coach is preparing'), line, bar));
  document.body.append(ov);
  try {
    const seed = opts.seed ?? ((Math.random() * 2 ** 31) | 0);
    let ai = S.opp, second = null, report = S.report;
    if (opts.sameAi && S.match) { ai = S.match.ai; second = S.match.aiState.second; } else if (S.oppMode === 'ai' && S.oppLevel === 'easier') {
      report = { notes: ['It plays its own game without scouting you.'], tried: [] };
    } else {
      const r = await A.prepare(D, S.opp, S.team, S.venue, play, { seed: seed % 100000, onStep: (k, n) => { bar.value = k / n; line.textContent = `Trial match ${k} of ${n}`; } });
      clearQueue();
      ai = r.team;
      second = r.second;
      report = r;
    }
    S.report = report;
    line.textContent = 'Teams are coming out';
    bar.removeAttribute('value');
    S.match = new Match(D, S.team, ai, { venue: S.venue, seed, play, second });
    await S.match.start();
    S.counted = false;
    S.mode = { playing: true, speed: S.mode?.speed ?? 'highlights', tab: 'feed', sel: -1, htDone: false };
    go('match');
  } catch (e) {
    toast(`The match could not start: ${e.message}`);
  } finally {
    ov.remove();
  }
}

// ---------- match ----------
const HALF = 'Half-time. Change things, then press Play.';
const CALLS = [['up', 'Step up!'], ['drop', 'Drop!'], ['press', 'Press!'], ['keep', 'Keep it!'], ['forward', 'Forward!']];
const STATS = [['Shots', 1], ['On target', 2], ['Passes', 3], ['Pass completion', 'pc'], ['Crosses', 5], ['Duels won', 6], ['Interceptions', 7], ['Corners', 9], ['Fouls', 10], ['Offsides', 15], ['Bookings', 11], ['Sent off', 12]];
let raf = 0;
const phone = () => matchMedia('(max-width: 860px)').matches;
function viewMatch() {
  const m = S.match;
  if (!m) {
    main.replaceChildren(h('section.side.center', {}, h('h2', {}, 'No match yet'), h('p.hint', {}, 'Pick your team, your opponent and your instructions, then kick off.'), h('button.go', { onclick: () => go('team') }, 'Pick your team')));
    return;
  }
  const M = S.mode;
  const canvas = h('canvas', { 'aria-label': 'The match', role: 'img' });
  const names = m.mine ? [m.ai.name, m.you.name] : [m.you.name, m.ai.name];
  const ui = { canvas, score: h('b.goals'), clock: h('span.clock'), play: h('button.play', { onclick: () => toggle() }), play2: h('button.play.mini', { onclick: () => toggle(), 'aria-label': 'Play or pause' }),
    half: h('div.halfcard', { hidden: true }, h('b', {}, 'Half-time'), h('button.go', { onclick: () => { S.mode.tab = 'change'; viewMatchTab(); document.querySelector('.tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 'Talk to them')), scrub: h('div.progress', {}, h('span')), panel: h('div.panel'), wait: h('div.wait', { hidden: true }, 'Passing on your instructions') };
  S.ui = ui;
  const tabs = h('div.seg.tabs', { role: 'tablist' }, [['feed', 'Events'], ['stats', 'Stats'], ['change', 'Change things']].map(([v, t]) => h(`button${M.tab === v ? '.on' : ''}`, { role: 'tab', 'aria-selected': String(M.tab === v), onclick: (e) => { M.tab = v; for (const b of tabs.children) { b.classList.toggle('on', b === e.target); b.setAttribute('aria-selected', String(b === e.target)); } panel(true); if (phone()) tabs.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, t)));
  main.replaceChildren(h('div.match', {},
    h('section.stage', {},
      h('div.scorebar', {}, h('span.tn.home', {}, names[0]), ui.score, h('span.tn.away', {}, names[1]), ui.clock, ui.play2),
      h('div.grass', {}, canvas, ui.wait, ui.half), ui.scrub,
      h('div.bar.wrap.controls', {}, ui.play,
        select([['highlights', 'Highlights'], ['1', 'Real time'], ['2', '2x'], ['4', '4x'], ['8', '8x'], ['20', '20x']], M.speed, (v) => { M.speed = v; }, { 'aria-label': 'Speed' }),
        h('button', { onclick: () => skip() }, h('span.long', {}, 'Skip to full time'), h('span.short', {}, 'Full time')))),
    h('aside.side', {}, tabs, ui.panel)));
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    M.sel = pick(ui.lo, m, m.tick, (e.clientX - r.left) * k, (e.clientY - r.top) * k, (i) => m.goneAt(i));
    paint();
  });
  size();
  panel(true);
  paint();
  fitPitch();
  cancelAnimationFrame(raf);
  M.lastT = performance.now();
  raf = requestAnimationFrame(loop);
}
function size() {
  const ui = S.ui;
  if (!ui?.canvas.isConnected) return;
  const r = ui.canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  ui.canvas.width = Math.max(2, Math.round(r.width * dpr));
  ui.canvas.height = Math.max(2, Math.round(r.height * dpr));
  ui.lo = layout(ui.canvas.width, ui.canvas.height, dpr);
}
// a phone on its side: the header scrolls away so the score, the whole pitch and the controls fit
const lying = () => matchMedia('(max-height: 500px) and (orientation: landscape)').matches;
const fitPitch = () => { if (lying()) document.querySelector('.match')?.scrollIntoView({ block: 'start' }); };
addEventListener('resize', () => { if (S.step === 'match' && S.match) { size(); paint(); fitPitch(); } });
function toggle(on = !S.mode.playing) {
  S.mode.playing = on && !S.match.over;
  S.mode.lastT = performance.now();
  if (on) S.mode.notice = '';
  paint();
}
function loop(now) {
  if (S.step !== 'match' || !S.ui?.canvas.isConnected) return;
  const m = S.match, M = S.mode, dt = Math.min(0.1, (now - M.lastT) / 1000);
  M.lastT = now;
  if (M.playing) {
    const ht = m.meta.half_tick, was = m.tick;
    let to = m.tick + dt * 30 * m.speed(M.speed);
    if (!M.htDone && was < ht && to >= ht) { to = ht; M.htDone = true; M.playing = false; M.notice = HALF; if (M.tab !== 'change') { M.tab = 'change'; viewMatchTab(); } }
    m.tick = Math.min(to, m.limit);
    m.aiCheck().then(() => m.cardCheck()).catch((e) => toast(e.message));
    if (m.over) { M.playing = false; finish(); return; }
    paint();
  }
  S.ui.wait.hidden = !(m.pending && m.tick >= m.limit - 1);
  raf = requestAnimationFrame(loop);
}
function viewMatchTab() { const t = document.querySelectorAll('.tabs button'); [...t].forEach((b, k) => { const on = ['feed', 'stats', 'change'][k] === S.mode.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }); panel(true); }
function paint() {
  const m = S.match, ui = S.ui, M = S.mode;
  if (!ui?.lo) return;
  draw(ui.canvas.getContext('2d'), ui.lo, m, m.tick, { who: (i) => { const p = m.manAt(i); return { shirt: String(p.shirt), name: last(p.name), gk: p.role === 'GK' }; }, off: (i) => m.goneAt(i), selected: M.sel });
  const s = m.scoreAt();
  ui.score.textContent = `${s[0]} - ${s[1]}`;
  ui.clock.textContent = m.over ? 'Full time' : m.clock();
  ui.play.textContent = M.playing ? 'Pause' : 'Play';
  ui.play2.textContent = M.playing ? '❚❚' : '▶';
  ui.half.hidden = M.notice !== HALF || M.playing;
  ui.scrub.firstChild.style.width = `${(100 * m.tick) / m.meta.ticks}%`;
  panel(false);
}
let panelKey = '';
function panel(force) {
  const m = S.match, M = S.mode;
  const key = M.tab === 'feed' ? `f${m.feed().length}${M.notice || ''}` : M.tab === 'stats' ? `s${Math.floor(m.tick / 900)}` : `c${m.subsMade(m.mine).length}${M.notice || ''}`;
  if (!force && key === panelKey) return;
  panelKey = key;
  const el = S.ui.panel;
  if (M.tab === 'feed') el.replaceChildren(...feedView().flat().filter(Boolean));
  else if (M.tab === 'stats') el.replaceChildren(statsView());
  else el.replaceChildren(...changeView().flat().filter(Boolean));
}
function feedView() {
  const m = S.match;
  const rows = m.feed().map((f) => h(`div.ev.${f.kind}.t${f.team}`, {}, h('span.min', {}, f.kind === 'whistle' ? '' : `${m.minute(f.tick)}'`), h('span', {}, f.text)));
  const r = S.report;
  return [S.mode.notice && h('p.notice', {}, S.mode.notice), ...rows, r && h('div.scout', {}, h('h3', {}, 'What the AI coach prepared'), r.notes.map((n) => h('p', {}, n)),
    r.tried.length > 0 && h('p', {}, `It plays ${(m.ai.planName || 'own game').toLowerCase()} in a ${m.ai.formation}.`),
    r.tried.length > 0 && h('ul', {}, r.tried.map((x) => h('li', {}, `${x.name}: goals ${x.goals[0]}-${x.goals[1]}, on target ${x.onTarget[0]}-${x.onTarget[1]}, over ${x.n} trial match${x.n === 1 ? '' : 'es'}`))))];
}
function statsView(tick) {
  const m = S.match, s = m.statsAt(tick), poss = s[0][13] + s[1][13];
  const row = (name, a, b, va = Number(a), vb = Number(b)) => h('div.stat', {}, h('b', {}, String(a)), h('span', {}, name), h('b', {}, String(b)), h('span.split', {}, h('i', { style: { width: `${va + vb ? (100 * va) / (va + vb) : 50}%` } })));
  const p0 = poss ? Math.round((100 * s[0][13]) / poss) : 50;
  const pc = (x) => (x[3] ? Math.round((100 * x[4]) / x[3]) : 0);
  return h('div.stats', {}, row('Possession', `${p0}%`, `${100 - p0}%`, p0, 100 - p0), STATS.map(([n, k]) => (k === 'pc' ? row(n, `${pc(s[0])}%`, `${pc(s[1])}%`, pc(s[0]), pc(s[1])) : row(n, s[0][k], s[1][k]))));
}
function changeView() {
  const m = S.match, t = m.tactics, M = S.mode, opp = m.ai;
  const done = (p, text) => { toast(text); p?.catch((e) => toast(`That change failed: ${e.message}`)); };
  const used = new Set(m.subsMade(m.mine, Infinity).map((e) => e[6] - 100));
  const left = 5 - used.size;
  const men = m.base[0].players.map((_, k) => [k, m.manAt(m.mine * 11 + k), m.energyAt(m.mine * 11 + k)]).filter(([k]) => !m.goneAt(m.mine * 11 + k));
  const benchLeft = m.base[0].bench.map((p, b) => [b, p]).filter(([b]) => !used.has(b));
  const pickOff = select(men.map(([k, p, e]) => [String(k), `${p.name} (${Math.round(e * 100)}% energy)`]), String(M.subOff ?? men.slice(1).sort((a, b) => a[2] - b[2])[0]?.[0] ?? 1), (v) => { M.subOff = Number(v); }, { 'aria-label': 'Player off' });
  const pickOn = benchLeft.length ? select(benchLeft.map(([b, p]) => [String(b), `${p.name} (${p.role})`]), String(benchLeft.find(([b]) => b === M.subOn)?.[0] ?? benchLeft[benchLeft.length - 1][0]), (v) => { M.subOn = Number(v); }, { 'aria-label': 'Player on' }) : null;
  const reshaped = t.formation !== m.you.formation;
  const L = T.labels(D, m.you.formation);
  const names = m.setupOf(1 - m.mine).players.map((p, k) => [k, m.nameAt((1 - m.mine) * 11 + k)]);
  const atHalf = M.notice === HALF;
  return [M.notice && h('p.notice', {}, M.notice), atHalf && h('div.didit', {}, h('h3', {}, 'Did they do what you asked?'), reportView(0)),
    h('h3', {}, 'Call it out'), h('p.hint', {}, 'Short, and only those near you hear it at once. Three minutes.'),
    h('div.chips', {}, CALLS.map(([c, text], k) => h('button', { onclick: () => { done(m.call(k, text.toLowerCase()), `You shout: ${text.toLowerCase()}`); } }, text))),
    h('h3', {}, `Substitutions (${left} left)`),
    ...(M.waiting = (M.waiting || []).filter((w) => !m.feed().some((f) => f.kind === 'sub' && f.text.includes(w.split(' for ')[0])))).map((w) => h('p.notice', {}, `Waiting for the ball to go out: ${w}`)),
    pickOn && left > 0 ? h('div.subs', {}, h('label', {}, 'Off', pickOff), h('label', {}, 'On', pickOn), h('button', { onclick: () => {
      const k = Number(pickOff.value), b = Number(pickOn.value), on = m.base[0].bench[b];
      if ((m.manAt(m.mine * 11 + k).role === 'GK') !== (on.role === 'GK')) return toast('A keeper can only replace a keeper');
      done(m.sub(k, b), `${on.name} comes on at the next stoppage`);
      (M.waiting ??= []).push(`${on.name} for ${m.manAt(m.mine * 11 + k).name}`);
      M.subOff = M.subOn = undefined;
      panel(true);
      setTimeout(() => panel(true), 1500);
    } }, 'Make the change')) : h('p.hint', {}, 'No changes left.'),
    h('h3', {}, 'Shape'), select(T.FORMATIONS.map((f) => [f, f]), t.formation, (f) => { done(m.setFormation(f), `Changing to ${f}`); panel(true); }, { 'aria-label': 'Formation' }),
    h('h3', {}, 'What you ask of them'),
    h('p.hint', {}, atHalf ? 'Half-time: all of it reaches them.' : 'It reaches them when the ball goes dead, and most of them.'),
    h('div.chips', {}, Object.keys(T.PLANS).map((n) => h(`button${T.planName(t.plan) === n ? '.on' : ''}`, { onclick: () => { const p = m.setAsks(T.planOf(n), n.toLowerCase(), atHalf ? m.meta.half_tick + 2 : undefined); if (p) done(p, `${n}: at the next stoppage`); else toast('That is what they are already doing'); panel(true); } }, n))),
    MOMENTS.map(([mo, name]) => h('details.moment', { open: false }, h('summary', {}, h('b', {}, name)), ASKS.filter((a) => a.m === mo).map((a) => askRow(a, t.plan[a.k], names, { onchange: (v) => { done(m.setAsk(a.k, v), 'Told at the next stoppage'); panel(true); } })))),
    h('h3', {}, 'One man, one job'),
    h('div.duties', {}, men.map(([k, p]) => h('label.duty', {}, h('span.lab', {}, reshaped ? '' : L[k]), h('b', {}, p.name),
      select([['', 'Own game'], ...(reshaped ? Object.entries(T.INSTR).map(([v, x]) => [v, x[0]]) : T.instrFor(D, m.you.formation, L[k])), { group: 'Man-mark', items: markOptions(opp) }], t.instr[k] || '', (v, ) => { done(m.setInstr(k, v, `${p.name}: ${v ? (v.startsWith('mark:') ? `mark ${m.nameAt((1 - m.mine) * 11 + Number(v.slice(5)))}` : T.INSTR[v][0].toLowerCase()) : 'own game'}`), `Told ${p.name}`); }))))];
}
/** What you asked, what was measured. */
function reportView(from = 0, tick = undefined) {
  const rows = S.match.didTheyDoIt(tick, from);
  if (!rows.length) return h('p.hint', {}, 'You asked nothing: they played their own game.');
  return h('div.didrows', {}, rows.map((r) => h(`div.did.${r.done === null ? 'na' : r.done ? 'yes' : 'no'}`, {}, h('b', {}, r.done === null ? '-' : r.done ? 'Yes' : 'No'), h('span', {}, h('strong', {}, `${r.ask.ask}: ${r.said}. `), r.text, r.done === null ? '' : '.'))));
}
async function skip() {
  const m = S.match, M = S.mode;
  M.playing = false;
  M.htDone = true;
  S.ui.wait.hidden = false;
  S.ui.wait.textContent = 'Playing to full time';
  try {
    for (const min of [45, 60, 75]) {
      const at = min === 45 ? m.meta.half_tick + 2 : m.clockTick(min);
      if (m.tick < at) { m.tick = at - 1; await m.aiCheck(); await m.cardCheck(); }
    }
    await m.queue;
  } catch (e) { toast(e.message); }
  m.tick = m.meta.ticks - 1;
  finish();
}
function finish() {
  const m = S.match, s = m.scoreAt(), mine = s[m.mine], theirs = s[1 - m.mine];
  if (!S.counted) {
    S.counted = true;
    const r = store.get('record', [0, 0, 0]);
    r[mine > theirs ? 0 : mine === theirs ? 1 : 2]++;
    store.set('record', r);
    drawRecord();
  }
  viewResult();
}
function viewResult() {
  const m = S.match, s = m.scoreAt(Infinity), mine = s[m.mine], theirs = s[1 - m.mine];
  const names = m.mine ? [m.ai.name, m.you.name] : [m.you.name, m.ai.name];
  const goals = m.feed(Infinity).filter((f) => f.kind === 'goal' || f.kind === 'red').reverse();
  const side = (t) => h('div.scorers', {}, goals.filter((g) => g.team === t).map((g) => h('div', {}, `${g.text.replace(/^Goal: /, '')} ${m.minute(g.tick)}'`)));
  main.replaceChildren(h('section.side.result', {},
    h('p.verdict', {}, mine > theirs ? 'You win' : mine === theirs ? 'A draw' : 'You lose'),
    h('div.final', {}, h('span.tn.home', {}, names[0]), h('b', {}, `${s[0]} - ${s[1]}`), h('span.tn.away', {}, names[1])),
    h('div.final.small', {}, side(0), h('span'), side(1)),
    h('div.bar.wrap.next', {},
      h('button.go', { onclick: () => kickOff() }, 'Play them again'),
      h('button', { title: 'Same luck, same AI plan: only your instructions differ', onclick: () => { S.replay = { seed: m.seed, opp: S.opp, venue: S.venue }; go('tactics'); toast('Change your instructions, then kick off: the same match, played again'); } }, 'Same match, other instructions'),
      h('button', { onclick: () => { if (S.oppMode === 'club') { const lg = D.clubs.find((c) => c.name === S.oppClub)?.league, others = D.clubs.filter((c) => c.league === lg && c.name !== S.oppClub && !c.name.startsWith(S.team.name)); if (others.length) S.oppClub = others[(Math.random() * others.length) | 0].name; } S.opp = null; go('opponent'); toast('A new opponent: change it here, or go on'); } }, 'New opponent'),
      h('button', { onclick: () => { m.tick = 0; S.mode.htDone = true; S.mode.playing = true; S.mode.tab = 'feed'; go('match'); } }, 'Watch it again')),
    statsView(Infinity),
    h('div.didit', {}, h('h3', {}, 'Did they do what you asked?'), reportView(0, m.meta.ticks)),
    S.report && h('details', {}, h('summary', {}, 'What happened'), feedView())));
}

// ---------- shell ----------
function go(step) {
  S.step = step;
  render();
  scrollTo(0, 0);
  if (step === 'match') fitPitch();
}
function render() {
  for (const b of document.querySelectorAll('#steps button')) { const on = b.dataset.step === S.step; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }
  if (S.step === 'team') viewTeam();
  else if (S.step === 'opponent') (T.isFull(D, S.team) ? viewOpponent() : need());
  else if (S.step === 'tactics') (T.isFull(D, S.team) ? viewTactics() : need());
  else viewMatch();
}
function need() { S.step = 'team'; toast('Pick all eleven first, or press Fill the gaps'); render(); }
function drawRecord() { const r = store.get('record', [0, 0, 0]); $('#record').textContent = r.some(Boolean) ? `Won ${r[0]}, drew ${r[1]}, lost ${r[2]}` : ''; }
for (const b of document.querySelectorAll('#steps button')) b.addEventListener('click', () => { if (D) go(b.dataset.step); });

async function boot() {
  try {
    D = await loadPack();
  } catch (e) {
    $('#loading').textContent = e instanceof NeedKey ? `Can't open the player list: ${e.message}. Use the full link you were given.` : `The player list did not load (${e.message}). Reload the page.`;
    return;
  }
  const kept = store.get('team-now', null);
  S.team = kept && T.FORMATIONS.includes(kept.formation) && Array.isArray(kept.plan) ? kept : kept && T.FORMATIONS.includes(kept.formation) ? { ...T.emptyTeam(kept.name, kept.formation), slots: kept.slots, bench: kept.bench } : T.emptyTeam();
  S.team.board ??= {}; // teams saved before the whiteboard
  for (const [l, id] of Object.entries(S.team.slots)) if (!D.byId.has(id)) delete S.team.slots[l];
  S.team.bench = S.team.bench.map((id) => (D.byId.has(id) ? id : null));
  S.sel = T.isFull(D, S.team) ? null : T.labels(D, S.team.formation).find((l) => !S.team.slots[l]);
  drawRecord();
  go('team');
  window.game = { S, D };
}
boot();
