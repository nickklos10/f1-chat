const { randomInt, randomUUID, createHash } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const { parseArgs } = require("node:util");
const {
  routeQuestion,
  generate,
  model,
  usesCompletionLimit,
} = require("../lib/chat-engine");
const { seasons, modes } = require("../lib/seasons");

function rates(prefix, defaultModel, input, cached, output) {
  const name =
    prefix === "F1" ? model() : process.env[prefix + "_MODEL"] || defaultModel;
  function read(type, fallback) {
    const key = prefix + "_" + type + "_USD";
    const value = Number(
      process.env[key] || (name === defaultModel ? fallback : NaN),
    );
    if (!Number.isFinite(value) || value < 0)
      throw Error("Set " + key + " per million tokens for " + name);
    return value;
  }
  return {
    model: name,
    input: read("INPUT", input),
    cached: read("CACHED", cached),
    output: read("OUTPUT", output),
    write: prefix === "CLAUDE_BASE" ? read("WRITE", 3.75) : 0,
  };
}

function cost({ input, output, cached, embedding, written = 0 }, price) {
  if (
    ![input, output, cached, embedding, written].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    cached + written > input ||
    (written && !Number.isFinite(price.write))
  )
    throw Error("Missing or invalid provider usage");
  return (
    ((input - cached - written) * price.input +
      written * (price.write ?? 0) +
      cached * price.cached +
      output * price.output +
      embedding * price.embedding) /
    1e6
  );
}

async function baseline(plan, name, signal, claude, cache) {
  const { system, messages, maxTokens } = plan;
  const response = await fetch(
    claude
      ? "https://api.anthropic.com/v1/messages"
      : "https://api.openai.com/v1/chat/completions",
    {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        ...(claude
          ? {
              "x-api-key": process.env.ANTHROPIC_API_KEY,
              "anthropic-version": "2023-06-01",
            }
          : { Authorization: "Bearer " + process.env.OPENAI_API_KEY }),
      },
      body: JSON.stringify({
        model: name.model,
        ...(!claude && usesCompletionLimit(name.model)
          ? {
              max_completion_tokens: maxTokens,
              reasoning_effort: "none",
              store: false,
            }
          : { temperature: 0.2, max_tokens: maxTokens }),
        ...(claude
          ? {
              system: cache
                ? [
                    {
                      type: "text",
                      text: system,
                      cache_control: { type: "ephemeral" },
                    },
                  ]
                : system,
              messages,
            }
          : { messages: [{ role: "system", content: system }, ...messages] }),
      }),
    },
  );
  if (!response.ok) throw Error("HTTP " + response.status);
  const result = await response.json(),
    u = result.usage;
  // Claude reports uncached tokens separately. OpenAI includes hits in the prompt total.
  const cached = claude
    ? (u.cache_read_input_tokens ?? 0)
    : (u.prompt_tokens_details?.cached_tokens ?? 0);
  const written = claude ? (u.cache_creation_input_tokens ?? 0) : 0;
  if (
    u.cache_creation?.ephemeral_1h_input_tokens ||
    u.prompt_tokens_details?.cache_write_tokens
  )
    throw Error("Unsupported cache write pricing");
  return {
    resolvedModel: result.model,
    answer: claude
      ? result.content
          .filter((c) => c.type === "text")
          .map((c) => c.text)
          .join("")
      : result.choices[0].message.content,
    finish: claude ? result.stop_reason : result.choices[0].finish_reason,
    input: claude ? u.input_tokens + cached + written : u.prompt_tokens,
    output: claude ? u.output_tokens : u.completion_tokens,
    cached,
    written,
    embedding: 0,
  };
}
async function candidate(plan, signal) {
  if (plan.local)
    return {
      answer: plan.local,
      finish: "local",
      input: 0,
      output: 0,
      cached: 0,
      embedding: 0,
    };
  const meter = { embedding: 0 };
  const result = await generate(plan, signal, meter);
  let answer = "";
  for await (const chunk of result.textStream) answer += chunk;
  const usage = await result.usage,
    metadata = await result.providerMetadata;
  return {
    answer,
    resolvedModel: (await result.response)?.modelId,
    finish: await result.finishReason,
    input: usage.promptTokens,
    output: usage.completionTokens,
    cached: metadata?.openai?.cachedPromptTokens ?? 0,
    embedding: meter.embedding,
  };
}

function reviewPairs(rows, runId) {
  const key = {},
    pairs = [];
  for (const row of rows) {
    for (const provider of ["openai", "claude"]) {
      if (!row.f1?.answer || !row[provider]?.answer) continue;
      const id = randomUUID(),
        first = randomInt(2) === 0;
      key[id] = {
        case: row.case,
        trial: row.trial,
        provider,
        candidate: first ? "A" : "B",
      };
      pairs.push({
        id,
        year: row.year,
        mode: row.mode,
        question: row.question,
        A: first ? row.f1.answer : row[provider].answer,
        B: first ? row[provider].answer : row.f1.answer,
        preference: "",
        notes: "",
      });
    }
  }
  for (let n = pairs.length; n > 1; n--) {
    const i = randomInt(n);
    [pairs[i], pairs[n - 1]] = [pairs[n - 1], pairs[i]];
  }
  return {
    key,
    review: {
      runId,
      rubric:
        "Check facts and arithmetic first. Then judge relevance, clarity and uncertainty. Choose A, B, tie or neither. Record the reason.",
      pairs,
    },
  };
}
function summarize(rows) {
  const totals = {};
  for (const arm of ["f1", "openai", "claude"]) {
    const results = rows.map((r) => r[arm]);
    const completed = results.filter((r) => Number.isFinite(r?.usd));
    const sum = (k) => completed.reduce((total, r) => total + (r[k] ?? 0), 0);
    const latencies = completed
      .filter((r) => r.finish !== "local")
      .map((r) => r.ms)
      .sort((a, b) => a - b);
    const percentile = (p) =>
      latencies[Math.ceil(p * latencies.length) - 1] ?? null;
    const input = sum("input"),
      cached = sum("cached");
    totals[arm] = {
      local: completed.filter((r) => r.finish === "local").length,
      input,
      cached,
      written: sum("written"),
      output: sum("output"),
      embedding: sum("embedding"),
      cacheReadFraction: input ? cached / input : null,
      p50ModelMs: percentile(0.5),
      p95ModelMs: percentile(0.95),
      netCacheSavingsUsd:
        completed.length === rows.length ? sum("cacheDeltaUsd") : null,
      completed: completed.length,
      passed: completed.filter((r) => r.pass).length,
      usd:
        completed.length === rows.length
          ? completed.reduce((sum, r) => sum + r.usd, 0)
          : null,
    };
  }
  const comparisons = {};
  for (const arm of ["openai", "claude"]) {
    const f = totals.f1,
      b = totals[arm];
    if (f.usd === null || !(b.usd > 0)) {
      comparisons[arm] = null;
      continue;
    }
    const ratio = f.usd / b.usd;
    comparisons[arm] = {
      ratio,
      withinTenPercent: ratio <= 0.1,
      passedEveryCheck: f.passed === rows.length,
      passesLost: rows
        .filter((r) => r[arm].pass && !r.f1.pass)
        .map((r) => r.question),
    };
  }
  return { totals, comparisons };
}
function benchmarkPrices() {
  const prices = {
    f1: {
      ...rates("F1", "gpt-6-luna", 0.1, 0.01, 0.5),
      embedding: Number(process.env.EMBEDDING_INPUT_USD || 0.02),
    },
    openai: { ...rates("OPENAI_BASE", "gpt-5.4", 2.5, 0.25, 15), embedding: 0 },
    claude: {
      ...rates("CLAUDE_BASE", "claude-sonnet-4-6", 3, 0.3, 15),
      embedding: 0,
    },
  };
  if (!Number.isFinite(prices.f1.embedding) || prices.f1.embedding < 0)
    throw Error("Invalid embedding price");
  return prices;
}
async function main(args) {
  const { values } = parseArgs({
    args,
    options: {
      paid: { type: "boolean" },
      trials: { type: "string", default: "1" },
      "claude-cache": { type: "boolean" },
      cases: { type: "string", default: "bench/questions.json" },
    },
  });
  const paid = !!values.paid;
  const trials = Number(values.trials);
  if (!Number.isSafeInteger(trials) || trials < 1 || trials > 20)
    throw Error("Choose 1 to 20 trials per case");
  const claudeCache = !!values["claude-cache"];
  if (paid && (!process.env.OPENAI_API_KEY || !process.env.ANTHROPIC_API_KEY))
    throw Error(
      "--paid requires OPENAI_API_KEY and ANTHROPIC_API_KEY. No comparison was started.",
    );
  const prices = benchmarkPrices();
  const cases = JSON.parse(readFileSync(values.cases, "utf8"));
  if (!Array.isArray(cases) || !cases.length)
    throw Error("Expected a non-empty array of questions");
  const jobs = cases.map(
    ({ year, question, mode = modes[0], checks, forbid = [], timing }, i) => {
      if (
        !seasons.some((s) => s.year === year) ||
        !modes.includes(mode) ||
        typeof question !== "string" ||
        !question.trim() ||
        question.length > 2000 ||
        !Array.isArray(checks) ||
        !checks.length ||
        !Array.isArray(forbid)
      )
        throw Error("Invalid case " + (i + 1));
      for (const pattern of [...checks, ...forbid]) {
        if (typeof pattern !== "string" || !pattern)
          throw Error("Invalid check");
        new RegExp(pattern, "i");
      }
      return { case: i + 1, year, question, mode, checks, forbid, timing };
    },
  );
  const rows = [];
  for (let trial = 1; trial <= trials; trial++)
    for (const job of jobs) {
      const plan = await routeQuestion(
        [{ role: "user", content: job.question }],
        job.year,
        job.mode,
        job.timing ? async () => job.timing : undefined,
      );
      if (job.timing) {
        if (plan.source !== "timing")
          throw Error("Timing case was not routed to timing");
        plan.system +=
          "\nSynthetic fixture for this trial: " + JSON.stringify(job.timing);
      }
      const row = { ...job, trial, route: plan.source };
      const order = Object.keys(prices);
      const offset = rows.length % order.length;
      for (const arm of [...order.slice(offset), ...order.slice(0, offset)]) {
        if (!paid && (arm !== "f1" || !plan.local)) continue;
        const start = performance.now(),
          signal = AbortSignal.timeout(45000);
        try {
          const data =
            arm === "f1"
              ? await candidate(plan, signal)
              : await baseline(
                  plan,
                  prices[arm],
                  signal,
                  arm === "claude",
                  claudeCache,
                );
          if (!data.answer?.trim()) throw Error("Empty answer");
          const usd = cost(data, prices[arm]);
          const plain = data.answer.replace(/[*_`]/g, "").replace(/\s+/g, " ");
          const matches = (pattern) => new RegExp(pattern, "i").test(plain);
          const missing = job.checks.filter((p) => !matches(p)),
            forbidden = job.forbid.filter(matches);
          const pass =
            !missing.length &&
            !forbidden.length &&
            ["stop", "end_turn", "local"].includes(data.finish);
          row[arm] = {
            ...data,
            usd,
            cacheDeltaUsd:
              cost({ ...data, cached: 0, written: 0 }, prices[arm]) - usd,
            ms: Math.round(performance.now() - start),
            missing,
            forbidden,
            pass,
          };
        } catch (e) {
          row[arm] = {
            error:
              /^(HTTP \d+|Missing or invalid provider usage|Empty answer)$/.test(
                e.message,
              )
                ? e.message
                : "Provider request failed or usage unavailable",
          };
        }
      }
      rows.push(row);
    }
  return {
    created: new Date().toISOString(),
    runId: randomUUID(),
    trials,
    claudeCache,
    casesHash: createHash("sha256").update(JSON.stringify(jobs)).digest("hex"),
    consistency: jobs.map((job) => {
      const group = rows.filter((r) => r.case === job.case);
      return {
        case: job.case,
        ...Object.fromEntries(
          Object.keys(prices).map((arm) => [
            arm,
            group.some((r) => !Number.isFinite(r[arm]?.usd))
              ? null
              : group.every((r) => r[arm].pass),
          ]),
        ),
      };
    }),
    paid,
    prices,
    rows,
    ...summarize(rows),
  };
}
module.exports = {
  main,
  cost,
  summarize,
  reviewPairs,
  benchmarkPrices,
  candidate,
  baseline,
};
if (require.main === module) {
  require("dotenv").config({ path: ".env.local" });
  main(process.argv.slice(2))
    .then((report) => {
      if (report.paid) {
        const { key, review } = reviewPairs(report.rows, report.runId);
        const name = "bench-review-" + report.runId + ".json";
        report.reviewKey = key;
        writeFileSync(name, JSON.stringify(review, null, 2) + "\n", {
          mode: 0o600,
          flag: "wx",
        });
        console.log("Blind review file", name);
        writeFileSync(
          "bench-results-" + report.runId + ".json",
          JSON.stringify(report, null, 2) + "\n",
          { mode: 0o600, flag: "wx" },
        );
      }
      writeFileSync(
        "bench-results.json",
        JSON.stringify(report, null, 2) + "\n",
        { mode: 0o600 },
      );
      console.table(
        report.rows.map((r) => ({
          question: r.question.slice(0, 46),
          route: r.route,
          ...Object.fromEntries(
            ["f1", "openai", "claude"].map((arm) => [
              arm,
              !r[arm]
                ? "skipped"
                : r[arm].error
                  ? "error"
                  : r[arm].pass
                    ? "pass"
                    : "fail",
            ]),
          ),
        })),
      );
      console.table(report.totals);
      if (!report.paid)
        console.log("Offline routing check only. No paid measurements.");
      else
        console.log(
          "F1GPT cost divided by each baseline cost",
          report.comparisons,
        );
      console.log(
        "Review answers in bench-results.json. Automated checks alone cannot establish equal quality.",
      );
      if (
        report.rows.some((r) =>
          Object.keys(report.prices).some(
            (a) => r[a]?.error || (r[a]?.pass === false && a === "f1"),
          ),
        )
      )
        process.exitCode = 1;
    })
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
}
