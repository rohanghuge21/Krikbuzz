import test from 'node:test';
import assert from 'node:assert/strict';
import { deliver, roll } from './game.js';
import { describeBall, languages } from '../client/src/commentary.js';
import { winChances } from '../client/src/probability.js';

test('win estimates are stable, respond to match resources and resolve all results', () => {
  const first = deliver(null, 1);
  const start = winChances(first);
  assert.deepEqual(winChances({ ...first }), start);
  assert(start.australia > 40 && start.australia < 60);
  assert(winChances({ ...first, total_runs: 45 }).australia > start.australia);
  const chase = { ...first, innings: 2, target: 161, total_runs: 80, legal_balls: 60 };
  const mid = winChances(chase);
  assert.equal(mid.australia + mid.india + mid.tie, 100);
  assert(winChances({ ...chase, total_wickets: 9 }).india < mid.india);
  assert(winChances({ ...chase, legal_balls: 90 }).india < mid.india);
  assert(winChances({ ...chase, total_runs: 120 }).india > mid.india);
  for (const [total_runs, winner] of [[159, 'australia'], [160, 'tie'], [161, 'india']]) {
    const result = winChances({ ...chase, ended: true, total_runs });
    assert.equal(result[winner], 100);
    assert.equal(result.australia + result.india + result.tie, 100);
  }
  assert.equal(roll(true, 0.06), 0);
  assert.equal(roll(false, 0.06), 'wicket');
});

test('each commentary language covers every outcome and preserves player roles', () => {
  for (const outcome of [0, 1, 2, 3, 4, 6, 'wide', 'no_ball', 'wicket']) {
    const ball = { ...deliver(null, outcome), commentary: 'Server line' };
    assert.equal(describeBall(ball, 'en'), ball.commentary);
    assert.equal(describeBall(ball, 'unknown'), ball.commentary);
    for (const language of Object.keys(languages).filter((l) => l !== 'en')) {
      for (const seq of [1, 2]) {
        const text = describeBall({ ...ball, seq }, language);
        assert.doesNotMatch(text, /Server line|undefined|[{}]/);
        assert.match(text, language === 'ta' ? /\p{Script=Tamil}/u : /\p{Script=Devanagari}/u);
        if (outcome === 'wicket') {
          assert.match(text, /Head/);
          assert.match(text, /Bumrah/);
        }
        if (outcome === 6) assert.doesNotMatch(text, /Bumrah/);
      }
    }
  }
});
