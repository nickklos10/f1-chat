"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import {
  Radio,
  ChevronDown,
  MessageSquare,
  CalendarDays,
  Trophy,
  Box,
  History as Clock,
  Sun,
  Moon,
  Clapperboard,
  ChartSpline,
} from "lucide-react";
import { CommandMenu } from "@/components/command-menu";
import { PitChat, History } from "@/components/pit-chat";
import { useChatSessions } from "@/hooks/use-chat-sessions";
import { seasons, modes } from "@/lib/seasons";
import { Results } from "@/components/results";
import { Strategy } from "@/components/strategy";
import { Films } from "@/components/films";

const Timing = dynamic(() => import("@/components/timing"), {
  ssr: false,
  loading: () => <p className="wrap section">Opening race centre…</p>,
});
const Garage = dynamic(() => import("@/components/garage"), {
  ssr: false,
  loading: () => <p className="wrap section">Loading 3D garage…</p>,
});
const pages = [
  ["chat", "Chat", MessageSquare],
  ["timing", "Timing", Radio],
  ["strategy", "Strategy", ChartSpline],
  ["standings", "Standings", Trophy],
  ["calendar", "Calendar", CalendarDays],
  ["garage", "3D Garage", Box],
  ["videos", "Videos", Clapperboard],
] as const;

export default function Home() {
  const { resolvedTheme, setTheme } = useTheme();
  const [page, setPage] = useState("chat");
  const [revision, setRevision] = useState(0);
  const [route, setRoute] = useState("");
  const [menu, setMenu] = useState(false);
  const [history, setHistory] = useState(false);
  const [season, setSeason] = useState(seasons[0]);
  const [mode, setMode] = useState(modes[0]);
  const chat = useChatSessions();
  useEffect(() => {
    function sync() {
      setRoute(location.hash);
      setPage(
        pages.find(([id]) => location.hash.split("?")[0] === "#" + id)?.[0] ||
          "chat",
      );
      setMenu(false);
      window.scrollTo(0, 0);
    }
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  function ask(q: string) {
    if (chat.loading) chat.stop();
    chat.ask(q, season.year, mode);
    window.location.hash = "chat";
  }
  const onYear = (year: number) =>
    setSeason(seasons.find((s) => s.year === year));
  return (
    <>
      <a
        href="#main-content"
        className="skip"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Skip navigation
      </a>
      <header className="top">
        <div className="bar">
          <a
            href="#chat"
            aria-label="F1GPT home"
            className="brand"
            onClick={() => {
              if (chat.current?.messages.length) chat.create();
            }}
          >
            <svg viewBox="0 0 56 40" width="46" aria-hidden>
              <path
                fill="currentColor"
                d="M0 34 20 10Q23 6 30 6H56L50 14H29Q26 14 24 17L10 34ZM16 34 28 19H47L41 27H32L26 34Z"
              />
            </svg>
            F1GPT
          </a>
          <nav
            aria-label="Main"
            data-open={menu}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setMenu(false);
                document.getElementById("more-nav")?.focus();
              }
            }}
          >
            {pages.map(([id, name, Icon]) => (
              <a
                key={id}
                aria-current={page === id ? "page" : undefined}
                onClick={() => setMenu(false)}
                href={"#" + id}
              >
                {id === "timing" && <Icon size={18} />}
                {name}
              </a>
            ))}
            <button
              id="more-nav"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {["calendar", "garage", "videos"].includes(page)
                ? pages.find((p) => p[0] === page)[1]
                : "More"}
              <ChevronDown size={15} />
            </button>
          </nav>
          <div className="utilities">
            <CommandMenu
              season={season}
              pages={pages}
              onReselect={() => setRevision((r) => r + 1)}
            />
            <button
              className="action"
              aria-label="Chat history"
              onClick={() => setHistory(true)}
            >
              <Clock size={19} />
              <span>History</span>
            </button>
            <i className="divider" />
            <button
              aria-label="Switch theme"
              className="icon theme"
              onClick={() =>
                setTheme(resolvedTheme === "dark" ? "light" : "dark")
              }
            >
              <Sun size={20} />
              <Moon size={20} />
            </button>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} onClick={() => setMenu(false)}>
        {page === "chat" && (
          <PitChat
            key={chat.current?.id}
            chat={chat}
            year={season.year}
            onYear={onYear}
            mode={mode}
            onMode={setMode}
          />
        )}
        {page === "timing" && <Timing key={route + revision} />}
        {page === "strategy" && <Strategy />}
        {(page === "standings" || page === "calendar") && (
          <Results
            key={(page === "calendar" ? "" : season.year) + route + revision}
            focusCode={
              new URLSearchParams(route.split("?")[1]).get("driver") ??
              undefined
            }
            season={season}
            onYear={onYear}
            ask={ask}
            calendar={page === "calendar"}
          />
        )}
        {page === "videos" && <Films />}
        {page === "garage" && <Garage ask={ask} />}
      </main>
      {history && (
        <History
          chat={chat}
          close={(go) => {
            setHistory(false);
            if (go) window.location.hash = "chat";
          }}
        />
      )}
      {!(page === "chat" && chat.current?.messages.length > 0) && (
        <footer>
          F1GPT is an independent fan project. Answers may contain mistakes.
        </footer>
      )}
    </>
  );
}
