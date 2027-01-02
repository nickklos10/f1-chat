# F1GPT

An independent Formula 1 fan app built with Next.js 15, React 19 and TypeScript. Follow a race on a second screen, compare two drivers, test an undercut, inspect a race car in 3D or ask a race engineer.

![F1GPT race car](public/hero.webp)

## Run locally

Use Node 22 or 24 and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). No API keys are required for the six telemetry replays, archive, guide, simulator, videos or 3D model. If you do not use the optional web scraper, you can set `PUPPETEER_SKIP_DOWNLOAD=true` during installation.

## Try it

| Page | What to try |
| --- | --- |
| Chat | Select 2025 and ask “Compare Norris and Verstappen”. Switch between quick answers, race engineer and beginner explanations. Use Shift+Enter for a new line. |
| Timing | Follow two cars on the map and compare speed, throttle, braking or RPM. Scrub to 02:32, ask “Who leads?” and rewind to see how the answer changes. |
| Strategy | Compare clean air and traffic, adjust the gap or pace, then copy the scenario link. The values live in the URL fragment. |
| Standings | Open Head to head and select two drivers. See championship points, wins, podiums and each shared Grand Prix. |
| Calendar | Expand a round for grid positions, gains, race times, retirement status, best laps and points. |
| 3D Garage | Drag to orbit, scroll or pinch to zoom, select Suspension to separate the wheels, or switch on airflow. |
| Videos | Play three original silent, captioned 12-second MP4s rendered from the same car. They also work without WebGL 2. |

The undercut calculator estimates the chasing car’s margin after both stops. Positive means ahead. It multiplies the fresh-tyre advantage by the number of laps before the rival stops, then subtracts the initial gap, relative pit loss and traffic delay. Both cars’ common pit loss cancels out. The model assumes constant pace and excludes tyre degradation, safety cars and changes in weather.

The car is an original Three.js concept model. Air paths illustrate the principle of airflow. They are not computed fluid dynamics. The racing artwork is AI-generated. This project has no affiliation with Formula 1 or its teams.

Search drivers and pages with Ctrl+K or ⌘K. Select a driver in Standings to inspect their points and Grand Prix finishing positions or start a comparison. The helmet artwork uses team colors and shows the selected championship rank. It is an original illustration, independent of the driver's real helmet design.

## Timing and telemetry

Open [Timing](http://localhost:3000/#timing) to detect a session. The race picker loads one five-minute telemetry recording at a time. Monza covers the 2025 Italian GP from 13:05:35 UTC. Melbourne, Suzuka, Montréal, Monte Carlo and Silverstone start at the first 2026 race start message. The separate Pit wall tab plays longer RaceHooks recordings for those five races.

Select a timing tower row or a marker to see a driver’s session, telemetry, teammate, completed sectors and notices. Season results stay collapsed until requested. In Standings, select a driver and choose an available circuit to follow that driver. For example, [follow Antonelli at Suzuka](http://localhost:3000/#timing?replay=japan&driver=ANT&view=chase).

The replay cameras use Three.js and WebGL2. Drag to orbit the 3D circuit, or switch to Chase or Onboard. These are stylized visualizations. A completed lap provides the circuit geometry. The 3D view interpolates approximate locations, projects them onto the road and smooths recorded elevation. Scenery, cars and team-colour helmets are illustrations. Timing, local questions and instruments use samples at or before the replay clock. A dash means no available sample. The brake channel indicates activation. Try “Gap between NOR and VER” or “Leclerc tyre age”.

Full live telemetry requires a subscription from [OpenF1](https://openf1.org/auth). Put `OPENF1_USERNAME` and `OPENF1_PASSWORD` in the server’s `.env.local` and restart Next.js. Alternatively set `OPENF1_ACCESS_TOKEN` and replace it when it expires. Keep credentials out of the browser. The provider and subscription terms apply to redistribution. Check rights before opening a feed to the public.

For full telemetry the browser polls `/api/timing` roughly every six seconds during a session. The display buffers ten seconds and can add up to two minutes of TV delay. Network and provider latency vary. The server requires a recent telemetry sample before reporting an active feed and backs off on rate limits. Requests are shared within a single Node process. The API sends an initial 175-second window, then overlapping updates. An unchanged snapshot returns HTTP 204. Historical playback skips live polling when selected explicitly. Position, weather and race control queries request recent changes with a full reconciliation every two minutes. For multiple workers or replicas, move upstream polling and rate limiting to a shared service first.

The extracts in `public/monza.json` and `public/telemetry/` adapt [OpenF1](https://openf1.org/) sessions 9912, 11234, 11253, 11291, 11299 and 11326 under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The importers trim and normalize nine channels and derive the track outlines, elevations and driver lists. Rebuild Monza with `node -r ts-node/register/transpile-only src/scripts/monza.cjs`, then run `node -r ts-node/register/transpile-only src/scripts/telemetry.cjs` for the other five races and all six track previews. The latter accepts a directory of cached `<session>-<channel>.json` files as an optional argument. Driver birth dates and nationalities in `src/data/driver-bios.json` come from the [Jolpica driver lists](https://api.jolpi.ca/ergast/f1/2026/drivers.json?limit=100) for 2024–26, matched by driver code.

### In-app session overview with free accounts

Open [Live feed](http://localhost:3000/#timing?live) for in-app session updates. [Recorded overview](http://localhost:3000/#timing?replay&overview) shows the same layout with the bundled Monza extract and a replay clock. A fresh full OpenF1 stream takes priority. Otherwise the server uses either or both configured sources. With no keys the live tab shows an offline notice. Fans never need provider accounts.

Configure server environment variables in `.env.local` or the host's secret settings, then restart the server. Keep them out of Git, URLs and client bundles.

| Variable | Source |
| --- | --- |
| `RACEHOOKS_CLIENT_ID` and `RACEHOOKS_CLIENT_SECRET` | [RaceHooks console API keys](https://racehooks.io/docs/authentication) after email verification |
| `F1DASH_API_KEY` | [F1Dash profile](https://f1dash.net/profile) under API Access |
| `RACEHOOKS_STREAM` | Optional. Set to `off` for snapshot-only use, including hosts without long-lived processes. |

- [RaceHooks live context](https://racehooks.io/docs/api#live-context) is polled at most once per eight seconds, within 600 requests per hour. Context requests do not use monthly deliveries. During an active session one server-side [SSE connection](https://api.racehooks.io/openapi.json) listens for the [five free channels](https://racehooks.io/docs/feeds) covering session status, track flags, laps, weather and drivers. It closes after 35 seconds without viewers. Each delivered event counts toward the free account's 5,000 monthly deliveries. Some fields may be absent until the next event. The board labels a supplied frozen classification separately.
- [F1Dash free live](https://f1dash.net/api) supplies session info, track status, race control and car coordinates in one request no more often than every 121 seconds. The location chart shows relative XY samples. The timestamp is when the server fetched them. It does not infer speed, gaps, circuit shape or race order.
- The browser checks the shared board every four seconds during a session and pauses polling when hidden. The server coalesces concurrent reads and respects rate-limit resets. In-memory quotas are per Node process. Use a single persistent instance or centralize ingestion before scaling. If one provider fails, available fields from the other remain visible. Unsupported channels stay empty.
- Confirm display rights before public distribution. [F1Dash terms](https://f1dash.net/terms) restrict redistribution without permission. [RaceHooks pricing](https://racehooks.io/pricing) describes Free as a development and testing tier. Review the [RaceHooks terms](https://racehooks.io/legal/terms) and [acceptable use rules](https://racehooks.io/legal/aup) before commercial use. No dashboard scraping or website-only sockets are used.

### Timing questions in chat

Ask “What’s happening on track right now?”, “What lap is it?”, “Is it raining?” or “Latest race control messages”. The chat router and timing board share server-side provider instances. On a cache miss a timing question can refresh the snapshot. The answer shows provider check times in UTC and opens the live board. Live questions use the current session, regardless of the selected archive year. Use the replay pit wall for the recorded playhead.

Direct lookups and supported calculations run locally. The timing tools compare deleted lap times in integer milliseconds, calculate track versus air temperature, distinguish completed laps from remaining laps and compare race-control timestamps. For interpretation the server sends the current question and a bounded timing snapshot to the configured chat model (GPT-6 Luna by default). It excludes prior turns, future replay frames and archive retrieval. If the model fails, the server returns the available board facts. The response header `X-Harness-Route` identifies the route. Missing fields, idle sessions and provider failures are reported explicitly. Earlier timing answers are filtered out of subsequent model context. The free feeds cannot determine gaps or the race leader from coordinates.

Run `npm run bench -- --cases bench/timing.json --trials 2` for repeatable checks against synthetic snapshots. No live APIs are contacted by the benchmark. In optional paid mode both baselines receive the same synthetic snapshot. The chat API ignores client-supplied timing fixtures.

## Test the pit wall on a RaceHooks recording

1. Set the server-side RaceHooks credentials above, then run `npm run replay:import` with Node 22 or newer. This reads the opening 12 minutes at most of the 2026 Canada, Australia, Japan, Great Britain and Monaco visual SSE streams. To import a subset, use e.g. `npm run replay:import -- canada japan`. It does not register or deliver webhooks. Keep request URLs out of logs because the playback host requires a short-lived token in its query string.
2. Start or restart the app. Open [Canada replay](http://localhost:3000/#timing?simulation), select a race, press play and ask “Who leads?” or “What did race control say?” Seek back to the start and ask again. Each answer is tied to the displayed time. Playback works offline from the provider after import.
3. Run `npm run replay:check` with the app on localhost (default port 3000, configurable with `PORT`). It compares both HTTP routes with the imported events at each lap change and after rewinding. This exercises the production timing router and local answers. No model, embedding or live provider call is needed.

The importer stores selected fields in ignored server files under `.racehooks/`. When other circuits lack Canada’s top-three feed, historical OpenF1 position and race-control records supplement RaceHooks. The importer checks clock alignment across at least three lap boundaries, delays historical updates by an extra second and rejects inconsistent clocks. OpenF1 is used here for recorded sessions only. Run it before building on each deployment or mount the recording privately at runtime. The replay has no effect on live timing or other viewers. The stream may end early. The UI labels the actual last captured lap, and a shorter import cannot overwrite a longer recording. The top three come from timing updates. Locations are estimates. Use Telemetry for recorded speed, throttle and brake data.

## Calendar and season archive

Calendar opens on the RaceHooks schedule and links to previous seasons’ results. Dates use UTC. Race status comes from the race session or a confirmed classification. A past date alone stays unconfirmed. With RaceHooks credentials, the server shares calendar refreshes across viewers, normally hourly and every five minutes within six hours of a race start. It retains the dated snapshot if a refresh fails. Run `npm run calendar:sync` and rebuild to update the bundled schedule for the current year. Try “When is the next race?” and “When was the 2026 Canadian Grand Prix?” in chat.


The repository includes 2024–2026 season snapshots from [Jolpica F1](https://github.com/jolpica/jolpica-f1) under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Check the [provider terms](https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md) before commercial use. The importer combines driver and constructor standings with Grand Prix classification order and strips unused fields.

Archive answers are historical. Season points include sprint points. Head-to-head counts use the published result order for Grands Prix in which both drivers appear, including retirements. They exclude sprints. The table shows season totals for drivers who changed teams.

Expand a race in Calendar to load an entire season of compact detail rows once. The browser never queries Jolpica directly. Grid gain compares starting spot to result order. A missing grid spot or zero completed laps suppresses gain. Chat can also answer “Who set the fastest lap at Monza in 2025?” from the same data.

Refresh a completed year with `node src/scripts/season.mjs 2026`. The importer respects [Jolpica rate limits](https://github.com/jolpica/jolpica-f1/blob/main/docs/rate_limits.md) with spaced calls, bounded retries and a 24-hour local cache in `.jolpica/`. Use `--refresh` to bypass the cache. An extended Retry-After stops the import. Rebuild the app after a refresh. For another year, import its generated JSON in `src/lib/seasons.ts` and review the date ranges in the guide. Run the tests after refreshing.

## Optional AI

Supported comparisons, podiums, championship questions and short definitions use the guide first, even with a model enabled. Set `OPENAI_API_KEY` in `.env.local` to stream other answers. The default model is [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) (`gpt-6-luna`). Set `OPENAI_CHAT_MODEL` to override it. Without a key, or when the provider fails before the first chunk, the API returns a labeled built-in guide for supported questions. The guide uses keyword matching and the season archive. It cannot answer arbitrary follow-ups.

For optional semantic retrieval, configure `ASTRA_DB_NAMESPACE`, `ASTRA_DB_COLLECTION`, `ASTRA_DB_API_ENDPOINT` and `ASTRA_DB_APPLICATION_TOKEN` alongside the OpenAI key. The collection should contain text and 1,536-dimensional vectors from text-embedding-3-small. The existing `npm run seed` script reads environment variables or `.env`, creates a new collection and uses billable embeddings. Review its URLs, site permissions and costs before running.

Chat history is stored in the browser. Questions are posted to the app server. With OpenAI enabled, model requests include up to 12 recent messages within 4,800 characters and selected archive context. Optional Astra retrieval uses an embedding of the latest question. Voice input depends on browser speech recognition and may use the browser vendor’s service. Configure rate limits and spending controls before exposing a keyed endpoint publicly.

## Chat cost and quality benchmark

Run `npm run bench` for a free routing check. It skips paid calls, even when keys exist. To compare the same F1 questions against OpenAI and Claude APIs, add `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` to `.env.local` and run the following only if you intend to pay for inference.

```sh
npm run bench -- --paid --cases bench/questions.json
```

Each case makes two baseline calls and at most one candidate chat call, plus optional candidate retrieval. All models receive the same question, system instructions, archive context and answer budget. F1GPT uses the app router and may answer without a model. Edit the case file or supply your own array of questions with an archive year, required case-insensitive regex patterns in `checks`, optional `forbid` patterns and optional `mode`. Use a representative sample of real questions free of personal data. Paid mode sends every question to both providers.

### Compare hybrid answers across five recordings

After importing, run `npm run bench:replay` for the 16 Canada regressions. Use these commands for 135 distinct questions across five races, 27 per race.

```sh
npm run bench:replay -- --multi
npm run bench:replay -- --multi --paid
npm run bench:replay -- --multi --verify --check-models
```

The first command scores local routes offline and explicitly skips model questions. Paid mode reads `OPENAI_API_KEY` from the process environment. It calls GPT-5.4 once per question and the candidate model only where the app router requires it. Add `--claude` and set `ANTHROPIC_API_KEY` to include Sonnet 4.6. Run without Astra retrieval. Model calls share the same snapshot, instructions and 180-token limit. The script limits trials to two and checks a conservative $1 estimated API budget per invocation. Actual charges depend on provider pricing. Local tool answers have zero model cost. Hosting and data costs are excluded.

The final command compares public timing snapshots, routing headers and local replies with the imported data and scores deployed model answers. It can incur model charges on the public app. Without `--check-models`, verification skips public model calls. Run metered comparisons separately because public responses omit token usage. These scripted checks include paraphrases of the same tasks and regression cases. Use fresh holdouts and human review before drawing conclusions about general quality.

Review the randomized `bench-review-<id>.json` before opening `bench-results-<id>.json`. Compare each answer to the supplied reference. Set `preference` to A or B for the better answer, tie if both are satisfactory, or neither if both fail. Use `npm run bench:review -- bench-review-<id>.json` to score the pairs. The automated checks are intentionally separate from this review. Treat failed or missing calls as incomplete and keep private replay reports out of Git.

### Trials, caching and review

- Use `--trials 3` to repeat each question three times. This triples the maximum call count. The harness rotates provider order, records a hash of the cases, and reports whether every trial passed for each case. A missing trial yields null. Try `--cases bench/challenge.json` separately for false premises, stale data, exact timing and arithmetic. Keep a separate representative holdout before tuning.
- Stable instructions and season data come before changing instructions and messages. OpenAI prompt caching is automatic on eligible requests. `--claude-cache` opts into five-minute ephemeral caching for the Claude system block. Providers can skip short prompts. No padding, shared answer cache or cross-user chat history is used.
- The report counts local answers separately. The cache read fraction divides all cached input tokens by total model input. Net cache savings compare billed reads and writes with processing the same inputs at their ordinary price. A cold write can make this negative. Latency percentiles measure complete model requests, excluding guide answers.
- A paid run writes a unique `bench-results-<id>.json` and a separate shuffled `bench-review-<id>.json`. Review only the latter. Record A, B, tie or neither in each preference field. Check facts, numbers, relevance, clarity and appropriate uncertainty. Run `npm run bench:review -- bench-review-<id>.json` to score the pairs locally. Keep answer text and IDs intact. Unreviewed or unavailable pairs count as pending.
- The approach follows [OpenAI evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices), [Anthropic on trials and graders](https://www.anthropic.com/research/demystifying-evals-for-ai-agents), and prompt caching guidance from [OpenAI](https://developers.openai.com/api/docs/guides/prompt-caching) and [Anthropic](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).

The ignored `bench-results.json` includes answers, elapsed time, API-reported usage, estimated USD and check failures per case. Each ratio divides total candidate cost by one baseline’s total. A ratio of 0.10 meets the price target on that workload. Missing calls or usage prevent a complete comparison. Check the answers side by side for factual accuracy, reasoning, relevance and clarity before making a quality claim. Regex checks alone can miss false claims.

Default assumptions in USD per million tokens follow. Verify prices against [OpenAI](https://developers.openai.com/api/docs/pricing) and [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) before drawing conclusions.

| Model variable | Default | Rate prefix | Input | Cached input | Output |
| --- | --- | --- | ---: | ---: | ---: |
| OPENAI_CHAT_MODEL | gpt-6-luna | F1 | 0.10 | 0.01 | 0.50 |
| OPENAI_BASE_MODEL | gpt-5.4 | OPENAI_BASE | 2.50 | 0.25 | 15 |
| CLAUDE_BASE_MODEL | claude-sonnet-4-6 | CLAUDE_BASE | 3 | 0.30 | 15 |

For a custom model supply all three prices using its rate prefix plus `_INPUT_USD`, `_CACHED_USD` and `_OUTPUT_USD`. The five-minute Claude write rate defaults to `CLAUDE_BASE_WRITE_USD=3.75`. Supply this rate too when changing the Claude model. Embeddings default to `EMBEDDING_INPUT_USD=0.02`. Estimates exclude hosting, databases, data subscriptions and consumer chat plans. Choose models compatible with Chat Completions or Claude Messages. GPT-6 Luna and GPT-5.2 through GPT-5.9 use max_completion_tokens and reasoning effort none. Other legacy Chat Completions models use temperature 0.2 and max_tokens.

## Checks

```sh
npm test
npm run lint
npm run build
npm start
```

The tests use Node’s test runner and simulated OpenAI, Anthropic and live OpenF1 responses. They do not require paid services.
