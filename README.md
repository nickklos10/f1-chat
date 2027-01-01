# F1GPT

An independent Formula 1 fan app built with Next.js 15, React 19 and TypeScript. Compare a pair of drivers, test an undercut, inspect a race car in 3D or ask a race engineer.

![F1GPT race car](public/hero.webp)

## Run locally

Use Node 22 or 24 and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). No API keys are required for the archive, guide, simulator, videos or 3D model. If you do not use the optional web scraper, you can set `PUPPETEER_SKIP_DOWNLOAD=true` during installation.

## Try it

| Page | What to try |
| --- | --- |
| Chat | Select 2025 and ask “Compare Norris and Verstappen”. Switch between quick answers, race engineer and beginner explanations. Use Shift+Enter for a new line. |
| Strategy | Compare clean air and traffic, adjust the gap or pace, then copy the scenario link. The values live in the URL fragment. |
| Standings | Open Head to head and select two drivers. See championship points, wins, podiums and each shared Grand Prix. |
| Calendar | Expand a round to see the full result order or ask about its podium. |
| 3D Garage | Drag to orbit, scroll or pinch to zoom, select Suspension to separate the wheels, or switch on airflow. |
| Videos | Play three original silent, captioned 12-second MP4s rendered from the same car. They also work without WebGL 2. |

The undercut calculator estimates the chasing car’s margin after both stops. Positive means ahead. It multiplies the fresh-tyre advantage by the number of laps before the rival stops, then subtracts the initial gap, relative pit loss and traffic delay. Both cars’ common pit loss cancels out. The model assumes constant pace and excludes tyre degradation, safety cars and changes in weather.

The car is an original Three.js concept model. Air paths illustrate the principle of airflow. They are not computed fluid dynamics. The racing artwork is AI-generated. This project has no affiliation with Formula 1 or its teams.

## Race data

The repository includes 2024–2026 season snapshots from [Jolpica F1](https://github.com/jolpica/jolpica-f1) under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Check the [provider terms](https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md) before commercial use. The importer combines driver and constructor standings with Grand Prix classification order and strips unused fields.

The archive has no live timing or upcoming schedule. Season points include sprint points. Head-to-head counts use the published result order for Grands Prix in which both drivers appear, including retirements. They exclude sprints. The table shows season totals for drivers who changed teams.

Refresh a completed year with `node src/scripts/season.mjs 2026`. For another year, import its generated JSON in `src/lib/seasons.ts` and review the date ranges in the guide. Run the tests after refreshing.

## Optional AI

Set `OPENAI_API_KEY` in `.env.local` to enable streamed GPT-4o-mini responses. Without a key, or when the provider fails before the first chunk, the API returns a labeled built-in guide for supported questions. The guide uses keyword matching and the season archive. It cannot answer arbitrary follow-ups.

For optional semantic retrieval, configure `ASTRA_DB_NAMESPACE`, `ASTRA_DB_COLLECTION`, `ASTRA_DB_API_ENDPOINT` and `ASTRA_DB_APPLICATION_TOKEN` alongside the OpenAI key. The collection should contain text and 1,536-dimensional vectors from text-embedding-3-small. The existing `npm run seed` script reads environment variables or `.env`, creates a new collection and uses billable embeddings. Review its URLs, site permissions and costs before running.

Chat history is stored in the browser. Questions are posted to the app server. With OpenAI enabled, up to 12 recent messages and archive context go to OpenAI. Optional Astra retrieval uses an embedding of the latest question. Voice input depends on browser speech recognition and may use the browser vendor’s service. Configure rate limits and spending controls before exposing a keyed endpoint publicly.

## Checks

```sh
npm test
npm run lint
npm run build
npm start
```

The tests use Node’s test runner and a simulated OpenAI response. They do not require paid services.
