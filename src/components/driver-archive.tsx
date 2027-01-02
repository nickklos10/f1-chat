import { useState } from "react";
import { Video } from "lucide-react";
import { podiums, raceDate, seasons, type Driver } from "@/lib/seasons";
import bios from "@/data/driver-bios.json";
import seats from "@/lib/timing/seats.json";
import {
  circuits,
  circuitIds,
  driverURL,
  type CircuitId,
} from "@/lib/timing/circuits";

export function seatNumber(race: CircuitId, code: string) {
  return Object.hasOwn(seats[race], code)
    ? (seats[race][code] as number)
    : undefined;
}
export function driverRaces(code: string, year: number) {
  return circuitIds.filter(
    (id) => circuits[id].year === year && seatNumber(id, code),
  );
}
export function DriverArchive({
  driver,
  year,
}: {
  driver: Driver;
  year: number;
}) {
  const { code } = driver;
  const bio = bios[code as keyof typeof bios];
  const available = driverRaces(code, year);
  const [race, setRace] = useState<CircuitId>(
    available.includes("japan") ? "japan" : available[0],
  );
  const history = seasons.flatMap((season) => {
    const d = season.drivers.find((member) => member.code === code);
    if (!d) return [];
    return [
      {
        year: season.year,
        team: d.team,
        rank: season.drivers.indexOf(d) + 1,
        starts: season.races.filter((r) => r.results.includes(code)).length,
        wins: d.wins,
        podiums: podiums(season, d),
        points: d.points,
      },
    ];
  });
  return (
    <div className="driver-archive">
      {bio && (
        <p>
          {race && <b>#{seatNumber(race, code)} · </b>}
          {bio.nationality} · Born {raceDate(bio.born)}
        </p>
      )}
      {race && (
        <div className="drive-at">
          <select
            aria-label={"Replay circuit for " + code}
            value={race}
            onChange={(e) => setRace(e.target.value as CircuitId)}
          >
            {available.map((id) => (
              <option key={id} value={id}>
                {circuits[id].track}
              </option>
            ))}
          </select>
          <a href={driverURL(race, code)}>
            <Video size={15} />
            Follow {code} in 3D
          </a>
        </div>
      )}
      <details>
        <summary>
          Season history · {history.length}{" "}
          {history.length === 1 ? "year" : "years"}
        </summary>
        {history.map((h) => (
          <section key={h.year}>
            <strong>
              {h.year} · {h.team}
            </strong>
            <b>P{h.rank}</b>
            <span>
              {h.starts} entries · {h.wins} wins · {h.podiums} podiums ·{" "}
              {h.points} pts
            </span>
          </section>
        ))}
        <small>Jolpica · Seasons in the 2024–26 archive</small>
      </details>
    </div>
  );
}
