// What a coach asks for: one sentence each, with a man, a place, a count or a moment in it, never an
// amount. `k` is the engine's ask (`ask::*` in crates/sim/src/setup.rs), answer 0 is "leave it to them".
// Each answer: [engine answer, what you say, the short form for a list]. `did`: how to check it
// afterwards, from measure.js: [key, how to say it, unit, the answers it speaks for].
// No DOM.
import { ASKED, USUAL } from './usual.js';

export const MOMENTS = [
  ['with', 'When we have it', 'Where we go, and who goes with it'],
  ['lost', 'When we lose it', 'The first five seconds'],
  ['without', 'When they have it', 'Where we wait for them, and what we close'],
  ['won', 'When we win it', 'The first pass'],
  ['dead', 'Dead balls', 'Corners and goal kicks'],
];

export const ASKS = [
  { id: 'goal_kicks', k: 0, m: 'dead', ask: 'Our goal kicks', a: [[1, 'Play it short to a center back. Everyone else show.', 'Short to the center backs'], [2, 'Straight up to the striker. Squeeze up for the second ball.', 'Long to the striker, squeeze up']], did: ['gk_short', 'of our goal kicks were played short', 'pct', [1, 2]] },
  { id: 'exit', k: 1, m: 'with', ask: 'Out of our half', a: [[1, 'Let them come on to us, then play through the middle.', 'Through the middle'], [2, 'Go round them: center back, full back, winger.', 'Round them, down the sides'], [3, 'Over the top early, into the space behind.', 'Over them, early']], did: { 1: ['exit_middle', 'of our passes out went through the middle', 'pct'], 2: ['exit_wide', 'of our passes out went to the sides', 'pct'], 3: ['exit_long', 'of our passes out went over the top', 'pct'] } },
  { id: 'stay_back', k: 2, m: 'with', ask: 'Who stays behind the ball', a: [[1, 'Two center backs and the six. The full backs go.', 'Two center backs and the six'], [2, 'The far full back stays home.', 'Far full back stays'], [3, 'Both full backs stay.', 'Both full backs stay']], did: ['men_back', 'men stayed behind the ball when we were in their third', 'num', [1, 2, 3]] },
  { id: 'touchline', k: 3, m: 'with', ask: 'Who has the touchline', a: [[1, 'Wingers on the chalk. Full backs play inside.', 'Wingers wide, full backs inside'], [2, 'Full backs on the chalk. Wingers come inside.', 'Full backs wide, wingers inside']], did: { 1: ['winger_line', 'm from the touchline, our wingers in their third', 'm'], 2: ['back_line_gap', 'm from the touchline, our full backs in their third', 'm'] } },
  { id: 'wide_ball', k: 4, m: 'with', ask: 'The ball wide in their third', a: [[1, 'Cross it early, first time.', 'Cross early'], [2, 'To the byline, then pull it back.', 'Byline and cut back'], [3, 'No cross. Come back and go again.', 'No cross, go again']], did: { 1: ['crosses', 'crosses', 'n'], 2: ['cross_byline', 'of our crosses came from the byline', 'pct'], 3: ['crosses', 'crosses', 'n'] } },
  { id: 'box', k: 5, m: 'with', ask: 'When we cross, how many in the box', a: [[2, 'Two: the striker and the far winger.', 'Two in the box'], [3, 'Three: add the far eight.', 'Three in the box'], [4, 'Four: both eights arrive.', 'Four in the box'], [5, 'Five: the far full back too.', 'Five in the box']], did: ['cross_box', 'men in the box when we crossed', 'num', [2, 3, 4, 5]] },
  { id: 'shots', k: 6, m: 'with', ask: 'Who shoots from where', a: [[1, 'Only inside the box. Outside it, play again.', 'Only inside the box'], [2, 'From 20 meters if you see the goal.', '20 m with a clear view'], [3, 'On sight.', 'On sight']], did: ['shot_box', 'of our shots came from inside the box', 'pct', [1, 3]] },
  { id: 'touches', k: 7, m: 'with', ask: 'On the ball', a: [[1, 'Two touches, move it on.', 'Two touches'], [2, 'Grass in front of you? Carry it.', 'Carry it into the grass']], did: ['on_ball', 'seconds on the ball, each time', 's', [1, 2]] },
  { id: 'lost', k: 8, m: 'lost', ask: 'The moment we lose it', a: [[1, 'Hunt it. Five seconds, all of you.', 'Hunt it five seconds'], [2, 'Hunt it in their half. In ours, get behind it.', 'Hunt it in their half only'], [3, 'Everyone behind the ball first.', 'Get behind the ball first']], did: { 1: ['chasers', 'men within 10 m of the ball, 3 seconds after we lost it', 'num'], 2: ['chasers_theirs', 'men within 10 m of the ball, 3 seconds after we lost it in their half', 'num'], 3: ['behind3', 'men behind the ball 4 seconds after losing it', 'num'] } },
  { id: 'foul', k: 9, m: 'lost', ask: 'A break is on', a: [[1, 'Nearest man stops it. Take the foul in midfield.', 'Take the foul in midfield']], did: ['foul_break', 'fouls that stopped a break', 'n', [1]] },
  { id: 'meet', k: 10, m: 'without', ask: 'Where we meet them', a: [[1, 'On the edge of their box.', 'Their box'], [2, 'Twenty meters outside their box.', '20 m outside their box'], [3, 'On the halfway line. Before that, let them have it.', 'Halfway'], [4, 'Ten meters inside our half.', '10 m inside our half'], [5, 'Twenty meters outside our box.', '20 m outside our box']], did: ['press_at', 'm from our goal, where our first man got to them when they built from the back', 'm', [1, 2, 3, 4, 5]] },
  { id: 'line', k: 11, m: 'without', ask: 'Our back line, ball in their half', a: [[1, 'Up to the halfway line.', 'Up to halfway'], [2, 'Five meters behind halfway.', '5 m behind halfway'], [3, 'Ten meters behind halfway.', '10 m behind halfway']], did: ['line_high', 'm from our goal, our back line with the ball in their half', 'm', [1, 2, 3]] },
  { id: 'block', k: 12, m: 'without', ask: 'What we close', a: [[1, 'The middle. Let them have the sides.', 'Close the middle'], [2, 'Slide with the ball, side to side.', 'Slide with the ball'], [3, 'Hold our width. Nobody gets round us.', 'Hold our width']], did: ['block_width', 'm wide, our block', 'm', [1, 3]] },
  { id: 'show', k: 13, m: 'without', ask: 'The first man shows them', a: [[1, 'Outside. Trap them on the line.', 'Outside, to the line'], [2, 'Inside, into our bodies.', 'Inside']], did: ['shown_out', 'of their passes under pressure went outside', 'pct', [1, 2]] },
  { id: 'marking', k: 14, m: 'without', ask: 'Marking', a: [[1, 'Man for man, everywhere.', 'Man for man everywhere'], [2, 'Man for man in their half. In ours, zones.', 'Man for man in their half']], did: ['tight', 'm from each of their men to our nearest, ball in their half', 'm', [1, 2]] },
  { id: 'jump', k: 15, m: 'without', ask: 'The pass to their full back', a: [[1, 'The winger jumps as it leaves the foot.', 'Winger jumps on their full back']], did: ['jump', 'of passes to their full back had a man on him inside 2 seconds', 'pct', [1]] },
  { id: 'six', k: 16, m: 'without', ask: 'Their holding midfielder', a: [[1, 'Somebody sits on them. Never free.', 'Sit on their six']], did: ['on_six', 'of the time a man was within 5 m of their six', 'pct', [1]] },
  { id: 'duel', k: 17, m: 'without', ask: 'The one against one', a: [[1, 'Go and win it.', 'Go and win it'], [2, 'Stay on your feet. Hold them up.', 'Hold them up']], did: ['tackles', 'tackles tried', 'n', [1, 2]] },
  { id: 'stay_up', k: 18, m: 'without', ask: 'When we defend our box', a: [[1, 'Nobody stays up. All eleven back.', 'All back'], [2, 'The striker stays on halfway.', 'Striker stays up'], [3, 'Striker and both wingers stay.', 'Striker and wingers stay']], did: ['men_up', 'men beyond 40 m when they were in our third', 'num', [1, 2, 3]] },
  { id: 'won', k: 19, m: 'won', ask: 'The first pass after we win it', a: [[1, 'Look forward first. Go.', 'Forward, go'], [2, 'Keep it. Get out of there first.', 'Secure it'], [3, 'Won in their half, go. Won in ours, keep it.', 'Go only from their half']], did: ['gain6', 'm gained in the 6 seconds after we won it', 'm', [1, 2]] },
  { id: 'corners', k: 20, m: 'dead', ask: 'Our corners', a: [[1, 'Short.', 'Short'], [2, 'Near post.', 'Near post'], [3, 'Far post.', 'Far post']], did: { 1: ['corner_short', 'of our corners were short', 'pct'], 2: ['corner_near', 'of our corners came to the near half', 'pct'], 3: ['corner_near', 'of our corners came to the near half', 'pct'] } },
  { id: 'their_corners', k: 21, m: 'dead', ask: 'Their corners', a: [[1, 'All eleven back.', 'All back'], [2, 'One stays up.', 'One up'], [3, 'Two stay up.', 'Two up']], did: ['corner_up', 'men up at their corners', 'num', [1, 2, 3]] },
];
const CUE = { id: 'cue', k: 23, m: 'without', ask: 'What starts the press', a: [[1, 'Wait. Go when they pass backwards.', 'Their pass backwards'], [2, 'Wait. Go when it goes to the touchline.', 'Their pass to the touchline']], did: { 1: ['cue_back', 'points likelier to be on the ball 4 seconds after a backward pass than after their other passes', 'pts'], 2: ['cue_wide', 'points likelier to be on the ball 4 seconds after a pass to the touchline than after their other passes', 'pts'] } };
// the answer is one of theirs, by his place in their line-up
const FREE = { id: 'free', k: 22, m: 'without', ask: 'The man of theirs we leave on the ball', who: true, a: [], say: (n) => `Leave ${n} free. Shut everyone else.`, did: { any: ['free_share', 'of their passes were made by him', 'pct'] } };
ASKS.splice(ASKS.findIndex((a) => a.id === 'line'), 0, CUE);
ASKS.push(FREE);
export const N_ASKS = 24;
export const emptyPlan = () => Array(N_ASKS).fill(0);
export const askOf = (id) => ASKS.find((a) => a.id === id);
export const answerText = (a, v, nameOf = () => 'their man') => (a.who ? (v ? `Leave ${nameOf(v)} free` : 'Their own game') : a.a.find((x) => x[0] === v)?.[2] ?? 'Their own game');

/** The check for one answer: {key, words, unit, usual, done(value)} or null. Most teams do USUAL, teams asked for it do
 *  ASKED (askcheck.mjs, same engine). When the ask moves the number clearly (1.5 sds of one match), done is past halfway
 *  between them. When it moves it less, one match can show it was done but not that it was not. Else there is no verdict.
 *  share: the part of a match measured (a plan's own minutes, the first half); a part is noisier, its sd one match's
 *  over the square root of the share. */
export function check(a, v, share = 1) {
  const d = Array.isArray(a.did) ? (a.did[3]?.includes(v) ?? true ? a.did : null) : a.did[v] ?? a.did.any;
  if (!d) return null;
  const [key, words, unit] = d, at = ASKED[a.id]?.[v] ?? ASKED[a.id]?.any, usual = USUAL[key];
  const gap = at ? at[0] - usual : 0, sd = at ? at[1] / Math.sqrt(share) : 0, past = (x, f) => (x - usual) / gap > f;
  // asked: what teams asked this do; full: whether a whole match could give a verdict (the report's words say why not)
  return { key, words, unit, usual, asked: at?.[0], full: !!at && Math.abs(gap) > 0.6 * at[1], done: at && Math.abs(gap) > 1.5 * sd ? (x) => past(x, 0.5) : at && Math.abs(gap) > 0.6 * sd ? (x) => past(x, 1) || null : null };
}
export const show = (v, unit) => (unit === 'pct' ? `${Math.round(100 * v)}%` : unit === 'pts' ? String(Math.round(100 * v)) : unit === 'n' ? String(Math.round(v)) : unit === 's' ? v.toFixed(1) : unit === 'num' ? v.toFixed(1) : v.toFixed(0));

// measure.js keeps these as a match's totals, not averages: over part of a match they count at their rate a match
const TOTALS = new Set(['crosses', 'tackles', 'fouls', 'foul_break', 'corner_cross']);
/** What happened to each ask you gave over a part of the match (share: that part of the whole, 1 at full time):
 *  {ask, said, value, done (true, false or null: it never came up, or too little to tell)}. The text follows the
 *  answer's full stop, so it starts with a capital. */
export function report(plan, measured, nameOf, share = 1) {
  const part = share < 0.95;
  return ASKS.filter((a) => plan[a.k]).map((a) => {
    const v = plan[a.k], c = check(a, v, share), m = c && measured[c.key], rate = m && TOTALS.has(c.key) && part;
    // beside most teams' number, what teams asked this do, so a verdict can be read off the numbers (v1.1 QA: "Halfway.
    // 57 m (most teams 64)" judged No, where teams asked for halfway meet them at 49)
    const x = m && (rate ? m[0] / share : m[0]), done = m && c.done ? c.done(x) : null;
    const most = c && c.usual !== undefined ? ` (most teams ${show(c.usual, c.unit)}${c.asked != null && show(c.asked, c.unit) !== show(c.usual, c.unit) ? `, teams asked this ${show(c.asked, c.unit)}` : ''})` : '';
    // a number with no verdict says why: teams asked this play as most teams do (v1.1 QA: "Too few minutes to tell" on
    // 67 minutes of "5 m behind halfway", 45 m either way), or the gap is short of the luck of a match, or of these minutes
    const short = c?.asked != null && (x - c.usual) / (c.asked - c.usual) < 1;
    const why = done === true ? '' : done === false ? (c.asked != null ? '. Nearer what most teams do than what teams asked this do' : '') : !c.full ? `. Teams asked this play much as most teams do: ${part ? 'these minutes' : 'one match'} cannot tell your ask from their own game.`
      : c.done && short ? `. ${(x - c.usual) / (c.asked - c.usual) < 0 ? 'The other way from' : 'Not all the way to'} what teams asked this do, and within the luck of ${part ? 'these minutes' : 'one match'}: too close to tell.`
      : part ? '. Too few minutes to tell.' : '. One match is too few to tell.';
    return { ask: a, said: answerText(a, v, nameOf), text: m ? `${show(m[0], c.unit)} ${c.words}${rate ? `, ${show(x, c.unit)} a match at this rate` : ''}${most}${why}` : 'It never came up', done };
  });
}
