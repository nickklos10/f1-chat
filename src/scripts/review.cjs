const { readFileSync } = require("node:fs");

function grade(report, review) {
  if (!review.runId || report.runId !== review.runId || !report.reviewKey)
    throw Error("Review and results must belong to the same paid run");
  const scores = {};
  for (const provider of ["openai", "claude"]) {
    scores[provider] = {
      wins: 0,
      ties: 0,
      losses: 0,
      neither: 0,
      pending: report.rows.length,
    };
  }
  const seen = new Set();
  for (const { id, A, B, preference } of review.pairs) {
    const key = report.reviewKey[id];
    if (!key || seen.has(id)) throw Error("Unknown or duplicated pair");
    seen.add(id);
    const row = report.rows.find(
      (r) => r.case === key.case && r.trial === key.trial,
    );
    const side = key.hybrid ?? key.luna ?? key.candidate;
    const candidate = key.hybrid ? row?.hybrid : key.luna ? row?.luna : row?.f1;
    if (
      !candidate ||
      !["A", "B"].includes(side) ||
      candidate.answer !== (side === "A" ? A : B) ||
      row[key.provider]?.answer !== (side === "A" ? B : A)
    )
      throw Error("Answer text changed during review");
    if (!preference) continue;
    if (!["A", "B", "tie", "neither"].includes(preference))
      throw Error("Use A, B, tie or neither");
    const outcome =
      preference === "tie"
        ? "ties"
        : preference === "neither"
          ? "neither"
          : preference === side
            ? "wins"
            : "losses";
    scores[key.provider][outcome]++;
    scores[key.provider].pending--;
  }
  return scores;
}
module.exports = { grade };
if (require.main === module) {
  const read = (path) => JSON.parse(readFileSync(path, "utf8"));
  const review = read(process.argv[2]);
  if (!/^[a-f0-9-]{36}$/.test(review.runId))
    throw Error("Invalid review run ID");
  console.table(grade(read("bench-results-" + review.runId + ".json"), review));
}
