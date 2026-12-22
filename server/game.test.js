import test from 'node:test';
import assert from 'node:assert/strict';
import { deliver, nextOver, points } from './game.js';
import { askMatch, summary, lines } from './llm.js';

test('strike, illegal deliveries, over totals and wickets', () => {
  let b = deliver(null, 1);
  assert.equal(b.batsman, 'Travis Head');
  assert.equal(b.striker, 'David Warner');
  b = deliver(b, 'no_ball');
  b = deliver(b, 'wide');
  assert.equal(b.freeHit, true);
  assert.equal(b.overs, '0.1');
  assert.equal(b.runRate, '18.00');
  for (const n of [4, 'wicket', 1, 0, 2]) b = deliver(b, n);
  assert.equal(b.total_wickets, 1);
  assert.equal(b.over_runs, 10);
  assert.equal(b.overs, '1.0');
  assert.equal(b.striker, 'Mitchell Marsh');
  assert.equal(deliver(b, 'wide').over_runs, 1);
  assert.equal(deliver(b, 'wide').overs, '1.0');
  assert.deepEqual(
    [5, 6, 10, 11].map((n) => points('0-5', n)),
    [10, 3, 3, 0],
  );
  assert.deepEqual(
    [5, 6, 10, 11].map((n) => points('11+', n)),
    [0, 3, 3, 10],
  );
});
test('all out, chase and new game', () => {
  let b;
  for (let i = 0; i < 10; i++) b = deliver(b, 'wicket');
  assert.equal(b.ended, true);
  assert.deepEqual(nextOver(b), { game: 1, innings: 2, over: 1 });
  b = deliver(b, 'wide');
  assert.equal(b.ended, true);
  assert.equal(b.target, 1);
  b = deliver(b, 4);
  assert.equal(b.game, 2);
  assert.equal(b.total_runs, 4);
  assert.equal(b.seq, 12);
});
test('innings-wide factual answers and exactly three highlights', async () => {
  const rows = [];
  for (const n of [6, 6, 'wicket', ...Array(117).fill(0)]) {
    const b = deliver(rows.at(-1), n);
    b.commentary = lines(b)[0];
    rows.push(b);
  }
  assert.equal(rows.at(-1).ended, true);
  assert.match(await askMatch('Who is the top scorer?', rows), /Travis Head.*12/);
  assert.match(await askMatch('What is the score in 2040?', rows), /can’t answer/);
  assert.equal((await summary(rows)).highlights.length, 3);
});
