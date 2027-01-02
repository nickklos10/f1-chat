import { useEffect, useState } from "react";
import { Command } from "cmdk";
import {
  Search,
  ArrowUpRight,
  CornerDownLeft,
  type LucideIcon,
} from "lucide-react";
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Season } from "@/lib/seasons";
import { circuits, circuitIds, replayURL } from "@/lib/timing/circuits";
import { teamColor } from "./rankings";

export function CommandMenu({
  season,
  pages,
  onReselect,
}: {
  onReselect: () => void;
  season: Season;
  pages: readonly (readonly [string, string, LucideIcon])[];
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const toggle = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", toggle);
    return () => window.removeEventListener("keydown", toggle);
  }, []);
  function go(hash: string) {
    setOpen(false);
    if (location.hash === hash) {
      onReselect();
      window.scrollTo(0, 0);
    } else location.hash = hash;
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          className="quick-search"
          aria-label="Search drivers and pages"
          title="Search (Ctrl or ⌘ K)"
        >
          <Search size={18} />
          <kbd>⌘ K</kbd>
        </button>
      </DialogTrigger>
      <DialogContent className="command-window">
        <DialogTitle className="sr-only">Search F1GPT</DialogTitle>
        <DialogDescription className="sr-only">
          Find a page, driver or recorded session
        </DialogDescription>
        <Command label="Search F1GPT">
          <div className="command-input">
            <Search size={20} />
            <Command.Input
              placeholder="Find a driver, page or replay…"
              autoFocus
            />
          </div>
          <Command.List>
            <Command.Empty>No matches for this season.</Command.Empty>
            <Command.Group heading="Pages">
              {pages.map(([id, name, Icon]) => (
                <Command.Item
                  key={id}
                  value={name}
                  onSelect={() => go("#" + id)}
                >
                  <Icon size={17} />
                  {name}
                  <CornerDownLeft size={15} />
                </Command.Item>
              ))}
            </Command.Group>
            <Command.Group heading="Telemetry replays">
              {circuitIds.map((id) => {
                const c = circuits[id];
                return (
                  <Command.Item
                    key={id}
                    value={[
                      c.country,
                      c.title,
                      c.track,
                      c.year,
                      "telemetry replay",
                    ].join(" ")}
                    onSelect={() => go(replayURL(id))}
                  >
                    <ArrowUpRight size={17} />
                    {c.track} · {c.year}
                    <CornerDownLeft size={15} />
                  </Command.Item>
                );
              })}
            </Command.Group>
            <Command.Group heading={season.year + " drivers"}>
              {season.drivers.map((d) => (
                <Command.Item
                  key={d.code}
                  value={d.name + " " + d.code + " " + d.team}
                  onSelect={() => go("#standings?driver=" + d.code)}
                >
                  <i style={{ background: teamColor(d.team) }} />
                  {d.name}
                  <small>{d.team}</small>
                  <CornerDownLeft size={15} />
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
