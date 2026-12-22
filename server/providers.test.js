import test from 'node:test';
import assert from 'node:assert/strict';

test('Groq is primary and its rate limit falls back to OpenRouter with separate credentials', async (t) => {
  const env = { GROQ_API_KEY: 'groq-test', LLM_API_KEY: 'router-test', LLM_API_BASE: '' };
  for (const [name, value] of Object.entries(env)) {
    const original = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    });
  }
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([new URL(url).hostname, options.headers.Authorization]);
    if (calls.length === 2) return new Response('', { status: 429, headers: { 'retry-after': '60' } });
    return Response.json({ choices: [{ message: { content: 'OK' } }] });
  });
  const { moderateText } = await import('./llm.js');
  for (let n = 0; n < 3; n++) assert.equal(await moderateText('What a match!'), false);
  assert.deepEqual(calls, [
    ['api.groq.com', 'Bearer groq-test'],
    ['api.groq.com', 'Bearer groq-test'],
    ['openrouter.ai', 'Bearer router-test'],
    ['openrouter.ai', 'Bearer router-test'],
  ]);
});
