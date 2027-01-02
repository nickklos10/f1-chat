// Only known RaceHooks sessions can be imported or queried.
export const replays = {
  canada: { country: "Canada", title: "Canadian Grand Prix" },
  australia: { country: "Australia", title: "Australian Grand Prix" },
  japan: { country: "Japan", title: "Japanese Grand Prix" },
  "great-britain": { country: "Great Britain", title: "British Grand Prix" },
  monaco: { country: "Monaco", title: "Monaco Grand Prix" },
};
export type ReplayId = keyof typeof replays;
export function isReplayId(id: unknown): id is ReplayId {
  return typeof id === "string" && Object.hasOwn(replays, id);
}
