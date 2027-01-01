import { FreeProvider } from "@/lib/timing/free-provider";
import { TimingProvider, forViewer } from "@/lib/timing/provider";
export const dynamic = "force-dynamic";
const free = new FreeProvider();
const provider = new TimingProvider();
export async function GET(req: Request) {
  const result = await provider.read();
  const params = new URL(req.url).searchParams;
  const payload = forViewer(
    result,
    Number(params.get("session")),
    Number(params.get("since")),
  );
  if (payload && result.state !== "active") {
    const board = await free.read();
    if (board) {
      payload.board = board;
      payload.now = Date.now();
    }
  }
  const headers = { "Cache-Control": "no-store" };
  return payload
    ? Response.json(payload, { headers })
    : new Response(null, { status: 204, headers });
}
