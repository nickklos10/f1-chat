import { useEffect, useState } from "react";
import type { Driver } from "@/lib/seasons";
type Finish = {
  code: string;
  grid: number;
  laps: number;
  status: string;
  points: number;
  fastest: string | null;
};
const cache = new Map<number, Promise<Finish[][]>>();

function load(year: number) {
  if (!cache.has(year)) {
    const pending = fetch("/classifications/" + year + ".json")
      .then(async (response) => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .catch((error) => {
        cache.delete(year);
        throw error;
      });
    cache.set(year, pending);
  }
  return cache.get(year);
}

export function Classification({
  year,
  round,
  drivers,
  order,
}: {
  year: number;
  round: number;
  drivers: Driver[];
  order: string[];
}) {
  const [rows, setRows] = useState<Finish[]>();
  useEffect(() => {
    let mounted = true;
    load(year)
      .then((data) => {
        const group = data[round - 1];
        if (
          mounted &&
          group?.length === order.length &&
          group.every((r, i) => r.code === order[i])
        )
          setRows(group);
      })
      .catch(() => {
        /* Offline users still get the complete archived order. */
      });
    return () => {
      mounted = false;
    };
  }, [year, round, order]);
  const name = (code: string) => drivers.find((d) => d.code === code).name;
  if (!rows)
    return (
      <ol>
        {order.map((code, i) => (
          <li key={code}>
            <strong>{i + 1}</strong>
            {name(code)}
          </li>
        ))}
      </ol>
    );
  const best = rows
    .map((r) => r.fastest)
    .filter(Boolean)
    .sort()[0];
  return (
    <div
      className="classification"
      role="region"
      aria-label="Race classification"
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            {[
              "Pos",
              "Driver",
              "Grid",
              "Gain",
              "Time / status",
              "Best lap",
              "Laps",
              "Pts",
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const gain = row.grid - i - 1;
            return (
              <tr key={row.code}>
                <td>{i + 1}</td>
                <td>{name(row.code)}</td>
                <td>{row.grid || "—"}</td>
                <td
                  className={
                    row.grid > 0 && row.laps > 0 && gain > 0 ? "positive" : ""
                  }
                >
                  {!row.grid || !row.laps ? "—" : gain > 0 ? "+" + gain : gain}
                </td>
                <td>{row.status}</td>
                <td className={row.fastest === best ? "quickest" : ""}>
                  {row.fastest || "—"}
                </td>
                <td>{row.laps}</td>
                <td>{row.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
