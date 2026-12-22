# Krikbuzz Live

[![Krikbuzz checks](https://github.com/rohanghuge21/Krikbuzz/actions/workflows/ci.yml/badge.svg)](https://github.com/rohanghuge21/Krikbuzz/actions/workflows/ci.yml)

A mobile-first React match centre with an Express API, native WebSockets and SQLite. The server serves the built app, API and WebSocket hub on the same port.

## Run locally

Use Node 24 or newer with npm. From the krikbuzz directory run

```sh
npm run setup
npm start
```

Open [localhost on port 4100](http://localhost:4100). The demo starts in an India chase, then loops through fresh T20 games with Australia batting first. Watch without an account. Sign up to make predictions, post in fan chat or ask a question. Sample messages are labelled Demo.

For client development, keep the server running and run `npm run dev` in another terminal. The Vite proxy supports both HTTP and WebSocket traffic. Set `API_TARGET` if the server uses a different port.

## Architecture

```mermaid
flowchart LR
  Web["React match centre"] <-->|HTTPS| API["Express API and sessions"]
  Web <-->|WSS| Hub["WebSocket hub"]
  Tick["T20 simulator"] -->|Commit ball and points| DB[("SQLite WAL")]
  API <-->|Accounts, picks, chat| DB
  DB -->|Sequence replay| Hub
  Tick -->|After commit| Hub
  Tick -->|Enrich commentary| AI["Guardrails and AI providers"]
  API -->|Questions and moderation| AI
  AI -->|Approved commentary and recaps| DB
  Hub <-->|Optional wakeups| Redis["Redis pub/sub"]
  Tick -->|Wicket| Push["Web Push"]
  Push --> SW["Service worker and offline cache"]
  SW --> Web
```

## Deploy

1. Connect the repository root to a Node 24 web service with WebSocket upgrades, HTTPS and a persistent disk. Start with one always-on instance. A static host alone cannot run the simulator.
2. Use `npm run setup` for the build and `npm start` for the start command. Install dev dependencies during the build so Vite is available. The service supplies `PORT`. Set the health check to `/api/health`.
3. Set `DB_PATH` to a file on the mounted disk, for example `/data/krikbuzz.sqlite`. Make its parent writable. Store production secrets in the host's secret settings. Set a strong `ADMIN_PASSWORD` if admin access is needed. Configure an AI provider and a monitored `VAPID_SUBJECT` to demonstrate AI and push.
4. Serve the app, API and `/ws` on the same origin. Forward WebSocket upgrades. If exactly one trusted reverse proxy overwrites the forwarded client IP and protocol and prevents direct access, set `TRUST_PROXY_HOPS=1`. Keep the default for a direct connection.
5. Check the live score and sign-in flow, then run the deployed load test below from a separate machine. Confirm the game sequence survives a service restart. Keep SQLite, its sidecar files and backups private.

## Configuration

In `server/.env`, set `GROQ_API_KEY` for Groq and/or `LLM_API_KEY` for OpenRouter. Restart the server to reload. With both keys present, Groq runs first and OpenRouter can incur charges when Groq fails or reaches a rate limit. A custom LLM_API_BASE selects only that endpoint. This file is ignored by Git. A process-level GROQ_API_KEY, LLM_API_KEY or LLM_API_BASE overrides local provider configuration. Keep keys on the server. The simulator requests commentary for every new delivery even without viewers, so set a spending limit on the key.

| Variable | Purpose |
| --- | --- |
| PORT | HTTP and WebSocket port, default 4100 |
| TRUST_PROXY_HOPS | Number of trusted proxy hops for client IP and protocol. Defaults to 0. |
| DB_PATH | SQLite file. Defaults to server/krikbuzz.sqlite |
| ADMIN_PASSWORD | Creates or updates admin@krikbuzz.local. No default admin password. Signup always creates a fan. |
| JWT_SECRET | Optional signing secret. By default a random key persists in SQLite. |
| GROQ_API_KEY | Groq API key, used only for api.groq.com |
| GROQ_MODEL | Defaults to openai/gpt-oss-20b |
| LLM_API_KEY | Enables OpenRouter or another OpenAI-compatible chat completions provider |
| LLM_API_BASE | Defaults to https://openrouter.ai/api/v1. A configured local endpoint can also run without a key. |
| LLM_MODEL | Defaults to openai/gpt-4o-mini. Choose a model available at the configured endpoint. |
| REDIS_URL | Optional Redis endpoint shared by the two processes below |
| REDIS_CHANNEL | Pub/sub channel, default krikbuzz:demo |
| VAPID_SUBJECT | Contact URI for push. Set to a monitored mailto URI before public use. |

On PowerShell, for example, set `$env:ADMIN_PASSWORD` and `$env:LLM_API_KEY` in the current session before running `npm start`. Restarting without ADMIN_PASSWORD preserves an already provisioned administrator.

The default database imports legacy fan accounts, chat, predictions and archived game 0 deliveries from server/krikbuzz.json on first creation. The original file is left intact. Its old built-in administrator is intentionally excluded. Custom databases start fresh. SQLite contains private account and signing data. Keep the database and its WAL files private.

## API and delivery order

All routes are relative to the server. Send JSON bodies. API clients receive a seven-day token and send `Authorization: Bearer <token>`. Browser requests send `X-Krikbuzz-Session: cookie` on the same origin. Signup and login then return only the user and set an opaque, seven-day HttpOnly, SameSite=Strict cookie scoped to `/api`. It requires HTTPS outside localhost and loopback. Only a digest is stored in SQLite. Logout revokes this browser session. Existing browser users must sign in again after the upgrade.

New passwords require at least 10 characters after trimming, with a maximum of 72 UTF-8 bytes. Each rolling minute allows 5 signup attempts and 10 logins per client IP, and 10 questions per account. HTTP 429 includes `Retry-After` in seconds for these limits.

| Endpoint | Result |
| --- | --- |
| GET /api/health | status ok |
| POST /api/auth/signup | email, password, name → token and user |
| POST /api/auth/login | email, password → token and user |
| GET /api/auth/me | Current user |
| POST /api/auth/logout | Revoke the browser session and clear its cookie |
| GET /api/matches | Match array including next prediction coordinates |
| GET /api/matches/demo/state | Current game, recent messages, standings and latest recap |
| GET /api/matches/demo/balls?since=123 | Every delivery strictly after that sequence |
| WS /ws?matchId=demo&since=123 | Ordered ball frames, ready marker, then live events |
| POST /api/matches/demo/predictions | innings, over and bucket. Optional game protects against stale picks. |
| GET /api/matches/demo/predictions | Current fan's recent picks and results |
| GET /api/matches/demo/leaderboard | Top 100 cumulative fan totals across demo games |
| GET or POST /api/matches/demo/chat | Read the last 50 messages or post text. Five attempts per rolling 10 seconds. Abuse returns 422. |
| POST /api/matches/demo/ask | question → answer with snapshot sequence and overs |
| POST /api/matches/demo/simulate | Admin only. Advances one delivery. |

The simulator checks every 150 ms for a delivery due after 2.5 seconds. A SQLite write transaction serializes producers, commits the snapshot and settles predictions. Ball seq increases across restarts, innings and games. The over is one-based. Ball counts legal deliveries within the over. Use overs for display, and runs + extras for delivery totals. A wide or no-ball locks a new over even at zero legal balls. Exact buckets (0-5, 6-10, 11+) earn 10 points, neighbours earn 3. A partial final over settles on innings end. Picks for overs never played earn nothing.

The client tracks a contiguous cursor, reconnects with backoff, and refreshes ancillary state after replay. The initial ball never waits for AI. The model may select a different sentence from the server's approved options for the exact outcome and player roles. A commentary event updates the same sequence. Questions must match a supported current-innings intent before a model can select a related fact. All displayed answers come from computed facts. Unsupported questions are refused, including forecasts. A recap selects three distinct highlights.

Local moderation normalizes text and checks common harassment in English, Hindi, Hinglish, Bengali, Tamil, Telugu and Spanish. A configured provider checks the remaining messages. During outages the local rules still run, with limited coverage of slang and context. No chat text, player data or questions go to a model unless you configure one.

## Two processes

Use two terminals on the same host with the same absolute DB_PATH, REDIS_URL and signing settings. Start one server on port 4100 and the other with PORT set to 4101. Both serve clients. Redis pub/sub signals each instance to drain the committed ball and auxiliary event logs. A 350 ms polling fallback covers dropped signals. The shared SQLite writer checks the last delivery inside the transaction to prevent a duplicate simulation. This setup is for a two-process demo. Larger deployments need a shared database service, distributed load tests and capacity planning.

## Realtime acceptance test

```sh
npm run test:load
npm run test:load -- https://your-deployment.example 24
```

The first command starts a disposable in-memory server with AI and Redis disabled. The second accepts the public app origin and an optional number of balls (default 12, minimum 5). Run against a service you control with both clocks synchronized. The test reads the public feed and never triggers admin simulation.

After 50 sockets are ready, the test measures the same sequence range for each. A separate probe disconnects, misses at least three balls, reconnects from its cursor and checks replay through the first live ball. The HTTP match sequence independently confirms the end of the sample. The JSON report includes counts, missing, duplicate and out-of-order frames, replay recovery, mean, maximum, P95 and P99. Latencies use the client receive time minus the server's ball creation timestamp. Clock differences affect this measure. Negative or invalid latencies fail.

The process exits nonzero for missing, duplicate or reordered balls, an unexpected disconnect, replay failure, or any latency at or above 1,000 ms. See [validation results](VALIDATION.md) for the measured environment and limits.

## Bonus features and tests

Use the production build over localhost or HTTPS. A service worker caches the app shell, while local storage keeps the last game for offline viewing. Wicket notifications require permission and a browser with Web Push. The voice button appears when speech recognition is available.

- `npm test` runs isolated scoring, authentication, chat, replay, restart, latency and simulated provider tests.
- The [contract tests](server/contracts.test.js) cover HTTP payloads, errors, session revocation, throttling and WebSocket replay order. [Guardrail tests](server/guardrails.test.js) simulate bad provider output and outages.
- GitHub Actions runs the build, server tests, 50-client test and Chromium browser checks on pushes and pull requests. Screenshots are uploaded with the run.
- Open Highlights to see innings recaps and boundary or wicket filters. Try a voice question in a supported browser, allow wicket alerts on HTTPS, or reload the scorecard offline after a successful visit.
- Set TEST_REDIS_URL to a test broker before running `npm test` to exercise two instances sharing a temporary database.
- `npm run test:browser` builds the app and starts an isolated server for layout, offline reload, navigation and signed-in checks. Uses installed Edge or the Playwright BROWSER_CHANNEL you set. Screenshots go to client/desktop.png and client/mobile.png.

See [artwork notes](ARTWORK.md) for the stadium asset and generation prompt.
