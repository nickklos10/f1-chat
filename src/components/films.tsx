import { useState } from "react";
import { Play, ArrowUpRight } from "lucide-react";

const films = [
  [
    "tour",
    "Anatomy of a race car",
    "Follow the front wing, rear wing and cockpit halo through a full rotation of the car.",
  ],
  [
    "air",
    "Following the airflow",
    "See how the front wing, floor and diffuser shape the flow of air. Paths are illustrative.",
  ],
  [
    "wheels",
    "Inside the suspension",
    "Watch the wheels move outboard to reveal the central nuts, hubs and wishbones.",
  ],
];
export function Films() {
  const [active, setActive] = useState(0);
  const [id, title, description] = films[active];
  return (
    <section className="wrap section">
      <div className="eyebrow">
        <i />
        F1GPT Originals
      </div>
      <h1>Videos</h1>
      <div className="theater">
        <div>
          <video
            controls
            playsInline
            key={id}
            preload="metadata"
            poster={"/films/" + id + ".jpg"}
            src={"/films/" + id + ".mp4"}
            aria-label={title}
          />
          <h2>{title}</h2>
          <p className="muted">{description}</p>
        </div>
        <div>
          {films.map(([key, name], i) => (
            <button
              key={key}
              className="film"
              aria-pressed={i === active}
              onClick={() => setActive(i)}
            >
              <span
                style={{ backgroundImage: "url(/films/" + key + ".jpg)" }}
              />
              <span>
                {name}
                <small>
                  <Play size={12} />
                  00:12
                </small>
              </span>
            </button>
          ))}
          <a href="#garage" className="pill action">
            Explore in 3D <ArrowUpRight aria-hidden size={15} />
          </a>
        </div>
      </div>
    </section>
  );
}
