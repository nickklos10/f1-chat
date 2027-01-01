import { FreeProvider } from "./free-provider";
import { TimingProvider } from "./provider";
import type { LiveResponse } from "./feed";

// Next may bundle the two routes separately. Keep a single quota owner per
// Node worker, including OAuth, in-flight requests, and the SSE subscription.
const worker = globalThis as typeof globalThis & {
  f1Timing?: { full: TimingProvider; free: FreeProvider };
};
function providers() {
  return (worker.f1Timing ??= {
    full: new TimingProvider(),
    free: new FreeProvider(),
  });
}
export const readCalendar = () => providers().free.calendar();
export async function readTiming(): Promise<LiveResponse> {
  const { full, free } = providers();
  const result = await full.read();
  if (result.state === "active") return result;
  const board = await free.read();
  return board ? { ...result, board, now: Date.now() } : result;
}
