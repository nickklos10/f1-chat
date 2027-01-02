// Reproduce the deployed replay locally, then compare identical evidence across models.
// The hybrid arm follows the app's decision, including the actual local tool or model call.
const { writeFileSync } = require("node:fs");
const { createHash, randomUUID, randomInt } = require("node:crypto");
const { parseArgs } = require("node:util");
const { routeQuestion } = require("../lib/chat-engine");
const { readSimulation } = require("../lib/timing/simulation");
const { evidenceFor } = require("../lib/timing/hybrid");
const {
  candidate,
  baseline,
  benchmarkPrices,
  cost,
  summarize,
} = require("./benchmark.cjs");

const fingerprint = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const base = "https://f1-chat-lilac.vercel.app";
function observation(frame) {
  return evidenceFor(frame.board, frame);
}
async function replayPlan(
  job,
  frame = readSimulation(job.race ?? "canada", job.ms),
) {
  if (!frame || frame.simulation.ms !== job.ms)
    throw Error("Import the matching race recording first");
  const plan = await routeQuestion(
    [{ role: "user", content: job.question }],
    2026,
    "Quick answer",
    undefined,
    frame,
  );
  if (plan.source !== "simulation")
    throw Error("Replay was not routed through timing");
  const evidence = observation(frame);
  return { plan, evidence };
}
async function verifyProduction(job, plan, evidence, checkModels) {
  const simulation = { id: job.race ?? "canada", ms: job.ms };
  const [board, chat] = await Promise.all([
    fetch(base + "/api/timing?simulation=" + simulation.id + "&ms=" + job.ms, {
      signal: AbortSignal.timeout(20000),
    }),
    plan.local || checkModels
      ? fetch(base + "/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            simulation,
            messages: plan.messages,
            year: 2026,
            mode: plan.mode,
          }),
          signal: AbortSignal.timeout(20000),
        })
      : null,
  ]);
  const deployedFrame = await board.json();
  if (
    !board.ok ||
    (chat &&
      (!chat.ok ||
        chat.headers.get("x-source") !== "simulation" ||
        chat.headers.get("x-harness-route") !== plan.timing.route)) ||
    fingerprint(observation(deployedFrame)) !== fingerprint(evidence)
  )
    throw Error(
      "Deployed replay mismatch at " +
        simulation.id +
        " " +
        job.ms +
        " / " +
        board.status +
        " / " +
        chat?.status +
        " / " +
        chat?.headers.get("x-harness-route"),
    );
  const { plan: deployed } = await replayPlan(job, deployedFrame);
  if (!chat) return deployed;
  const answer = await chat.text();
  if (deployed.local && answer !== deployed.local)
    throw Error("Production answer mismatch at " + job.ms);
  if (!deployed.local) {
    if (!answer.includes(deployed.timing.footer)) throw Error("Missing source");
    deployed.publicAnswer = answer.split("\n\n" + deployed.timing.footer)[0];
  }
  return deployed;
}
function score(job, data, price) {
  if (!data.answer?.trim()) throw Error("Empty answer");
  const plain = data.answer.replace(/[*_`]/g, "").replace(/\s+/g, " ");
  const matches = (p) => new RegExp(p, "i").test(plain);
  const missing = job.checks.filter((x) => !matches(x)),
    forbidden = (job.forbid || []).filter(matches);
  const usd = cost(data, price);
  return {
    ...data,
    usd,
    cacheDeltaUsd: cost({ ...data, cached: 0, written: 0 }, price) - usd,
    missing,
    forbidden,
    pass:
      !missing.length &&
      !forbidden.length &&
      ["stop", "end_turn", "local"].includes(data.finish),
  };
}
function summary(rows, arm) {
  return summarize(rows.map((row) => ({ ...row, f1: row[arm] })));
}
async function run(args) {
  const { values } = parseArgs({
    args,
    options: {
      paid: { type: "boolean" },
      multi: { type: "boolean" },
      "check-models": { type: "boolean" },
      claude: { type: "boolean" },
      verify: { type: "boolean" },
      trials: { type: "string", default: "1" },
    },
  });
  const cases = values.multi
    ? require("../../bench/multi-race.json")
    : require("../../bench/replay.json");
  const checkModels = values["check-models"];
  if (checkModels && (!values.verify || values.paid))
    throw Error("Use --check-models with --verify and without --paid");
  const trials = Number(values.trials);
  if (![1, 2].includes(trials)) throw Error("Use one or two trials");
  if (values.paid && !process.env.OPENAI_API_KEY)
    throw Error("Missing OpenAI key");
  if (values.claude && (!values.paid || !process.env.ANTHROPIC_API_KEY))
    throw Error("Claude requires --paid and a key");
  if (values.paid && process.env.ASTRA_DB_APPLICATION_TOKEN)
    throw Error("Run without Astra to keep evidence identical");
  const prices = benchmarkPrices();
  const models = values.paid
    ? ["hybrid", "openai", ...(values.claude ? ["claude"] : [])]
    : ["hybrid"];
  const plans = [];
  for (let start = 0; start < cases.length; start += 4) {
    plans.push(
      ...(await Promise.all(
        cases.slice(start, start + 4).map(async (job) => {
          const { plan, evidence } = await replayPlan(job);
          const verified = values.verify
            ? await verifyProduction(job, plan, evidence, checkModels)
            : plan;
          return { job, plan: verified, evidence };
        }),
      )),
    );
  }
  const rows = [],
    runId = randomUUID();
  const report = {
    runId,
    created: new Date().toISOString(),
    prices,
    models,
    trials,
    verifiedProduction: !!values.verify,
    casesHash: fingerprint(cases),
    checkedPublicModels: !!checkModels,
    evidenceHash: fingerprint(plans.map((p) => p.evidence)),
    rows,
  };
  let spend = 0;
  for (let trial = 1; trial <= trials; trial++) {
    // Reserve the whole request budget before yielding. Limit provider concurrency.
    for (let i = 0; i < plans.length; i += 3)
      await Promise.all(
        plans.slice(i, i + 3).map(async ({ job, plan, evidence }, j) => {
          const index = i + j;
          const row = {
            case: index + 1,
            trial,
            ...job,
            evidence,
            route: plan.timing.route,
            promptHash: fingerprint([
              plan.system,
              plan.messages,
              plan.maxTokens,
            ]),
          };

          const offset = (index + trial - 1) % Math.max(models.length, 1);
          for (const arm of [
            ...models.slice(offset),
            ...models.slice(0, offset),
          ]) {
            const start = performance.now(),
              signal = AbortSignal.timeout(45000);
            if (arm === "hybrid" && plan.local) {
              row.hybrid = score(job, await candidate(plan), prices.f1);
              continue;
            }
            if (!values.paid) {
              if (plan.publicAnswer) {
                const { pass, missing, forbidden } = score(
                  job,
                  {
                    answer: plan.publicAnswer,
                    input: 0,
                    output: 0,
                    cached: 0,
                    embedding: 0,
                    finish: "stop",
                  },
                  prices.f1,
                );
                row.hybrid = {
                  answer: plan.publicAnswer,
                  pass,
                  missing,
                  forbidden,
                  finish: "public",
                };
              }
              continue;
            }
            const price = arm === "hybrid" ? prices.f1 : prices[arm];
            // Bound spend even if the whole response budget is used. Inputs are bounded by UTF-8 bytes plus message overhead.
            const allowance =
              ((Buffer.byteLength(plan.system + job.question) + 128) *
                Math.max(price.input, price.write || 0) +
                plan.maxTokens * price.output) /
              1e6;
            if (spend + allowance > 1) throw Error("Reached the $1 run budget");
            spend += allowance;
            try {
              const data =
                arm === "hybrid"
                  ? await candidate(plan, signal)
                  : await baseline(
                      plan,
                      price,
                      signal,
                      arm === "claude",
                      false,
                    );
              row[arm] = score(
                job,
                { ...data, ms: Math.round(performance.now() - start) },
                price,
              );
              spend += row[arm].usd - allowance;
            } catch (e) {
              row[arm] = {
                error: /^HTTP \d+$/.test(e.message)
                  ? e.message
                  : "Request or metering failed",
              };
            }
          }

          rows.push(row);
          console.log(
            "Trial",
            trial,
            "case",
            index + 1,
            row.route,
            ...models.map(
              (a) =>
                row[a]?.error ||
                row[a]?.resolvedModel ||
                row[a]?.finish ||
                "skipped",
            ),
          );
          if (values.paid)
            writeFileSync(
              "bench-results-" + runId + ".json",
              JSON.stringify(report),
              { mode: 0o600 },
            );
          if (
            models.some(
              (a) =>
                row[a]?.error && rows.filter((r) => r[a]?.error).length >= 2,
            )
          )
            throw Error(
              "Repeated provider error. Incomplete results saved, no comparison.",
            );
        }),
      );
  }
  rows.sort((a, b) => a.trial - b.trial || a.case - b.case);
  report.results = Object.fromEntries(
    ["hybrid"].map((a) => [a, summary(rows, a)]),
  );
  return report;
}
function blind(report) {
  const pairs = [],
    key = {};
  for (const row of report.rows) {
    for (const other of ["openai", "claude"]) {
      if (!row[other]?.answer || !row.hybrid?.answer) continue;
      const id = randomUUID(),
        first = randomInt(2) === 0;
      pairs.push({
        id,
        question: row.question,
        reference: row.reference,
        A: first ? row.hybrid.answer : row[other].answer,
        B: first ? row[other].answer : row.hybrid.answer,
      });
      key[id] = {
        case: row.case,
        trial: row.trial,
        provider: other,
        hybrid: first ? "A" : "B",
      };
    }
  }
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  return { key, pairs };
}
module.exports = { run, score, replayPlan, blind, summary };
if (require.main === module)
  run(process.argv.slice(2))
    .then((report) => {
      const { key, pairs } = blind(report);
      if (pairs.length)
        writeFileSync(
          "bench-review-" + report.runId + ".json",
          JSON.stringify({ runId: report.runId, pairs }, null, 2),
          { mode: 0o600, flag: "wx" },
        );
      const name = "bench-results-" + report.runId + ".json";
      writeFileSync(
        name,
        JSON.stringify({ ...report, reviewKey: key }, null, 2),
        { mode: 0o600 },
      );
      console.log(name);
      for (const [arm, r] of Object.entries(report.results))
        console.log(
          arm,
          r.totals.f1.completed,
          r.totals.f1.passed,
          r.totals.f1.usd,
          r.comparisons.openai?.ratio,
        );
      console.log(
        "Checks",
        report.rows.filter((r) => r.hybrid?.pass).length,
        "passed of",
        report.rows.filter((r) => r.hybrid?.answer).length,
        "answered",
      );
      if (report.rows.some((r) => report.models.some((a) => r[a]?.error)))
        process.exitCode = 1;
    })
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
