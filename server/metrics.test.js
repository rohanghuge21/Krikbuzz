import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from './metrics.js';

test('load report uses nearest-rank percentiles and enforces every delivery', () => {
  const frames = Array.from({ length: 100 }, (_, i) => ({ seq: i + 1, ms: i + 1 }));
  const report = evaluate([frames], 0, 100, true);
  assert.equal(report.result, 'PASS');
  assert.deepEqual(report.latencyMs, { max: 100, average: 50.5, p95: 95, p99: 99 });
  for (const ms of [-1, NaN, 1000, 1001])
    assert.equal(evaluate([[{ seq: 1, ms }]], 0, 1, true).result, 'FAIL');
  assert.equal(evaluate([frames], 0, 100, false).result, 'FAIL');
  const broken = evaluate([[frames[1], frames[0], frames[1]]], 0, 3, true);
  assert.deepEqual([broken.missing, broken.duplicates, broken.outOfOrder], [1, 1, 1]);
  assert.equal(broken.result, 'FAIL');
});
