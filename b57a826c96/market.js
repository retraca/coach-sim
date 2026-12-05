// The transfer market's numbers and words (career stage 3b): what a man is worth, what his club asks for him, what a
// club can spend and pay, what the scouts see, how he plays and whether he would come. Pure: numbers in, numbers and
// words out (career.js rolls the dice). Sources: the local Transfermarkt dump and the pack, measured and fitted in
// ~/coach-sim-work/s3b (valuefit.py, measure.py, dist.mjs, tend.mjs) and design/unknowns/08-transfers-and-development.md;
// P published or measured, F fitted, E our estimate.

// ---------- what a man is worth ----------
/** ln(market value in euros) on level, age, position group and league (F: valuefit.py on the pack's 9,761 men with a
 * Transfermarkt value and a birth date, R² .98, residual sd .216; the base is a center back of 26 in the Allsvenskan;
 * the hinges bend the age curve at 20, 23, 26, 29 and 32). */
const FIT = { c: 16.3222, lv: 17.1142, lv2: -5.7691, age: -0.0584, hinge: [[20, -0.0409], [23, -0.0061], [26, -0.009], [29, -0.1772], [32, 0.1808]] };
const GROUP_V = { CB: 0, CM: 0.2242, DM: -0.0075, FB: -0.2437, GK: -0.4584, ST: 0.2505, W: 0.2822 };
const LEAGUE_V = {
  Allsvenskan: 0, 'Austrian Bundesliga': 0.4586, 'Brasileirão': 0.8822, Bundesliga: 1.1087, 'Czech First League': 0.1152, Ekstraklasa: -0.2402,
  Eliteserien: -0.2294, Eredivisie: 0.4697, HNL: -0.3237, 'J1 League': -0.3202, 'La Liga': 0.4726, 'Liga MX': 0.7548, 'Liga Profesional': 0.1176,
  'Ligue 1': 0.8255, MLS: 0.5134, 'Premier League': 1.2331, 'Primeira Liga': 0.4964, 'Pro League': 0.201, 'Russian Premier League': 1.0147,
  'Saudi Pro League': 1.0033, 'Scottish Premiership': 0.6223, 'Serie A': 0.819, 'Super League Greece': 0.4886, Superliga: 0.0586,
  'Swiss Super League': 0.5064, 'Süper Lig': 0.8713,
};
/** The pack's roles to the fit's groups (the source data's group field, one to one). */
const GROUP = { GK: 'GK', RCB: 'CB', LCB: 'CB', RB: 'FB', LB: 'FB', DM: 'DM', RCM: 'CM', LCM: 'CM', RW: 'W', LW: 'W', ST: 'ST' };
export function fitValue(level, age, role, league) {
  const x = level - 0.6, a = age ?? 26;
  let ln = FIT.c + FIT.lv * x + FIT.lv2 * x * x + FIT.age * (a - 26) + (GROUP_V[GROUP[role]] ?? 0) + (LEAGUE_V[league] ?? 0);
  for (const [k, b] of FIT.hinge) ln += b * Math.max(0, a - k);
  return Math.exp(ln);
}
/** How much of a man's own standing in the market (his value against the fit, from the dump) is left after t seasons:
 * .486 a season (P, design/unknowns/08: the year-to-year persistence of the value residual). Clipped to a factor of
 * 1.8 either way (E), so one odd valuation does not price a man for good; not clipped (clip false) for a man the dump
 * gives no value, whose start value is a cap (career.js unrated), not a valuation. */
export const RESID = { keep: 0.486, cap: 0.6 };
export function valueNow({ value, level0, age0, role, league0, clip = true }, { level, age, league, t }) {
  const fit = fitValue(level, age, role, league);
  if (!value) return fit;
  const r = Math.log(value / fitValue(level0, age0, role, league0)), r0 = clip ? Math.max(-RESID.cap, Math.min(RESID.cap, r)) : r;
  return fit * Math.exp(r0 * RESID.keep ** Math.max(0, t));
}

// ---------- what his club asks ----------
/** The share of his value his club asks by the seasons left on his deal after this one (E, design/unknowns/08): with
 * five it holds out for all of it, in his last season it takes what it can, out of contract he leaves for nothing;
 * in January a man in his last half season goes for a quarter. */
const LEFT = [0, 0.43, 0.73, 0.83, 0.92, 1];
export const leftShare = (left, mid = false) => (left <= 0 ? (mid ? 0.25 : 0) : LEFT[Math.min(5, left)]);
/** What a club adds for a man it relies on, by his place there (E). */
export const PREMIUM = { key: 1.3, rotation: 1, squad: 0.85, youth: 0.8, backup: 0.8 };
/** Fees scatter about .45 to .5 in log around value in the dump's transfers (P-fit, design/unknowns/08); the years
 * left and his place explain part of that, so the rest is .4 (E), two standard deviations at most. */
export const FEE_SD = 0.4;
export const priceOf = (value, left, role, z, mid = false) => value * leftShare(left, mid) * (PREMIUM[role] ?? 1) * Math.exp(FEE_SD * Math.max(-2, Math.min(2, z)));

// ---------- a club's money ----------
/** The transfer budget (E): a share of the club's wealth (its squad's summed value at the career's start) each window,
 * plus what it sells in that window; unspent money does not carry over. The real clubs' 7.9 moves a season are mostly
 * free (62.5% of transfers in 2025 were free, 18.5% for a fee: FIFA Global Transfer Report 2025, P), so about two
 * paid signings a summer. */
export const BUDGET = { summer: 0.12, mid: 0.04 };
/** Wages are bands only (E): the top earners are men worth about three times the squad's mean; a man worth more wants
 * top wages, one worth twice that is out of reach. What a man earns follows his level in the league he would play in,
 * not his transfer value, which falls with age (a star of 33 is cheap to buy, not to pay): so his measure is the value
 * of a man of his level at 27 in your league (wageOf). */
export const WAGES = { top: 2, out: 1.5 };
export const wageOf = (level, role, league) => fitValue(level, 27, role, league);
export const wageCap = (W, n = 28) => (WAGES.top * W) / n;
export const wageWord = (worth, cap) => (worth > WAGES.out * cap ? 'out' : worth > cap ? 'top' : 'fits');
/** The budget in words, by the club's wealth among its league's (rank from 1, of n). */
export const budgetWord = (rank, n) => (rank === 1 ? "the league's biggest" : rank <= Math.ceil(n / 3) ? 'a big one for the league' : rank <= Math.ceil((2 * n) / 3) ? 'about the middle of the league' : 'a modest one for the league');

// ---------- euros and prices in words ----------
export function euros(x) {
  if (!(x > 0)) return '€0';
  if (x >= 9.95e6) return `€${Math.round(x / 1e6)}M`;
  if (x >= 0.995e6) return `€${(Math.round(x / 1e5) / 10).toFixed(1).replace(/\.0$/, '')}M`;
  if (x >= 1e5) return `€${Math.round(x / 5e4) * 50}K`;
  return `€${Math.max(5, Math.round(x / 5e3) * 5)}K`;
}
/** A fee against his worth, in words. */
export const priceWord = (fee, worth) => { const r = fee / Math.max(1, worth); return r < 0.7 ? 'cheap for him' : r < 0.9 ? 'below his worth' : r <= 1.15 ? 'about his worth' : r <= 1.4 ? 'above his worth' : 'well above his worth'; };

// ---------- what the scouts see ----------
/** The scouts' level band (E): their guess is off by a point or so, and they give two points either side of it for a
 * man in your league (they see him often), three for one abroad. */
export const scoutBand = (level, abroad, z) => { const g = 100 * level + Math.max(-2, Math.min(2, z)), w = abroad ? 3 : 2; return [Math.round(g - w), Math.round(g + w)]; };
/** Abilities that stand out for each kind of player: the pack's 50th, 75th and 90th percentiles by kind (P, the pack,
 * dist.mjs), and the words for a man at or past the 75th. */
const PCT = {
  gk: { top_speed: [0.24, 0.29, 0.35], passing: [0.35, 0.41, 0.47], gk_reach: [0.5, 0.56, 0.61], gk_handling: [0.5, 0.56, 0.61], gk_distribution: [0.51, 0.56, 0.61] },
  cb: { top_speed: [0.4, 0.45, 0.5], strength: [0.57, 0.62, 0.68], jumping: [0.57, 0.62, 0.67], passing: [0.41, 0.46, 0.51], tackling: [0.6, 0.65, 0.7], heading: [0.6, 0.65, 0.7] },
  fb: { top_speed: [0.56, 0.6, 0.65], passing: [0.49, 0.53, 0.57], dribbling: [0.49, 0.53, 0.58], tackling: [0.57, 0.61, 0.65], stamina: [0.56, 0.61, 0.66] },
  w: { top_speed: [0.57, 0.62, 0.67], dribbling: [0.57, 0.62, 0.67], finishing: [0.5, 0.55, 0.61], passing: [0.5, 0.55, 0.6] },
  cm: { passing: [0.57, 0.61, 0.67], tackling: [0.49, 0.57, 0.63], scanning: [0.53, 0.59, 0.64], stamina: [0.54, 0.59, 0.64], dribbling: [0.49, 0.54, 0.6], finishing: [0.39, 0.44, 0.51] },
  f: { finishing: [0.59, 0.65, 0.7], heading: [0.54, 0.59, 0.65], strength: [0.5, 0.55, 0.61], top_speed: [0.51, 0.56, 0.61], dribbling: [0.5, 0.55, 0.61], passing: [0.42, 0.48, 0.54] },
};
const PLAYS = {
  gk: [['gk_reach', 'a shot-stopper with a long reach'], ['gk_handling', 'safe hands'], ['gk_distribution', 'good with the ball at his feet'], ['top_speed', 'quick off his line']],
  cb: [['top_speed', 'quick for a center back'], ['heading', 'strong in the air'], ['strength', 'hard to knock off the ball'], ['passing', 'a good passer from the back'], ['tackling', 'a sure tackler']],
  fb: [['top_speed', 'quick'], ['dribbling', 'takes men on'], ['passing', 'a good passer'], ['tackling', 'a sound defender'], ['stamina', 'up and down all match']],
  w: [['top_speed', 'quick'], ['dribbling', 'takes men on'], ['finishing', 'scores goals'], ['passing', 'makes chances for others']],
  cm: [['passing', 'a fine passer'], ['tackling', 'wins the ball back'], ['scanning', 'reads the game'], ['stamina', 'runs all match'], ['dribbling', 'carries the ball forward'], ['finishing', 'gets goals from midfield']],
  f: [['finishing', 'a clinical finisher'], ['heading', 'good in the air'], ['strength', 'holds the ball up'], ['top_speed', 'quick in behind'], ['dribbling', 'takes men on'], ['passing', 'brings others in']],
};
/** Habits worth a word (tendencies against his role's usual, the pack's tend order: takeon, shot_in, shot_out, cross,
 * through, long): about one man in ten has any, and their 95th percentile is about 2.5 (P, tend.mjs), so 1.3 and over
 * is a habit (1.2 for the long ball, E). */
const HABIT_WORDS = [[0, 1.3, 'dribbles a lot', 'takes men on'], [3, 1.3, 'crosses a lot', null], [2, 1.3, 'shoots from distance', null], [4, 1.3, 'looks for the through ball', null], [5, 1.2, 'plays it long', null]];
/** How he plays in a few plain words: the abilities that stand out for his kind (the two furthest past the 75th
 * percentile) and a habit if he has one; none when nothing stands out. get(k) is his ability k now. */
export function playWords(cls, get, tend) {
  const pct = PCT[cls] ?? {};
  const out = (PLAYS[cls] ?? []).map(([k, w]) => [w, (get(k) - pct[k][1]) / Math.max(0.01, pct[k][2] - pct[k][1])]).filter(([, z]) => z >= 0)
    .sort((x, y) => y[1] - x[1]).slice(0, 2).map(([w]) => w);
  if (tend && cls !== 'gk') for (const [j, at, w, dup] of HABIT_WORDS) if ((tend[j] ?? 1) >= at && out.length < 3 && !(dup && out.includes(dup))) out.push(w);
  return out;
}
/** What the coach can ask for at each place, in plain words, and the abilities (and habit) the director reads it by. */
export const PROFILES = {
  gk: [['shot', 'a shot-stopper', ['gk_reach', 'gk_handling']], ['feet', 'good with his feet', ['gk_distribution', 'passing']]],
  cb: [['quick', 'quick', ['top_speed']], ['air', 'strong in the air', ['heading', 'jumping']], ['ball', 'a ball-playing one', ['passing']]],
  fb: [['attack', 'an attacking one who gets forward', ['top_speed', 'dribbling'], 3], ['defend', 'a defensive one', ['tackling']]],
  cm: [['win', 'a ball-winner', ['tackling', 'stamina']], ['pass', 'a passer', ['passing', 'scanning']], ['run', 'a runner who carries the ball', ['stamina', 'dribbling']]],
  w: [['dribble', 'a quick one who takes men on', ['top_speed', 'dribbling'], 0], ['cross', 'a crosser', ['passing'], 3]],
  f: [['target', 'a target man', ['heading', 'strength']], ['run', 'a quick one who runs in behind', ['top_speed']], ['finish', 'a finisher', ['finishing']]],
};
/** How well he fits the profile asked for: his abilities' mean distance past his kind's median, in units of the
 * median-to-90th gap, with a bonus for the habit when the profile has one. 0 is an ordinary man of his kind. */
export function profileFit(cls, prof, get, tend) {
  const P = (PROFILES[cls] ?? []).find((x) => x[0] === prof), pct = PCT[cls] ?? {};
  if (!P) return 0;
  const z = P[2].reduce((s, k) => s + (get(k) - pct[k][0]) / Math.max(0.01, pct[k][2] - pct[k][0]), 0) / P[2].length;
  return z + (P[3] != null && tend ? Math.max(-0.5, Math.min(1, ((tend[P[3]] ?? 1) - 1) / 0.6)) : 0);
}

// ---------- whether he would come ----------
/** His answer (E): a logit from the step up or down between the clubs' elevens (gap, in level points: a third of a
 * unit a point, two at most), how far he is above your eleven (over, in points: a man more than two points better
 * looks for a bigger club, half a unit a point past two, two at most), the minutes he would expect here from your
 * depth at his place, his age, wages and a free agent's want of a club. Each term that counts gives its cause in
 * words. mins: 'start', 'rotate' or 'behind'. */
export function wouldCome({ gap, over = 0, mins, age, wage, free, club }) {
  const pro = [], con = [];
  let z = 0.3;
  const g = Math.max(-2, Math.min(2, gap / 3));
  z += g;
  if (gap >= 1.5) pro.push(`you are a step up from ${club} (your eleven ${gap.toFixed(1)} points better)`);
  else if (gap <= -1.5) con.push(`you are a step down from ${club} (your eleven ${(-gap).toFixed(1)} points worse)`);
  if (over > 2) { z -= Math.min(2, (over - 2) / 2); con.push(`he is ${over.toFixed(1)} points better than your eleven and aims higher`); }
  if (mins === 'start') { z += 1; pro.push('he would start for you'); } else if (mins === 'rotate') { z += 0.3; pro.push('he would play often'); } else { z -= 1; con.push('he would sit behind your men in his place'); }
  if (age != null && age >= 30) { z += 0.5; pro.push(`at ${age} he wants the security of a deal`); } else if (age != null && age <= 23 && mins === 'behind') { z -= 0.5; con.push(`at ${age} he wants football`); }
  if (wage === 'top') { z -= 1; con.push('he wants top wages'); }
  if (free) { z += 0.5; pro.push('he is out of contract and wants a club'); }
  const P = 1 / (1 + Math.exp(-z));
  return { P, word: P >= 0.7 ? 'very likely' : P >= 0.5 ? 'likely' : P >= 0.3 ? 'unsure' : 'unlikely', pro, con };
}
