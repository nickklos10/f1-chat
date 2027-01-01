import { raceStatus } from "./calendar";
import { podiums, raceDate, seasons } from "./seasons";

const lessons: [RegExp, string, string][] = [
  [
    /rear wing(?!.*drs)/,
    "The **rear wing** acts like an upside-down aircraft wing. It turns air upward, producing a downward force at the rear tyres.",
    "More wing angle can help stabilise the rear through quick corners. The price is drag. At Monza teams trim the wing for long straights, while Monaco rewards a much steeper setup.",
  ],
  [
    /undercut/,
    "An **undercut** is a pass made through the pit stops. The chasing driver stops first and uses fresh tyres to gain time while the car ahead stays out.",
    "Say the gap is **1.5 seconds**. If fresh rubber saves 2 seconds over the pit cycle and the stops are equal, the chasing car comes out **0.5 seconds ahead**. A slow warm-up or traffic at pit exit can wipe out that gain.",
  ],
  [
    /overcut/,
    "An **overcut** means staying out longer than the car you’re chasing and getting ahead when you finally pit.",
    "It works when your old tyres still have pace and the other driver comes out in traffic or struggles to warm up fresh tyres. Watch the gap to a clear stretch of track behind you before committing.",
  ],
  [
    /compound|tyres?|tires?|slicks?/,
    "In a normal dry weekend, **soft** tyres (red) offer strong initial grip, **mediums** (yellow) balance pace and life, and **hards** (white) usually last longest.",
    "A soft tyre might win the first five laps of a stint and lose time over the next fifteen. Each car, temperature and surface changes that trade-off. Green intermediates and blue wets have tread to clear water.",
  ],
  [
    /monaco.*(hard|overtak|difficult|challeng)|overtak.*monaco/,
    "**Monaco leaves very little room to pass.** Barriers squeeze the racing line, and the straights are too short to build much of a speed advantage.",
    "The best chance is often the **Nouvelle Chicane** after the tunnel. A driver needs a clean exit from Portier, a tow through the tunnel and space to brake alongside. That puts a premium on qualifying and pit timing.",
  ],
  [
    /\bspa\b.*(challeng|difficult|hard)/,
    "**Spa demands two opposing setups.** Low drag pays on the long run up the Kemmel Straight. More downforce buys confidence in fast corners like Pouhon.",
    "Eau Rouge compresses the car before the climb through Raidillon. The blind crest unloads the tyres. At over seven kilometres a lap, the circuit can also be dry in one sector and wet in the next.",
  ],
  [
    /senna/,
    "**Ayrton Senna combined extraordinary one-lap speed with delicate control in the wet.** He took 65 poles, 41 Grand Prix wins and three world titles (1988, 1990 and 1991).",
    "At Monaco in 1988 he put the same McLaren more than **1.4 seconds** ahead of teammate Alain Prost in qualifying. In the rain at Donington in 1993 he fell to fifth at the start and led by the end of lap one.",
  ],
  [
    /most.*(title|championship)|greatest|\bgoat\b/,
    "**Lewis Hamilton and Michael Schumacher** share the record with seven World Drivers’ Championships each.",
    "Schumacher won two with Benetton and five consecutive titles with Ferrari. Hamilton won his first with McLaren in 2008 and six with Mercedes from 2014 to 2020.",
  ],
  [
    /1976|niki lauda|james hunt/,
    "**James Hunt beat Niki Lauda by a single point in 1976.** Lauda survived a devastating crash at the Nürburgring and returned to race at Monza just six weeks later.",
    "In torrential rain at the Fuji finale, Lauda withdrew over safety concerns. Hunt recovered from a late pit stop to finish third and secure the title, 69 points to 68.",
  ],
  [
    /\bdrs\b|rear wing|active aero/,
    "**DRS** opened a flap in the rear wing to cut drag. From 2011 to 2025, drivers in a race normally had to be within a second of the car ahead at a detection point to use it in a designated zone.",
    "The **2026 rules** replaced traditional DRS with adjustable front and rear wings for straight-line efficiency. Separate electrical overtake assistance helps a pursuing car attack.",
  ],
  [
    /front wing|downforce|airflow|aero|diffuser|ground effect|floor/,
    "**Downforce** pushes the car into the track, letting the tyres generate more cornering force. The front wing sets the balance at the nose and shapes the flow around the wheels.",
    "Air speeds up beneath the floor, lowering pressure. At the rear, the diffuser expands that flow and recovers pressure. A larger rear wing adds grip but costs straight-line speed. Explore the paths in **3D Garage → Airflow**.",
  ],
  [
    /suspension|wheel assembly|wishbone/,
    "The **wishbones** hold each wheel in place while letting it move up and down. A pushrod or pullrod transmits that movement to springs and dampers inside the car.",
    "Engineers want the tyres to follow bumps while keeping the floor at a stable height. Too stiff and the car skips over kerbs. Too soft and the floor can hit the track at speed.",
  ],
  [
    /halo|cockpit/,
    "The **halo** is a titanium structure that surrounds the cockpit to protect the driver’s head. It became mandatory in 2018.",
    "Its central pillar and two rear mounting points transfer loads into the survival cell. It can deflect large objects, including wheels or even another car.",
  ],
  [
    /pit stop|wheel nut/,
    "A **pit stop** changes all four wheels in parallel. Each wheel is attached by one central nut, so a mechanic with a pneumatic gun can release it almost instantly.",
    "One crew member removes the old wheel and another fits the new one. The car can drop off the jacks only after all four corners signal that the wheels are secure.",
  ],
  [
    /safety car/,
    "The **safety car** slows the field and groups it behind a pace car while marshals clear a hazard. Overtaking is normally prohibited.",
    "A pit stop can cost less time because the field is travelling slowly. A virtual safety car instead sets a minimum time for each section of track, helping preserve existing gaps.",
  ],
  [
    /qualifying|pole position/,
    "Grand Prix **qualifying** is a knockout contest for the fastest single lap. Q1 and Q2 eliminate the slowest drivers, then ten cars fight for pole in Q3.",
    "The fastest driver in Q3 normally starts first, though grid penalties can change the order. A sprint weekend also has a separate sprint qualifying session.",
  ],
  [
    /what is (formula (1|one)|f1)|how does f1 work|^hi\b|^hello\b/,
    "**Formula 1** is a season of races called Grands Prix. Each team enters two cars. Drivers compete for an individual title, and their points also count toward the constructors’ championship.",
    "Qualifying sets the starting order. During the race, teams balance lap speed, tyre wear and pit stops. Try asking about an undercut, the halo, or two drivers you want to compare.",
  ],
];

const clean = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function seasonFor(question: string, year: number) {
  const requested = question.match(/\b(?:19|20)\d{2}\b/)?.[0];
  return seasons.find((s) => s.year === (Number(requested) || year));
}
export function guide(question: string, year: number, mode: string) {
  const q = clean(question);
  const short = mode === "Quick answer";
  for (const [pattern, lead, detail] of lessons) {
    if (!pattern.test(q)) continue;
    if (short) return lead;
    const answer = lead + "\n\n" + detail;
    const terms = [
      ["stint", "A stint is a stretch on one set of tyres."],
      [
        "downforce",
        "Downforce is the push of air holding the car against the track.",
      ],
      ["drag", "Drag is air resistance that slows the car down."],
      [
        "pit",
        "Pitting means visiting the team’s service area, usually to change tyres.",
      ],
      [
        "qualifying",
        "Qualifying is the timed contest that sets the starting order.",
      ],
      ["pole", "Pole is the first starting position on the grid."],
      [
        "tow",
        "A tow is the speed boost from following another car through the air it has displaced.",
      ],
    ].filter(([term]) => answer.toLowerCase().includes(term));
    return mode === "Beginner" && terms.length
      ? answer +
          "\n\n**In plain English** · " +
          terms.map(([, meaning]) => meaning).join(" ")
      : answer;
  }
  const season = seasonFor(question, year);
  if (!season)
    return "The built-in results cover **2024–2026**. Try a season in that range or ask about a topic like Senna, tyre strategy or downforce.";
  const { drivers, constructors, races } = season;
  const words = q.split(" ");
  const known = drivers.filter(
    (d) =>
      words.includes(clean(d.name.split(" ").at(-1))) ||
      question.split(/\W/).includes(d.code),
  );
  const ref =
    "\n\n[Race data · Jolpica F1](https://api.jolpi.ca/ergast/f1/" +
    season.year +
    "/)";
  const title = "**" + season.year + " season**";
  if (
    /live timing|who is leading (?:now|right now)|who leads (?:now|right now)|live telemetry/.test(
      q,
    )
  )
    return "Open [Race timing](#timing) to check the live feed or replay Monza. Ask the pit wall there about positions, gaps and telemetry at the displayed time.";
  if (/next race|upcoming|today|next grand prix/.test(q))
    return "I have archived results through 2026. I can’t confirm a live session or the next race. Check the [official race calendar](https://www.formula1.com/en/racing).";
  const race = races.find(
    (r) =>
      q.includes(clean(r.name)) ||
      [
        r.city,
        r.country,
        r.name.replace(" Grand Prix", ""),
        ...r.circuit
          .split(" ")
          .filter(
            (n) =>
              ![
                "Circuit",
                "Grand",
                "Prix",
                "International",
                "Autodromo",
                "Circuito",
                "Street",
                "Autódromo",
                "Park",
                "City",
                "Marina",
                "Race",
              ].includes(n),
          ),
      ].some(
        (n) => n.length > 3 && (" " + q + " ").includes(" " + clean(n) + " "),
      ),
  );
  if (race) {
    const results = race.results.map((code) =>
      drivers.find((d) => d.code === code),
    );
    const positions = results.map((d, i) => "P" + (i + 1) + " · " + d.name);
    const lines = known.length
      ? positions.filter((_, i) => known.includes(results[i]))
      : positions.slice(0, short && !q.includes("podium") ? 1 : 3);
    return (
      "**" +
      race.name +
      " · " +
      raceDate(race.date) +
      " · " +
      raceStatus(race) +
      "**\n\n" +
      race.circuit +
      "\n\n" +
      (lines.join("  \n") || "No entry for that driver.") +
      ref
    );
  }
  if (/calendar|schedule|list.*race/.test(q))
    return (
      title +
      "\n\n" +
      races
        .map((r) => raceDate(r.date) + " · " + r.name + " · " + raceStatus(r))
        .join("  \n") +
      ref
    );
  const team = constructors.find((c) =>
    (" " + q + " ").includes(" " + clean(c.name.replace(" F1 Team", "")) + " "),
  );
  if (team && !known.length) {
    return (
      title +
      "\n\n**" +
      team.name +
      "** finished P" +
      (constructors.indexOf(team) + 1) +
      " with **" +
      team.points +
      " points** and " +
      team.wins +
      " Grand Prix wins.\n\nDrivers listed for the team\n\n" +
      drivers
        .filter((d) => d.team.includes(team.name))
        .map((d) => d.name + " · " + d.points + " season points")
        .join("  \n") +
      ref
    );
  }
  if (known.length) {
    const summary = known.map(
      (d) =>
        "**" +
        d.name +
        "** · " +
        d.team +
        "  \nP" +
        (drivers.indexOf(d) + 1) +
        " · " +
        d.points +
        " points · " +
        d.wins +
        " wins · " +
        podiums(season, d) +
        " podiums",
    );
    const [first, second] = known;
    const shared = races.filter((r) =>
      known.every((d) => r.results.includes(d.code)),
    );
    const ahead = shared.filter(
      (r) => r.results.indexOf(first.code) < r.results.indexOf(second?.code),
    ).length;
    const extra = second
      ? first.name +
        " finished **" +
        (first.points - second.points) +
        " points** ahead and ranked higher in " +
        ahead +
        " of their " +
        shared.length +
        " shared Grand Prix classifications."
      : "Grand Prix wins · " +
        (shared
          .filter((r) => r.results[0] === first.code)
          .map((r) => r.city)
          .join(", ") || "None");
    return (
      title +
      "\n\n" +
      summary.join("\n\n") +
      (short ? "" : "\n\n" + extra) +
      ref
    );
  }
  if (/standing|title|champion|leader|won|winning|who leads/.test(q)) {
    const rows = /constructor|team/.test(q) ? constructors : drivers;
    return (
      title +
      "\n\n**" +
      rows[0].name +
      "** won with " +
      rows[0].points +
      " points, " +
      (rows[0].points - rows[1].points) +
      " clear of " +
      rows[1].name +
      "." +
      (short
        ? ""
        : "\n\n| Pos | Name | Points | Wins |\n|---|---|---:|---:|\n" +
          rows
            .slice(0, /standing/.test(q) ? rows.length : 5)
            .map(
              (d, i) =>
                "|" +
                (i + 1) +
                "|" +
                d.name +
                "|" +
                d.points +
                "|" +
                d.wins +
                "|",
            )
            .join("\n")) +
      ref
    );
  }
  return "I can’t verify that from the built-in race guide. Try **“Compare Norris and Verstappen”**, **“Monaco podium”** or **“How does DRS work?”** Full conversational answers require an OpenAI key on the server.";
}
