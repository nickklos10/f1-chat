import { FreeProvider } from "./free-provider";
import { TimingProvider } from "./provider";
import type { LiveResponse } from "./feed";

// Next may bundle the two routes separately. Keep a single quota owner per
// Node worker, including OAuth, in-flight requests, and the SSE subscription.
const worker = globalThis as typeof globalThis & {
  f1Timing?: { full: TimingProvider; free: FreeProvider };
};
export async function readTiming(): Promise<LiveResponse> {
  const { full, free } = (worker.f1Timing ??= {
    full: new TimingProvider(),
    free: new FreeProvider(),
  });
  const result = await full.read();
  if (result.state === "active") return result;
  const board = await free.read();
  return board ? { ...result, board, now: Date.now() } : result;
}
