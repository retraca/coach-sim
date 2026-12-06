// Real league formats (career stage 3c): splits, play-offs, play-outs, short tournaments, zones, conferences and the
// knockout rounds that end them. Plain data and pure functions (no DOM, no career state), unit-checked from
// careercheck.mjs. Sources are the league's 2026/27 (or calendar 2026/2027) Wikipedia season article unless a line
// says otherwise, read 5 Dec 2026 (cache: ~/coach-sim-work/s3c/research/wiki). (P) published, (E) our estimate.

/** Circle method: club 0 stays, the rest turn one place a round. Venues alternate round to round; leg 2 mirrors leg 1.
 * An odd number of clubs gives each a round off (null pairs are dropped; `byes` collects who sits out). */
export function roundRobin(clubs, legs, byes = null) {
  const a = clubs.length % 2 ? [...clubs, null] : [...clubs], n = a.length, one = [], off = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    let bye = null;
    for (let i = 0; i < n / 2; i++) {
      let x = a[i], y = a[n - 1 - i];
      if (i === 0 ? r % 2 : i % 2) [x, y] = [y, x];
      if (x && y) pairs.push([x, y]); else bye = x ?? y;
    }
    one.push(pairs);
    off.push(bye);
    a.splice(1, 0, a.pop());
  }
  const out = [];
  for (let l = 0; l < legs; l++) one.forEach((pairs, r) => { out.push(pairs.map(([x, y]) => (l % 2 ? [y, x] : [x, y]))); byes?.push(off[r]); });
  return out;
}

// ---------- who is in which group ----------
/** Argentina 2026 Apertura zones (P: the season article's group tables, AFA); Zone B is the other 15. The 2027
 * career season plays the 2026 format and zones (E: the 2027 draw is not out). */
const ARG_A = ['Estudiantes de La Plata', 'Boca Juniors', 'Vélez Sarsfield', 'Talleres', 'Independiente', 'Lanús', 'San Lorenzo', 'Unión', 'Instituto',
  'Defensa y Justicia', 'Gimnasia y Esgrima de Mendoza', 'Platense', 'Central Córdoba', "Newell's Old Boys", 'Deportivo Riestra'];
/** MLS 2027 conferences (P: the 2027 MLS season article's map) and the five divisions of six from 2027/28 (P: the
 * 2027-28 MLS season article). Pack names. */
const MLS_EAST = ['Atlanta United', 'Charlotte', 'Chicago Fire', 'Columbus Crew', 'FC Cincinnati', 'D.C. United', 'Inter Miami', 'CF Montréal', 'Nashville SC',
  'New England Revolution', 'New York City', 'New York Red Bulls', 'Orlando City SC', 'Philadelphia Union', 'Toronto'];
const MLS_DIV = [
  ['Central', ['Chicago Fire', 'FC Cincinnati', 'Columbus Crew', 'Minnesota United', 'St. Louis City SC', 'Sporting Kansas City']],
  ['Northeast', ['CF Montréal', 'New England Revolution', 'New York City', 'New York Red Bulls', 'Philadelphia Union', 'Toronto']],
  ['Northwest', ['Colorado Rapids', 'Portland Timbers', 'Real Salt Lake', 'San Jose Earthquakes', 'Seattle Sounders', 'Vancouver Whitecaps']],
  ['Southeast', ['Atlanta United', 'Charlotte', 'D.C. United', 'Inter Miami', 'Nashville SC', 'Orlando City SC']],
  ['Southwest', ['Austin', 'FC Dallas', 'Houston Dynamo', 'LA Galaxy', 'Los Angeles', 'San Diego']],
];
const split2 = (clubs, a) => [clubs.filter((x) => a.includes(x)), clubs.filter((x) => !a.includes(x))];

// ---------- the formats ----------
/** Each league's season as stages. Stage kinds:
 *  rr      everyone plays everyone `legs` times (flip: venues the other way round, a Clausura after its Apertura)
 *  groups  round robins inside fixed groups (zones, conferences); inter: the two zones' clubs with a round off meet
 *          each other, and round 6 is a whole round across the zones (Argentina)
 *  div     MLS from 2027/28: your division twice, the other 24 once, 34 rounds, one table
 *  split   after the stage before, the table splits into groups by place; each plays inside its group `legs` times,
 *          points carried (a club never finishes above a club of a higher group)
 *  ko      knockout from a table: legs per round, extra time and penalties where a round has them, else the higher seed
 *          goes through on a level aggregate
 *  po      the relegation play-off: the club at `place` (or places) against a second-tier club, two legs
 *  t: which table a stage's matches count in (a Clausura starts a new one). */
const SPLIT6 = (a, b, legs) => ({ kind: 'split', legs, groups: [[a, 6], [b, 6]] });
export const FORMATS = {
  // 33 rounds, then the top six and bottom six play each other once more: 38 (P). The 11th plays the Championship
  // play-off winner over two legs (P: SPFL rules, as in 2025/26; the opponent is E, see `po`).
  'Scottish Premiership': { stages: [{ kind: 'rr', legs: 3 }, { ...SPLIT6('Top six', 'Bottom six', 1), name: 'After the split' }], po: [11] },
  // 33 rounds, then a championship group and a relegation group of six play each other once more, points carried;
  // phase 2 from 25 April; 12th goes down, 11th plays the relegation play-off on 1 and 4 June 2027 (P).
  'Swiss Super League': { stages: [{ kind: 'rr', legs: 3 }, { ...SPLIT6('Championship group', 'Relegation group', 1), name: 'Phase 2' }], po: [11] },
  // 22 rounds, then the top and bottom six play each other twice: 32 (P); from 2026/27 points are no longer halved (P).
  'Austrian Bundesliga': { stages: [{ kind: 'rr', legs: 2 }, { ...SPLIT6('Championship round', 'Relegation round', 2), name: 'Phase 2' }] },
  // 22 rounds, then a championship round and a relegation round of six, home and away: 32, points carried (P).
  Superliga: { stages: [{ kind: 'rr', legs: 2 }, { ...SPLIT6('Championship round', 'Relegation round', 2), name: 'Phase 2' }] },
  // 30 rounds, then 1-6 and 11-16 play once more inside their group (P); 7-10 play for placing (P), once each (E: the
  // article does not give that group's format). 16th goes down; 14th and 15th play two-legged play-outs (P).
  'Czech First League': { stages: [{ kind: 'rr', legs: 2 }, { kind: 'split', name: 'Phase 2', legs: 1, groups: [['Championship group', 6], ['Placement group', 4], ['Relegation group', 6]] }], po: [14, 15] },
  // 26 rounds to 21 March 2027, then from 3 April the top four play each other twice, 5-8 twice, 9-14 twice; points
  // carried in full (P; carried for 5-8 is E, the article does not say); the last two go down (P).
  'Super League Greece': { stages: [{ kind: 'rr', legs: 2 }, { kind: 'split', name: 'Play-offs', legs: 2, groups: [['Championship play-offs', 4], ['Europe play-offs', 4], ['Relegation play-outs', 6]] }] },
  // Apertura (from 16 July 2026) and Clausura, 17 rounds each; the top eight go straight to the quarter-finals (the
  // play-in is gone from 2026/27, P); two-legged ties, 1 v 8; a quarter- or semi-final level on aggregate goes to the
  // higher seed (P: Apertura 2025 final phase, "Toluca advanced due to being the higher seeded club"); the final goes
  // to penalties (P: 2025/26, "Toluca won 9-8 on penalty kicks"), after extra time (E). No relegation since 2020 (P).
  'Liga MX': {
    stages: [
      { kind: 'rr', legs: 1, name: 'Apertura', t: 0, windows: 'partial' },
      { kind: 'ko', name: 'Apertura Liguilla', t: 0, top: 8, legs: [2, 2, 2], rounds: ['quarter-final', 'semi-final', 'final'], et: [false, false, true] },
      { kind: 'rr', legs: 1, name: 'Clausura', t: 1, flip: true, start: '01-09', windows: 'partial' },
      { kind: 'ko', name: 'Clausura Liguilla', t: 1, top: 8, legs: [2, 2, 2], rounds: ['quarter-final', 'semi-final', 'final'], et: [false, false, true] },
    ],
  },
  // Apertura (22 January to 24 May) and Clausura (from 23 July): two zones of 15, each plays its zone once plus two
  // matches across the zones: 16 (P). The top eight of each zone go to a round of 16, 1st of one zone against 8th of
  // the other (P: the 2026 bracket); single matches at the higher seed, the final at a neutral ground, extra time
  // and penalties (P). The aggregate table's last goes down (P; the relegation by average is left out).
  'Liga Profesional': {
    stages: [
      { kind: 'groups', name: 'Apertura', t: 0, legs: 1, inter: true, zones: 'arg', windows: 'partial' },
      { kind: 'ko', name: 'Apertura play-offs', t: 0, top: 8, per: 'group', legs: [1, 1, 1, 1], rounds: ['round of 16', 'quarter-final', 'semi-final', 'final'], et: [true, true, true, true], neutral: true },
      { kind: 'groups', name: 'Clausura', t: 1, legs: 1, inter: true, zones: 'arg', flip: true, start: '07-23', windows: 'partial' },
      { kind: 'ko', name: 'Clausura play-offs', t: 1, top: 8, per: 'group', legs: [1, 1, 1, 1], rounds: ['round of 16', 'quarter-final', 'semi-final', 'final'], et: [true, true, true, true], neutral: true },
    ],
  },
  'Primeira Liga': { po: [16] }, // the 16th plays Liga Portugal 2's 3rd (P)
  Bundesliga: { po: [16] }, // relegation play-offs 27 and 31 May 2027 (P); the 16th plays them (E: the long-standing rule, not in the article)
  'Russian Premier League': { po: [13, 14] }, // 13th and 14th play the First League's 4th and 3rd, two legs, penalties if needed (P)
  Eliteserien: { po: [14] }, // the 14th plays the First Division play-off winners over two legs (P)
  Allsvenskan: { po: [14] }, // the 14th plays the Superettan play-off winner (P)
};
/** MLS: 2027 is a sprint season (19 February to 8 May): 14 matches inside the conference, then the top eight of each
 * conference into a 16-club single-match knockout, MLS Cup 29-31 May (P). From 2027/28 (July to May, winter break mid
 * December to early February) five divisions of six: your division twice, the rest once, 34; the five winners and the
 * next 11 into play-offs whose first two rounds are two legs with extra time and penalties, the semi-final and MLS
 * Cup single matches (P). Who meets whom in the bracket is E (1 v 16 down the table; the sprint's inside each
 * conference). */
// the sprint fits 14 matches into 12 weeks: four midweek rounds and play through the international windows (E), so
// the play-offs end in late May as announced (P)
const MLS_SPRINT = [{ kind: 'groups', name: 'Sprint season', legs: 1, zones: 'mls', mids: 4, windows: false }, { kind: 'ko', name: 'MLS Cup play-offs', top: 8, per: 'group', same: true, legs: [1, 1, 1, 1], rounds: ['round of 16', 'quarter-final', 'conference final', 'MLS Cup'], et: [true, true, true, true], windows: false }];
const MLS_FULL = [{ kind: 'div', name: 'Regular season' }, { kind: 'ko', name: 'MLS Cup play-offs', top: 16, winners: true, legs: [2, 2, 1, 1], rounds: ['round of 16', 'quarter-final', 'semi-final', 'MLS Cup'], et: [true, true, true, true] }];

/** The stages of a league's season idx (0 = the career's first). */
export function stagesOf(league, idx = 0, legs = 2) {
  if (league === 'MLS') return (idx === 0 ? MLS_SPRINT : MLS_FULL).map((s) => ({ t: 0, ...s }));
  const f = FORMATS[league];
  const st = f?.stages ?? [{ kind: 'rr', legs }];
  return [...st.map((s) => ({ t: 0, ...s })), ...(f?.po ? [{ kind: 'po', name: 'Relegation play-off', places: f.po, legs: [2], et: [true], t: 0 }] : [])];
}
/** When a season starts, if not the league's usual date: MLS from 2027/28 starts in July (P: "July 2027"; the 17th E). */
export function startOf(league, idx, start) {
  if (league === 'MLS' && idx > 0) return [2026 + idx, 7, 17];
  const [y, m, d] = start.split('-').map(Number);
  return [y + idx, m, d];
}
/** The season's name: MLS 2027 is the sprint, then 2027/28 on. */
export function labelFor(league, idx, start) {
  const [y, m] = startOf(league, idx, start);
  return m >= 6 ? `${y}/${String((y + 1) % 100).padStart(2, '0')}` : String(y);
}
/** What the format means for the coach, in words for the season's first page. */
export function formatWords(league, idx = 0, n = 0) {
  const s = stagesOf(league, idx), ko = s.find((x) => x.kind === 'ko'), sp = s.find((x) => x.kind === 'split'), po = s.find((x) => x.kind === 'po');
  const bits = [];
  if (league === 'MLS' && idx === 0) bits.push('A sprint season: 14 matches inside your conference, then the top eight of each conference play a knockout to MLS Cup.');
  else if (league === 'MLS') bits.push('Five divisions of six: your division twice, the other 24 clubs once, one table; the division winners and the next 11 go into the play-offs.');
  else if (league === 'Liga MX') bits.push('Two short tournaments, the Apertura and the Clausura, 17 rounds each; the top eight of each go into the Liguilla, two-legged knockout ties.');
  else if (league === 'Liga Profesional') bits.push('Apertura and Clausura: two zones of 15, your zone once and two matches across the zones; the top eight of each zone go into a knockout.');
  // n clubs meeting each other legs times: (n - 1) rounds a leg, one more when n is odd (a club sits out each round)
  else if (sp) bits.push(`After ${n ? (n - 1 + (n % 2)) * s[0].legs : 'the first'} rounds the table splits: ${sp.groups.map(([g, k]) => `${g.replace(/^(?!Europe)\w/, (x) => x.toLowerCase())} (${k})`).join(', ')}, each playing ${sp.legs === 1 ? 'once' : 'twice'} more inside its group, points carried.`);
  if (po) bits.push(`The ${po.places.map(ordinal).join(' and ')} play${po.places.length > 1 ? '' : 's'} a two-legged relegation play-off against a second-tier club.`);
  return bits.join(' ');
}
/** The season end's one word on going down: what the real league does (its own note's play-off), and that the game
 *  keeps every club for now (no second tiers yet), as career.js says after a lost play-off. played: the game played
 *  the play-off this season (it needs second-tier clubs from the cup's pool). */
export function downWords(league, idx = 0, played = false) {
  // MLS has no relegation; Liga MX none since 2020 (P, above)
  if (league === 'MLS' || league === 'Liga MX') return 'No club goes down or comes up, as in the real league.';
  const po = stagesOf(league, idx).find((x) => x.kind === 'po');
  const real = `In the real league the bottom clubs go down${po ? ` and the ${po.places.map(ordinal).join(' and ')} play${po.places.length > 1 ? '' : 's'} a relegation play-off against a second-tier club` : ''}.`;
  return `${real} The game has no second tiers yet, so every club stays for now${po && played ? ', the play-off\'s losers too' : ''}.`;
}
export const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`;

// ---------- the matches of a stage ----------
/** The fixed groups of a `groups` stage. */
export function groupsOf(stage, clubs) {
  if (stage.zones === 'arg') { const [a, b] = split2(clubs, ARG_A); return [['Zone A', a], ['Zone B', b]]; }
  if (stage.zones === 'mls') { const [a, b] = split2(clubs, MLS_EAST); return [['Eastern Conference', a], ['Western Conference', b]]; }
  return [['', clubs]];
}
/** The rounds of a round-robin kind of stage: [[h, a], ...] per round, and the groups it played in.
 * order: the clubs as the table stands (split), in the dice's order otherwise. */
export function stageRounds(stage, clubs, order = clubs) {
  const flip = (rs) => (stage.flip ? rs.map((p) => p.map(([h, a]) => [a, h])) : rs);
  if (stage.kind === 'rr') return { rounds: flip(roundRobin(clubs, stage.legs)), groups: null };
  if (stage.kind === 'split') {
    let at = 0;
    const groups = stage.groups.map(([name, k]) => [name, order.slice(at, (at += k))]);
    const per = groups.map(([, g]) => roundRobin(g, stage.legs)), R = Math.max(...per.map((x) => x.length));
    return { rounds: Array.from({ length: R }, (_, r) => per.flatMap((x) => x[r] ?? [])), groups };
  }
  if (stage.kind === 'groups') {
    const groups = groupsOf(stage, clubs), byes = groups.map(() => []), per = groups.map(([, g], k) => roundRobin(g, stage.legs, byes[k]));
    const R = Math.max(...per.map((x) => x.length)), rounds = [];
    for (let r = 0; r < R; r++) {
      const pairs = per.flatMap((x) => x[r] ?? []);
      // two zones of 15: the two clubs with the round off meet each other (P: two matches across the zones)
      if (stage.inter && byes[0][r] && byes[1][r]) pairs.push(r % 2 ? [byes[1][r], byes[0][r]] : [byes[0][r], byes[1][r]]);
      rounds.push(pairs);
    }
    if (stage.inter) {
      // round 6: a whole round across the zones, each club against the club the dice paired it with (P: "in the sixth
      // round, against a second team determined by a draw"); a club never meets its first opponent across the zones twice
      const [A, B] = groups.map(([, g]) => g), met = new Set(rounds.flat().map(([h, a]) => `${h}|${a}`));
      const cross = A.map((x, i) => [x, B[(i + 3) % B.length]]).map(([x, y], i) => (met.has(`${x}|${y}`) || met.has(`${y}|${x}`) ? [x, B[(i + 4) % B.length]] : [x, y]));
      rounds.splice(5, 0, cross.map(([x, y], i) => (i % 2 ? [y, x] : [x, y])));
    }
    return { rounds: flip(rounds), groups };
  }
  if (stage.kind === 'div') return { rounds: divRounds(stage.groups ?? MLS_DIV.map(([n, g]) => [n, g.filter((x) => clubs.includes(x))])), groups: stage.groups ?? MLS_DIV };
  throw new Error(`no rounds for a ${stage.kind} stage`);
}
/** Five divisions of six, 34 rounds, every club plays every round: the ten pairs of divisions fall into five rounds
 * of K5 (each leaves one division out); in each, k = 0-5 pairs club i with club i + k of the other division, and the
 * division left out plays inside itself (its 5 pairings and one again). Four more rounds inside the divisions make it
 * twice each (6 + 4 = 10 = 2 x 5). */
function divRounds(divs) {
  const D = divs.map(([, g]) => g), n = D.length, inside = D.map((g) => roundRobin(g, 2)), used = D.map(() => 0), rounds = [];
  if (n !== 5 || D.some((g) => g.length !== 6)) return roundRobin(D.flat(), 1);
  for (let m = 0; m < 5; m++) {
    const pairs = [[(m + 1) % 5, (m + 4) % 5], [(m + 2) % 5, (m + 3) % 5]], out = m;
    for (let k = 0; k < 6; k++) {
      const r = [];
      for (const [d, e] of pairs) for (let i = 0; i < 6; i++) r.push((i + k + m) % 2 ? [D[e][(i + k) % 6], D[d][i]] : [D[d][i], D[e][(i + k) % 6]]);
      r.push(...inside[out][used[out]++]);
      rounds.push(r);
    }
  }
  for (let j = 0; j < 4; j++) rounds.push(D.flatMap((g, k) => inside[k][used[k]++]));
  return rounds;
}

// ---------- tables ----------
/** One table from played matches: points, then goal difference, goals, name. only: the clubs in it. */
export function tableFrom(clubs, fixtures) {
  const rows = new Map(clubs.map((club) => [club, { club, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] }]));
  for (const f of fixtures) {
    if (!f.s || f.tie != null) continue;
    const [x, y] = f.s, H = rows.get(f.h), A = rows.get(f.a);
    if (!H || !A) continue;
    H.gf += x; H.ga += y; A.gf += y; A.ga += x;
    for (const [row, o] of [[H, Math.sign(x - y)], [A, Math.sign(y - x)]]) {
      row.p++;
      row[o > 0 ? 'w' : o ? 'l' : 'd']++;
      row.pts += o > 0 ? 3 : o ? 0 : 1;
      row.form.push(o > 0 ? 'W' : o ? 'L' : 'D');
    }
  }
  return [...rows.values()].map((r) => ({ ...r, form: r.form.slice(-5) }))
    .sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.club.localeCompare(b.club));
}
/** The table that ranks the season: table t's matches; after a split each group stays together, the higher group's
 * clubs above (rows get g, the group's name, and its index gi). */
export function standings(season, t = null) {
  const T = t ?? season.tt ?? 0, fx = season.fixtures.filter((f) => (f.t ?? 0) === T), all = tableFrom(season.clubs, fx);
  const sp = (season.groups ?? []).find((x) => x && x.t === T && x.kind === 'split');
  if (!sp) return all;
  const at = new Map(sp.groups.flatMap(([name, g], gi) => g.map((club) => [club, [name, gi]])));
  return all.map((r) => ({ ...r, g: at.get(r.club)?.[0], gi: at.get(r.club)?.[1] ?? 0 })).sort((a, b) => a.gi - b.gi);
}
/** The season's aggregate table (every table's league matches together): Liga MX's and Argentina's year table. */
export const aggregate = (season) => tableFrom(season.clubs, season.fixtures);
/** A group's own table (zones, conferences, divisions), for the knockout's seeds and the page. */
export const groupTable = (season, T, clubs) => tableFrom(clubs, season.fixtures.filter((f) => (f.t ?? 0) === T));

// ---------- knockouts ----------
/** The seeds of a ko stage, best first: the top N of the table; per group, the groups' tops crossed (1st of one
 * against 8th of the other: seeds come A1, B1, A2, B2 ... and the bracket pairs 1 v 16); with winners, the division
 * winners first. */
export function koSeeds(stage, season, groups) {
  const T = stage.t ?? 0;
  if (stage.per === 'group' && groups) {
    const tops = groups.map(([, g]) => groupTable(season, T, g).slice(0, stage.top).map((r) => r.club));
    if (stage.same) return tops; // each group its own bracket (MLS sprint: inside the conference to its final)
    const out = [];
    for (let i = 0; i < stage.top; i++) for (const t of tops) if (t[i]) out.push(t[i]);
    return out;
  }
  const tb = standings(season, T).map((r) => r.club);
  if (stage.winners && groups) {
    const w = groups.map(([, g]) => groupTable(season, T, g)[0]?.club).filter(Boolean);
    const ranked = tb.filter((x) => w.includes(x)), rest = tb.filter((x) => !w.includes(x));
    return [...ranked, ...rest].slice(0, stage.top);
  }
  return tb.slice(0, stage.top);
}
/** First-round pairs from seeds: 1 v N, 2 v N-1 ... laid out as a bracket so 1 and 2 can only meet in the final.
 * Each pair is [higher seed, lower seed]. A bracket per group (same) joins at its final. */
export function bracket(seeds) {
  if (Array.isArray(seeds[0])) return seeds.flatMap((s) => bracket(s));
  let order = [1, 2];
  while (order.length < seeds.length) { const n = order.length * 2 + 1; order = order.flatMap((x) => [x, n - x]); }
  const out = [];
  for (let i = 0; i < order.length; i += 2) out.push([seeds[order[i] - 1], seeds[order[i + 1] - 1]]);
  return out;
}
/** The next round's pairs from the last round's winners in bracket order: neighbours meet; the better seed first. */
export const nextPairs = (winners, seedOf) => { const out = []; for (let i = 0; i < winners.length; i += 2) { const a = winners[i], b = winners[i + 1]; out.push(seedOf(a) <= seedOf(b) ? [a, b] : [b, a]); } return out; };
/** Who goes through a tie once its legs are in: aggregate (first club named the higher seed, at home in the second
 * leg or the one match), then extra time and penalties if the round has them, else the higher seed (P, Liga MX).
 * legs: the played legs as [goals of hi, goals of lo] each, with et and pen when the last went that far; pens: a level
 * tie goes to penalties (straight away when the round has no extra time). */
export function tieWinner(hi, lo, legs, { et = false, pens = false } = {}) {
  const g = legs.reduce((s, l) => [s[0] + l.s[0], s[1] + l.s[1]], [0, 0]), last = legs.at(-1);
  if (last.et) { g[0] += last.et[0]; g[1] += last.et[1]; }
  if (g[0] !== g[1]) return { w: g[0] > g[1] ? hi : lo, agg: g, how: legs.length > 1 ? 'on aggregate' : last.et ? 'after extra time' : '' };
  if (last.pen) return { w: last.pen[0] > last.pen[1] ? hi : lo, agg: g, how: 'on penalties' };
  if (!et && !pens) return { w: hi, agg: g, how: 'as the higher seed' };
  return null; // level: extra time (when the round has it) and penalties still to play
}
