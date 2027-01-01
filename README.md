# F1GPT

An independent Formula 1 fan app built with Next.js 15, React 19 and TypeScript. Follow a race on a second screen, compare two drivers, test an undercut, inspect a race car in 3D or ask a race engineer.

![F1GPT race car](public/hero.webp)

## Run locally

Use Node 22 or 24 and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). No API keys are required for the Monza timing replay, archive, guide, simulator, videos or 3D model. If you do not use the optional web scraper, you can set `PUPPETEER_SKIP_DOWNLOAD=true` during installation.

## Try it

| Page | What to try |
| --- | --- |
| Chat | Select 2025 and ask “Compare Norris and Verstappen”. Switch between quick answers, race engineer and beginner explanations. Use Shift+Enter for a new line. |
| Timing | Follow two cars on the map and compare speed, throttle, braking or RPM. Scrub to 02:32, ask “Who leads?” and rewind to see how the answer changes. |
| Strategy | Compare clean air and traffic, adjust the gap or pace, then copy the scenario link. The values live in the URL fragment. |
| Standings | Open Head to head and select two drivers. See championship points, wins, podiums and each shared Grand Prix. |
| Calendar | Expand a round to see the full result order or ask about its podium. |
| 3D Garage | Drag to orbit, scroll or pinch to zoom, select Suspension to separate the wheels, or switch on airflow. |
| Videos | Play three original silent, captioned 12-second MP4s rendered from the same car. They also work without WebGL 2. |

The undercut calculator estimates the chasing car’s margin after both stops. Positive means ahead. It multiplies the fresh-tyre advantage by the number of laps before the rival stops, then subtracts the initial gap, relative pit loss and traffic delay. Both cars’ common pit loss cancels out. The model assumes constant pace and excludes tyre degradation, safety cars and changes in weather.

The car is an original Three.js concept model. Air paths illustrate the principle of airflow. They are not computed fluid dynamics. The racing artwork is AI-generated. This project has no affiliation with Formula 1 or its teams.

## Timing and telemetry

Open [Timing](http://localhost:3000/#timing) to detect a session or [Monza replay](http://localhost:3000/#timing?replay) to play only the recording. The replay covers five minutes of the 2025 Italian GP from 13:05:35 UTC. The map uses approximate car locations. A complete lap provides the circuit trace. The brake channel indicates activation. Gaps, positions, laps and car samples arrive independently. A dash means data is unavailable. The pit wall answers supported questions locally using the clock on screen. Try “Gap between NOR and VER” or “Leclerc tyre age”.

Live access requires a subscription from [OpenF1](https://openf1.org/auth). Put `OPENF1_USERNAME` and `OPENF1_PASSWORD` in the server’s `.env.local` and restart Next.js. Alternatively set `OPENF1_ACCESS_TOKEN` and replace it when it expires. Keep credentials out of the browser. The provider and subscription terms apply to redistribution. Check rights before opening a feed to the public.

The browser polls `/api/timing` roughly every six seconds during a session. The display buffers ten seconds and can add up to two minutes of TV delay. Network and provider latency vary. The server requires a recent telemetry sample before reporting an active feed and backs off on rate limits. Requests are shared within a single Node process. For multiple workers or replicas, move upstream polling and rate limiting to a shared service first.

The included extract in `public/monza.json` adapts [OpenF1](https://openf1.org/) session 9912 under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The importer trims time ranges, normalizes fields and combines nine endpoints. Rebuild with `node -r ts-node/register/transpile-only src/scripts/monza.cjs`.

## Season archive

The repository includes 2024–2026 season snapshots from [Jolpica F1](https://github.com/jolpica/jolpica-f1) under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Check the [provider terms](https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md) before commercial use. The importer combines driver and constructor standings with Grand Prix classification order and strips unused fields.

Archive answers are historical. Season points include sprint points. Head-to-head counts use the published result order for Grands Prix in which both drivers appear, including retirements. They exclude sprints. The table shows season totals for drivers who changed teams.

Refresh a completed year with `node src/scripts/season.mjs 2026`. For another year, import its generated JSON in `src/lib/seasons.ts` and review the date ranges in the guide. Run the tests after refreshing.

## Optional AI

Supported comparisons, podiums, championship questions and short definitions use the guide first, even with a model enabled. Set `OPENAI_API_KEY` in `.env.local` to stream other answers. The default model is `gpt-4o-mini`. Use `OPENAI_CHAT_MODEL` for another compatible model. Without a key, or when the provider fails before the first chunk, the API returns a labeled built-in guide for supported questions. The guide uses keyword matching and the season archive. It cannot answer arbitrary follow-ups.

For optional semantic retrieval, configure `ASTRA_DB_NAMESPACE`, `ASTRA_DB_COLLECTION`, `ASTRA_DB_API_ENDPOINT` and `ASTRA_DB_APPLICATION_TOKEN` alongside the OpenAI key. The collection should contain text and 1,536-dimensional vectors from text-embedding-3-small. The existing `npm run seed` script reads environment variables or `.env`, creates a new collection and uses billable embeddings. Review its URLs, site permissions and costs before running.

Chat history is stored in the browser. Questions are posted to the app server. With OpenAI enabled, model requests include up to 12 recent messages within 4,800 characters and selected archive context. Optional Astra retrieval uses an embedding of the latest question. Voice input depends on browser speech recognition and may use the browser vendor’s service. Configure rate limits and spending controls before exposing a keyed endpoint publicly.

## Chat cost and quality benchmark

Run `npm run bench` for a free routing check. It skips paid calls, even when keys exist. To compare the same F1 questions against OpenAI and Claude APIs, add `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` to `.env.local` and run the following only if you intend to pay for inference.

```sh
npm run bench -- --paid --cases bench/questions.json
```

Each case makes two baseline calls and at most one candidate chat call, plus optional candidate retrieval. All models receive the same question, system instructions, archive context and answer budget. F1GPT uses the app router and may answer without a model. Edit the case file or supply your own array of questions with an archive year, required case-insensitive regex patterns in `checks`, optional `forbid` patterns and optional `mode`. Use a representative sample of real questions free of personal data. Paid mode sends every question to both providers.

The ignored `bench-results.json` includes answers, elapsed time, API-reported usage, estimated USD and check failures per case. Each ratio divides total candidate cost by one baseline’s total. A ratio of 0.10 meets the price target on that workload. Missing calls or usage prevent a complete comparison. Check the answers side by side for factual accuracy, reasoning, relevance and clarity before making a quality claim. Regex checks alone can miss false claims.

Default assumptions in USD per million tokens follow. Verify prices against [OpenAI](https://openai.com/api/pricing/) and [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) before drawing conclusions.

| Model variable | Default | Rate prefix | Input | Cached input | Output |
| --- | --- | --- | ---: | ---: | ---: |
| OPENAI_CHAT_MODEL | gpt-4o-mini | F1 | 0.15 | 0.075 | 0.60 |
| OPENAI_BASE_MODEL | gpt-4.1 | OPENAI_BASE | 2 | 0.50 | 8 |
| CLAUDE_BASE_MODEL | claude-sonnet-4-6 | CLAUDE_BASE | 3 | unused | 15 |

For a custom model supply all three prices using its rate prefix plus `_INPUT_USD`, `_CACHED_USD` and `_OUTPUT_USD`. Claude prompt caching is disabled. Set its cached rate equal to input. Embeddings default to `EMBEDDING_INPUT_USD=0.02`. Estimates exclude hosting, databases, data subscriptions and consumer chat plans. The benchmark requires chat models supporting temperature and max_tokens.

## Checks

```sh
npm test
npm run lint
npm run build
npm start
```

The tests use Node’s test runner and simulated OpenAI, Anthropic and live OpenF1 responses. They do not require paid services.
