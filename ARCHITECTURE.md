# Krikbuzz Live — Architecture

A mobile-first React match centre with an Express API, a native WebSocket hub, and SQLite. The server serves the built app, the REST API, and the WebSocket hub on the same port. One simulated T20 match (`demo`, India vs Australia) advances one ball every 150 ms when a delivery is due.

## 1. System diagram

```mermaid
flowchart LR
    subgraph Client["Browser (mobile-first React)"]
        C1["React SPA (Vite)"]:::client
        C2["Service worker + offline cache"]:::client
        C3["Web Push (wicket alerts)"]:::client
        C4["Speech recognition (voice Q&A)"]:::client
    end

    subgraph Server["Single Node process (port 4100)"]
        S1["Express REST API /api"]:::server
        S2["WebSocket hub /ws"]:::server
        S3["T20 simulator tick (150 ms)"]:::server
        S4["AI: commentary, answers, recaps, moderation"]:::server
        S5["Web Push notifications"]:::server
    end

    subgraph Storage["Local filesystem (persistent disk)"]
        D1[("(SQLite, WAL mode)")]:::db
        D2[("krikbuzz.json legacy import")]:::db
    end

    subgraph Optional["Optional production add-ons"]
        R1[("Redis pub/sub")]:::opt
    end

    C1 <==>|HTTPS, JSON, cookie session| S1
    C1 <==>|WSS, ordered ball frames| S2
    C3 <==>|VAPID subscribe / notify| S5
    S1 <-->|accounts, picks, chat, throttles| D1
    S3 -->|commit ball snapshot, settle predictions| D1
    S3 -->|enrich commentary after commit| S4
    S1 -->|questions and chat moderation| S4
    S4 -->|approved commentary and recaps| D1
    S5 -->|wicket push| C3
    S2 -.->|wake peers, drain ball + event log| R1
    S3 -->|after commit| S2
    S1 -->|serve static app shell| C1
    C2 -->|offline reload, last game cache| C1

    classDef client fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px;
    classDef server fill:#fff3e0,stroke:#ef6c00,stroke-width:2px;
    classDef db fill:#e3f2fd,stroke:#1565c0,stroke-width:2px;
    classDef opt fill:#f3e5f5,stroke:#7b1fa2,stroke-width:1px,stroke-dasharray: 5 5;
```

### Deployment note

The app, API, and WebSocket must be served from the **same origin** so cookies and same-origin fetch work. One always-on Node instance is required because the simulator is an in-process timer; a static host alone cannot run it. Behind a reverse proxy, forward WebSocket upgrades and set `TRUST_PROXY_HOPS=1` only when exactly one trusted proxy rewrites the client IP and protocol and blocks direct access.

## 2. Component responsibilities

| Module | Responsibility |
|---|---|
| `server/index.js` | Express app, HTTP server, WebSocket hub wiring, auth middleware, all `/api` routes, 150 ms simulator tick, AI enrichment, push notification trigger |
| `server/db.js` | SQLite connection (WAL), schema, prepared queries, transactions (`BEGIN IMMEDIATE`), seed/migration from `krikbuzz.json`, snapshot/state helpers |
| `server/game.js` | Cricket domain model: teams, bowlers, outcome probabilities (`roll`), ball snapshot folding (`deliver`), next-over logic, prediction scoring (`points`) |
| `server/hub.js` | WebSocket server (`ws`), per-client cursor replay in batches of 128, ping/pong keepalive, Redis fan-out with 350 ms polling fallback, durable event log for chat/commentary recovery |
| `server/llm.js` | Provider selection (Groq, then OpenRouter-compatible), fallback on 429/outage, commentary selection from approved lines, chat moderation (local regex + provider), Q&A intent matching, innings recap highlight selection |
| `server/push.js` | VAPID key generation, push subscription validation/storage, 8-concurrent-worker notification dispatch on wickets |
| `client/src/api.js` | Fetch wrapper with `X-Krikbuzz-Session` cookie header, 10 s timeouts, WebSocket connection with exponential backoff (500 ms → 6 s), cursor-based replay, offline/watchdog handling, push subscription toggle |
| `client/src/App.jsx` | Shell: header navigation, modals (Auth, Ask, Alerts, Account, Leaders), sign-in state, expiry handling |
| `client/src/components/MatchCentre.jsx` | Scoreboard, commentary feed (with filters), scorecard tables, prediction panel, fan chat |

## 3. Data model

SQLite file at `DB_PATH` (default `server/krikbuzz.sqlite`), WAL journal mode, 3-second busy timeout.

### Tables

| Table | Key | Purpose |
|---|---|---|
| `users` | `id` PK | Fan and admin accounts. `email` unique (case-insensitive), `password_hash` (bcrypt), `name`, `role` (`fan`/`admin`). Only a digest is stored. |
| `sessions` | `digest` PK | Browser cookie sessions. `digest` = SHA-256 of the cookie value, `user_id`, `expires` (7 days). |
| `balls` | `seq` PK | Immutable delivery snapshot. One row per ball, `data` JSON. Indexed by `(game, innings, seq)`. Sequence increases across restarts, innings, and games. |
| `predictions` | `(game, innings, over, user_id)` PK | Fan over-run bucket picks (`0-5`, `6-10`, `11+`), `points` settled after the over completes. |
| `messages` | `id` PK | Fan chat. `user_id`, `user_name`, `text`, `created_at`, `sample` flag for demo messages. Last 50 served. |
| `attempts` | `(user_id, time)` | Chat rate-limit: 5 messages per rolling 10 seconds per user. |
| `limits` | `(scope, time)` | Auth rate-limit scope: `signup:ip` (5/min) and `login:ip` (10/min), `ask:user` (10/min). |
| `summaries` | `(game, innings)` PK | Innings recap: score + three highlights, generated by AI. |
| `events` | `id` PK | Durable log of non-ball events (chat, commentary, leaderboard, summary) for Redis-disconnect recovery. Trimmed every 1000 rows. |
| `subscriptions` | `endpoint` PK | Web Push subscriptions (endpoint + P-256/auth keys). Validated against known push-service hosts. |
| `config` | `key` PK | Server-generated secrets (JWT signing key unless `JWT_SECRET` is set, VAPID keys). |

### Ball snapshot shape (`balls.data`)

```json
{
  "match_id": "demo",
  "seq": 123,
  "game": 1,
  "innings": 1,
  "over": 4,
  "ball": 2,
  "legal_balls": 26,
  "over_runs": 7,
  "target": null,
  "batsman": "Rohit Sharma",
  "bowler": "Pat Cummins",
  "striker": "Rohit Sharma",
  "partner": "Shubman Gill",
  "wide": 0,
  "no_ball": 0,
  "extras": 0,
  "wicket": 0,
  "runs": 1,
  "freeHit": false,
  "total_runs": 45,
  "total_wickets": 1,
  "overs": "4.2",
  "runRate": "10.71",
  "ended": false,
  "created_at": "2026-...",
  "scoreboard": { "innings": 1, "over": "4.2", "runs": 45, "wickets": 1, "runRate": "10.71", "batting": "Australia", "bowling": "India", "target": null },
  "commentary": "..."
}
```

### Prediction scoring

Buckets are `0-5`, `6-10`, `11+`. After each over (or innings end), `points(bucket, over_runs)` awards:

- Exact bucket → **10 points**
- Neighbouring bucket → **3 points**
- Otherwise → 0

Picks for overs never played earn nothing.

## 4. Request & data flow

### Ball simulation (server-driven)

1. `setInterval` runs `tick()` every 150 ms.
2. Inside a `BEGIN IMMEDIATE` transaction: read the latest ball; if a delivery is due (≥ 2.5 s since creation), fold a new outcome via `game.deliver()` into a new snapshot, save it to `balls`, and settle predictions for completed overs.
3. Publish a `ball` WebSocket frame with the new `seq`. Clients with cursors behind the latest are replayed missed balls in order.
4. `setImmediate` enriches the ball: AI commentary (only if it differs from the server-approved default), wicket push notification, and on innings end an AI recap summary.

### Client connection

1. `GET /api/matches/demo/state` → initial ball array, chat, leaderboard, summary; cursor = last `seq`.
2. Open `WSS /ws?matchId=demo&since=<cursor>`.
3. Server replays all balls after the cursor in batches of 128, then sends `{ type: "ready" }`.
4. Live `ball` frames arrive in order; a gap (`seq !== cursor + 1`) forces a reconnect and re-replay. Commentary, chat, leaderboard, and summary frames patch the local state in place.
5. Exponential backoff reconnects on disconnect; online/offline events trigger reconnect.

### Auth

- **API clients** (non-browser): `Authorization: Bearer <JWT>`, 7-day HS256 token, returns token + user.
- **Browser clients**: `X-Krikbuzz-Session: cookie` header; server sets an opaque `kb_session` cookie (`HttpOnly`, `SameSite=Strict`, `path=/api`, secure off localhost). Seven-day expiry, SHA-256 digest stored in `sessions`.
- Signup/login are rate-limited per client IP. Passwords: ≥ 10 trimmed characters, ≤ 72 UTF-8 bytes, bcrypt cost 10.
- `POST /api/auth/logout` revokes the browser session.

### AI (LLM)

Providers are tried in order: Groq (`openai/gpt-oss-20b`), then `LLM_API_BASE`/`LLM_API_KEY` (default OpenRouter, `openai/gpt-4o-mini`). A 429 backs off that provider; 401/402/403/404 backs off for 60 s. All requests have a 3.5–5 s timeout and return a local fallback if every provider is unavailable.

- **Commentary**: model picks one of the server's approved sentences for the exact outcome and player roles; the returned line is validated against the approved list before being stored.
- **Answers (`/ask`)**: question is matched against a regex intent table (top scorer, score, wickets, run rate, overs, boundaries, last ball, current over, target). Only current-innings facts are used; unsupported questions and forecasts are refused. A model may add one supporting fact.
- **Recap**: model selects three distinct highlights from the innings facts.
- **Moderation**: local regex covers English, Hindi/Hinglish, Bengali, Tamil, Telugu, Spanish; a provider checks the rest. Local rules still run during provider outages.

## 5. Trade-offs

| Decision | Rationale | Cost / limitation |
|---|---|---|
| **Single Node process + in-process simulator** | Simplest correct ordering; no distributed consensus needed for ball sequence. | One active instance for the simulator; horizontal scale requires the two-process Redis pattern described in README (shared `DB_PATH`, `REDIS_URL`, signing settings). Not for production scale without a shared database service. |
| **SQLite (file-based, WAL)** | Zero-ops embedded database; the demo and tests run with no external infra. Backups are file copies. | Single writer; `BEGIN IMMEDIATE` serializes producers. WAL/shm files must be backed up with the main file. Not suitable for high-concurrency writes beyond the two-process demo. |
| **Same-origin API + WebSocket on one port** | Cookie session and `X-Krikbuzz-Session` header work without CORS; no token storage in localStorage for browser users. | Requires a host that supports WebSocket upgrades and persistent processes. HTTPS required in production (secure cookie). |
| **Browser session cookie instead of JWT in browser** | Keeps tokens out of JavaScript, reducing XSS theft surface. `HttpOnly`, `SameSite=Strict`. | Existing browser users must re-sign in after upgrades; non-browser clients use JWT separately. |
| **Server-approved commentary lines + model selection** | Guarantees no hallucinated player roles or scores; model only chooses phrasing. | Less varied commentary than free-form generation; model calls still cost money on every delivery even without viewers (set a spending limit on the key). |
| **Local-first moderation + optional provider** | Chat keeps working during AI outages; no chat text goes to a model unless configured. | Local regex has limited slang/context coverage; provider outages reduce coverage. |
| **Web Push with VAPID** | Native browser wicket alerts without a native app. | Requires HTTPS (or localhost) and user permission. `VAPID_SUBJECT` should be a monitored mailto before public use. |
| **Service worker + localStorage last game** | Offline reload and viewing after a successful visit. | Cache must be invalidated on new builds; offline state is read-only. |
| **Cursor-based WebSocket replay** | Clients recover from disconnects without missing balls; ordered delivery guaranteed by reconnect-on-gap. | Client must track a contiguous cursor; large gaps mean more replay traffic. |

## 6. Operational limits (from `VALIDATION.md`)

- 50-client load test: missing, duplicate, or out-of-order ball frames fail the test; max latency must be under 1,000 ms (client receive time minus server ball creation timestamp).
- Chat: 5 messages per rolling 10 seconds per user; HTTP 429 with `Retry-After`.
- Auth: 5 signups and 10 logins per rolling minute per client IP; 10 questions per rolling minute per account.
- WebSocket payload capped at 1 KB; idle sockets terminated after 15 s without pong.

## 7. Files

```
krikbuzz/
├── ARCHITECTURE.md       (this file)
├── README.md             (run, deploy, config, API reference)
├── package.json          (workspace scripts: setup, start, build, test)
├── client/               (React + Vite frontend)
│   ├── src/
│   │   ├── api.js        (fetch + WebSocket client)
│   │   ├── App.jsx       (shell, modals, auth state)
│   │   ├── index.jsx     (entry)
│   │   └── components/
│   │       ├── MatchCentre.jsx (scoreboard, feed, scorecard, predictions, chat)
│   │       └── Auth.jsx  (signup/login)
│   ├── public/           (stadium image, manifest, service worker)
│   └── vite.config.js
├── server/               (Node + Express backend)
│   ├── index.js          (app, routes, simulator tick)
│   ├── db.js             (SQLite schema and queries)
│   ├── game.js           (cricket domain model)
│   ├── hub.js            (WebSocket hub + Redis fan-out)
│   ├── llm.js            (AI providers, moderation, Q&A, recaps)
│   ├── push.js           (Web Push / VAPID)
│   ├── env.js            (.env loading with process-env override)
│   ├── metrics.js        (load-test result evaluation)
│   ├── *.test.js         (contract, guardrail, provider, API, game, metrics tests)
│   ├── krikbuzz.json     (legacy data import source, git-ignored)
│   └── package.json
├── .gitignore
└── github-actions.yml    (CI workflow, to be activated at .github/workflows/ci.yml)
```
