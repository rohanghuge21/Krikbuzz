export const buckets = ['0-5', '6-10', '11+'];
export const teams = {
  India: [
    'Rohit Sharma',
    'Shubman Gill',
    'Virat Kohli',
    'Suryakumar Yadav',
    'Hardik Pandya',
    'Rishabh Pant',
    'Ravindra Jadeja',
    'Axar Patel',
    'Kuldeep Yadav',
    'Jasprit Bumrah',
    'Mohammed Siraj',
  ],
  Australia: [
    'Travis Head',
    'David Warner',
    'Mitchell Marsh',
    'Glenn Maxwell',
    'Steve Smith',
    'Tim David',
    'Matthew Wade',
    'Pat Cummins',
    'Mitchell Starc',
    'Adam Zampa',
    'Josh Hazlewood',
  ],
};
const bowlers = { India: [9, 10, 7, 8, 6], Australia: [8, 10, 7, 9, 3] };
export function roll(freeHit) {
  const n = Math.random();
  if (n < 0.025) return 'wide';
  if (n < 0.035) return 'no_ball';
  if (n < 0.087 && !freeHit) return 'wicket';
  return n < 0.32 ? 0 : n < 0.68 ? 1 : n < 0.8 ? 2 : n < 0.82 ? 3 : n < 0.95 ? 4 : 6;
}

export function nextOver(b) {
  if (!b) return { game: 1, innings: 1, over: 1 };
  if (b.ended || b.over === 20) {
    return { game: b.game + Number(b.innings === 2), innings: 3 - b.innings, over: 1 };
  }
  return { game: b.game, innings: b.innings, over: b.over + 1 };
}

// Fold one outcome into a durable snapshot. Over numbers are 1-based in the API.
export function deliver(last, outcome, now = Date.now()) {
  const start = !last || last.ended;
  const prev = start ? null : last;
  const { game, innings, over } = start || last.ball === 6 ? nextOver(last) : last;
  const batting = innings === 1 ? 'Australia' : 'India';
  const bowling = innings === 1 ? 'India' : 'Australia';
  const order = teams[batting];
  const batsman = prev?.striker ?? order[0];
  const bowler = teams[bowling][bowlers[bowling][(over - 1) % 5]];
  const target = innings === 1 ? null : start ? last.total_runs + 1 : prev.target;
  const wide = Number(outcome === 'wide');
  const no_ball = Number(outcome === 'no_ball');
  const extras = wide + no_ball;
  const wicket = Number(outcome === 'wicket');
  const runs = typeof outcome === 'number' ? outcome : 0;
  const total_runs = (prev?.total_runs ?? 0) + runs + extras;
  const total_wickets = (prev?.total_wickets ?? 0) + wicket;
  const legal_balls = (prev?.legal_balls ?? 0) + 1 - extras;
  const ball = legal_balls - 6 * (over - 1);
  const overs = Math.floor(legal_balls / 6) + '.' + (legal_balls % 6);
  const over_runs = (prev?.over === over ? prev.over_runs : 0) + runs + extras;
  const runRate = (legal_balls ? (total_runs * 6) / legal_balls : 0).toFixed(2);
  let striker = wicket ? (order[total_wickets + 1] ?? null) : batsman;
  let partner = prev?.partner ?? order[1];
  if (runs % 2) [striker, partner] = [partner, striker];
  if (ball === 6) [striker, partner] = [partner, striker];
  const ended = legal_balls === 120 || total_wickets === 10 || (target !== null && total_runs >= target);
  const seq = (last?.seq ?? 0) + 1;
  const freeHit = !!(no_ball || (wide && prev?.freeHit));
  return {
    match_id: 'demo',
    seq,
    game,
    innings,
    over,
    ball,
    legal_balls,
    over_runs,
    target,
    batsman,
    bowler,
    striker,
    partner,
    wide,
    no_ball,
    extras,
    wicket,
    runs,
    freeHit,
    total_runs,
    total_wickets,
    overs,
    runRate,
    ended,
    created_at: new Date(now).toISOString(),
    scoreboard: {
      innings,
      over: overs,
      runs: total_runs,
      wickets: total_wickets,
      runRate,
      batting,
      bowling,
      target,
    },
  };
}

export function points(bucket, runs) {
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
  return [10, 3, 0][Math.abs(buckets.indexOf(bucket) - actual)];
}
