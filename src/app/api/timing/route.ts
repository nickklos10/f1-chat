import { TimingProvider, delta } from "@/lib/timing/provider";
export const dynamic = "force-dynamic";
const provider = new TimingProvider();
export async function GET(req: Request) {
  const result = await provider.read();
  const params = new URL(req.url).searchParams;
  const since = Number(params.get("since"));
  const incremental =
    result.feed &&
    Number(params.get("session")) === result.feed.key &&
    since > result.now - 120000 &&
    since <= result.now;
  return Response.json(
    {
      ...result,
      feed: incremental ? delta(result.feed, since - 14000) : result.feed,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
