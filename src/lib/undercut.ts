export type Scenario = {
  gap: number;
  pace: number;
  laps: number;
  loss: number;
  traffic: number;
};
export function simulate({ gap, pace, laps, loss, traffic }: Scenario) {
  // Positive means the chasing car is ahead after both cars pit.
  const margins = Array.from(
    { length: 11 },
    (_, i) => i * pace - gap - (i ? loss + traffic : 0),
  );
  const margin = margins[laps];
  return {
    margins,
    margin,
    required: (gap + loss + traffic) / laps,
    crossover: margins.findIndex((v) => v > 1e-8),
  };
}
