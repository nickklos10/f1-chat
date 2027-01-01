import { readSimulation } from "../../../lib/timing/simulation";
import { readTiming } from "../../../lib/timing/shared";
import { forViewer } from "../../../lib/timing/provider";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  if (params.has("simulation")) {
    const raw = params.get("ms") ?? "0";
    const frame = readSimulation(
      params.get("simulation"),
      /^\d+$/.test(raw) ? Number(raw) : NaN,
    );
    return frame
      ? Response.json(frame, { headers: { "Cache-Control": "no-store" } })
      : new Response("Replay unavailable", {
          status: frame === null ? 400 : 503,
        });
  }
  const result = await readTiming();
  const payload = forViewer(
    result,
    Number(params.get("session")),
    Number(params.get("since")),
  );
  const headers = { "Cache-Control": "no-store" };
  return payload
    ? Response.json(payload, { headers })
    : new Response(null, { status: 204, headers });
}
