const { readFileSync, writeFileSync } = require("node:fs");
const { parseArgs } = require("node:util");
const { prepare, generate, model } = require("../lib/chat-engine");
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
  };
}

function cost({ input, output, cached, embedding }, price) {
  if (
    ![input, output, cached, embedding].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    cached > input
  )
    throw Error("Missing or invalid provider usage");
  return (
    ((input - cached) * price.input +
      cached * price.cached +
      output * price.output +
      embedding * price.embedding) /
    1e6
  );
}

async function baseline(plan, name, signal, claude) {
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
        temperature: 0.2,
        max_tokens: maxTokens,
        ...(claude
          ? { system, messages }
          : { messages: [{ role: "system", content: system }, ...messages] }),
      }),
    },
  );
  if (!response.ok) throw Error("HTTP " + response.status);
  const result = await response.json(),
    u = result.usage;
  if (claude && (u.cache_creation_input_tokens || u.cache_read_input_tokens))
    throw Error("Unexpected Claude prompt caching");
  return {
    answer: claude
      ? result.content
          .filter((c) => c.type === "text")
          .map((c) => c.text)
          .join("")
      : result.choices[0].message.content,
    finish: claude ? result.stop_reason : result.choices[0].finish_reason,
    input: claude ? u.input_tokens : u.prompt_tokens,
    output: claude ? u.output_tokens : u.completion_tokens,
    cached: u.prompt_tokens_details?.cached_tokens ?? 0,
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
    finish: await result.finishReason,
    input: usage.promptTokens,
    output: usage.completionTokens,
    cached: metadata?.openai?.cachedPromptTokens ?? 0,
    embedding: meter.embedding,
  };
}

function summarize(rows) {
  const totals = {};
  for (const arm of ["f1", "openai", "claude"]) {
    const results = rows.map((r) => r[arm]);
    const completed = results.filter((r) => Number.isFinite(r?.usd));
    totals[arm] = {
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
async function main(args) {
  const { values } = parseArgs({
    args,
    options: {
      paid: { type: "boolean" },
      cases: { type: "string", default: "bench/questions.json" },
    },
  });
  const paid = !!values.paid;
  if (paid && (!process.env.OPENAI_API_KEY || !process.env.ANTHROPIC_API_KEY))
    throw Error(
      "--paid requires OPENAI_API_KEY and ANTHROPIC_API_KEY. No comparison was started.",
    );
  const prices = {
    f1: {
      ...rates("F1", "gpt-4o-mini", 0.15, 0.075, 0.6),
      embedding: Number(process.env.EMBEDDING_INPUT_USD || 0.02),
    },
    openai: { ...rates("OPENAI_BASE", "gpt-4.1", 2, 0.5, 8), embedding: 0 },
    claude: {
      ...rates("CLAUDE_BASE", "claude-sonnet-4-6", 3, 3, 15),
      embedding: 0,
    },
  };
  if (!Number.isFinite(prices.f1.embedding) || prices.f1.embedding < 0)
    throw Error("Invalid embedding price");
  const cases = JSON.parse(readFileSync(values.cases, "utf8"));
  if (!Array.isArray(cases) || !cases.length)
    throw Error("Expected a non-empty array of questions");
  const jobs = cases.map(
    ({ year, question, mode = modes[0], checks, forbid = [] }, i) => {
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
      return { year, question, mode, checks, forbid };
    },
  );
  const rows = [];
  for (const job of jobs) {
    const plan = prepare(
      [{ role: "user", content: job.question }],
      job.year,
      job.mode,
    );
    const row = { ...job, route: plan.local ? "guide" : "model" };
    for (const arm of Object.keys(prices)) {
      if (!paid && (arm !== "f1" || !plan.local)) continue;
      const start = performance.now(),
        signal = AbortSignal.timeout(45000);
      try {
        const data =
          arm === "f1"
            ? await candidate(plan, signal)
            : await baseline(plan, prices[arm], signal, arm === "claude");
        if (!data.answer?.trim()) throw Error("Empty answer");
        const usd = cost(data, prices[arm]);
        const matches = (pattern) => new RegExp(pattern, "i").test(data.answer);
        const missing = job.checks.filter((p) => !matches(p)),
          forbidden = job.forbid.filter(matches);
        const pass =
          !missing.length &&
          !forbidden.length &&
          ["stop", "end_turn", "local"].includes(data.finish);
        row[arm] = {
          ...data,
          usd,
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
    paid,
    prices,
    rows,
    ...summarize(rows),
  };
}
module.exports = { main, cost, summarize };
if (require.main === module) {
  require("dotenv").config({ path: ".env.local" });
  main(process.argv.slice(2))
    .then((report) => {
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
