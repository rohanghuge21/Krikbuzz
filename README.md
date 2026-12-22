# Krikbuzz Live

A mobile-first React match centre with an Express API, native WebSockets and SQLite. The server serves the built app, API and WebSocket hub on the same port.

## Run locally

Use Node 24 or newer with npm. From the krikbuzz directory run

```sh
npm run setup
npm start
```

Open [localhost on port 4100](http://localhost:4100). The demo starts in an India chase, then loops through fresh T20 games with Australia batting first. Watch without an account. Sign up to make predictions, post in fan chat or ask a question. Sample messages are labelled Demo.

For client development, keep the server running and run `npm run dev` in another terminal. The Vite proxy supports both HTTP and WebSocket traffic. Set `API_TARGET` if the server uses a different port.

## Configuration

In `server/.env`, set `GROQ_API_KEY` for Groq and/or `LLM_API_KEY` for OpenRouter. Restart the server to reload. With both keys present, Groq runs first and OpenRouter can incur charges when Groq fails or reaches a rate limit. A custom LLM_API_BASE selects only that endpoint. This file is ignored by Git. A process-level GROQ_API_KEY, LLM_API_KEY or LLM_API_BASE overrides local provider configuration. Keep keys on the server. The simulator requests commentary for every new delivery even without viewers, so set a spending limit on the key.

| Variable | Purpose |
| --- | --- |
| PORT | HTTP and WebSocket port, default 4100 |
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

All routes are relative to the server. Send JSON bodies. Protected requests use `Authorization: Bearer <token>`.

| Endpoint | Result |
| --- | --- |
| GET /api/health | status ok |
| POST /api/auth/signup | email, password, name → token and user |
| POST /api/auth/login | email, password → token and user |
| GET /api/auth/me | Current user |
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

The client tracks a contiguous cursor, reconnects with backoff, and refreshes ancillary state after replay. Commentary starts with an immediate outcome-specific line. The model can replace it asynchronously with a validated paraphrase via a commentary event for the same seq. Match questions select from facts computed over the stored current innings. Unsupported questions get a refusal. An innings recap selects three distinct facts. Without a provider or on timeout, local templates, intent matching and a basic abuse filter keep the demo usable. The local filter has limited language coverage. No chat text, player data or questions go to a model unless you configure one.

## Two processes

Use two terminals on the same host with the same absolute DB_PATH, REDIS_URL and signing settings. Start one server on port 4100 and the other with PORT set to 4101. Both serve clients. Redis pub/sub signals each instance to drain the committed ball and auxiliary event logs. A 350 ms polling fallback covers dropped signals. The shared SQLite writer checks the last delivery inside the transaction to prevent a duplicate simulation. This setup is for a two-process demo. Larger deployments need a shared database service, distributed load tests and capacity planning.

## Browser features and tests

Use the production build over localhost or HTTPS. A service worker caches the app shell, while local storage keeps the last game for offline viewing. Wicket notifications require permission and a browser with Web Push. The voice button appears when speech recognition is available.

- `npm test` runs isolated scoring, authentication, chat, replay, restart, latency and simulated provider tests.
- Set TEST_REDIS_URL to a test broker before running `npm test` to exercise two instances sharing a temporary database.
- `npm run test:browser` builds the app and starts an isolated server for layout, offline reload, navigation and signed-in checks. Uses installed Edge or the Playwright BROWSER_CHANNEL you set. Screenshots go to client/desktop.png and client/mobile.png.

See [artwork notes](ARTWORK.md) for the stadium asset and generation prompt.
