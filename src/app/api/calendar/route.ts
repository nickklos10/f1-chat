import { readCalendar } from "../../../lib/timing/shared";
export const dynamic = "force-dynamic";
export async function GET() {
  return Response.json(await readCalendar(), {
    headers: { "Cache-Control": "public, max-age=60" },
  });
}
