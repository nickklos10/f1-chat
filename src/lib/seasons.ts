import y24 from "../data/2024.json";
import y25 from "../data/2025.json";
import y26 from "../data/2026.json";

export const seasons = [y26, y25, y24];
export type Season = typeof y26;
export type Driver = Season["drivers"][number];
export const modes = ["Race engineer", "Quick answer", "Beginner"];
export function podiums(season: Season, driver: Driver) {
  return season.races.filter((r) => r.results.slice(0, 3).includes(driver.code))
    .length;
}
export function raceDate(date: string) {
  return new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
export const topics = [
  {
    title: "Drivers",
    questions: [
      "Compare Verstappen and Norris",
      "How did Hamilton and Leclerc compare?",
      "Who won the drivers’ championship?",
    ],
  },
  {
    title: "Strategy",
    questions: [
      "How does the undercut work?",
      "When should a team try an overcut?",
      "What’s the difference between tyre compounds?",
    ],
  },
  {
    title: "Circuits",
    questions: [
      "Why is Monaco so hard to overtake on?",
      "Who finished on the podium at Monaco?",
      "What makes Spa so challenging?",
    ],
  },
  {
    title: "History",
    questions: [
      "What made Ayrton Senna so special?",
      "Who has the most world titles?",
      "What happened in the 1976 title fight?",
    ],
  },
];
