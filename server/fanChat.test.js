import test from 'node:test';
import assert from 'node:assert/strict';
import { demoReaction } from './fanChat.js';
import { deliver } from './game.js';

test('demo chat reacts at least every second ball and pauses while fans are chatting', () => {
  const dot = deliver(null, 0, 10000);
  assert.equal(demoReaction(dot), undefined);
  const next = deliver(dot, 0, 13000);
  assert(demoReaction(next)?.text);
  const six = deliver(null, 6, 15000);
  assert.match(demoReaction(six).text, /six/i);
  assert.match(demoReaction(deliver(null, 'wicket')).text, /Head/);
  const fan = { sample: 0, created_at: new Date(5001).toISOString() };
  assert.equal(demoReaction(six, fan), undefined);
  assert(demoReaction({ ...six, created_at: new Date(15001).toISOString() }));
  assert(demoReaction({ ...six, created_at: new Date(15001).toISOString() }, fan));
  const prior = demoReaction(six);
  const reaction = demoReaction(six, { sample: 1, user_name: prior.name, text: prior.text });
  assert.notEqual(reaction.text, prior.text);
  assert.notEqual(reaction.name, prior.name);
});

test('demo chat reflects a completed chase, a tie and a defended total', () => {
  const final = { ...deliver(null, 0), innings: 2, ended: true, target: 151 };
  assert.match(demoReaction({ ...final, total_runs: 152 }).text, /India/);
  assert.match(demoReaction({ ...final, total_runs: 150 }).text, /tie/);
  assert.match(demoReaction({ ...final, total_runs: 149 }).text, /Australia/);
});
