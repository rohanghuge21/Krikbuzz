# Krikbuzz validation

## Realtime

A local run of `npm run test:load` on Windows with Node 24.12.0 used a fresh SQLite in-memory database. All 50 clients were continuously connected. The simulator generated 12 consecutive live deliveries beginning at sequence 179. No external AI or Redis service was configured.

| Measurement | Observed |
| --- | ---: |
| Expected and received | 600 / 600 |
| Missing / duplicate / out of order | 0 / 0 / 0 |
| Mean | 15.10 ms |
| P95 | 39 ms |
| P99 | 48 ms |
| Maximum | 52 ms |
| Replayed after disconnect | 3 |
| First live ball after replay | In sequence |
| Every delivery below 1,000 ms | Pass |

The extra replay probe is excluded from the latency distribution. The local result measures the application and loopback network. Public performance depends on the hosting service and network. Repeat the [acceptance test](README.md#realtime-acceptance-test) against the deployed URL using synchronized clocks.

## Automated checks

All 13 server tests, the production build and the local Edge browser checks passed. The [GitHub Actions workflow](https://github.com/rohanghuge21/Krikbuzz/actions/workflows/ci.yml) builds from both lockfiles, runs the unit, HTTP, WebSocket and integration suites, exercises the local load test and checks browser flows. The browser job captures desktop and mobile screenshots.

The provider tests use simulated responses and outages. The browser test covers offline reload, navigation, signup, session persistence, predictions, chat, match questions and logout. Real provider quality, voice input and delivery to a physical push device require separate checks. The optional two-process test uses a dedicated broker configured through `TEST_REDIS_URL`.
