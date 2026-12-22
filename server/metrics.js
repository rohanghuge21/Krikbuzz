export function evaluate(streams, start, count, recovered, errors = []) {
  const latency = [];
  let missing = 0, duplicates = 0, outOfOrder = 0;
  for (const frames of streams) {
    const seen = new Set();
    let highest = start;
    for (const { seq, ms } of frames) {
      if (seq <= start || seq > start + count) continue;
      if (seen.has(seq)) duplicates++;
      if (seq < highest) outOfOrder++;
      highest = Math.max(highest, seq);
      seen.add(seq);
      latency.push(ms);
    }
    missing += count - seen.size;
  }
  latency.sort((a, b) => a - b);
  const n = latency.length;
  const percentile = (p) => latency[Math.ceil(n * p) - 1] ?? null;
  const invalidClock = latency.some((ms) => !Number.isFinite(ms) || ms < 0);
  const max = percentile(1);
  const pass = !errors.length && !invalidClock && !missing && !duplicates && !outOfOrder
    && n > 0 && max < 1000 && recovered;
  return {
    clients: streams.length, balls: count, expected: count * streams.length, received: n,
    missing, duplicates, outOfOrder, recovered, invalidClock,
    latencyMs: {
      max, average: n ? Number((latency.reduce((a, b) => a + b, 0) / n).toFixed(2)) : null,
      p95: percentile(0.95), p99: percentile(0.99),
    },
    errors, result: pass ? 'PASS' : 'FAIL',
  };
}
