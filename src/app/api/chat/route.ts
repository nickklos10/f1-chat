import { calendarAnswer } from "../../../lib/calendar";
import { readSimulation } from "../../../lib/timing/simulation";
import { routeQuestion, generate, type Turn } from "../../../lib/chat-engine";
import { readTiming, readCalendar } from "../../../lib/timing/shared";
import { guide } from "../../../lib/guide";
function valid(item: unknown): item is Turn {
  if (!item || typeof item !== "object") return false;
  const { role, content } = item as Turn;
  return (
    (role === "assistant" || role === "user") &&
    typeof content === "string" &&
    !!content.trim() &&
    content.length <= (role === "user" ? 2000 : 12000)
  );
}
export async function POST(request: Request) {
  const input = await request.json().catch(() => null);
  const history: unknown[] = input?.messages;
  if (
    !Array.isArray(history) ||
    history.length > 12 ||
    !history.every(valid) ||
    history.at(-1)?.role !== "user"
  ) {
    return new Response("Send a valid question up to 2,000 characters.", {
      status: 400,
    });
  }
  const messages = history.map(({ role, content }) => ({ role, content }));
  const question = messages.at(-1).content;
  const replay =
    "simulation" in input
      ? readSimulation(input.simulation?.id, input.simulation?.ms)
      : undefined;
  if ("simulation" in input && !replay)
    return new Response("Replay unavailable", {
      status: replay === null ? 400 : 503,
    });
  const plan = await routeQuestion(
    messages,
    input.year,
    input.mode,
    readTiming,
    replay,
  );
  const { year, mode } = plan;
  const headers = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  };
  if (plan.refreshCalendar) {
    plan.local =
      calendarAnswer(question, year, await readCalendar()) ?? plan.local;
  }
  const fallback = () =>
    new Response(
      plan.local ?? plan.timing?.fallback ?? guide(question, year, mode),
      {
        headers: {
          ...headers,
          "X-Harness-Route": plan.local
            ? (plan.timing?.route ?? "lookup")
            : "fallback",
          "X-Source": plan.source === "model" ? "guide" : plan.source,
        },
      },
    );
  if (plan.local || !process.env.OPENAI_API_KEY) return fallback();
  try {
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(45000),
    ]);
    const result = await generate(plan, signal, { embedding: 0 });
    if (plan.timing) {
      // Finish short timing replies before displaying them. An interrupted or
      // truncated stream must not look like a complete race-control ruling.
      let answer = "";
      for await (const part of result.textStream) answer += part;
      if (!answer.trim() || (await result.finishReason) !== "stop")
        return fallback();
      return new Response(answer.trim() + "\n\n" + plan.timing.footer, {
        headers: {
          ...headers,
          "X-Source": plan.source,
          "X-Harness-Route": "model",
        },
      });
    }
    // Wait for the first chunk so an unavailable provider can fall back before headers are sent.
    const reader = result.textStream.getReader();
    const first = await reader.read();
    if (first.done) return fallback();
    const body = new ReadableStream<string>({
      start(controller) {
        controller.enqueue(first.value);
      },
      async pull(controller) {
        const chunk = await reader.read();
        if (chunk.done) controller.close();
        else controller.enqueue(chunk.value);
      },
      cancel() {
        return reader.cancel();
      },
    });
    return new Response(body.pipeThrough(new TextEncoderStream()), { headers });
  } catch {
    return fallback();
  }
}
