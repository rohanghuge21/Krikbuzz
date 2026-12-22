import { roll } from '../../shared/roll.mjs';

const trials = 2048;

// Reuse a fixed set of possible futures so a replay never changes on refresh.
// Each trial records the score after each legal ball and at each wicket.
// The earlier of those stops is the final score for the remaining resources.
function futures(seed) {
  const scores = new Uint16Array(trials * 121);
  const wickets = new Uint8Array(trials * 11).fill(120);
  const protectedFirst = new Uint8Array(trials);
  function draw() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < trials; i++) {
    let runs = 0, lost = 0, legal = 0, free = false;
    while (legal < 120) {
      const outcome = roll(free, draw());
      if (outcome === 'wide' || outcome === 'no_ball') {
        runs++;
        if (outcome === 'no_ball') free = true;
        continue;
      }
      legal++;
      if (outcome === 'wicket') {
        // On an initial free hit this would be a dot instead. Skip that wicket.
        if (legal === 1) protectedFirst[i] = 1;
        if (lost < 11) wickets[i * 11 + lost++] = legal;
      } else {
        runs += outcome;
      }
      scores[i * 121 + legal] = runs;
      free = false;
    }
  }
  return (i, balls = 120, left = 10, free = false) => {
    if (!left || !balls) return 0;
    const stop = wickets[i * 11 + left - 1 + (free ? protectedFirst[i] : 0)];
    return scores[i * 121 + Math.min(stop, balls)];
  };
}

let first, second;
export function winChances(ball) {
  if (ball.innings === 2 && ball.ended) {
    const margin = ball.total_runs - (ball.target - 1);
    return { india: margin > 0 ? 100 : 0, australia: margin < 0 ? 100 : 0, tie: margin === 0 ? 100 : 0 };
  }
  first ??= futures(92746);
  second ??= futures(303081);
  let wins = 0, ties = 0;
  const chasing = ball.innings === 2;
  const balls = 120 - ball.legal_balls;
  const left = 10 - ball.total_wickets;
  for (let i = 0; i < trials; i++) {
    const australia = chasing ? ball.target - 1 : ball.total_runs + first(i, balls, left, ball.freeHit);
    const india = chasing ? ball.total_runs + second(i, balls, left, ball.freeHit) : second(i);
    if (india > australia) wins++;
    if (india === australia) ties++;
  }
  // Round cumulative boundaries to keep the three displayed percentages at 100.
  const india = Math.round(wins * 100 / trials);
  const australia = 100 - Math.round((wins + ties) * 100 / trials);
  return { india, australia, tie: 100 - india - australia };
}
