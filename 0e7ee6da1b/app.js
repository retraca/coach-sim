import { loadPack, NeedKey, plain } from './data.js';
import { play, clearQueue, background, workers } from './engine.js';
import * as T from './team.js';
import * as A from './ai.js';
import { ASKS, MOMENTS, answerText, askOf, emptyPlan } from './asks.js';
import { Match } from './match.js';
import { layout, draw, pick } from './pitch.js';
import { MAX_MOVE, PHASES, drawBoard, limitText, moveText, phaseCount, phaseOf, words } from './whiteboard.js';
import * as SD from './stood.js';
import { downWords } from './formats.js';
import * as C from './career.js';
import * as G from './growth.js';
import * as M from './market.js';
import { guideSeen, openGuide } from './guide.js';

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
  el.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false).map((x) => (typeof x === 'string' ? prose(x) : x)));
  return el;
}
/** A sentence that ends on a name ending with a period (Vitória S.C.) takes no second one. */
const prose = (x) => x.replace(/([^.])\.\.(?!\.)/g, '$1.');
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
/** What a toast must never cover: the tabs and the header, a sticky bar, and any bar's buttons (v1.1 QA: "A club has
 *  called" sat on the Team and Instructions tabs at 390 for 3.2 s). */
const UNDER_TOAST = 'header, .scorebar, .kickbar, .gin .end, .bar button, .controls button, button.go';
/** Places the toast on screen at the first height, from the top down, where it covers none of those. */
function placeToast(t) {
  const vh = innerHeight, h0 = t.offsetHeight || 40, w0 = t.offsetWidth || 200, l = (innerWidth - w0) / 2, r = l + w0;
  const box = [...document.querySelectorAll(UNDER_TOAST)].map((e) => e.getBoundingClientRect())
    .filter((b) => b.width && b.height && b.bottom > 0 && b.top < vh && b.right > l && b.left < r);
  const free = (y) => box.every((b) => b.bottom + 6 <= y || b.top - 6 >= y + h0);
  // try just under each obstacle, from the top, then the top itself; failing all, the bottom edge
  const ys = [8, ...box.map((b) => b.bottom + 8)].filter((y) => y + h0 <= vh - 8).sort((a, b) => a - b);
  const y = ys.find(free) ?? vh - h0 - 8;
  t.style.top = `${Math.round(y)}px`;
  t.style.bottom = 'auto';
}
function toast(text) {
  const t = $('#toast');
  t.textContent = prose(text);
  t.className = 'show';
  placeToast(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 3200);
}
const lv = (x) => (x * 100).toFixed(1);
/** In a career a man's level and an eleven's are as the seasons have made them; elsewhere the pack's. */
const lvOf = (p) => (careerOn() ? C.levelOf(D, S.career, p.id) : p.level);
/** A man's level as text; an estimate (no market value on record, or a lower-division man) as ~ and a whole number,
 * with no tenth it does not have (and narrow enough for the list's level column on a phone). */
const lvText = (p, x = lvOf(p)) => (p.lvEst || p.est ? `~${Math.round(x * 100)}` : lv(x));
const xiLv = (t) => (careerOn() ? C.xiNow(D, S.career, t) : T.xiLevel(D, t));
/** A gap in level in words, from the coach's side (E: under .75 a point is even, 2 a little, 4 clearly). */
const paper = (mine, theirs) => { const d = (mine - theirs) * 100, a = Math.abs(d); return a < 0.75 ? 'about even on paper' : `${d > 0 ? 'you are' : 'they are'} ${a < 2 ? 'a little stronger' : a < 4 ? 'stronger' : 'much stronger'} on paper`; };
// a club as a phone's scoreboard names it when the full name does not fit (5 Dec QA: "Ipswich To..." at 390 px): without
// the words many clubs share ("FC", "Town", a founding year), a few by their usual short name, and the full name where
// that would leave two clubs the same (Dundee and Dundee United)
const CLUB_DROP = new Set(['FC', 'AFC', 'CF', 'CFC', 'SC', 'AC', 'ACF', 'AS', 'SS', 'SSC', 'US', 'RC', 'RCD', 'CD', 'UD', 'SD', 'CA', 'BC', '1.', 'SV', 'VfB', 'VfL', 'TSG', 'FK', 'NK', 'SK', 'IF', 'BK', 'KV', 'Calcio', 'OGC', 'SCO', 'AJ', 'ES', 'RB', 'FSV', 'Club', 'CP', 'Bayer']);
const CLUB_TAIL = new Set(['Town', 'City', 'United', 'Hotspur', 'Albion', 'Wanderers', 'Rovers', 'County', 'Athletic', 'Alsace']);
const CLUB_SHORT = { 'Paris Saint-Germain': 'PSG', 'Sporting Kansas City': 'Sporting KC', 'Borussia Mönchengladbach': "M'gladbach", 'Borussia Dortmund': 'Dortmund', 'Eintracht Frankfurt': 'Frankfurt', 'Hamburger SV': 'Hamburg', 'Stade Brestois 29': 'Brest', 'Olympique de Marseille': 'Marseille', 'Olympique Lyonnais': 'Lyon', 'Heart of Midlothian': 'Hearts', 'New York Red Bulls': 'NY Red Bulls', 'New York City': 'NYCFC', 'FC Bayern Munich': 'Bayern', 'Club de Gimnasia y Esgrima La Plata': 'Gimnasia LP', 'Gimnasia y Esgrima de Mendoza': 'Gimnasia Mendoza', 'Djurgårdens IF': 'Djurgården', 'Halmstads BK': 'Halmstad', 'New England Revolution': 'New England', 'Zenit Saint Petersburg': 'Zenit', 'Vancouver Whitecaps': 'Vancouver', 'San Jose Earthquakes': 'San Jose', 'Philadelphia Union': 'Philadelphia' };
let shortNames = null;
function shortClub(name) {
  if (!shortNames) {
    const cut = (n) => {
      if (CLUB_SHORT[n]) return CLUB_SHORT[n];
      let w = n.split(' ').filter((x) => !CLUB_DROP.has(x) && !/^\d{2,4}$/.test(x));
      if (w[0] === 'de') w = w.slice(1);
      const de = w.indexOf('de');
      if (de > 0 && w.join(' ').length > 10) w = w.slice(0, de);
      if (w.length > 1 && CLUB_TAIL.has(w.at(-1)) && w.slice(0, -1).join(' ').length > 4 && !w[0].endsWith('.')) w = w.slice(0, -1);
      return w.length ? w.join(' ') : n;
    };
    const all = D.clubs.map((c) => [c.name, cut(c.name)]), seen = new Map();
    for (const [, s] of all) seen.set(s, (seen.get(s) || 0) + 1);
    for (const c of D.clubs) if (c.name !== cut(c.name)) seen.set(c.name, (seen.get(c.name) || 0) + 1);
    shortNames = new Map(all.map(([n, s]) => [n, seen.get(s) > 1 ? n : s]));
  }
  return shortNames.get(name) ?? name;
}
// the scoreboard's names: the full one where it fits, else the short one (then the ellipsis). Measured to the subpixel
// (the text and the kit dot): scrollWidth rounds, and "Ipswich Town" overflowed its 97 px by half a pixel
function fitNames() {
  const px = (v) => parseFloat(v) || 0;
  for (const el of document.querySelectorAll('.scorebar .tn, .final .tn')) {
    el.textContent = el.dataset.full;
    const r = document.createRange(), b = getComputedStyle(el, '::before');
    r.selectNodeContents(el);
    const need = r.getBoundingClientRect().width + px(b.width) + px(b.borderLeftWidth) + px(b.borderRightWidth) + px(b.marginLeft) + px(b.marginRight);
    // too wide for its column, or (the result's big names) more than two lines
    const lines = new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size;
    if (need > el.getBoundingClientRect().width + 0.01 || lines > 2) el.textContent = shortClub(el.dataset.full);
  }
}
const last = (n) => { const w = n.split(' '); return w.length > 1 ? (/^(j[uú]nior|jr\.?)$/i.test(w[1]) ? w[0] : w.slice(1).join(' ')) : n; };
const fitName = (f) => (f >= 0.85 ? 'good' : f >= 0.6 ? 'ok' : 'bad');

let D;
const S = { game: 'friendly', career: null, step: 'team', team: null, sel: null, opp: null, oppMode: 'ai', oppLevel: 'even', oppLeague: '', oppClub: 'Real Madrid', venue: 'neutral', match: null, filters: { q: '', league: '', club: '', pos: '', sort: 'level' } };
// a friendly keeps its team in team-now; a career saves to its own slot and never touches the friendly's keys
const keep = () => { if (S.game === 'career') saveCareer(); else store.set('team-now', S.team); warmSoon(); };
let warm = null, warmT = 0; // the AI coach's trial matches played ahead (warmNow, by kick-off)
const careerOn = () => S.game === 'career' && Boolean(S.career);
/** The kick-off bar's title: in a career the fixture, home or away, as the club page says it. */
const kickTitle = (t) => { const nf = careerOn() && C.nextFixture(S.career); return nf ? `${vsText(nf)}` : `${t.name} v ${S.opp.name}`; };
function saveCareer() {
  const c = S.career;
  if (!c) return;
  delete c.team.cond; // it lives only for the length of a kick-off
  try { localStorage.setItem(`career:${c.slot}`, JSON.stringify(c)); } catch { toast('This browser would not keep the save (private mode or full)'); }
  store.set('career:open', { slot: c.slot, on: S.game === 'career' });
}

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
/** Why one of his men cannot play on a day: ['Injured', 'Away' or 'Suspended', the details], or null (a ban is read
 * for the next match). */
function outWords(c, id, day) {
  const ps = c?.players[id];
  if (!ps) return null;
  if (ps.inj && day < ps.inj.until) return ['Injured', `${C.injuryName(ps.inj.k)}, back in ${ps.inj.back}`];
  if (C.away(ps, day)) { const t = C.dutyText(ps, c.day); return ['Away', t ? t.replace(/^Away with /, 'with ').replace(/^Called/, 'called') : 'with his country']; }
  const b = C.banOf(ps, C.nextFixture(c)?.f);
  if (b) return ['Suspended', C.banText(c, b)];
  return null;
}
/** A yellow card's mark for a man one yellow from a ban in the next match's competition. */
const ycMark = (c, id) => C.oneFromBan(c, c.players[id]) && h('i.yc', { title: 'One yellow card from a ban', 'aria-label': 'One yellow card from a ban' });
/** The day the Team page is for: the next match's, else today. */
const kickDay = (c) => C.nextFixture(c)?.day ?? c.day;
/** `note(p)` (a career) swaps the level under a man for [text, class], his freshness at kick-off. */
function board(team, { side = 'home', onslot, sel, note } = {}) {
  const b = h('div.board');
  b.innerHTML = LINES;
  for (const l of T.labels(D, team.formation)) {
    const [x, y] = (SPOT_BY[team.formation] || {})[l] || SPOT[l];
    const p = D.byId.get(team.slots[l]);
    const f = p ? T.fit(D, l, p) : 1, n = p && note?.(p);
    b.append(h(`button.magnet.${side}${l === 'GK' ? '.gk' : ''}${p ? '' : '.empty'}${sel === l ? '.sel' : ''}`, {
      style: { left: `${x}%`, bottom: `${y}%` }, disabled: !onslot, onclick: () => onslot(l),
      'aria-label': p ? `${l}: ${p.name}` : `${l}: empty`,
    }, h('span.disc', {}, p ? String(p.shirt || l) : l), h('span.tape', {}, p ? last(p.name) : 'Pick'),
    // a career's freshness keeps its own color beside a position warning
    p && h(`span.sub${f < 0.85 ? `.${fitName(f)}` : ''}`, {}, `${l} `, n ? [h(`span.${n[1]}`, {}, n[0]), n[2]] : lvText(p), f < 0.85 && h(`i.fit.${fitName(f)}`, { title: 'Not a usual position' }, f >= 0.6 ? ' off role' : ' out of position'))));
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
  const t = S.team, c = careerOn() ? S.career : null;
  const saved = c ? [] : store.get('teams', []), pool = c ? C.squadOf(D, c) : D.players;
  // a career's board and bench show each man's freshness at kick-off, after the week's training
  // a man who cannot play shows why instead (injured, or away with his country on the day)
  const fresh = c && C.forecast(D, c).fresh, kd = c && kickDay(c), note = c && ((p) => { const o = outWords(c, p.id, kd); if (o) return [o[0], 'band-rest']; const s = C.freshShown(fresh[p.id] ?? 1); return [`${s.pct}%`, `band-${s.band}`, ycMark(c, p.id)]; });
  const bench = h('div.bench', {}, h('h3', {}, 'Bench'), h('div.benchrow', {}, T.BENCH_JOBS.map(([, name], k) => {
    const p = D.byId.get(t.bench[k]), s = `b${k}`, n = p && note && note(p);
    return h(`button.man${p ? '' : '.empty'}${S.sel === s ? '.sel' : ''}`, { onclick: () => selectSlot(s) }, h('b', {}, p ? last(p.name) : name), h('small', {}, p ? (n ? [`${name} `, h(`span.${n[1]}`, {}, n[0]), n[2]] : `${name} ${lvText(p, p.level)}`) : 'Pick'));
  })));
  const left = h('section.side', { 'aria-label': 'Your team' },
    h('div.bar', {},
      c ? h('h2.clubname', {}, t.name) : h('input.name', { value: t.name, maxLength: 30, 'aria-label': 'Team name', oninput: (e) => { t.name = e.target.value; keep(); } }),
      select(T.FORMATIONS.map((f) => [f, f]), t.formation, (f) => { T.reshape(D, t, f); S.sel = null; keep(); render(); }, { 'aria-label': 'Formation' }),
      h('span.level', { title: 'Mean level of your eleven' }, 'Level ', h('b', {}, lv(xiLv(t))))),
    c && h('p.hint.fresh', {}, `Under each man: how fresh he will be at kick-off${c.phase === 'plan' ? ' after this week\'s training' : ''}, or Injured, Away or Suspended if he cannot play; a small yellow card marks a man one booking from a ban.`),
    h('div.boardrow', {}, board(t, { onslot: selectSlot, sel: S.sel, note }), bench),
    h('div.bar.wrap', {},
      !c && select([['', 'Start from a club'], ...clubGroups()], '', (v) => { S.team = T.fromClub(D, v); S.sel = null; keep(); render(); }, { 'aria-label': 'Start from a club' }),
      h('button', { onclick: () => { T.fillSlots(D, t, pool); T.fillBench(D, t, pool); S.sel = null; keep(); render(); } }, 'Fill the gaps'),
      !c && h('button', { onclick: () => { S.team = T.emptyTeam(t.name, t.formation); S.sel = T.labels(D, t.formation)[0]; keep(); render(); } }, 'Clear'),
      !c && h('button', { onclick: () => { const list = saved.filter((x) => x.name !== t.name); list.push(structuredClone(t)); store.set('teams', list); toast(`Saved ${t.name}`); render(); } }, 'Save team'),
      saved.length > 0 && select([['', 'Load a team'], ...saved.map((x, k) => [String(k), x.name])], '', (k) => { S.team = structuredClone(saved[+k]); S.team.board ??= {}; S.sel = null; keep(); render(); }, { 'aria-label': 'Load a team' }),
      c && h('button', { onclick: () => go('club') }, 'Back to the club'),
      h('button.go', { onclick: () => { if (!T.isFull(D, t)) return toast('Pick all eleven first, or press Fill the gaps'); T.fillBench(D, t, pool); keep(); go(c ? 'tactics' : 'opponent'); } }, c ? 'Set instructions' : 'Choose opponent')));
  main.replaceChildren(h('div.two', {}, left, listSection()));
  drawRows();
}
function selectSlot(s) {
  S.sel = S.sel === s ? null : s;
  render();
  if (S.sel && matchMedia('(max-width: 860px)').matches) $('#players')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
// ---------- a man's look in 3D (design 10, decision 13) ----------
// The coach sets it in the player card; until then every man has one neutral look. Never guessed from a nationality,
// a name or at random. A coarse scale, kept in this browser only, used only to draw him.
const SKINS = ['#f2d6c2', '#e8bf9f', '#d9a47f', '#c68b62', '#a8714b', '#8a5a3a', '#6b432b', '#4a2e1f'];
const HAIRS = [['#1c1714', 'black'], ['#3b2a20', 'dark brown'], ['#6a4630', 'brown'], ['#c9a46a', 'blond'], ['#8c3f22', 'red'], ['#9b9792', 'grey']];
const STYLES = [['short', 'Short'], ['shaved', 'Shaved'], ['full', 'Full'], ['long', 'Long'], ['bald', 'Bald']];
const looks = () => store.get('looks', {});
/** A career's academy youngsters are made up by the game, not real men: each comes with a look of his own. */
const ownLook = (id) => D.byId.get(Number(id))?.look ?? null;
/** What the 3D view draws for a man: his look as colors and a style, or nothing (the neutral look). */
const lookOf = (id) => { const l = looks()[id] ?? ownLook(id); return l ? { skin: SKINS[l.s], hair: HAIRS[l.h]?.[0], style: STYLES[l.y]?.[0] } : {}; };
function lookEditor(p) {
  const all = looks(), own = ownLook(p.id), l = { ...(all[p.id] ?? own ?? {}) }, set = (k, v) => { const x = looks(); x[p.id] = { ...(own ?? {}), ...(x[p.id] ?? {}), [k]: v }; store.set('looks', x); redraw(); };
  const box = h('details.look', { open: Boolean(all[p.id]) });
  // a small figure in his look: head, hair and shirt
  const fig = () => {
    const L = { skin: '#c69c78', hair: '#3b2a20', style: 'short', ...lookOf(p.id) }, ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'), add = (tag, at) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); svg.append(e); };
    svg.setAttribute('viewBox', '0 0 40 48'); svg.setAttribute('class', 'lookfig'); svg.setAttribute('aria-hidden', 'true');
    add('path', { d: 'M4 48 C4 36 12 32 20 32 C28 32 36 36 36 48 Z', fill: '#d6332b' });
    add('rect', { x: 16, y: 24, width: 8, height: 10, fill: L.skin });
    if (L.style === 'long') add('path', { d: 'M9 16 C9 6 31 6 31 16 L32 33 L8 33 Z', fill: L.hair });
    add('ellipse', { cx: 20, cy: 17, rx: 9, ry: 11, fill: L.skin });
    const cap = { short: 'M11 15 C11 3 29 3 29 15 C26 10 14 10 11 15 Z', shaved: 'M11.5 14 C12 5 28 5 28.5 14 C25 11 15 11 11.5 14 Z', full: 'M8 17 C5 0 35 0 32 17 C29 9 11 9 8 17 Z', long: 'M10.5 16 C10 3 30 3 29.5 16 C26 10 14 10 10.5 16 Z' }[L.style];
    if (cap) add('path', { d: cap, fill: L.hair, opacity: L.style === 'shaved' ? 0.75 : 1 });
    return svg;
  };
  // (a part left out is `undefined`, which replaceChildren would print as text: "undefined" under the hint, 5 Dec QA)
  const redraw = () => box.replaceChildren(...parts().filter(Boolean));
  const sw = (list, k, label) => h('div.swatches', { role: 'group', 'aria-label': label }, list.map((col, i) => {
    const [hex, name] = Array.isArray(col) ? col : [col, `tone ${i + 1} of ${list.length}`];
    return h(`button.sw${l[k] === i ? '.on' : ''}`, { type: 'button', 'aria-label': `${label}: ${name}`, 'aria-pressed': String(l[k] === i), style: { background: hex }, onclick: () => set(k, i) });
  }));
  const parts = () => {
    Object.assign(l, looks()[p.id] ?? own ?? { s: undefined, h: undefined, y: undefined });
    return [
      h('summary', {}, 'His look in 3D'),
      h('div.lookrow', {}, fig(), h('div', {},
        h('p.label', {}, 'Skin'), sw(SKINS, 's', 'Skin'),
        h('p.label', {}, 'Hair'), sw(HAIRS, 'h', 'Hair'),
        h('div.chips.styles', { role: 'group', 'aria-label': 'Hair style' }, STYLES.map(([, name], i) => { const on = Boolean(looks()[p.id] ?? own) && (l.y ?? 0) === i; return h(`button${on ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(on), onclick: () => set('y', i) }, name); })))),
      h('p.hint', {}, looks()[p.id] ? 'Kept in this browser only, and used only to draw him.' : own ? 'A youngster the game made up, not a real player: this look came with him. Change it here; kept in this browser only.' : 'Not set: he has the same neutral look as every man you have not set. Kept in this browser only.'),
      looks()[p.id] && h('button.link.inline', { type: 'button', onclick: () => { const x = looks(); delete x[p.id]; store.set('looks', x); for (const k of ['s', 'h', 'y']) delete l[k]; redraw(); } }, own ? 'Back to the look he came with' : 'Back to the neutral look'),
    ];
  };
  redraw();
  return box;
}
function card(p0) {
  // in a career a man is as the seasons have made him: his abilities and level now, his club now
  const c = careerOn() ? S.career : null, p = c ? C.viewOf(D, c, p0.id) ?? p0 : p0, age = c ? C.ageText(c, p) : p.age, home = D.byId.get(p.id)?.club;
  const rows = (p.role === 'GK' ? SHOW_GK : SHOW).map(([n, k]) => [n, p.a[D.attrs.indexOf(k)]]);
  return h('div.card', {},
    h('div.cardhead', {}, h('b', {}, p.name), h('span', {}, `${p.club}${age ? `, ${age}` : ''}${p.nat ? `, ${p.nat}` : ''}${p.foot ? `, ${p.foot} foot` : ''}, ${p.height} cm`)),
    c?.players[p.id] ? condCard(c, p, false) : c && growthCard(c, p, false),
    h('div.attrs', {}, rows.map(([n, v]) => h('div.attr', {}, h('span', {}, n), h('span.track', {}, h('span.fill', { style: { width: `${Math.round(v * 100)}%` } })), h('span.num', {}, String(Math.round(v * 100)))))),
    p.made ? h('small.note', {}, home && home !== c?.club ? `A player the game made up for ${home}: not a real player, with no match data.` : 'A youngster the game made up for your academy: not a real player, with no match data.')
      : p.est ? h('small.note', {}, D.club.get(p.club)?.europe ? 'A player from a club outside the game\'s leagues, met in Europe: his name, number and position are real (his club\'s squad list); his abilities are our estimate from his club\'s strength (its Club Elo), not a rating.' : 'A lower-division player: his name, number and position are real (his club\'s squad list); his abilities are our estimate from his division, not a rating.')
      : p.league !== 'Premier League' && h('small.note', {}, `${p.lvEst ? 'His level is our estimate (the ~ in lists): he has no market value on record, so we gave him one from the lower end of his club\'s squad. ' : ''}Abilities estimated from level, position, age and height. Only Premier League players have match data.`),
    lookEditor(p));
}
/** How the seasons change him, in words (stage 3a): his age and contract, how he changed since last season and why,
 * and the scouts' guess at his ceiling as a band (their reports are noisy; his true path stays hidden). */
function growthCard(c, p, head = true) {
  const age = C.ageText(c, p), k = C.contractOf(D, c, p.id), ch = C.changeOf(D, c, p.id), b = C.ceilingOf(D, c, p.id);
  const deal = k && `Contract ${k.text}: ${k.words}${k.est ? ' (our estimate: the records we have do not give it)' : ''}.`, top = [head && age && `Age ${age}.`, deal].filter(Boolean).join(' ');
  return [
    top && h('p', {}, top),
    ch && h('p', {}, h('b', {}, ch.head), ch.why ? `: ${ch.why}.` : '.', ch.words.length ? ` ${cap(ch.words.join(', '))}.` : ''),
    b && h('p', {}, `Level ${lv(C.levelOf(D, c, p.id))} now. The scouts see him reaching `, h('b', {}, `${b[0]} to ${b[1]}`), ' at his best: a guess from their reports, which differ.'),
  ];
}
function listSection() {
  const F = S.filters, p = S.sel && D.byId.get(inSlot(S.sel)), car = careerOn();
  const clubs = D.clubs.filter((c) => !F.league || c.league === F.league).map((c) => [c.name, c.name]).sort((a, b) => a[0].localeCompare(b[0]));
  return h('section.side.players', { id: 'players', 'aria-label': 'Players' },
    S.sel && h('div.picked', {}, h('h3', {}, p ? `${/^b\d$/.test(S.sel) ? 'Bench' : S.sel}: ${p.name}` : `Pick a player for ${/^b\d$/.test(S.sel) ? `the bench (${T.BENCH_JOBS[+S.sel[1]][1].toLowerCase()})` : S.sel}`),
      p && card(p), p && h('button', { onclick: () => { putIn(S.sel, null); keep(); render(); } }, 'Remove')),
    car && h('h3.squadhead', {}, `Your squad: ${S.career.club}`),
    h('div.bar.wrap', {},
      h('input', { type: 'search', placeholder: car ? 'Player' : 'Player or club', value: F.q, 'aria-label': 'Search players', oninput: (e) => { F.q = e.target.value; drawRows(); } }),
      // a career picks only from its own squad: no transfers yet
      !car && select([['', 'All leagues'], ...D.leagues.map((x) => [x, D.lgname(x)])], F.league, (v) => { F.league = v; F.club = ''; render(); }, { 'aria-label': 'League' }),
      !car && select([['', 'All clubs'], ...clubs], F.club, (v) => { F.club = v; drawRows(); }, { 'aria-label': 'Club' }),
      select([['', 'All positions'], ...Object.entries(POS)], F.pos, (v) => { F.pos = v; drawRows(); }, { 'aria-label': 'Position' }),
      select([['level', 'Best first'], ['young', 'Youngest first'], ...SHOW.map(([n, k]) => [k, `Most ${n.toLowerCase()}`])], F.sort, (v) => { F.sort = v; drawRows(); }, { 'aria-label': 'Sort' })),
    h('div.rows', { id: 'rows' }));
}
function drawRows() {
  const F = S.filters, q = plain(F.q.trim()), taken = takenIds(), lab = S.sel && slotLabel(S.sel);
  const both = /^b\d$/.test(S.sel || '') && lab[0] === 'R';
  const fitOf = (p) => (both ? Math.max(T.fit(D, lab, p), T.fit(D, `L${lab.slice(1)}`, p)) : T.fit(D, lab, p));
  const c = careerOn() ? S.career : null, fresh = c && C.forecast(D, c).fresh, kd = c && kickDay(c);
  let list = (c ? C.squadOf(D, c) : D.players).filter((p) => (c || ((!F.league || p.league === F.league) && (!F.club || p.club === F.club))) && (!F.pos || p.pos[F.pos]) && (!q || p.key.includes(q)));
  const ai = D.attrs.indexOf(F.sort);
  const val = (p) => (F.sort === 'level' ? p.level : F.sort === 'young' ? 0.6 - (p.age ?? 40) / 100 : p.a[ai]);
  list = list.map((p) => { const f = lab ? fitOf(p) : 1; return [p, f, val(p) * T.suit(f)]; }).sort((a, b) => b[2] - a[2]);
  // a phone shows the list in the page, so it shows fewer at once, and more on a tap
  const sig = JSON.stringify([F, S.sel]);
  if (S.moreFor !== sig) { S.moreFor = sig; S.more = null; }
  const n = list.length, cap = phone() ? (S.more ?? 40) : 150;
  $('#rows').replaceChildren(h('p.count', {}, n ? `${n.toLocaleString('en-US')} player${n === 1 ? '' : 's'}${n > cap ? `, first ${cap} shown` : ''}` : 'No player matches. Clear a filter.'), ...list.slice(0, cap).map(([p, f]) => {
    const inTeam = taken.has(p.id);
    const s = c && C.freshShown(fresh[p.id] ?? 1), age = c && C.ageText(c, p), ps = c?.players[p.id], o = c && outWords(c, p.id, kd);
    return h(`button.row${inTeam ? '.taken' : ''}${c ? '.career' : ''}`, { onclick: () => choose(p) },
      h('span.who', {}, h('b', {}, p.name), h('small', {}, c ? [age ? `${age}, ` : '', ...(o ? [h('span.band-rest', {}, o[0]), `: ${o[1]}`] : [h(`span.band-${s.band}`, {}, `${s.pct}%`), ` fresh, ${C.SHARP[C.sharpIdx(ps?.sharp ?? 0.8)]}`, C.oneFromBan(c, ps) ? ', one yellow from a ban' : ''])] : `${p.club}${p.age ? `, ${p.age}` : ''}`)),
      h('span.pos', {}, Object.entries(p.pos).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k).join(' ')),
      lab && h(`span.fit.${fitName(f)}`, {}, f >= 0.85 ? 'Natural' : f >= 0.6 ? 'Can do' : 'Wrong role'),
      h('span.lv', {}, ai >= 0 ? String(Math.round(p.a[ai] * 100)) : lvText(p, p.level)));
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
  if (careerOn()) return careerOpponent();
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
/** A career's opponent is the fixture's club, the eleven its manager fields from the men he has (its usual one with
 * those injured, away or banned replaced), with the AI coach; the coach can only scout it. */
function careerOpponent() {
  const c = S.career, nf = C.nextFixture(c);
  if (!nf) return;
  S.oppMode = 'club';
  S.venue = nf.neutral ? 'neutral' : nf.home ? 'home' : 'away';
  const key = `${nf.i}:${C.missingOf(D, c, nf.opp, nf.day).map((m) => m.id).join(',')}`, same = S.opp?.club === nf.opp;
  if (same && S.oppKey === key) return;
  S.oppClub = nf.opp;
  S.oppKey = key;
  // their squad as their summers have left it (the pack's before the first), the men out that day left out
  S.opp = structuredClone(C.fielded(D, c, nf.opp, nf.day));
  S.opp.club = nf.opp;
  S.opp.est = Boolean(D.club.get(nf.opp)?.est);
  A.setPlan(D, S.opp, 'Own game');
  if (!same) for (const [l, v] of Object.entries(S.team.instr)) if (v.startsWith('mark:')) delete S.team.instr[l];
}
/** "Out for Arsenal: Saka (hamstring strain, out 2-3 weeks), Saliba (with France)": null when they have everyone. */
const missingLine = (c, nf) => { const t = C.missingText(D, c, nf.opp, nf.day); return t && h('p.hint.missing', {}, h('b', {}, `Out for ${nf.opp}: `), t, '.'); };
const theirBoard = (o) => h('section.side', {}, h('div.bar', {}, h('h2', {}, o.name), h('span.level', {}, o.formation)), h('div.boardrow', {}, board(o, { side: 'away' }),
  h('div.bench', {}, h('h3', {}, 'Bench'), h('div.benchrow', {}, o.bench.map((id) => D.byId.get(id)).filter(Boolean).map((p) => h('div.man', {}, h('b', {}, last(p.name)), h('small', {}, `${Object.keys(p.pos)[0]} ${lvText(p)}`)))))));
function viewScout() {
  const c = S.career, nf = C.nextFixture(c), o = S.opp;
  // the table both clubs are in: the European league phase's for a European match, else the league's (none for a
  // lower-division cup side)
  const U = nf.eu ? c.season.eu : null, tb = U ? C.euTableOf(c) : C.table(c), at = (club) => { const i = tb.findIndex((r) => r.club === club); return i < 0 ? null : C.ordinal(i + 1); };
  const [me, them, were] = [at(c.club), at(o.name), Boolean(U?.table)];
  main.replaceChildren(h('div.two.even', {},
    h('section.side', {},
      h('h2', {}, vsText(nf, o.name)),
      h('p.hint', {}, `${C.dateText(nf.day, nf.hour)}, ${nf.what.replace(/^Round/, 'round')}. ${o.est ? (D.club.get(o.name)?.europe ? 'A club from outside the game\'s leagues: the names, numbers and positions are real (their squad list), the level is our estimate from their Club Elo rating. ' : 'A lower-division side: the names, numbers and positions are real (their squad list), the level is our estimate from their division. ') : ''}Their usual shape and the best eleven they have that day, with an AI coach in charge: it scouts your team and picks its plan before kick-off.`),
      h('p.versus', {}, h('b', {}, S.team.name), ` ${lv(xiLv(S.team))} against `, h('b', {}, o.name), ` ${lv(xiLv(o))}: ${paper(xiLv(S.team), xiLv(o))}.`),
      tb[0]?.p > 0 && me && them && h('p.hint', {}, `${U ? `In the ${U.name}'s league phase` : 'In the table'}: you ${were ? 'were' : 'are'} ${me}, they ${were ? 'were' : 'are'} ${them}.`),
      missingLine(c, nf),
      h('p.hint', {}, 'Their men played the round before and had a normal week of training since.'),
      h('div.bar.wrap', {}, h('button', { onclick: () => go('club') }, 'Back to the club'), h('button.go', { onclick: () => go('tactics') }, 'Set instructions'))),
    theirBoard(o)));
}
function viewOpponent() {
  ensureOpponent();
  if (careerOn()) return viewScout();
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
      h('p.versus', {}, h('b', {}, S.team.name), ` ${lv(xiLv(S.team))} against `, h('b', {}, o.name), ` ${lv(xiLv(o))}: ${paper(xiLv(S.team), xiLv(o))}.`),
      h('div.bar.wrap', {}, h('button', { onclick: () => go('team') }, 'Back to team'), h('button.go', { onclick: () => go('tactics') }, 'Set instructions'))),
    theirBoard(o)));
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
/** A row that scrolls sideways on a phone fades at an edge with more beyond it (5 Dec QA: "First seconds" looked cut). */
const fade = (el) => { el.classList.toggle('more-l', el.scrollLeft > 4); el.classList.toggle('more-r', el.scrollLeft + el.clientWidth < el.scrollWidth - 4); };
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
  const tabs = h('div.phases', { role: 'tablist', 'aria-label': 'Phase of the game', onscroll: () => fade(tabs) }), cap = h('div.caption');
  const t = S.team;
  const men = (team) => { const sh = T.shirter(); return D.formations[team.formation].map(([label, role]) => { const p = D.byId.get(team.slots[label]); return { label, role, shirt: String(p ? sh(p.shirt) : label), name: p ? last(p.name) : label, full: p?.name ?? label }; }); };
  async function paint(focus) {
    const ph = PHASES.find((p) => p.id === S.phase);
    tabs.replaceChildren(...[...new Set(PHASES.map((p) => p.group))].map((g) => h('div.phgroup', {}, h('span', {}, g), h('div', {}, PHASES.filter((p) => p.group === g).map((p) => {
      const n = phaseCount(p, t.plan, t.board);
      return h(`button${p === ph ? '.on' : ''}`, { role: 'tab', 'aria-selected': String(p === ph), 'aria-label': `${p.group}: ${p.tab ?? p.name}`, onclick: () => { S.phase = p.id; S.manSel = null; onphase(); } }, p.tab ?? p.name, n > 0 && h('b', {}, String(n)));
    })))));
    const on = tabs.querySelector('.on');
    if (on && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = on.offsetLeft - tabs.clientWidth / 2 + on.offsetWidth / 2;
    fade(tabs);
    let sp;
    try { sp = await phaseSpots(); } catch (e) { if (e.message !== 'dropped') cap.replaceChildren(h('p.hint', {}, `The board could not be drawn: ${e.message}`)); return; }
    const st = await lastStood().catch(() => null);
    if (PHASES.find((p) => p.id === S.phase) !== ph) return;
    const names = oppNames(S.opp), ball = [ph.ball[0], S.ballY?.[ph.id] ?? ph.ball[1]], rings = ringsOf(st, ph, sp[PHASES.indexOf(ph)], t);
    const spots = sp[PHASES.indexOf(ph)], labels = T.labels(D, t.formation), nameOf = (l) => last(D.byId.get(t.slots[l])?.name ?? l);
    // the line under the board: what the engine cannot give a man where he is drawn (the offside line, the pitch's edge),
    // for one man: the one just moved or tapped, else the first drawn man with a limit
    const limits = () => [focus, S.manSel, ...Object.keys(t.board)].filter((l) => l && t.board[l]?.[ph.id] && labels.includes(l)).map((l) => {
      const s = spots[labels.indexOf(l)], d = t.board[l][ph.id].map((v) => Math.max(-MAX_MOVE, Math.min(MAX_MOVE, v)));
      const why = limitText(ph, [Math.max(1, Math.min(101, s[0] + d[0])), Math.max(1.2, Math.min(66.8, s[1] + d[1]))], spots, ball, d, t.board[l]);
      return why && `${nameOf(l)}: ${why}`;
    }).find(Boolean) ?? '';
    const lim = h('p.hint.limit', { 'aria-live': 'polite' });
    const say = (text) => { lim.textContent = text; lim.hidden = !text; };
    drawBoard(svg, ph, {
      spots: sp[PHASES.indexOf(ph)], me: men(t), them: men(S.opp), board: t.board, plan: t.plan, instr: t.instr, ball, selected: S.manSel, stood: rings, say: (why, l) => say(why && `${nameOf(l)}: ${why}`),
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
    say(limits());
    const w = words(ph, { plan: t.plan, instr: t.instr, board: t.board, nameOf, theirName: (v) => names[v]?.[1] ?? 'their man' });
    const here = Object.keys(t.board).filter((l) => t.board[l][ph.id]);
    cap.replaceChildren(
      lim,
      ph.move !== undefined ? h('p.hint', {}, S.manSel && TOUCH() ? `Now drag ${nameOf(S.manSel)} to where you want him; tap him again to let go.` : w.moved.length ? '' : TOUCH() ? 'Tap a man, then drag him to where you want him. Drag the ball sideways to see them slide.' : 'Drag a man to where you want him. Drag the ball sideways to see them slide.') : h('p.hint', {}, 'Where they stand here follows from what you ask.'),
      ...here.map((l) => h('p.moved', {}, h('b', {}, nameOf(l)), ` ${moveText(t.board[l][ph.id])}`, h('button', { 'aria-label': `Put ${nameOf(l)} back`, onclick: () => { delete t.board[l][ph.id]; if (!Object.keys(t.board[l]).length) delete t.board[l]; if (S.manSel === l) S.manSel = null; keep(); paint(); } }, 'Put back'))),
      ...(here.length < 2 ? [] : [h('button', { onclick: () => { for (const l of here) { delete t.board[l][ph.id]; if (!Object.keys(t.board[l]).length) delete t.board[l]; } S.manSel = null; keep(); paint(); } }, 'Put all back')]),
      rings ? h('p.hint.stood', {}, h('i', { 'aria-hidden': 'true' }), `Grey rings: where each man stood on average in the last match (v ${st.opp}) with the ball in this part of the pitch.`) : '');
    // after a drop or a tap on a phone, the caption's rows (his move, Put back) come out from under the Kick off bar
    if (focus && boardPhone()) cap.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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
  // a phone shows the next phase from its tabs; on its side, from the board's top (the board fills the height)
  const step = (k) => { S.phase = PHASES[k].id; S.manSel = null; viewTactics(); if (lying()) document.querySelector('.wbwrap')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); else if (phone()) document.querySelector('.phases')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  const asked = ASKS.filter((a) => t.plan[a.k]);
  const y = scrollY;
  main.replaceChildren(
    h('section.side.talk', {},
      h('div.bar.top', {}, h('h2', {}, 'The whiteboard'), h('span.hint', {}, 'Go through the game phase by phase: say what you want, see it drawn, put each man where you want him.')),
      h('div.chips', { role: 'group', 'aria-label': 'Start from a plan', onscroll: (e) => fade(e.currentTarget) }, Object.keys(T.PLANS).map((n) => h(`button${T.planName(t.plan) === n ? '.on' : ''}`, { 'aria-pressed': String(T.planName(t.plan) === n), onclick: () => { t.plan = T.planOf(n); t.key = ASKS.filter((a) => t.plan[a.k]).slice(0, 3).map((a) => a.k); keep(); viewTactics(); } }, planLabel(n)))),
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
          select([['', 'His own game'], ...T.instrFor(D, t.formation, l), ...(l === 'GK' ? [] : [{ group: 'Man-mark', items: markOptions(S.opp) }])], t.instr[l] || '', (v) => { if (v) t.instr[l] = v; else delete t.instr[l]; keep(); }));
      }))),
      h('section.side', {}, h('h3', {}, 'Plan B'), h('p.hint', {}, 'Decide now what you change later. They know it before they need it.'),
        t.cards.map(cardRow),
        t.cards.length < 4 && h('button', { onclick: () => { t.cards.push({ when: 'losing', min: 60, do: 'Press high' }); keep(); viewTactics(); } }, 'Add a card'),
        h('div.bar.wrap', {}, h('button', { onclick: () => go('opponent') }, careerOn() ? 'Scout them' : 'Back to opponent')))),
    // kick-off stays in reach wherever the coach is on this long page
    h('div.kickbar', {}, h('span', {}, h('b', {}, kickTitle(t)), h('small', {}, `${t.formation}, ${T.planName(t.plan) ? planLabel(T.planName(t.plan)).toLowerCase() : `${count} asks`}`)), kickButton()));
  scrollTo(0, y);
  wb.paint();
  main.querySelectorAll('.talk .chips').forEach(fade);
  fitBoard = () => {
    // the whole board, keeper included, and its key above the Kick off bar: its height from where it starts on this
    // screen (5 Dec QA; v1 QA: at 1280x800 the bar covered the key)
    const n = wb.node;
    if (!n.isConnected || boardPhone()) return;
    const top = n.getBoundingClientRect().top + scrollY, bar = document.querySelector('.kickbar')?.offsetHeight ?? 60;
    // and three lines of the board's line under its key, in view while a man is dragged (6 Dec QA at 1280x800: the line
    // sat under the bar)
    const key = n.querySelector('.key'), under = key ? key.offsetHeight + parseFloat(getComputedStyle(key).marginTop) : 0, said = 3 * 22;
    n.style.setProperty('--wbh', `${Math.max(300, innerHeight - top - bar - 16 - under - said)}px`);
  };
  fitBoard();
}
let fitBoard = () => {};
/** The whiteboard's phone layout (one column): a narrow screen, or a phone on its side whatever its width. */
const boardPhone = () => phone() || lying();
addEventListener('resize', () => fitBoard());

// ---------- kick-off ----------
/** A career match for the next fixture is in memory and not over. */
const liveMatch = () => { const c = careerOn() && S.career, nf = c && C.nextFixture(c); return Boolean(nf && c.phase === 'matchday' && S.match && S.matchFid === nf.i && !S.counted); };
function kickButton() {
  if (!careerOn() || S.career.phase === 'matchday') return liveMatch() ? h('button.go', { onclick: () => go('match') }, 'Back to the match') : h('button.go', { onclick: () => kickOff() }, 'Kick off');
  return h('button.go', { onclick: () => go('club') }, S.career.phase === 'plan' ? 'Plan the week' : 'To the club');
}
async function kickOff(opts = {}) {
  if (!T.isFull(D, S.team)) { toast('Pick all eleven first'); return go('team'); }
  const c = careerOn() ? S.career : null, nf = c && C.nextFixture(c);
  if (c && (!nf || c.phase !== 'matchday')) { toast(nf ? `Train the week first: the match is on ${C.dateText(nf.day, nf.hour)}` : 'The season is over'); return go('club'); }
  if (c && C.unfit(D, c).length) return injuredDialog(c);
  ensureOpponent();
  // the same match again: same seed, same AI plan, so only your instructions differ
  if (S.replay && S.match && S.replay.opp === S.opp && S.replay.venue === S.venue) opts = { seed: S.replay.seed, sameAi: true };
  S.replay = null;
  // a career match, once started, keeps its seed and the AI's plan: a reload cannot roll the dice again
  const live = c && c.live?.fid === nf.i ? c.live : null;
  if (c) opts = live ? { seed: live.seed } : {};
  const bar = h('progress', { max: 1, value: 0 }), line = h('p.hint', {}, 'It looks at your eleven, your shape and how you play.');
  const ov = h('div.overlay', { role: 'dialog', 'aria-label': 'Preparing' }, h('div.sheet', {}, h('h2', {}, 'The AI coach is preparing'), line, bar));
  document.body.append(ov);
  try {
    const seed = opts.seed ?? ((Math.random() * 2 ** 31) | 0);
    // a career's men play as they are: tired, rusty or settled in his game (team.js toSetup reads cond)
    if (c) { S.team.cond = C.condMap(D, c); S.team.chem = c.chem ?? {}; S.opp.cond = C.oppCond(D, c, S.opp); }
    let ai = S.opp, second = null, report = S.report;
    if (live) { ai = live.ai; second = live.second; report = live.report; } else if (opts.sameAi && S.match) { ai = S.match.ai; second = S.match.aiState.second; } else if (S.oppMode === 'ai' && S.oppLevel === 'easier') {
      report = { notes: ['It plays its own game without scouting you.'], tried: [] };
    } else {
      // the trials it played in the background while you set up, when nothing that moves them has changed since
      clearTimeout(warmT);
      const show = (k, n) => { bar.value = k / n; line.textContent = `Trial match ${k} of ${n}`; }, w = warm?.key === aiKey() ? warm : null;
      warm = null;
      background(false);
      let r = null;
      if (w) { if (w.n) show(w.k, w.n); w.see = show; r = await w.run; }
      if (!r) { clearQueue(); r = await A.prepare(D, S.opp, S.team, S.venue, play, { seed: seed % 100000, onStep: show }); }
      clearQueue();
      ai = r.team;
      second = r.second;
      report = r;
    }
    S.report = report;
    line.textContent = 'Teams are coming out';
    bar.removeAttribute('value');
    // a career's injuries are rolled once, before the first kick-off, and kept with the match: the engine takes the man
    // off at his minute, and a restart has the same ones
    const xi = c ? C.xiIds(D, S.team) : [], inj = c ? (live ? live.inj ?? [] : C.matchInjuries(D, c, xi)) : [], rolled = live ? live.rolled ?? [] : xi;
    const formation = S.team.formation, mine = S.venue === 'away' ? 1 : 0;
    const extra = inj.length ? (meta, setup) => C.injuryPlan(D, inj, setup, meta, mine, formation, (id) => C.levelOf(D, c, id)) : null;
    S.match = new Match(D, S.team, ai, { venue: S.venue, seed, play, second, extra });
    if (c) {
      S.matchFid = nf.i;
      c.live = { fid: nf.i, seed, ai, second, inj, rolled, report: { notes: report.notes, tried: report.tried.map(({ name, n, goals, onTarget }) => ({ name, n, goals, onTarget })) } };
      saveCareer();
    }
    await S.match.start();
    S.counted = false;
    S.mode = { playing: true, speed: S.mode?.speed ?? 'highlights', tab: 'feed', sel: -1, htDone: false, v3d: S.mode?.v3d ?? false };
    go('match');
  } catch (e) {
    toast(`The match could not start: ${e.message}`);
  } finally {
    if (c) { delete S.team.cond; delete S.team.chem; }
    ov.remove();
  }
}

// ---------- the AI coach prepares while you do ----------
// Its 20 trial matches took 6-8 s at kick-off (5 Dec QA). A second after the last change on the way to a match it plays
// them in the background on all but one worker; Kick off uses them when nothing that moves them has changed since.
/** All the trial matches depend on; a career's conditions are set on both sides first, as at kick-off. */
const aiKey = (team = S.team) => JSON.stringify([T.toSetup(D, team), T.toSetup(D, S.opp, { ai: true }), S.venue, S.oppLevel]);
function warmSoon() {
  clearTimeout(warmT);
  warmT = setTimeout(warmNow, 1200);
}
function warmNow() {
  if (workers < 2 || S.step === 'match' || !S.team || !T.isFull(D, S.team) || (S.oppMode === 'ai' && S.oppLevel === 'easier')) return;
  const c = careerOn() ? S.career : null, nf = c && C.nextFixture(c);
  if (c && (!nf || c.phase !== 'matchday' || c.live?.fid === nf.i)) return;
  if (c) careerOpponent(); // what kick-off does first; a friendly's opponent is left as the coach sees it
  if (!S.opp) return;
  // men in the squad who cannot play: the trials on the team the cannot-play dialog's 'Fill the gaps with fit men'
  // makes, so a coach who takes it kicks off at once (6 Dec, 390x844: 9-10 s after the dialog whatever the pause, 2-3 s
  // without it after 8 s)
  const t = c && C.unfit(D, c).length ? structuredClone(S.team) : S.team;
  if (t !== S.team) C.fillGaps(D, c, t);
  if (c) { t.cond = C.condMap(D, c); t.chem = c.chem ?? {}; S.opp.cond = C.oppCond(D, c, S.opp); }
  try {
    const key = aiKey(t);
    if (warm?.key === key) return;
    clearQueue();
    background(true);
    const p = { key, k: 0, n: 0, see: null };
    p.run = A.prepare(D, S.opp, t, S.venue, play, { budget: 60000, seed: (Math.random() * 100000) | 0, onStep: (k, n) => { p.k = k; p.n = n; p.see?.(k, n); } })
      .catch(() => null)
      .finally(() => { if (warm === p) background(false); });
    warm = p;
  } finally {
    if (c) { delete S.team.cond; delete S.team.chem; }
  }
}

/** Kick-off with an injured, away or suspended man in the matchday squad: say who, and let the coach fill the gaps
 * or pick himself. */
function injuredDialog(c) {
  const gone = C.unfit(D, c), close = () => ov.remove();
  const list = h('p', {}, `${gone.map((g) => `${D.byId.get(g.id).name} (${g.at === 'bench' ? 'bench' : g.at}): ${g.away ? `away with ${g.away}` : g.ban ? `suspended, ${C.banText(c, C.banOf(c.players[g.id], C.nextFixture(c)?.f))}` : C.injuryName(c.players[g.id].inj.k)}`).join('; ')}.`);
  const bar = h('div.bar.wrap', {},
    h('button.go', { onclick: () => {
      const swaps = C.fillGaps(D, c);
      saveCareer();
      title.textContent = 'The gaps are filled';
      list.textContent = `Changed: ${C.swapText(D, swaps)}.`;
      bar.replaceChildren(h('button.go', { onclick: () => { close(); kickOff(); } }, 'Kick off'), h('button', { onclick: () => { close(); go('team'); } }, 'See the team'));
    } }, 'Fill the gaps with fit men'),
    h('button', { onclick: () => { close(); go('team'); } }, 'Pick the team myself'),
    h('button', { onclick: close }, 'Cancel'));
  const title = h('h2', {}, `${gone.length > 1 ? `${gone.length} men are` : 'A man is'} ${[...new Set(gone.map((g) => (g.away ? 'away' : g.ban ? 'suspended' : 'injured')))].join(' or ')} and cannot play`);
  const ov = h('div.overlay', { role: 'dialog', 'aria-label': 'Men who cannot play' }, h('div.sheet', {}, title, list, bar));
  document.body.append(ov);
}

// ---------- match ----------
const HALF = 'Half-time. Change things, then press Play.';
/** A plan's name as a chip, and what a team on it does, in a sentence. */
const planLabel = (n) => (n === 'Own game' ? 'Their own game' : n);
const PLAN_SAYS = { 'Own game': 'plays its own game', 'Press high': 'presses high', 'Keep the ball': 'keeps the ball', 'Hit on the break': 'hits on the break', 'Down the sides': 'goes down the sides', 'Go long': 'goes long', 'Low block': 'sits in a low block', 'Mid block': 'sits in a mid block' };
const CALLS = [['up', 'Step up!'], ['drop', 'Drop!'], ['press', 'Press!'], ['keep', 'Keep it!'], ['forward', 'Forward!']];
const STATS = [['Shots', 1], ['On target', 2], ['Passes', 3], ['Pass completion', 'pc'], ['Crosses', 5], ['Duels won', 6], ['Interceptions', 7], ['Corners', 9], ['Fouls', 10], ['Offsides', 15], ['Bookings', 11], ['Sent off', 12]];
let raf = 0;
const phone = () => matchMedia('(max-width: 860px)').matches;
// how the pitch names a man, in 2D and in 3D
const who = (i) => { const p = S.match.manAt(i); return { shirt: String(p.shirt), name: last(p.name), gk: p.role === 'GK' }; };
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
  ui.d3 = h('button', { type: 'button', 'aria-pressed': String(!!M.v3d), title: 'Watch it in 3D', onclick: () => { if (S.mode.v3d) { S.mode.v3d = false; close3d(); paint(); } else open3d(); } }, '3D');
  ui.cam = h('button', { type: 'button', hidden: true, title: 'Switch camera', onclick: () => { S.v3d?.cycle(); sync3d(); } }, 'TV');
  ui.rp = h('div.replay3d', { hidden: true }, h('b', {}, 'Replay'), h('button', { type: 'button', onclick: () => endReplay() }, 'Skip'));
  ui.grass = h('div.grass', {}, canvas, h('div.tools3d', {}, ui.d3, ui.cam), ui.rp, ui.wait, ui.half);
  S.ui = ui;
  if (m.replayOnly && M.tab === 'change') M.tab = 'feed';
  const tabs = h('div.seg.tabs', { role: 'tablist' }, [['feed', 'Events'], ['stats', 'Stats'], ...(m.replayOnly ? [] : [['change', 'Change things']])].map(([v, t]) => h(`button${M.tab === v ? '.on' : ''}`, { role: 'tab', 'aria-selected': String(M.tab === v), onclick: (e) => { M.tab = v; for (const b of tabs.children) { b.classList.toggle('on', b === e.target); b.setAttribute('aria-selected', String(b === e.target)); } panel(true); if (phone()) tabs.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, t)));
  main.replaceChildren(h('div.match', {},
    h('section.stage', {},
      h('div.scorebar', {}, h('span.tn.home', { 'data-full': names[0], title: names[0] }, names[0]), ui.score, h('span.tn.away', { 'data-full': names[1], title: names[1] }, names[1]), ui.clock, ui.play2),
      ui.grass, ui.scrub,
      h('div.bar.wrap.controls', {}, ui.play,
        select([['highlights', 'Highlights'], ['1', 'Real time'], ['2', '2x'], ['4', '4x'], ['8', '8x'], ['20', '20x']], M.speed, (v) => { M.speed = v; }, { 'aria-label': 'Speed' }),
        h('button', { onclick: () => skip() }, h('span.long', {}, 'Skip to full time'), h('span.short', {}, 'Full time')))),
    h('aside.side', {}, tabs, ui.panel)));
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    M.sel = pick(ui.lo, m, m.tick, (e.clientX - r.left) * k, (e.clientY - r.top) * k, (i) => m.goneAt(i), walkOff());
    paint();
  });
  size();
  panel(true);
  paint();
  fitPitch();
  cancelAnimationFrame(raf);
  M.lastT = performance.now();
  raf = requestAnimationFrame(loop);
  if (M.v3d) open3d();
}
// 3D is its own module (three.js and the men's motion), loaded the first time it is turned on; 2D stays the default
async function open3d() {
  const ui = S.ui, M = S.mode, m = S.match;
  M.v3d = true;
  sync3d();
  try {
    const { open } = await import('./match3d.js');
    if (S.ui !== ui || !M.v3d || S.v3d || !ui.grass.isConnected) return;
    // a touch screen counts as a phone too: a big phone on its side is wider than the layout's phone width
    // his real weight, when the pack has it (0: unknown), sets his build; otherwise his strength does
    const look = (p) => { const q = D.byId.get(p.id); return { foot: q?.foot, kg: q?.weight || undefined, ...lookOf(p.id) }; };
    S.v3d = open(ui.grass, m, { look, who, phone: phone() || matchMedia('(pointer: coarse)').matches });
    S.v3d.canvas.addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      M.sel = S.v3d ? S.v3d.pick(e.clientX - r.left, e.clientY - r.top) : -1;
      paint();
    });
    ui.grass.classList.add('is3d');
    sync3d();
    paint();
  } catch (e) {
    M.v3d = false;
    close3d();
    toast(`3D could not start: ${e.message}`);
  }
}
function close3d() {
  S.v3d?.dispose();
  S.v3d = null;
  S.ui?.grass?.classList.remove('is3d');
  sync3d();
}
function sync3d() {
  const ui = S.ui;
  if (!ui?.d3) return;
  ui.d3.setAttribute('aria-pressed', String(!!S.mode?.v3d));
  ui.cam.hidden = !S.v3d;
  ui.cam.textContent = S.v3d?.mode === 'top' ? 'Tactical' : 'TV';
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
addEventListener('resize', () => { if (S.step === 'match' && S.match) { size(); fitNames(); paint(); fitPitch(); } else if (document.querySelector('.final .tn')) fitNames(); });
function toggle(on = !S.mode.playing) {
  S.mode.playing = on && !S.match.over;
  S.mode.lastT = performance.now();
  if (on) S.mode.notice = '';
  paint();
}
// in 3D, at real time, double speed or highlights, each goal is shown again 3 s after it, from behind the goal at 0.65x
// speed (5.5 s before it to 1 s after, about 10 s to watch); the match clock waits meanwhile
const REPLAY_SPEEDS = new Set(['highlights', '1', '2']);
// the goals' ticks, worked out once per tape (the feed builds every line's text)
const goalTicks = (m) => (m.goalTicks?.meta === m.meta ? m.goalTicks : (m.goalTicks = Object.assign(m.feed(Infinity).filter((f) => f.kind === 'goal').map((f) => f.tick), { meta: m.meta })));
function startReplay(at) {
  const M = S.mode;
  (M.rpDone ??= new Set()).add(at);
  M.rp = { at: Math.max(0, at - 165), to: at + 30 };
  S.v3d.replay(at);
  S.ui.rp.hidden = false;
}
function endReplay() {
  const M = S.mode;
  if (!M?.rp) return;
  M.rp = null;
  S.v3d?.replay(null);
  if (S.ui?.rp) S.ui.rp.hidden = true;
  paint();
}
function loop(now) {
  if (S.step !== 'match' || !S.ui?.canvas.isConnected) return;
  const m = S.match, M = S.mode, dt = Math.min(0.1, (now - M.lastT) / 1000);
  M.lastT = now;
  if (M.rp && (!S.v3d || m.over)) endReplay();
  if (walkOff() !== null && M.walk < 90) { M.walk += dt; paint(); } // half-time: the men walk off while the card is up
  if (M.playing && M.rp) {
    M.rp.at += dt * 30 * 0.65;
    if (M.rp.at >= M.rp.to) endReplay(); else paint();
  } else if (M.playing) {
    const ht = m.meta.half_tick, was = m.tick;
    let to = m.tick + dt * 30 * m.speed(M.speed);
    M.walk = null;
    if (!M.htDone && was < ht && to >= ht) { to = ht; M.htDone = true; M.playing = false; M.notice = HALF; M.walk = 0; if (M.tab !== 'change') { M.tab = 'change'; viewMatchTab(); } }
    m.tick = Math.min(to, m.limit);
    m.aiCheck().then(() => m.cardCheck()).catch((e) => toast(e.message));
    if (m.over) { M.playing = false; finish(); return; }
    if (S.v3d && REPLAY_SPEEDS.has(M.speed)) {
      const g = goalTicks(m).find((t) => was < t + 90 && m.tick >= t + 90 && !M.rpDone?.has(t));
      if (g !== undefined) startReplay(g);
    }
    paint();
  }
  S.ui.wait.hidden = !(M.skipping || (m.pending && m.tick >= m.limit - 1));
  raf = requestAnimationFrame(loop);
}
function viewMatchTab() { const t = document.querySelectorAll('.tabs button'); [...t].forEach((b, k) => { const on = ['feed', 'stats', 'change'][k] === S.mode.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }); panel(true); }
/** Seconds since the half-time whistle while the match waits at half-time, else null: the engine's frame at the half
 * tick is the second half's kick-off, so the views draw the men walking off instead (pitch.js walkOff). */
function walkOff() {
  const m = S.match, M = S.mode;
  return M && m && M.walk != null && !M.playing && !M.rp && m.tick === m.meta.half_tick ? M.walk : null;
}
function paint() {
  const m = S.match, ui = S.ui, M = S.mode, walk = walkOff();
  if (!ui?.lo) return;
  if (S.v3d) S.v3d.frame(M.rp ? M.rp.at : m.tick, M.rp ? -1 : M.sel, walk);
  else draw(ui.canvas.getContext('2d'), ui.lo, m, m.tick, { who, off: (i) => m.goneAt(i), selected: M.sel, walk });
  const s = m.scoreAt();
  const was = ui.score.textContent.length + ui.clock.textContent.length;
  ui.score.textContent = `${s[0]} - ${s[1]}`;
  ui.clock.textContent = m.over ? 'Full time' : walk !== null ? 'HT' : m.clock();
  // a wider score or clock ("10:00", "10 - 0") narrows the names' columns
  if (ui.score.textContent.length + ui.clock.textContent.length !== was) fitNames();
  ui.play.textContent = M.playing ? 'Pause' : 'Play';
  ui.play2.textContent = M.playing ? '❚❚' : '▶';
  ui.play2.setAttribute('aria-label', M.playing ? 'Pause' : 'Play');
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
    r.tried.length > 0 && h('p', {}, `It ${PLAN_SAYS[m.ai.planName || 'Own game'] ?? `plays "${m.ai.planName.toLowerCase()}"`}, in a ${m.ai.formation}.`),
    r.tried.length > 0 && h('ul', {}, r.tried.map((x) => h('li', {}, `${x.name}: goals ${x.goals[0]}-${x.goals[1]}, on target ${x.onTarget[0]}-${x.onTarget[1]}, over ${x.n} trial match${x.n === 1 ? '' : 'es'}`))))];
}
function statsView(tick) {
  const m = S.match, s = m.statsAt(tick), poss = s[0][13] + s[1][13];
  const row = (name, a, b, va = Number(a), vb = Number(b)) => h('div.stat', {}, h('b', {}, String(a)), h('span', {}, name), h('b', {}, String(b)), h('span.split', {}, h('i', { style: { width: `${va + vb ? (100 * va) / (va + vb) : 50}%` } })));
  const p0 = poss ? Math.round((100 * s[0][13]) / poss) : 50;
  const pc = (x) => (x[3] ? Math.round((100 * x[4]) / x[3]) : 0);
  return h('div.stats', {}, row('Possession', `${p0}%`, `${100 - p0}%`, p0, 100 - p0), STATS.map(([n, k]) => (k === 'pc' ? row(n, `${pc(s[0])}%`, `${pc(s[1])}%`, pc(s[0]), pc(s[1])) : row(n, s[0][k], s[1][k]))));
}
/** The coach's last shout, while it still carries (three minutes). */
function lastShout(m) {
  const x = m.notes.filter(([, t, text]) => t === m.mine && text.startsWith('You shout')).at(-1);
  return x && m.tick < x[0] + 180 * 30 ? h('p.notice', {}, `${x[2].replace('You shout', 'You shouted')} (${m.minute(x[0])}').`) : null;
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
    h('div.chips', {}, CALLS.map(([c, text], k) => h('button', { onclick: () => { const p = m.call(k, text.toLowerCase()); done(p, `You shout: ${text.toLowerCase()}`); p?.then(() => panel(true)); } }, text))),
    lastShout(m),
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
    h('h3', {}, 'Shape'), select(T.FORMATIONS.map((f) => [f, f]), t.formation, (f) => { done(m.setFormation(f), `Changing to ${f}${Object.keys(m.you.board || {}).length ? '. Your whiteboard stays with each man who keeps his role; the others take the new places' : ''}`); panel(true); }, { 'aria-label': 'Formation' }),
    h('h3', {}, 'What you ask of them'),
    h('p.hint', {}, atHalf ? 'Half-time: all of it reaches them.' : 'It reaches them when the ball goes dead, and most of them.'),
    h('div.chips', {}, Object.keys(T.PLANS).map((n) => h(`button${T.planName(t.plan) === n ? '.on' : ''}`, { onclick: () => { const p = m.setAsks(T.planOf(n), n.toLowerCase(), atHalf ? m.meta.half_tick + 2 : undefined); if (p) done(p, `${planLabel(n)}: at the next stoppage`); else toast('That is what they are already doing'); panel(true); } }, planLabel(n)))),
    MOMENTS.map(([mo, name]) => h('details.moment', { open: false }, h('summary', {}, h('b', {}, name)), ASKS.filter((a) => a.m === mo).map((a) => askRow(a, t.plan[a.k], names, { onchange: (v) => { done(m.setAsk(a.k, v), 'Told at the next stoppage'); panel(true); } })))),
    h('h3', {}, 'One man, one job'),
    h('div.duties', {}, men.map(([k, p]) => h('label.duty', {}, h('span.lab', {}, reshaped ? '' : L[k]), h('b', {}, p.name),
      select([['', 'His own game'], ...(reshaped ? Object.entries(T.INSTR).map(([v, x]) => [v, x[0]]) : T.instrFor(D, m.you.formation, L[k])), { group: 'Man-mark', items: markOptions(opp) }], t.instr[k] || '', (v, ) => { done(m.setInstr(k, v, `${p.name}: ${v ? (v.startsWith('mark:') ? `mark ${m.nameAt((1 - m.mine) * 11 + Number(v.slice(5)))}` : T.INSTR[v][0].toLowerCase()) : 'own game'}`), `Told ${p.name}`); }))))];
}
/** One report row: Yes, No or - (no verdict), what was asked, what happened. */
const didRow = (done, said, text) => h(`div.did.${done === null ? 'na' : done ? 'yes' : 'no'}`, {}, h('b', {}, done === null ? '-' : done ? 'Yes' : 'No'), h('span', {}, h('strong', {}, `${said}. `), text));
/** The full-time whiteboard rows: each man and moment drawn, and how near he stood to it over the match (the rings'
 *  numbers, site/stood.js), so a move the men did not hold is never silent (v1.1 QA: "You asked nothing" after five
 *  drawn men). Filled once the engine has given the undrawn places. */
function boardView(m) {
  if (!Object.values(m.you.board || {}).some((b) => Object.keys(b).length)) return null;
  const box = h('div.didrows', {}, h('p.hint', {}, 'Measuring where your drawn men stood.'));
  const nameOf = (l) => last(D.byId.get(m.you.slots?.[l])?.name ?? l);
  lastStood().then((st) => {
    const rs = SD.boardRows(st?.off, m.you.board, nameOf);
    box.replaceChildren(...(st ? [] : [h('p.hint', {}, 'Too little settled open play to measure where they stood.')]), ...rs.map((r) => didRow(st ? r.held : null, r.said, r.text)));
  }).catch((e) => box.replaceChildren(h('p.hint', {}, `Where they stood could not be measured: ${e.message}`)));
  return [h('h4.span', {}, 'Your whiteboard'), box];
}
/** What you asked, what was measured: when you changed the plan, each plan over its own minutes. */
function reportView(from = 0, tick = undefined) {
  const m = S.match, parts = m.didTheyDoIt(tick, from), drawn = Object.keys(m.you.board || {}).length > 0;
  const rows = (rs) => (rs.length ? h('div.didrows', {}, rs.map((r) => didRow(r.done, `${r.ask.ask}: ${r.said}`, [r.text, r.done === null ? '' : '.']))) : h('p.hint', {}, drawn ? 'You asked nothing beyond your whiteboard.' : 'You asked nothing: they played their own game.'));
  if (parts.length < 2) return rows(parts[0].rows);
  // the minutes: a change at half-time reads so, the last part runs to full time (ticks: 30 a second)
  const at = (t, end) => (t <= 0 ? 'Kick-off' : end && t >= m.meta.ticks - 1 ? 'full time' : Math.abs(t - m.meta.half_tick) <= 60 ? 'half-time' : `${m.minute(t)}'`);
  const name = (p) => { const n = T.planName(p); return n ? planLabel(n) : p.some(Boolean) ? 'your own asks' : 'their own game'; };
  // a plan in place under 10 minutes (18,000 ticks) gets one line: its rows would all be too few minutes to tell
  return parts.map((p) => [h('h4.span', {}, `${at(p.from)} to ${at(p.to, true)}: ${name(p.plan)}`), p.to - p.from < 18000 && p.rows.length ? h('p.hint', {}, 'Too few minutes to tell.') : rows(p.rows)]);
}
async function skip() {
  const m = S.match, M = S.mode;
  if (M.skipping) return;
  M.playing = false;
  M.htDone = true;
  // the frame loop keeps this in view (it hides the wait line otherwise), and the button can not be pressed twice
  M.skipping = true;
  S.ui.wait.hidden = false;
  S.ui.wait.textContent = 'Playing to full time';
  try {
    for (const min of [45, 60, 75]) {
      const at = min === 45 ? m.meta.half_tick + 2 : m.clockTick(min);
      if (m.tick < at) { m.tick = at - 1; await m.aiCheck(); await m.cardCheck(); }
    }
    await m.queue;
  } catch (e) { toast(e.message); }
  M.skipping = false;
  m.tick = m.meta.ticks - 1;
  if (S.match === m) finish(); // the coach may have switched to his other game while it played on
}
function finish() {
  if (!S.match) return; // a skip that ended after a switch to the other game
  if (careerOn()) return careerFinish();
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
function careerFinish() {
  settle();
  if (S.step === 'match') viewResult(); else render();
}
function viewResult() {
  close3d();
  // a toast from the match ("Press high: at the next stoppage") is old news on the report (v1.1 QA: still up at 1280)
  clearTimeout(toastTimer); $('#toast').className = '';
  const m = S.match, s = m.scoreAt(Infinity), mine = s[m.mine], theirs = s[1 - m.mine];
  const names = m.mine ? [m.ai.name, m.you.name] : [m.you.name, m.ai.name];
  const goals = m.feed(Infinity).filter((f) => f.kind === 'goal' || f.kind === 'red').reverse();
  // a scorer by his full name, and on a phone by his surname (5 Dec QA: "Own goal: Philipp Sander 57'" over three lines)
  const who = (g) => { const n = g.text.replace(/^(Own goal|Goal|Sent off): /, ''), tag = g.text.startsWith('Own goal: ') ? ' (og)' : g.kind === 'red' ? ' (sent off)' : ''; return [h('span.long', {}, `${n}${tag}`), h('span.short', {}, `${last(n)}${tag}`)]; };
  const side = (t) => h('div.scorers', {}, goals.filter((g) => g.team === t).map((g) => h('div', {}, who(g), `\u00a0${m.minute(g.tick)}'`)));
  // a career match counts once: no replays, no other opponent, and watching it again changes nothing (no Change things)
  const car = careerOn();
  const watch = h('button', { onclick: () => { m.tick = 0; m.replayOnly = car; S.mode.rpDone = null; S.mode.htDone = true; S.mode.playing = true; S.mode.tab = 'feed'; go('match'); } }, 'Watch it again');
  // a cup tie level after its 90 minutes: extra time and the shootout are worked out once the engine's 90 are counted
  // (career.js), so the heading reads the tie's end, not the 90's draw (v1 QA: "A draw 0-0" over "Won 2-0 after extra time")
  const fx = car && S.counted && S.matchFid != null ? S.career.season.fixtures[S.matchFid] : null, xt = fx?.s && (fx.et || fx.pen) ? fx : null;
  const fin = xt ? [xt.s[0] + (xt.et?.[0] ?? 0), xt.s[1] + (xt.et?.[1] ?? 0)] : s, [a, b] = xt?.pen ? [xt.pen[m.mine], xt.pen[1 - m.mine]] : [fin[m.mine], fin[1 - m.mine]];
  const how = xt ? (xt.pen ? ' on penalties' : ' after extra time') : '';
  main.replaceChildren(h('section.side.result', {},
    h('p.verdict', {}, `${a > b ? 'You win' : a === b ? 'A draw' : 'You lose'}${how}`),
    h('div.final', {}, h('span.tn.home', { 'data-full': names[0], title: names[0] }, names[0]), h('b', {}, `${fin[0]} - ${fin[1]}`), h('span.tn.away', { 'data-full': names[1], title: names[1] }, names[1])),
    xt && h('p.hint.aet', {}, `${xt.et ? `After extra time; ${s[0]}-${s[1]} at 90 minutes` : `${s[0]}-${s[1]} after 90 minutes`}${xt.pen ? `, ${xt.pen[0]}-${xt.pen[1]} on penalties` : ''}. The scorers are the 90 minutes'.`),
    h('div.final.small', {}, side(0), h('span'), side(1)),
    car ? [careerAfter(), h('div.bar.wrap.next', {}, h('button.go', { onclick: () => go('club') }, S.career.phase === 'season-end' ? 'See the season' : 'Back to the club'), watch)] : h('div.bar.wrap.next', {},
      h('button.go', { onclick: () => kickOff() }, 'Play them again'),
      h('button', { title: 'Same luck, same AI plan: only your instructions differ', onclick: () => { S.replay = { seed: m.seed, opp: S.opp, venue: S.venue }; go('tactics'); toast('Change your instructions, then kick off: the same match, played again'); } }, 'Same match, other instructions'),
      h('button', { onclick: () => { if (S.oppMode === 'club') { const lg = D.clubs.find((c) => c.name === S.oppClub)?.league, others = D.clubs.filter((c) => c.league === lg && c.name !== S.oppClub && !c.name.startsWith(S.team.name)); if (others.length) S.oppClub = others[(Math.random() * others.length) | 0].name; } S.opp = null; go('opponent'); toast('A new opponent: change it here, or go on'); } }, 'New opponent'),
      watch),
    statsView(Infinity),
    h('div.didit', {}, h('h3', {}, 'Did they do what you asked?'), reportView(0, m.meta.ticks), boardView(m)),
    S.report && h('details', {}, h('summary', {}, 'What happened'), feedView())));
  fitNames();
}

// ---------- career ----------
const lgShort = (lg) => D.lgname(lg).replace(/ \(.*\)$/, '');
/** The fixture in words: home to, away at, or against a club on a neutral ground. */
const vsText = (nf, opp = nf.opp, up = true) => { const t = nf.neutral ? `against ${opp}, on a neutral ground` : `${nf.home ? 'home to' : 'away at'} ${opp}`; return up ? cap(t) : t; };
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1), low = (s) => s[0].toLowerCase() + s.slice(1);
const daysTo = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
const clubLevel = (name) => { const xs = (D.club.get(name)?.xi ?? []).map((id) => D.byId.get(id)?.level ?? 0); return xs.reduce((s, x) => s + x, 0) / (xs.length || 1); };
const readSlot = (k) => store.get(`career:${k}`, null);
const canOpen = (raw) => Boolean(C.canLoad(raw) && D.club.has(raw.club));
function standing(c) { const tb = C.table(c), k = tb.findIndex((r) => r.club === c.club); return { tb, pos: k + 1, me: tb[k] ?? { p: 0, pts: 0 } }; }
/** How well a man knows the coach's game: what he knows of each principle, weighted by how much the plan leans on it. */
function gameGrade(c, ps) { const w = C.weights(c.team), sum = w.reduce((s, x) => s + x, 0) || 1; return C.grade(w.reduce((s, x, k) => s + x * ps.fam[k], 0) / sum); }
/** A man as his staff see him: coarse numbers and words over the values the model plays with (research section 5). */
function condCard(c, p, alone = true) {
  const ps = c.players[p.id], nf = C.nextFixture(c), f = nf && C.forecast(D, c), now = C.freshShown(C.freshAt(ps, c.now)), ko = nf && C.freshShown(f.fresh[p.id] ?? 1);
  const risk = nf && C.riskOf(D, c, p.id, f.players), past = ps.hist.filter((x) => x.day !== ps.inj?.day).reverse(); // the one he has now shows as its range, never its days
  // alone: in the squad list, where no card head shows his age and the look editor is not under it already
  return h('div.cond', {},
    growthCard(c, p, alone),
    ps.inj && h('p.notice', {}, `Injured: ${C.injuryName(ps.inj.k)}, out ${ps.inj.back} from ${C.dateText(ps.inj.day)}.${f?.players[p.id]?.inj ? '' : ' Fit again by match day.'}`),
    C.dutyText(ps, c.day) && h('p.notice', {}, `${C.dutyText(ps, c.day)}.${nf && C.away(ps, nf.day) ? ' He misses the next match.' : ''}`),
    ps.ban?.length > 0 && h('p.notice', {}, `Suspended: ${ps.ban.map((b) => C.banText(c, b)).join('; ')}.${nf && C.banOf(ps, nf.f) ? ' He misses the next match.' : ''}`),
    C.lagDays(ps, c.day) > 0 && h('p', {}, `Jet lag from his flight back: about ${plural(C.lagDays(ps, c.day), 'day')} until his body clock catches up, a little off his legs until then.`),
    risk && h('p', {}, 'Injury risk at kick-off: ', h(`b.band-${RISK[risk.band]}`, {}, risk.band), risk.causes.length ? ` (${risk.causes.join('; ')})` : '', '.'),
    past.length > 0 && h('p', {}, `Earlier injuries with you: ${past.map((x) => `${C.injuryName(x.k)} ${C.dateText(x.day).replace(/^\w+ /, '')}, ${plural(x.days, 'day')} out`).join('; ')}.`),
    h('p', {}, 'Fresh ', h(`b.band-${now.band}`, {}, `${now.pct}%`), ' now', ko && [', ', h(`b.band-${ko.band}`, {}, `${ko.pct}%`), ' at kick-off'], `. ${cap(C.SHARP[C.sharpIdx(ps.sharp)])}, fitness ${C.fitWord(ps.fit)}.`),
    mindCard(c, p),
    linksLine(c, p),
    h('table.grades', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Your game'), h('th', {}, 'Match'), h('th', {}, 'Drills'))),
      h('tbody', {}, C.PRINCIPLES.map((P, k) => { const g = C.grade(ps.fam[k]), d = C.grade(C.inDrills(ps.fam[k])); return h('tr', {}, h('td', {}, P.name), h(`td.g${g}`, { title: C.GRADE[g] }, g), h(`td.g${d}`, { title: C.GRADE[d] }, d)); }))),
    h('small.note', {}, `A knows it cold, B knows it well, C getting there, D learning it, E new to it; in drills a man looks better than he plays. This season: ${plural(ps.apps, 'match', 'matches')}, ${plural(ps.min, 'minute')}, ${plural(ps.goals, 'goal')}.`),
    alone && lookEditor(p));
}
const RISK = { low: 'ready', raised: 'monitor', high: 'rest' };
/** His three closest links in the squad, in words: time on the pitch together, last season's and yours (no team bar). */
function linksLine(c, p) {
  const L = C.linksOf(D, c, p.id);
  return L.length > 0 && h('p', {}, `Closest on the pitch: ${L.map((l) => `${last(l.name)} (${l.words})`).join(', ')}. ${C.chemOf(C.minutesTogether(D, c, p.id, L[0].id)) < 0.4 ? 'He is new to this group: time on the pitch together builds it.' : 'Time on the pitch together builds this.'}`);
}
const minText = (m) => (m < 0 ? 'out' : String(m));
/** What he thinks: where he stands in the squad and what he expects, his confidence, his trust in you and its latest
 * causes, your word to him, and the one-to-ones. Words only: the numbers behind them stay hidden (research 4.5). */
function mindCard(c, p) {
  const ps = c.players[p.id], role = C.ROLES[C.roles(D, c)[p.id]], t = C.talksFor(D, c, p.id), pr = t.open, said = S.said?.id === p.id && S.said.day === c.day ? S.said.text : null;
  const conf = C.confWord(ps.conf), recent = ps.mh.length ? `His minutes in your last ${plural(ps.mh.length, 'match', 'matches')}, latest first: ${ps.mh.slice().reverse().map(minText).join(', ')}.` : '';
  return [
    role && h('p', {}, `In this squad he is a ${role.name}: he ${role.says}. ${recent}`),
    h('p', {}, 'Confidence ', h('b', {}, conf === 'low' ? 'low' : conf), '. Trust in you: ', h('b', {}, C.trustWord(ps.trust)), ps.tl.length ? `. Lately: ${ps.tl.slice(0, 3).map((x) => `${x.up ? 'up' : 'down'} ${C.dateText(x.day).replace(/^\w+ /, '')}, ${x.why}`).join('; ')}.` : '.'),
    C.buy(ps) < 0.995 && h('p', {}, 'He does not fully buy your game: on match day he plays a little below what he knows of it.'),
    pr && !said && h('p', {}, `Your word to him: ${C.PROMISE[pr.k].say}. ${nameList(pr.wit)} know about it.`),
    said && h('p.notice', {}, said),
    t.wait ? h('p.hint', {}, t.wait) : t.list.length > 0 && h('div.bar.wrap.talks', {}, h('span.hint', {}, 'Talk to him:'), t.list.filter((o) => !o.no).map((o) => h('button', { onclick: () => { const r = C.talk(D, c, p.id, o.k); if (r) { S.said = { id: p.id, text: r, day: c.day }; saveCareer(); render(); } } }, o.say))),
  ];
}
const nameList = (ids) => { const n = ids.map((id) => D.byId.get(Number(id))?.name ?? '?'); return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0] ?? ''; };
/** What the board want and where you stand; how patient they are and the chance of the sack stay hidden. */
function boardCard(c) {
  const b = C.boardNow(c), A = b.aim, gap = b.pos - A.L;
  return h('section.side.boardroom', {},
    h('h3.first', {}, 'The board'),
    h('p', {}, h('b', {}, 'Their aim: '), A.say),
    b.played > 0 && h('p', {}, `You are ${C.ordinal(b.pos)}${gap <= 0 ? `, on course for ${A.short}` : `, ${plural(gap, 'place')} short of it`}${b.w != null ? `, with ${C.formWords(b.w)}` : ''}.`),
    h('p', {}, b.hm > 0 ? `They judge you on results after ${plural(b.hm, 'more match', 'more matches')}${b.left < b.hm ? (b.left > 0 ? `: ${b.left} this season and ${b.hm - b.left} next season` : ', all next season') : ''}.` : 'They judge you on results now: points a match, the last five counting most, and where you stand against their aim.',
      ' ', b.next ? `Next meeting after the ${C.ordinal(b.next.at)} match${b.next.in > 1 ? `, ${plural(b.next.in, 'match', 'matches')} from now` : ', the next one'}.` : 'Their next word is the review at the end of the season.'),
    b.last && h('p.hint', {}, `Last meeting, ${C.dateText(b.last.day)}: ${b.last.words}`));
}
/** A sacking ends the career: what happened, the record, and a way to start again. */
function sackedCard(c) {
  const s = c.sacked, w = s.weeks ?? 0, wait = (n) => () => { const k = C.waitWeeks(D, c, n); saveCareer(); drawRecord(); render(); toast(c.offers.length ? 'A club has called' : `${plural(k, 'week')} on: no call yet`); };
  return h('section.side.week.season', {},
    h('h3.first', {}, `Sacked, ${C.dateYear(s.day)}`),
    h('p.big', {}, `The board of ${s.club ?? c.club} have let you go`),
    h('p', {}, s.why),
    h('p', {}, `Your record in ${s.label}: won ${s.w}, drew ${s.d}, lost ${s.l}, goals ${s.gf}-${s.ga}, ${plural(s.pts, 'point')}.`),
    s.end && movesBlock(c),
    historyLine(c),
    c.offers?.length ? [h('h3', {}, c.offers.length > 1 ? 'Clubs that want you' : 'A club wants you'), c.offers.map((o, i) => offerCard(c, o, i))]
      : h('p', {}, w ? `${plural(w, 'week')} out of work, ${C.dateYear(c.day)}. No club has called yet.` : 'No club has called yet.'),
    // his own odds as well as everyone's (v1.1 QA: 121-123 weeks after a first season sacked in 15th, read against "four
    // in ten within a year"); "until a club calls" waits until one does (it stopped at 26 weeks: 5 presses)
    h('p.hint', {}, `A club calls when its own coach goes and your record fits it: the better your seasons against their aims, the sooner and the bigger the club. About four in ten sacked coaches are back in a top flight within a year, six in ten within two (top flights, 2013-2024); with your record, about ${Math.max(1, Math.round(10 * C.callOdds(c)))} in ten would hear within a year. While you wait, your old league plays on.`),
    h('div.bar.wrap', {}, h('button', { onclick: wait(1) }, 'Wait a week'), h('button', { onclick: wait(520) }, c.offers?.length ? 'Wait for another club' : 'Wait until a club calls'),
      h('button', { onclick: () => { S.picker = true; go('club'); } }, 'Start a new career')));
}
/** An offer: the club, its league, what its board would want, its budget, and the two answers. */
function offerCard(c, o, i) {
  const answer = (yes) => () => { yes ? C.takeOffer(D, c, i) : C.declineOffer(D, c, i); if (yes && c.phase === 'plan') openCareer(c); else { saveCareer(); drawRecord(); render(); } };
  return h('div.offer', {},
    h('p', {}, h('b', {}, o.club), ` (${lgShort(o.league)}, ${C.strongest(o.rank, o.n)}): ${C.levelWords(D, c, o)}.`),
    h('p', {}, `Their board would want you to ${o.aim} ${cap(o.budget)}.`),
    h('div.bar.wrap', {}, h('button.go', { onclick: answer(true) }, `Take the ${o.club} job`), h('button', { onclick: answer(false) }, 'Turn it down')));
}
/** The career so far: each season's club and place. */
function historyLine(c) {
  const xs = c.seasons;
  if (!xs.length) return null;
  const clubs = new Set(xs.map((x) => x.club ?? c.club));
  return h('p.hint', {}, `Your career: ${xs.map((x) => `${x.label}${clubs.size > 1 ? ` ${shortClub(x.club ?? c.club)}` : ''} ${x.sacked ? `sacked (${C.ordinal(x.pos)})` : C.ordinal(x.pos)}${x.cupWon ? `, ${x.cupName} winners` : ''}${x.eu?.won ? `, ${x.eu.name} winners` : ''}`).join('; ')}.`);
}
/** Who is out, with what, and the doctor's word on when he is back. */
function injuryList(c) {
  const out = C.squadOf(D, c).filter((p) => c.players[p.id]?.inj).sort((a, b) => c.players[a.id].inj.until - c.players[b.id].inj.until);
  if (!out.length) return null;
  return h('section.side.injuries', {},
    h('h3.first', {}, `Injured (${out.length})`),
    h('ul.inj', {}, out.map((p) => { const x = c.players[p.id].inj; return h('li', {}, h('b', {}, p.name), h('span', {}, `${cap(C.injuryName(x.k))}${x.recur ? ', again' : ''}`), h('small', {}, `back in ${x.back}`)); })));
}
/** The injured in the matchday squad: they cannot play. One button puts the best fit men in, and says who. */
function unfitNotice(c, players) {
  const gone = C.unfit(D, c, c.team, players);
  if (!gone.length) return null;
  const say = (list, what) => list.length && `${list.map((g) => `${D.byId.get(g.id).name} (${g.at === 'bench' ? 'bench' : g.at})`).join(', ')} ${list.length > 1 ? 'are' : 'is'} ${what}`;
  const hurt = say(gone.filter((g) => !g.away), 'injured'), out = gone.filter((g) => g.away), away = say(out, out.length > 1 ? 'away with their countries' : 'away with his country');
  return [h('p.notice', {}, `${[hurt, away].filter(Boolean).join('; ')}${players !== c.players ? ' on match day' : ''}, and cannot play.`),
    h('div.bar.wrap', {}, h('button', { onclick: () => fillUnfit(c, players) }, 'Fill the gaps with fit men'), h('button', { onclick: () => go('team') }, 'Pick the team myself'))];
}
function fillUnfit(c, players = c.players) {
  const swaps = C.fillGaps(D, c, c.team, players);
  saveCareer();
  render();
  if (swaps.length) toast(`Changed: ${C.swapText(D, swaps)}`);
}
/** Full time in a career counts once: minutes, condition and familiarity for each man, the round's other results, the table. */
function settle() {
  const m = S.match, c = S.career, nf = c && C.nextFixture(c);
  if (!m || S.counted || !m.over || !nf || c.phase !== 'matchday' || S.matchFid !== nf.i || c.live?.fid !== nf.i) return false;
  S.counted = true;
  const top = c.inbox[0], { minutes, goals, acts } = C.minutesFrom(m.meta, m.base[0], m.mine);
  const sc = m.scoreAt(Infinity);
  C.applyMatch(D, c, { score: nf.neutral && !nf.home ? [sc[1], sc[0]] : sc, minutes, goals, acts, injured: m.extraOut?.happened ?? [], rolled: c.live.rolled ?? [], sent: C.sentOff(m.meta, m.base[1], 1 - m.mine), cards: C.cardsOf(m.meta, m.base[0], m.mine), ocards: C.cardsOf(m.meta, m.base[1], 1 - m.mine) });
  S.after = [];
  for (const e of c.inbox) { if (e === top) break; S.after.push(e); }
  saveCareer();
  drawRecord();
  return true;
}
/** Under a career result: what the match changed, in words, oldest first. */
const careerAfter = () => h('div.after', {}, (S.after ?? []).slice().reverse().map((e) => h('p', {}, h('b', {}, e.text), e.why && ` ${e.why}`)));
const fixtureLine = (c, nf) => {
  const tb = C.table(c), at = (club) => C.ordinal(tb.findIndex((r) => r.club === club) + 1), them = C.xiNow(D, c, C.fielded(D, c, nf.opp, nf.day));
  return [h('p.fixture', {}, h('b', {}, vsText(nf)), h('span', {}, `${C.dateText(nf.day, nf.hour)}, ${daysTo(nf.day - c.day)}`)),
    h('p.hint', {}, `${nf.what}. ${tb[0].p > 0 && !nf.cup && !nf.eu && !nf.cc && tb.some((r) => r.club === nf.opp) ? `You are ${at(c.club)}, they are ${at(nf.opp)}. ` : ''}Level of your eleven ${lv(xiLv(c.team))}, theirs ${lv(them)}: ${paper(xiLv(c.team), them)}.`), missingLine(c, nf)].filter(Boolean);
};
const prepButtons = () => [h('button', { onclick: () => go('opponent') }, 'Scout them'), h('button', { onclick: () => go('team') }, 'Pick your team'), h('button', { onclick: () => go('tactics') }, 'Set instructions')];
/** What the chosen week type does against a Balanced week, in the model's own numbers (5 Dec QA: "the five week
 * types show the same day plan and the same match-day freshness"). */
function weekTable(c) {
  const key = c.template in C.TEMPLATES ? c.template : 'balanced', a = C.weekEffect(D, c, key);
  if (!a) return '';
  const g = C.nextFixture(c).day - c.day, b = key === 'balanced' ? null : C.weekEffect(D, c, 'balanced'), base = b ?? a;
  // against Balanced: 'the usual' in Balanced's own column, else how much more or less
  const rel = (k) => (e) => { const r = base[k] ? e[k] / base[k] : 1; return e === base ? 'the usual' : Math.abs(r - 1) < 0.05 ? 'about the same' : r >= 2 ? `${Math.round(r * 10) / 10} times` : `${Math.round(Math.abs(r - 1) * 100)}% ${r > 1 ? 'more' : 'less'}`; };
  const rows = [
    ['Drill time', (e) => `${Math.round(e.drill)} min`],
    ['High-speed running', (e) => `${e.run.toFixed(1)} matches`],
    ['Sharpness from training', rel('sharp')],
    ['Injury risk in training', rel('expo')],
    ['Legs on match day', (e) => (e.legs == null ? '-' : `${Math.round(e.legs * 100)}%`)],
  ];
  return [
    h('table.effect', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, C.TEMPLATES[key].name), b && h('th', {}, 'Balanced'))),
      h('tbody', {}, rows.map(([label, fn]) => h('tr', {}, h('td', {}, label), h('td', {}, fn(a)), b && h('td', {}, fn(b)))))),
    h('p.hint', {}, `${g <= 5 ? `With ${plural(g, 'day')} between the matches there is little room to train, so the week types differ little. ` : ''}The last two days stay light in every week type, so the legs on match day hardly move; what moves them is resting a man. The week type moves drill time, sharpness, fitness and the risk in training.`),
  ];
}
/** The men away with their countries in the days before the match: they train with them, not with you. */
function awayNotice(c, nf) {
  const out = C.squadOf(D, c).filter((p) => { const u = c.players[p.id]?.duty; return u && u.from <= nf.day && u.back > c.day + 1; });
  if (!out.length) return null;
  return h('p.hint', {}, `Away with their countries, so not in these sessions: ${out.map((p) => `${p.name} (${C.dutyText(c.players[p.id], Math.max(c.day + 1, c.players[p.id].duty.from)).replace(/^Away with /, '')})`).join('; ')}.`);
}
function planWeek(c, nf) {
  const g = nf.day - c.day, Tm = C.TEMPLATES[c.template] ?? C.TEMPLATES.balanced, days = C.daysOf(g, Tm), f = C.forecast(D, c), now = C.teamFam(D, c), w = C.weights(c.team), focus = C.focusOf(D, c);
  const set = (fn) => () => { fn(); saveCareer(); render(); };
  // each day's running as a bar, a match's high-speed running being the full bar (Chena 2021, research 2.3)
  const bar = (x) => h('span.load', { title: x ? `About ${Math.round(x * 100)}% of a match's high-speed running` : 'No running', 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.round(Math.min(1, x) * 100)}%` } }));
  const day = (i) => h('div.day', {}, h('span', {}, C.dateText(c.day + i + 1)), h('b', {}, C.dayWords(days[i], Tm)), bar(days[i] === 'rec' ? 0 : C.dayLoad(days[i], Tm) ?? 0));
  // a winter break is weeks long: its middle is the same few days in turn
  const mid = [...new Set(days.slice(2, -4))].map((k) => C.dayWords(k, Tm));
  const shown = days.length > 8 ? [day(0), day(1), h('div.day', {}, h('span', {}, '...'), h('b', {}, `${days.length - 6} more days in turn: ${mid.join('; ')}`), h('span.load')), ...[4, 3, 2, 1].map((k) => day(days.length - k))] : days.map((_, i) => day(i));
  return h('section.side.week', {},
    h('h3.first', {}, 'Next match'),
    fixtureLine(c, nf),
    unfitNotice(c, f.players),
    h('div.bar.wrap', {}, prepButtons()),
    h('h3', {}, g - 1 > 0 ? `The ${plural(g - 1, 'day')} before it${C.breakOf(c, c.day, nf.day) ? ` (${C.breakOf(c, c.day, nf.day)})` : ''}` : 'No day between the matches'),
    h('div.chips', { role: 'group', 'aria-label': 'Training week' }, Object.entries(C.TEMPLATES).map(([k, t]) => h(`button${c.template === k ? '.on' : ''}`, { 'aria-pressed': String(c.template === k), onclick: set(() => { c.template = k; }) }, t.name))),
    h('p.hint', {}, Tm.say),
    h('div.days', {}, shown, h('div.day.md', {}, h('span', {}, C.dateText(nf.day)), h('b', {}, `Match, ${nf.hour}:00`), bar(1))),
    awayNotice(c, nf),
    h('p.hint', {}, `Bars: each session's running, a match being the full bar.${days[0] === 'rec' ? ` The day after ${nf.n ? 'a match' : 'the last pre-season friendly'} the men who played recover; the others make up the running they missed.` : ''}`),
    weekTable(c),
    Tm.spread === 'plan' ? h('p.hint', {}, 'Match prep spreads the drill time over every principle your plan uses.') : [
      h('p.label', {}, 'Drills on (two at most)'),
      h('div.chips.focus', { role: 'group', 'aria-label': 'Drills on' }, C.PRINCIPLES.map((P, k) => h(`button${focus.includes(k) ? '.on' : ''}`, { 'aria-pressed': String(focus.includes(k)), onclick: set(() => { const x = focus.filter((j) => j !== k); if (x.length === focus.length) { x.push(k); if (x.length > 2) x.shift(); } c.focus = x; }) }, P.name))),
      c.focus?.length ? h('button.link.inline', { onclick: set(() => { c.focus = null; }) }, 'Back to the suggestion') : h('p.hint', {}, 'Suggested: what your plan leans on most and your eleven know least.'),
    ],
    h('h3', {}, 'What your eleven know of your game'),
    h('table.grades', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Principle'), h('th', {}, 'Now'), h('th', {}, 'At the match'))),
      h('tbody', {}, C.PRINCIPLES.map((P, k) => { const a = C.grade(now[k]), b = C.grade(f.fam[k]); return h(`tr${w[k] ? '' : '.unused'}`, {}, h('td', {}, P.name), h(`td.g${a}`, { title: C.GRADE[a] }, a), h(`td.g${b}`, { title: C.GRADE[b] }, b)); }))),
    h('p.hint', {}, 'A knows it cold, B knows it well, C getting there, D learning it, E new to it. Greyed: your plan does not use it, so it fades after two weeks.'),
    h('div.bar.wrap', {}, h('button.go', { onclick: () => { C.train(D, c); saveCareer(); drawRecord(); render(); toast(`Training done. Match day: ${vsText(nf, nf.opp, false)}`); } }, g >= 6 && g <= 8 ? 'Train the week' : 'Train until match day')));
}
function matchDay(c, nf) {
  const held = !liveMatch() && c.live?.fid === nf.i;
  return h('section.side.week', {},
    h('h3.first', {}, 'Match day'),
    fixtureLine(c, nf),
    held && h('p.notice', {}, 'You left this match before full time. It starts again from the kick-off, with the same luck and the same plan from their coach.'),
    unfitNotice(c, c.players),
    h('div.bar.wrap', {}, prepButtons(), kickButton()));
}
/** A run's words after its first clause ("Won the X, aim met (...)." -> "Aim met (...)."), or nothing. */
const after = (t, re) => { const x = t.replace(re, ''); return x ? cap(x) : ''; };
function seasonCard(c) {
  const s = c.seasons.at(-1), g = C.grade(s.settle);
  return h('section.side.week.season', {},
    h('h3.first', {}, `Season ${s.label} is over`),
    h('p.big', {}, `${C.ordinal(s.pos)} of ${s.of}, ${plural(s.pts, 'point')}`),
    (s.titles?.length ? s.titles : [[null, s.champion]]).map(([n, w]) => h('p', {}, w === c.club ? h('b', {}, n ? `${n} champions!` : 'Champions!') : `${n ? `${n} champions` : 'Champions'}: ${w}.`)),
    s.cupText && h('p', {}, s.cupWon ? h('b', {}, `${s.cupName} winners! `) : `${s.cupName}: `, s.cupWon ? s.cupText.replace(/^Won the [^,.]*[,.] ?/, '').replace(/^./, (x) => x.toUpperCase()) : low(s.cupText)),
    // Europe and the other continental cups as the domestic cup: the winners in bold, then the aim's line (v1.1 QA sweep
    // 2: the European winners' card had none, and the other cups had no line at all)
    s.eu && h('p', {}, s.eu.won ? [h('b', {}, `${s.eu.name} winners! `), after(s.eu.text, /^Won the [^,.]*[,.] ?/)] : `${s.eu.name}: ${low(s.eu.text)}`),
    (s.cc ?? []).map((x) => h('p', {}, x.won ? [h('b', {}, `${x.name} winners! `), after(x.text, /^[^:]*: won the [^,.]*[,.] ?/)] : x.text)),
    // a mid-season arrival: his own league matches, then the club's season, and the men's numbers are his matches' only
    s.own ? [h('p', {}, `Your ${plural(s.own.n, 'league match', 'league matches')}: won ${s.own.w}, drew ${s.own.d}, lost ${s.own.l}. Goals ${s.own.gf}-${s.own.ga}.`),
      h('p', {}, `The club's season, ${plural(s.p, 'match', 'matches')}: won ${s.w}, drew ${s.d}, lost ${s.l}. Goals ${s.gf}-${s.ga}.`)]
      : h('p', {}, `Won ${s.w}, drew ${s.d}, lost ${s.l}. Goals ${s.gf}-${s.ga}.`),
    s.scorers.length > 0 && h('p', {}, `Top scorers${s.own ? ` in your ${plural(s.own.games, 'match', 'matches')}` : ''}: ${s.scorers.map(([n, k]) => `${n} ${k}`).join(', ')}.`),
    s.minutes.length > 0 && h('p', {}, `Most minutes${s.own ? ` in your ${plural(s.own.games, 'match', 'matches')}` : ''}: ${s.minutes.map(([n, k]) => `${n} ${k.toLocaleString('en-US')}`).join(', ')}.`),
    s.debuts?.length > 0 && h('p', {}, `League debuts: ${nameText(s.debuts)}.`),
    h('p', {}, `How settled they were in your game by the end: ${g}, ${C.GRADE[g]}.`),
    c.seasons.length > 1 && historyLine(c),
    h('p', {}, `Injuries: ${s.injuries ?? 0}.`),
    s.board && h('p', {}, h('b', {}, "The board's review: "), s.board.words),
    movesBlock(c),
    c.move ? h('p.notice', {}, `You have agreed to take over ${c.move.club} (${lgShort(c.move.league)}). Their board would want you to ${c.move.aim}`)
      : c.offers?.length ? [h('h3', {}, c.offers.length > 1 ? 'Clubs that want you' : 'A club wants you'), h('p.hint', {}, `Take one and you move there for next season, your record with you; turn ${c.offers.length > 1 ? 'them' : 'it'} down and you stay at ${c.club}.`), c.offers.map((o, i) => offerCard(c, o, i))]
      : null,
    c.move ? nextButton(c) : c.end ? summerCard(c) : nextButton(c));
}
const nameText = (ns) => (ns.length > 1 ? `${ns.slice(0, -1).join(', ')} and ${ns.at(-1)}` : ns[0] ?? '');
/** The season end's moves (v1.1 row 9): who went up and down in the coach's country, his club's fall or rise, and
 * where it plays next season. */
function movesBlock(c) {
  const M0 = C.movesNow(D, c);
  if (!M0) return null;
  const big = M0.move === 'up' ? `Promoted! ${c.club} go up.` : M0.move === 'down' ? `Relegated: ${c.club} go down.` : M0.move === 'out' ? `${c.club} go down to the third tier.` : null;
  return h('div.moves', {}, h('h3', {}, M0.title), big && h('p', {}, h('b', {}, big)), M0.words && h('p', {}, M0.words), M0.next && h('p', {}, M0.next));
}
/** A man's row on the season's and the window's cards: his name opens his card (its own open state, so the squad list
 * below never opens the same card twice); under it what the page says of him, then the buttons. */
function srow(c, id, sub, line, picks, own) {
  const p = C.viewOf(D, c, id), open = S.sopen === id;
  if (!p) return null;
  return h(`div.srow${open ? '.open' : ''}`, {},
    h('button.link.sname', { 'aria-expanded': String(open), onclick: () => { S.sopen = open ? null : id; render(); } }, h('b', {}, p.name), h('small', {}, sub)),
    line && h('span.scond', {}, line),
    picks && h('div.picks', {}, picks),
    open && (own ? condCard(c, p) : h('div.cond', {}, card(p))));
}
/** A choice on those cards: saved and drawn again when fn says something changed. */
const sbtn = (label, on, fn, title, off = false) => h(`button${on ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(Boolean(on)), title, disabled: off, onclick: () => { if (fn()) { saveCareer(); render(); } } }, label);
/** The summer's decisions (stage 3a): who retires, the contracts that run out (offer or let go), the academy's
 * youngsters (sign or send home), free agents while the squad is short; then the summer's transfer window (stage 3b)
 * and the next season. What the coach leaves open, his assistant decides when the season starts. */
function summerCard(c) {
  const E = c.end, sh = C.shortOf(D, c);
  const open = E.deals.filter((d) => !d.pick).length + E.youth.filter((y) => !y.pick).length;
  const kind = (p) => C.posName(p), row = (...a) => srow(c, ...a), btn = sbtn;
  const age1 = (p) => `, ${C.ageText(c, p, 1)} next season`;
  const fas = E.fa.filter((f) => E.signed.includes(f.id) || C.offered(D, c, f.id, sh));
  const placeText = sh.seniors < 20 ? `only ${sh.seniors} men of 19 or over` : `short of ${nameText(sh.thin.map((k) => `${G.CLASS_NAME[k]}s`))}`;
  // in a window free agents are on offer for any place while the squad is under MARKET_SIZE (see C.offered)
  const few = Boolean(c.tw) && sh.size < C.MARKET_SIZE && sh.seniors >= 20;
  return h('div.summer', {},
    h('h3', {}, 'Your squad for next season'),
    h('p', {}, `As things stand: ${plural(sh.size, 'man', 'men')}, ${sh.seniors} of them 19 or over next season.${open ? ` ${plural(open, 'decision')} still open: your assistant makes ${open === 1 ? 'it' : 'them'} when you start the season.` : ''}`),
    E.ret.length > 0 && [h('h4', {}, 'Retiring'), E.ret.map((r) => { const p = D.byId.get(r.id); return p && row(r.id, kind(p), `He retires${r.why ? ` ${r.why}` : ''}.`, null, true); })],
    E.deals.length > 0 && [
      h('h4', {}, 'Contracts that run out'),
      h('p.hint', {}, 'Offer a new one or let him go. He answers at once, and his answer stands; letting a man go can be undone until the season starts.'),
      E.deals.map((d) => {
        const p = D.byId.get(d.id), ps = c.players[d.id];
        if (!p || !ps) return null;
        // his place in the squad by level and what it promised, then what he got: a second keeper who played every match reads as more than he expected
        const role = C.ROLES[d.role] ?? C.ROLES.squad, got = d.ratio >= 1.2 ? 'more than he expected' : d.ratio >= 0.9 ? 'about what he expected' : d.ratio >= 0.6 ? 'a little less than he expected' : 'less than he expected';
        const said = d.pick ? d.why : `A ${role.name}, who ${role.says}: ${plural(ps.min, 'minute')} this season, ${got}. Trust in you: ${C.trustWord(ps.trust)}.`;
        const picks = d.ok == null && [btn(`Offer ${plural(d.len, 'season')}`, false, () => C.decide(D, c, d.id, 'offer')), btn(d.pick === 'go' ? 'Letting him go' : 'Let him go', d.pick === 'go', () => C.decide(D, c, d.id, 'go'))];
        return row(d.id, `${kind(p)}${age1(p)}`, said, picks, true);
      })],
    E.youth.length > 0 && [
      h('h4', {}, 'From the academy'),
      h('p.hint', {}, 'Sign a youngster to his first contract or send him home; you can change your mind until the season starts. The scouts\' band is their guess at the level he could reach at his best: it narrows as he plays for you.'),
      E.youth.map((y) => {
        const p = D.byId.get(y.id), b = C.ceilingOf(D, c, y.id);
        if (!p) return null;
        return row(y.id, `${kind(p)}${age1(p)}`, b ? `The scouts see him reaching ${b[0]} to ${b[1]}.` : '', [btn('Sign him', y.pick === 'sign', () => C.youthPick(D, c, y.id, 'sign')), btn('Send him home', y.pick === 'go', () => C.youthPick(D, c, y.id, 'go'))], false);
      })],
    fas.length > 0 && [
      h('h4', {}, 'Free agents'),
      h('p.hint', {}, sh.short || few ? `Your squad ${[sh.short && `is ${placeText}`, few && `has ${sh.size} men`].filter(Boolean).join(' and ')}. These men's contracts ended at other clubs and they would join you on a free transfer.` : 'Men whose contracts ended at other clubs, signed while your squad was short.'),
      fas.map((f) => {
        const p = D.byId.get(f.id), on = E.signed.includes(f.id);
        if (!p) return null;
        return row(f.id, `${kind(p)}${age1(p)}, from ${f.from}`, `Level ${lv(C.levelOf(D, c, f.id))}; he would sign for ${plural(f.len, 'season')}.`, [on ? btn('Signed: undo', true, () => C.sign(D, c, f.id, false)) : btn('Sign him', false, () => C.sign(D, c, f.id))], false);
      })],
    c.tw && [h('h3', {}, `The ${C.windowName(c)} transfer window`), windowCard(c)],
    h('p.hint', {}, [downWords(c.league), 'The other clubs buy and sell real players over the summer too, bring on their own youngsters, and their men age as yours do.'].filter(Boolean).join(' ')),
    nextButton(c));
}
// ---------- the transfer windows (stage 3b) ----------
const PLACES = ['gk', 'cb', 'fb', 'cm', 'w', 'f'];
/** The window's business (stage 3b), in the summer on the season-end screen and in January in its own card: the budget,
 * the coach's requests and the director's names, the offers for his men, the summer's loans and the men out on loan.
 * Every answer comes with its causes; what the coach leaves open, the director decides as the window closes. */
function windowCard(c) {
  const T = c.tw;
  if (!T) return [];
  const mid = T.kind === 'mid', m = C.moneyOf(D, c), left = C.budgetLeft(T), next = mid ? '' : ' next season', moved = T.spent > 0 || T.income > 0;
  const nm = (id) => D.byId.get(Number(id))?.name ?? '', row = (...a) => srow(c, ...a), ageOf = (p) => `${C.ageText(c, p, mid ? 0 : 1)}${next}`;
  const lgAt = (club) => { const l = D.club.get(club)?.league; return l && l !== c.league ? ` (${lgShort(l)})` : ''; };
  const R = (S.req ??= { cls: 'cm', prof: M.PROFILES.cm[0][0], age: 'any', pri: 'medium' });
  if (!M.PROFILES[R.cls].some((x) => x[0] === R.prof)) R.prof = M.PROFILES[R.cls][0][0];
  // a name the director brings: the scouts' band and how he plays, his season and contract, the price and wages, and
  // whether he would come and why; a no is final for the window
  const nameRow = (r, k, id) => {
    const x = C.prospect(D, c, id), no = T.no[id];
    if (!x) return null;
    // what draws him, then his doubts after a though (signName words it the same way)
    const pro = x.come.pro.join('; '), con = x.come.con.join('; '), why = pro && con ? `${pro}, though ${con}` : pro || con;
    const line = [
      `The scouts put him at ${x.band[0]} to ${x.band[1]}${x.plays.length ? `: ${x.plays.join(', ')}` : ''}. ${cap(x.last)}; ${x.contract}. `,
      'Price: ', h('b', {}, x.price), `. ${x.wage === 'top' ? (no ? 'He wants top wages. ' : '') : 'His wages fit your band. '}`,
      no ? h('b', {}, no) : ['Would he come? ', h('b', {}, cap(x.come.word)), why ? `: ${why}.` : '.'],
    ];
    const picks = [
      !no && sbtn('Sign him', false, () => { const res = C.signName(D, c, k, id); toast(res.ok ? `${x.name} signs for you.` : res.why); return true; }),
      sbtn('Another name', false, () => C.anotherName(D, c, k, id) || (toast('The director has no other name for this request.'), false)),
    ];
    return row(id, `${x.pos}, ${x.age}${next}, ${x.club}${lgAt(x.club)}`, line, picks, false);
  };
  const reqBlock = (r, k) => {
    const P = M.PROFILES[r.cls].find((x) => x[0] === r.prof);
    const head = h('p.reqhead', {}, h('b', {}, `${cap(G.CLASS_NAME[r.cls])}: `), `${P ? P[1] : ''}, ${C.REQ.ages[r.age][2]}, ${C.REQ.pri[r.pri].name} priority.`);
    if (r.done != null) { const p = D.byId.get(r.done); return h('div.req', {}, head, p && row(r.done, `${C.posName(p)}, ${ageOf(p)}, signed`, r.why[r.done], null, true)); }
    return h('div.req', {}, head,
      r.names.length ? r.names.map((id) => nameRow(r, k, id)) : h('p.hint', {}, 'The director has no one: nobody of that place and age who would come has a fee inside this priority\'s share of the budget. Take the request back and ask for a wider age or a higher priority.'),
      h('div.picks', {}, sbtn('Take the request back', false, () => C.cancelRequest(c, k))));
  };
  // an offer for one of the coach's men, with the director's view; keeping a man he would sell takes a call
  const bidRow = (b) => {
    const p = D.byId.get(b.id), calls = C.KEEPS - T.keeps;
    if (!p) return null;
    if (b.done) return h('p.done', {}, b.pick === 'sell' ? `${p.name} joined ${b.club} for ${M.euros(b.fee)}.` : `${p.name} stays: ${b.club}'s offer was turned down${b.wants ? `. He wanted the move (${b.wants}) and trusts you less for it` : ''}.`);
    // the price the director puts on him: his worth, less in the last seasons of his deal (market.js leftShare) and for a man
    // outside the eleven and the rotation, more for a key man (PREMIUM): the fee is weighed against that
    const fair = b.fair ?? b.worth, r = b.fee / Math.max(1, fair), word = r < 0.7 ? 'well under his price' : r < 0.9 ? 'under his price' : r <= 1.15 ? 'about his price' : r <= 1.4 ? 'over his price' : 'well over his price';
    const pr = M.PREMIUM[b.role] ?? 1, less = [b.left != null && M.leftShare(b.left, mid) < 1 && `with ${b.left <= 0 ? 'his deal ending this summer' : mid ? `his deal running ${plural(b.left, 'more season')} after this one` : `${plural(b.left, 'season')} left on his deal`}`, pr < 1 && `as a ${C.ROLES[b.role].name} here`].filter(Boolean);
    const price = M.euros(fair) === M.euros(b.worth) ? `The director prices him at his worth, ${M.euros(fair)}.` : `The director prices him at ${M.euros(fair)}: worth ${M.euros(b.worth)}${less.length ? `, less ${less.join(' and ')}` : ''}${pr > 1 ? `, more as a ${C.ROLES[b.role].name} here` : ''}.`;
    const line = [`${b.club}${lgAt(b.club)} offer `, h('b', {}, M.euros(b.fee)), `, ${word}. ${price} The director would ${b.dir === 'sell' ? 'sell' : 'keep him'}: ${b.why}.${b.wants ? ` He wants the move: ${b.wants}.` : ''}`];
    const picks = [
      sbtn('Let him go', false, () => { const ok = C.answerBid(D, c, b.id, 'sell'); if (ok) toast(`${p.name} joins ${b.club}.`); return ok; }),
      b.dir === 'sell' ? sbtn(calls > 0 ? `Keep him (${plural(calls, 'call')} left)` : 'No calls left to keep him', false, () => C.answerBid(D, c, b.id, 'keep'), 'Keeping a man the director would sell uses one of your calls this window', calls <= 0)
        : sbtn('Turn it down', false, () => C.answerBid(D, c, b.id, 'keep')),
    ];
    return row(b.id, `${C.posName(p)}, ${ageOf(p)}, ${C.ROLES[b.role]?.name ?? 'squad player'}`, line, picks, true);
  };
  // a loan the director suggests (the summer only): it goes when the season starts unless the coach keeps him
  const loanRow = (L) => {
    const p = D.byId.get(L.id), go = L.pick !== 'keep';
    if (!p) return null;
    return row(L.id, `${C.posName(p)}, ${ageOf(p)}`, `To ${L.club}${lgAt(L.club)}, a weaker club where he would play about ${L.min.toLocaleString('en-US')} league minutes next season, and be back in the summer.`,
      [sbtn(go ? 'Going on loan' : 'Loan him', go, () => C.loanPick(D, c, L.id, 'loan')), sbtn(go ? 'Keep him here' : 'Staying here', !go, () => C.loanPick(D, c, L.id, 'keep'))], true);
  };
  const asks = Object.entries(c.players).filter(([id, ps]) => ps.ask === T.key && !T.bids.some((b) => b.id === Number(id))).map(([id]) => nm(id));
  const loans = Object.entries(c.loans ?? {}), io = [T.signed.length && `signed ${T.signed.map((x) => `${nm(x.id)} (${x.free ? 'free' : M.euros(x.fee)})`).join(', ')}`, T.sold.length && `sold ${T.sold.map((x) => `${nm(x.id)} to ${x.club} (${M.euros(x.fee)})`).join(', ')}`].filter(Boolean);
  return [
    h('p', {}, `${mid ? '' : 'Open until the season starts. '}Your budget, ${m.word}: `, h('b', {}, moved ? `${M.euros(left)} left` : M.euros(left)), moved ? ` of ${M.euros(T.budget + T.income)}${T.income ? `, ${M.euros(T.income)} of it from sales` : ''}` : '', `. What is not spent does not carry over; wages come in bands, and each name says whether his wages fit yours.`),
    io.length > 0 && h('p', {}, h('b', {}, 'Your business so far: '), `${io.join('; ')}.`),
    h('h4', {}, 'Ask the director for players'),
    h('p.hint', {}, `Up to ${C.REQ.most} requests a window. Say the place, how he should play, his age and how much it matters: the director comes back with real players he can get whose fees fit the budget (${Object.values(C.REQ.pri).map((x) => `${x.name} priority ${x.n} names and up to ${Math.round(100 * x.w)}% of what is left`).join('; ')}). Sign one or ask for another name; a no is final for the window.`),
    T.reqs.length < C.REQ.most ? h('div.reqform', {},
      h('label', {}, h('small', {}, 'Place'), select(PLACES.map((k) => [k, cap(G.CLASS_NAME[k])]), R.cls, (v) => { R.cls = v; R.prof = M.PROFILES[v][0][0]; render(); })),
      h('label', {}, h('small', {}, 'How he plays'), select(M.PROFILES[R.cls].map(([k, w]) => [k, cap(w)]), R.prof, (v) => { R.prof = v; })),
      h('label', {}, h('small', {}, 'Age'), select(Object.entries(C.REQ.ages).map(([k, x]) => [k, cap(x[2])]), R.age, (v) => { R.age = v; })),
      h('label', {}, h('small', {}, 'Priority'), select(Object.entries(C.REQ.pri).map(([k, x]) => [k, cap(x.name)]), R.pri, (v) => { R.pri = v; })),
      h('button.go', { type: 'button', onclick: () => { const r = C.fileRequest(D, c, R); if (!r) return toast('The director cannot take a request now.'); toast(r.names.length ? `The director brings ${plural(r.names.length, 'name')}.` : 'The director has no one who fits.'); saveCareer(); render(); } }, 'Ask the director'))
      : h('p.hint', {}, `You have made your ${C.REQ.most} requests this window.`),
    T.reqs.map(reqBlock),
    T.bids.length > 0 && [
      h('h4', {}, 'Offers for your players'),
      h('p.hint', {}, `Each offer comes with the director's view; what you leave open, he decides his way when the window closes. You can keep a man he would sell ${plural(C.KEEPS, 'time')} a window (${C.KEEPS - T.keeps} left), and a man kept from a move he wanted trusts you less.`),
      T.bids.map(bidRow)],
    asks.length > 0 && h('p.hint', {}, `${nameText(asks)} ${asks.length === 1 ? 'has' : 'have'} asked to leave, but no club bid for ${asks.length === 1 ? 'him' : 'them'} this window.`),
    T.loans.length > 0 && [
      h('h4', {}, 'Loans'),
      h('p.hint', {}, 'The director would lend these youngsters to a weaker club abroad for next season, where they would play more: they come back in the summer, changed by those minutes. They go when the season starts unless you keep them.'),
      T.loans.map(loanRow)],
    loans.length > 0 && [h('h4', {}, 'Out on loan'), h('ul.loans', {}, loans.map(([id, L]) => h('li', {}, h('b', {}, nm(id)), ` at ${L.club}${lgAt(L.club)} ${L.s === c.idx ? 'this' : 'next'} season, back in the summer.`)))],
  ];
}
/** January's window (or July's in a calendar-year league) above the week's squad: a line that opens the card. */
function januaryCard(c) {
  const T = c.tw, bids = T.bids.filter((b) => !b.done).length;
  return h('section.side.window', {}, h('details', { open: Boolean(S.winOpen), ontoggle: (e) => { S.winOpen = e.target.open; } },
    h('summary', {}, h('b', {}, `The ${C.windowName(c)} transfer window`), ` ${c.day < C.midWindow(c).open ? `opens ${C.dateText(C.midWindow(c).open)} and runs` : 'is open'} until ${C.dateText(T.close)}: ${M.euros(C.budgetLeft(T))} to spend${bids ? `, ${plural(bids, 'offer')} for your men` : ''}.`),
    h('div.summer', {}, windowCard(c))));
}
/** Starts the next season: what the coach left open in the summer his assistant decides now. */
const nextButton = (c) => h('div.bar.wrap', {}, h('button.go', { onclick: () => { const moving = Boolean(c.move); C.nextSeason(D, c); Object.assign(S, { opp: null, match: null, matchFid: null, after: null, open: null, sopen: null, winOpen: null }); if (moving) return openCareer(c); saveCareer(); drawRecord(); render(); scrollTo(0, 0); } }, c.move ? `Start at ${c.move.club}` : 'Start the next season'));
function squadList(c) {
  const f = C.forecast(D, c), plan = c.phase === 'plan', rest = new Set(c.rest.map(Number));
  // a man away with his country for part of the days before the match trains with them, so there is nothing to rest
  const nfDay = C.nextFixture(c)?.day ?? c.day, awayWeek = (ps) => Boolean(ps.duty && ps.duty.from <= nfDay && ps.duty.back > c.day);
  const labels = T.labels(D, c.team.formation), xi = labels.map((l) => c.team.slots[l]), bench = c.team.bench.filter(Boolean);
  const rank = (id) => (xi.includes(id) ? xi.indexOf(id) : bench.includes(id) ? 11 + bench.indexOf(id) : 99);
  // the injury risk shows only when it is up, with its band; the card says why
  const risk = (id) => { const r = C.riskOf(D, c, id, f.players); return r && r.band !== 'low' ? [', injury risk ', h(`b.band-${RISK[r.band]}`, {}, r.band)] : ''; };
  // his mood only when it is worth a look: confidence off normal, trust low, your word to him
  const mood = (c, id) => { const ps = c.players[id], w = C.confWord(ps.conf); return [w === 'normal' ? '' : `, ${w === 'low' ? 'low on confidence' : 'flying'}`, ps.trust < 0.45 ? ', unhappy with you' : '', c.promises.some((x) => x.id === id) ? ', has your word' : '']; };
  const row = (p) => {
    const ps = c.players[p.id], open = S.open === p.id;
    const now = C.freshShown(C.freshAt(ps, c.now)), ko = C.freshShown(f.fresh[p.id] ?? 1), at = labels[xi.indexOf(p.id)];
    // name the slot only when he plays out of his usual place (the board warns about it too)
    const m = Object.entries(p.pos).sort((a, b) => b[1] - a[1])[0]?.[0], r = at ? `in the eleven${m !== at && T.fit(D, at, p) < 0.85 ? ` at ${at}` : ''}` : bench.includes(p.id) ? 'on the bench' : '';
    return h(`div.srow${open ? '.open' : ''}`, {},
      h('button.link.sname', { 'aria-expanded': String(open), onclick: () => { S.open = open ? null : p.id; render(); } }, h('b', {}, p.name), h('small', {}, [m, r].filter(Boolean).join(', '))),
      ps.inj ? h('span.scond', {}, h('b.band-rest', {}, 'Injured'), `: ${C.injuryName(ps.inj.k)}, back in ${ps.inj.back}`)
        : C.away(ps, c.day) ? h('span.scond', {}, h('b.band-rest', {}, 'Away'), `: ${C.dutyText(ps, c.day).replace(/^Away with /, 'with ')}`)
        : C.banOf(ps, C.nextFixture(c)?.f) ? h('span.scond', {}, h('b.band-rest', {}, 'Suspended'), `: ${C.banText(c, C.banOf(ps, C.nextFixture(c)?.f))}`)
        : h('span.scond', {}, h(`b.band-${now.band}`, {}, `${now.pct}%`), ko.pct !== now.pct && [' to ', h(`b.band-${ko.band}`, {}, `${ko.pct}%`)], `, ${C.SHARP[C.sharpIdx(ps.sharp)]}`, ps.fit < 0.99 ? `, fitness ${C.fitWord(ps.fit)}` : '', C.lagDays(ps, c.day) ? `, jet lag (${plural(C.lagDays(ps, c.day), 'day')})` : '', `, your game ${gameGrade(c, ps)}`, risk(p.id), mood(c, p.id), C.dutyText(ps, c.day) ? `; ${C.dutyText(ps, c.day).replace(/^Called/, 'called')}` : ''),
      plan && !ps.inj && !awayWeek(ps) && h(`button.rest${rest.has(p.id) ? '.on' : ''}`, { 'aria-pressed': String(rest.has(p.id)), onclick: () => { c.rest = rest.has(p.id) ? c.rest.filter((id) => Number(id) !== p.id) : [...c.rest, p.id]; saveCareer(); render(); } }, rest.has(p.id) ? 'Resting' : 'Rest'),
      open && condCard(c, p));
  };
  const sq = C.squadOf(D, c).filter((p) => c.players[p.id]).sort((a, b) => rank(a.id) - rank(b.id) || b.level - a.level), on = sq.filter((p) => rank(p.id) < 99), off = sq.filter((p) => rank(p.id) === 99);
  return h('section.side.squad', {},
    h('h3.first', {}, 'Squad'),
    h('p.hint', {}, `Fresh now${plan ? ' to match day, after this plan' : ''}; sharpness; how well he knows your game, A to E; injury risk when it is up; his mood when it matters. Tap a name for more, and to talk to him.${plan ? ' Rest takes a man out of this week\'s training: fresher on match day, but no drills.' : ''}`),
    on.map(row),
    // it stays open across a tap on Rest, which draws the page again
    off.length > 0 && h('details.others', { open: S.othersOpen || off.some((p) => p.id === S.open), ontoggle: (e) => { S.othersOpen = e.target.open; } }, h('summary', {}, `Not in the matchday squad (${off.length})`), off.map(row)));
}
function inboxList(c) {
  const list = S.inboxAll ? c.inbox : c.inbox.slice(0, 8);
  return h('section.side.inbox', {},
    h('h3.first', {}, 'Inbox'),
    // the mid-season window's news opens its card while it is open
    h('ul.mail', {}, list.map((e) => h('li', {}, h('small', {}, C.inboxDate(c, e.day)), h('b', {}, e.text), e.why && h('span', {}, e.why),
      e.tw && c.tw?.key === e.tw && c.tw.kind === 'mid' && !c.live && h('button.link.inline', { type: 'button', onclick: () => { S.winOpen = true; render(); $('.window')?.scrollIntoView({ block: 'start' }); } }, 'Open the window')))),
    c.inbox.length > 8 && h('button', { onclick: () => { S.inboxAll = !S.inboxAll; render(); } }, S.inboxAll ? 'Show fewer' : `Show all ${c.inbox.length}`));
}
function tableView(c) {
  const S0 = c.season, me = c.phase === 'sacked' ? null : c.club, played = S0.fixtures.filter((f) => f.s && f.cup == null && !f.eu && !f.cc);
  const r = Math.max(-1, ...played.map((f) => f.r)), last = played.filter((f) => f.r === r), TB = C.tables(c), base = C.table(c);
  const gd = (x) => `${x > 0 ? '+' : ''}${x}`, rank = new Map(base.map((x, k) => [x.club, k + 1]));
  // the places that go up, play off or go down (v1.1 row 9), marked on the table as it stands
  const mk = C.placeMarks(D, c), MK = { up: 'Up', po: 'Play-off', dn: 'Down' }, cls = (x) => `${x.club === me ? '.me' : ''}${mk.has(x.club) ? `.${mk.get(x.club)}` : ''}`;
  const one = (rows, split) => h('table.tb', {},
    h('thead', {}, h('tr', {}, h('th.n', {}, ''), h('th.cl', {}, 'Club'), ['P', 'W', 'D', 'L'].map((x) => h('th.n', {}, x)), h('th.gd', {}, 'GD'), h('th.pts', {}, 'Pts'), h('th.form', {}, 'Form'))),
    h('tbody', {}, rows.map((x, k) => h(`tr${cls(x)}`, { title: MK[mk.get(x.club)] ?? '' }, h('td.n', {}, String(split ? rank.get(x.club) : k + 1)), h('td.cl', {}, x.club), [x.p, x.w, x.d, x.l].map((v) => h('td.n', {}, String(v))), h('td.gd', {}, gd(x.gf - x.ga)), h('td.pts', {}, String(x.pts)), h('td.form', {}, x.form.join(' '))))));
  const key = mk.size > 0 && h('p.hint.key', {}, ['up', 'po', 'dn'].filter((k) => [...mk.values()].includes(k)).map((k) => [h(`span.mk.${k}`, {}, ''), `${MK[k]} `]));
  // after extra time the score is the 120 minutes'
  const res = (f) => h(`div.res${f.h === me || f.a === me ? '.me' : ''}`, {}, h('span', {}, f.h), h('b', {}, `${f.s[0] + (f.et?.[0] ?? 0)}-${f.s[1] + (f.et?.[1] ?? 0)}${f.et ? ' aet' : ''}${f.pen ? ` (${f.pen[0]}-${f.pen[1]} pens)` : ''}`), h('span', {}, f.a));
  const split = TB.length > 1 && base.length === TB.reduce((n, t) => n + t.rows.length, 0);
  // out of work, this is the season he left: it plays on to its end, then stays (v1 QA: after 156 weeks out the page
  // still read "2027/28" as if it were now)
  const left = c.phase === 'sacked', over = left && S0.fixtures.every((f) => f.s || f.cup != null || f.eu || f.cc);
  return h('section.side.league', {},
    h('h3.first', {}, `${C.divName(D, c)}, ${S0.label}${over ? ', final table' : ''}`),
    left && h('p.hint', {}, over ? 'The season you left, played to its end.' : 'The season you left. It plays on without you.'),
    S0.note && h('p.hint', {}, S0.note),
    TB.map((t) => [t.name && h('h3.group', {}, t.name), one(t.rows, split)]),
    key,
    r >= 0 && h('details.round', {}, h('summary', {}, `Latest results, ${C.dateText(S0.rounds[r].day).replace(/^\w+ /, '')}`), last.map(res)),
    upView(c, res), otherView(c), cupView(c, res), euView(c, res), ccView(c, res));
}
/** A second tier's promotion play-offs as played (v1.1 row 9), the coach's tie first. */
function upView(c, res) {
  const S0 = c.season, st = S0.stages.find((x) => x.kind === 'up');
  if (!st?.made) return null;
  const me = c.phase === 'sacked' ? null : c.club, mine = (i) => Number(S0.ties[i].hi === me || S0.ties[i].lo === me);
  const rounds = st.ties.map((ids, k) => [k, ids]).filter(([, ids]) => ids.some((i) => S0.ties[i].fx.some((x) => S0.fixtures[x].s)));
  return h('details.round', {}, h('summary', {}, `${st.name}${rounds.length ? `, ${rounds.length} of ${st.slots.length} rounds played` : ', not started'}`),
    rounds.slice().reverse().map(([k, ids]) => [h('h3.group', {}, C.upRoundName(st, k)), ids.slice().sort((a, b) => mine(b) - mine(a)).map((i) => S0.ties[i].fx.map((x) => S0.fixtures[x]).filter((f) => f.s).map(res))]));
}
/** The other division's table as it stands (v1.1 row 9): the second tier's for a top-flight coach, the top flight's for
 * a second-tier coach. Played from the clubs' strength, its rounds in step with the coach's season. */
function otherView(c) {
  const O = C.otherTable(c.season);
  if (!O) return null;
  const gd = (x) => `${x > 0 ? '+' : ''}${x}`, played = O.rows.some((x) => x.p);
  return h('details.round', {}, h('summary', {}, `${O.name} table${O.final ? ', final' : played ? ', as it stands' : ''}`),
    h('p.hint', {}, `The ${O.div === 2 ? 'second tier' : 'top flight'}'s season, played from the clubs' strength in step with yours.`),
    h('table.tb', {}, h('thead', {}, h('tr', {}, h('th.n', {}, ''), h('th.cl', {}, 'Club'), ['P', 'W', 'D', 'L'].map((x) => h('th.n', {}, x)), h('th.gd', {}, 'GD'), h('th.pts', {}, 'Pts'))),
      h('tbody', {}, O.rows.map((x, k) => h('tr', {}, h('td.n', {}, String(k + 1)), h('td.cl', {}, x.club), [x.p, x.w, x.d, x.l].map((v) => h('td.n', {}, String(v))), h('td.gd', {}, gd(x.gf - x.ga)), h('td.pts', {}, String(x.pts)))))));
}
/** The cup: each round played, the coach's tie first. */
function cupView(c, res) {
  const S0 = c.season, K0 = S0.cup;
  if (!K0) return null;
  const done = K0.rounds.filter((R) => R.ties.length && R.ties.every((i) => S0.ties[i].w));
  const me = c.phase === 'sacked' ? null : c.club, mine = (i) => S0.ties[i].hi === me || S0.ties[i].lo === me;
  return h('details.round', {}, h('summary', {}, `${K0.name}${K0.winner ? `: won by ${K0.winner}` : done.length ? `, ${done.at(-1).name.toLowerCase()} played` : ', not started'}`),
    // the player's line about the cup from the pack (a save's season kept the old sourcing notes, with their P and E),
    // and the final's ground (v1 QA: "Final: null." where none is announced)
    h('p.hint', {}, [C.cupSay(D, S0.league), `Final: ${K0.venue ?? 'the ground is not announced yet'}.`].filter(Boolean).join(' ')),
    done.slice().reverse().map((R) => [h('h3.group', {}, R.name), R.ties.slice().sort((a, b) => mine(b) - mine(a)).map((i) => S0.ties[i].fx.map((x) => S0.fixtures[x]).filter((f) => f.s).map(res))]));
}
/** The European cup when his club is in it: the league phase's table in its three parts (the top 8 to the round of 16,
 * 9th to 24th to the play-offs, the rest out) and each knockout round played, his tie first. */
function euView(c, res) {
  const S0 = c.season, U = S0.eu, me = c.phase === 'sacked' ? null : c.club;
  if (!U || !U.clubs.includes(c.club)) return null;
  const tb = C.euTableOf(c), md = Math.max(0, ...tb.map((r) => r.p)), gd = (x) => `${x > 0 ? '+' : ''}${x}`;
  const one = (rows, from) => h('table.tb', {},
    h('thead', {}, h('tr', {}, h('th.n', {}, ''), h('th.cl', {}, 'Club'), h('th.n', {}, 'P'), h('th.gd', {}, 'GD'), h('th.pts', {}, 'Pts'))),
    h('tbody', {}, rows.map((x, k) => h(`tr${x.club === me ? '.me' : ''}`, {}, h('td.n', {}, String(from + k + 1)), h('td.cl', {}, x.club), h('td.n', {}, String(x.p)), h('td.gd', {}, gd(x.gf - x.ga)), h('td.pts', {}, String(x.pts))))));
  const rounds = U.ties.map((ids, k) => [k, ids.map((i) => S0.ties[i])]).filter(([, ts]) => ts.some((T) => T.fx.some((x) => S0.fixtures[x].s)));
  const mine = (T) => Number(T.hi === me || T.lo === me);
  // once the league phase is over, where it left his club (v1.1 QA sweep 2: 'after 8 of 8 matchdays' until the
  // knockouts' first night)
  const r = tb.findIndex((x) => x.club === c.club) + 1, over = md === U.lp.length && r > 0 ? `, league phase over: ${C.ordinal(r)}, ${r <= 8 ? 'into the round of 16' : r <= 24 ? 'into the knockout play-offs' : 'out'}` : null;
  const where = U.winner ? `: won by ${U.winner}` : rounds.length ? `, ${C.EU_ROUNDS[rounds.at(-1)[0]]}` : over ?? (md ? `, league phase after ${md} of ${U.lp.length} matchdays` : ', not started');
  return h('details.round', {}, h('summary', {}, `${U.name}${where}`),
    h('p.hint', {}, `${U.clubs.length} clubs in one table, ${U.lp.length} matches each against different clubs. The top 8 go straight to the round of 16; 9th to 24th play off for the other 8 places; then two legs a round, and the final is one match${U.venue ? ` in ${U.venue}` : ''}.`),
    md > 0 && [[0, 8, 'Into the round of 16'], [8, 24, 'Into the knockout play-offs'], [24, tb.length, 'Out']].map(([a, b, name]) => [h('h3.group', {}, name), one(tb.slice(a, b), a)]),
    rounds.slice().reverse().map(([k, ts]) => [h('h3.group', {}, cap(C.EU_ROUNDS[k])), ts.slice().sort((a, b) => mine(b) - mine(a)).map((T) => T.fx.map((x) => S0.fixtures[x]).filter((f) => f.s).map(res))]));
}
/** The continental cups outside Europe his club is in (v1.1 row 12): each stage made, its tables (groups, the ACL's
 * West and East, the Leagues Cup's two leagues) and its knockout rounds as played, his tie first; his run in words. */
function ccView(c, res) {
  const me = c.phase === 'sacked' ? null : c.club, gd = (x) => `${x > 0 ? '+' : ''}${x}`;
  return C.ccView(c).map((V) => {
    const played = V.stages.filter((s) => s.tables?.some((t) => t.rows.some((r) => r.p)) || s.ties.some((T) => T.legs.some((f) => f.s)));
    const last = played.at(-1);
    const one = (rows) => h('table.tb', {},
      h('thead', {}, h('tr', {}, h('th.n', {}, ''), h('th.cl', {}, 'Club'), h('th.n', {}, 'P'), h('th.gd', {}, 'GD'), h('th.pts', {}, 'Pts'))),
      h('tbody', {}, rows.map((x, k) => h(`tr${x.club === me ? '.me' : ''}`, {}, h('td.n', {}, String(k + 1)), h('td.cl', {}, x.club), h('td.n', {}, String(x.p)), h('td.gd', {}, gd(x.gf - x.ga)), h('td.pts', {}, String(x.pts))))));
    const mine = (T) => Number(T.hi === me || T.lo === me);
    return h('details.round', {}, h('summary', {}, `${V.name}${V.winner ? `: won by ${V.winner}` : last ? `, ${last.name.toLowerCase()}` : ', not started'}`),
      V.words && h('p.hint', {}, V.words),
      played.slice().reverse().map((s) => [
        s.tables ? s.tables.filter((t) => s.key !== 'groups' || t.rows.some((r) => r.club === me) || s.tables.length <= 2).map((t) => [h('h3.group', {}, `${s.name}: ${t.name}`), one(t.rows)]) : null,
        s.tables && s.key === 'groups' && s.tables.length > 2 ? h('p.hint', {}, `Your group shown; ${s.tables.length - 1} others play on the same nights.`) : null,
        s.ties.length ? [h('h3.group', {}, s.name), s.ties.slice().sort((a, b) => mine(b) - mine(a)).map((T) => T.legs.filter((f) => f.s).map(res))] : null,
      ]));
  });
}
function viewClub() {
  const c = S.career, nf = C.nextFixture(c), { tb, pos, me } = standing(c), g = C.grade(c.settle), y = scrollY;
  const head = h('section.side.clubhead', {},
    h('div.bar', {}, h('h2.clubname', {}, c.phase === 'sacked' ? 'Out of work' : c.club), h('button', { onclick: () => { S.picker = true; go('club'); } }, 'Saves')),
    c.phase === 'sacked' ? h('p.sub', {}, `Last club: ${c.sacked.club ?? c.club} (${lgShort(c.league)})`) : h('p.sub', {}, `${C.divName(D, c)}, ${c.season.label}${me?.p ? `: ${C.ordinal(pos)} of ${tb.length}, ${plural(me.pts, 'point')}` : ''}`),
    c.phase !== 'sacked' && h('p.hint', {}, 'How settled your eleven are in your game: ', h(`b.g${g}`, {}, `${g}, ${C.GRADE[g]}`), '.'));
  if (c.phase === 'sacked') return main.replaceChildren(h('div.club', {}, h('div.col.wide', {}, head, sackedCard(c)), h('div.col', {}, inboxList(c), tableView(c)))), scrollTo(0, y);
  const top = c.phase === 'season-end' ? seasonCard(c) : c.phase === 'plan' ? planWeek(c, nf) : matchDay(c, nf);
  // January's window (stage 3b) under the week, between matches
  const win = c.tw?.kind === 'mid' && c.phase !== 'season-end' && !c.live && januaryCard(c);
  main.replaceChildren(h('div.club', {}, h('div.col.wide', {}, head, top, win, injuryList(c), squadList(c)), h('div.col', {}, c.phase !== 'season-end' && boardCard(c), inboxList(c), tableView(c))));
  scrollTo(0, y);
}
function viewSaves() {
  const N = (S.newCar ??= { league: D.leagues.includes('Premier League') ? 'Premier League' : D.leagues[0], club: '', slot: C.SLOTS.find((k) => !readSlot(k)) ?? 1, arm: false });
  const clubs = D.clubs.filter((x) => x.league === N.league).sort((a, b) => a.name.localeCompare(b.name));
  if (!clubs.some((x) => x.name === N.club)) N.club = clubs[0].name;
  const peek = C.newCareer(D, { league: N.league, club: N.club, seed: 1 }), lvl = clubLevel(N.club), rank = clubs.filter((x) => clubLevel(x.name) > lvl).length + 1, taken = readSlot(N.slot);
  const saves = C.SLOTS.map((k) => {
    const raw = readSlot(k);
    if (!raw) return h('div.save.empty', {}, h('span', {}, `Slot ${k}: empty`));
    const ok = canOpen(raw), here = S.career?.slot === k;
    let text = 'A save this version cannot open';
    if (ok) { const { tb, pos, me } = standing(raw.v === C.SCHEMA ? raw : C.load(D, structuredClone(raw))); text = `${lgShort(raw.league)}, ${raw.season.label}: ${raw.phase === 'sacked' ? `out of work, sacked by ${raw.sacked.club ?? raw.club}` : raw.phase === 'season-end' ? `finished ${C.ordinal(pos)}` : me.p ? `${C.ordinal(pos)} of ${tb.length} after ${plural(me.p, 'match', 'matches')}` : 'before the first match'}`; }
    return h('div.save', {}, h('div', {}, h('b', {}, ok ? raw.club : `Slot ${k}`), h('small', {}, text)),
      ok && h('button.go', { onclick: () => { if (here) { S.picker = false; return go('club'); } openCareer(C.load(D, raw)); } }, here ? 'Back to it' : 'Continue'),
      h('button', { onclick: () => {
        if (S.delArm !== k) { S.delArm = k; return render(); }
        S.delArm = null;
        localStorage.removeItem(`career:${k}`);
        if (here) { S.career = null; S.team = null; store.set('career:open', { slot: null, on: true }); }
        render();
      } }, S.delArm === k ? 'Delete for good?' : 'Delete'));
  });
  main.replaceChildren(h('section.side.saves', {},
    h('h2', {}, 'Career'),
    h('p.hint', {}, 'Take a real club through its league, week by week and season after season. You plan each week\'s training, pick the team and play your matches on the match engine; the other matches are worked out from club strength.'),
    h('h3', {}, 'Your saves'),
    saves,
    h('h3', {}, 'A new career'),
    h('label.field', {}, 'League', select(D.leagues.map((x) => [x, D.lgname(x)]), N.league, (v) => { N.league = v; N.club = ''; N.arm = false; render(); })),
    h('label.field', {}, 'Club', select(clubs.map((x) => [x.name, x.name]), N.club, (v) => { N.club = v; N.arm = false; render(); })),
    h('p.hint', {}, `${N.club}: an eleven of ${lv(lvl)}, ${C.strongest(rank, clubs.length)}; a squad of ${C.squadOf(D, peek).length}. ${peek.season.label}: ${plural(peek.season.fixtures.filter((x) => x.cup == null && x.tie == null && !x.eu && !x.cc && (x.h === N.club || x.a === N.club)).length, 'league match', 'league matches')} from ${C.dateText(peek.season.rounds[0].day)}.${peek.season.note ? ` ${peek.season.note}` : ''}`),
    h('label.field', {}, 'Save in', select(C.SLOTS.map((k) => { const r = readSlot(k); return [String(k), r ? `Slot ${k}: ${r.club ?? 'old save'} (replaces it)` : `Slot ${k}: empty`]; }), String(N.slot), (v) => { N.slot = Number(v); N.arm = false; render(); })),
    h('div.bar.wrap', {},
      S.career && h('button', { onclick: () => { S.picker = false; go('club'); } }, 'Back'),
      h('button.go', { onclick: () => {
        if (taken && !N.arm) { N.arm = true; return render(); }
        S.newCar = null;
        openCareer(C.newCareer(D, { league: N.league, club: N.club, slot: N.slot }));
      } }, taken && N.arm ? `Replace ${taken.club ?? 'the old save'}? Tap again` : `Take charge of ${N.club}`))));
}

// ---------- the two games ----------
/** Each game keeps its own page state, so a friendly's opponent never leaks into a career's fixture, or back. */
const FRESH = () => ({ step: 'team', sel: null, opp: null, oppMode: 'ai', oppLevel: 'even', oppLeague: '', oppClub: 'Real Madrid', venue: 'neutral', match: null, matchFid: null, report: null, replay: null, counted: false, mode: undefined, phase: undefined, manSel: null, filters: { q: '', league: '', club: '', pos: '', sort: 'level' }, more: null, moreFor: null, after: null, picker: false, open: null });
const parked = {};
function openCareer(c, show = true) {
  // a career opened or a club taken over: the old club's window card state does not carry over
  Object.assign(S, FRESH(), { career: c, team: c.team, step: 'club', winOpen: null, sopen: null });
  c.team.board ??= {};
  saveCareer();
  drawRecord();
  if (show) go('club');
}
function setGame(mode) {
  if (!D || mode === S.game) return;
  if (S.mode) S.mode.playing = false; // a match left running would play on behind the other game's page
  parked[S.game] = Object.fromEntries(Object.keys(FRESH()).concat('team').map((k) => [k, S[k]]));
  S.game = mode;
  if (parked[mode]) Object.assign(S, parked[mode]);
  else if (mode === 'friendly') { Object.assign(S, FRESH(), { team: friendlyTeam() }); S.sel = firstGap(S.team); } else {
    const o = store.get('career:open', null), raw = o?.slot ? readSlot(o.slot) : null;
    if (canOpen(raw)) openCareer(C.load(D, raw), false); else Object.assign(S, FRESH(), { career: null, team: null, step: 'club' });
  }
  store.set('career:open', { slot: S.career?.slot ?? store.get('career:open', null)?.slot ?? null, on: mode === 'career' });
  drawRecord();
  go(S.step);
}

// ---------- shell ----------
function go(step) {
  S.step = step;
  render();
  scrollTo(0, 0);
  if (step === 'match') fitPitch();
}
function render() {
  warmSoon(); // a page drawn on the way to a match: the AI coach starts its trial matches a second later
  close3d(); // a view drawn again starts its 3D afresh; the old one lets go of its GPU memory
  const car = S.game === 'career';
  if (!car && S.step === 'club') S.step = 'team';
  for (const b of document.querySelectorAll('[data-game]')) { const on = b.dataset.game === S.game; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  for (const b of document.querySelectorAll('#steps button')) {
    const st = b.dataset.step, on = st === S.step;
    // a career has its club instead of a choice of opponent; with no save open there is only the club
    b.hidden = car ? st === 'opponent' || (!S.career && st !== 'club') : st === 'club';
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  }
  if (car) {
    if (!S.career || S.picker) return viewSaves();
    if (settle() && S.step === 'match') return viewResult(); // full time came while the coach was on another page
    if (S.step === 'club') return viewClub();
    if (S.career.phase === 'sacked') { S.step = 'club'; return viewClub(); } // the career is over: only its last page
    if (S.career.phase === 'season-end' && (S.step === 'opponent' || S.step === 'tactics')) { S.step = 'club'; toast('The season is over: start the next one at the club'); return render(); }
    if (S.step === 'match' && !S.match) {
      const nf = C.nextFixture(S.career);
      return main.replaceChildren(h('section.side.center', {}, h('h2', {}, 'No match on'), h('p.hint', {}, nf ? `Next: ${vsText(nf, nf.opp, false)}, ${C.dateText(nf.day, nf.hour)}.` : 'The season is over.'), h('button.go', { onclick: () => go('club') }, 'To the club')));
    }
  }
  if (S.step === 'team') viewTeam();
  else if (S.step === 'opponent') (T.isFull(D, S.team) ? viewOpponent() : need());
  else if (S.step === 'tactics') (T.isFull(D, S.team) ? viewTactics() : need());
  else viewMatch();
}
function need() { S.step = 'team'; toast('Pick all eleven first, or press Fill the gaps'); render(); }
function drawRecord() {
  const el = $('#record');
  if (S.game === 'career') {
    const c = S.career, st = c && standing(c);
    el.textContent = !c ? '' : c.phase === 'sacked' ? 'Out of work' : c.phase === 'season-end' ? `${c.season.label}: ${C.ordinal(st.pos)}` : st.me.p ? `${C.ordinal(st.pos)}, ${plural(st.me.pts, 'point')}` : c.season.label;
    return;
  }
  const r = store.get('record', [0, 0, 0]);
  // a phone header has the game switch beside it, so the record goes short there
  el.replaceChildren(...(r.some(Boolean) ? [h('span.rl', {}, `Won ${r[0]}, drew ${r[1]}, lost ${r[2]}`), h('span.rs', {}, `W${r[0]} D${r[1]} L${r[2]}`)] : []));
}
for (const b of document.querySelectorAll('#steps button')) b.addEventListener('click', () => { if (D) { S.picker = false; go(b.dataset.step); } });
for (const b of document.querySelectorAll('[data-game]')) b.addEventListener('click', () => setGame(b.dataset.game));
$('#help').addEventListener('click', () => openGuide());

/** The friendly's team as it was left (team-now), cleaned of men the pack no longer has. */
function friendlyTeam() {
  const kept = store.get('team-now', null);
  const t = kept && T.FORMATIONS.includes(kept.formation) && Array.isArray(kept.plan) ? kept : kept && T.FORMATIONS.includes(kept.formation) ? { ...T.emptyTeam(kept.name, kept.formation), slots: kept.slots, bench: kept.bench } : T.emptyTeam();
  t.board ??= {}; // teams saved before the whiteboard
  for (const [l, id] of Object.entries(t.slots)) if (!D.byId.has(id)) delete t.slots[l];
  t.bench = t.bench.map((id) => (D.byId.has(id) ? id : null));
  return t;
}
const firstGap = (t) => (T.isFull(D, t) ? null : T.labels(D, t.formation).find((l) => !t.slots[l]));
/** The debug fast-forward (window.game.career.sim): n of the coach's matches from club strength, each after his chosen week. */
function sim(n = 1) {
  const c = S.career;
  if (!c) return 0;
  if (S.mode) S.mode.playing = false;
  Object.assign(S, { match: null, matchFid: null, counted: false, after: null });
  const k = C.simWeeks(D, c, n);
  saveCareer();
  drawRecord();
  if (S.game === 'career') go('club');
  return k;
}

async function boot() {
  try {
    D = await loadPack();
  } catch (e) {
    $('#loading').textContent = e instanceof NeedKey ? `Can't open the player list: ${e.message}. Use the full link you were given.` : `The player list did not load (${e.message}). Reload the page.`;
    return;
  }
  S.team = friendlyTeam();
  S.sel = firstGap(S.team);
  window.game = { S, D, career: { C, sim } };
  if (store.get('career:open', null)?.on) setGame('career');
  else {
    drawRecord();
    go('team');
  }
  if (!guideSeen()) openGuide({ first: true }); // a browser's first visit: what each step does, once
}
boot();
