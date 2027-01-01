import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  Play,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  Mic,
  Plus,
  RefreshCw,
  Shuffle,
  Square,
  Trash2,
  AudioLines,
  MessageSquare,
  Pencil,
  X,
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { teamColor } from "./rankings";
import { modes, seasons, topics } from "@/lib/seasons";
import type { useChatSessions } from "@/hooks/use-chat-sessions";

type Chat = ReturnType<typeof useChatSessions>;
type Selector = { year: number; onYear: (year: number) => void };
type Props = Selector & {
  chat: Chat;
  mode: string;
  onMode: (mode: string) => void;
};
type Recognition = {
  start: () => void;
  abort: () => void;
  lang: string;
  onresult: (e: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
};
export function SeasonSelect({ year, onYear }: Selector) {
  return (
    <label className="picker">
      <CalendarDays size={16} />
      <span>
        {year} <span className="season-word">Season</span>
      </span>
      <ChevronDown size={14} />
      <select
        aria-label="Season"
        value={year}
        onChange={(e) => onYear(Number(e.target.value))}
      >
        {seasons.map((s) => (
          <option key={s.year} value={s.year}>
            {s.year} Season
          </option>
        ))}
      </select>
    </label>
  );
}

function Composer({ chat, year, onYear, mode, onMode }: Props) {
  const [value, setValue] = useState("");
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => recognition.current?.abort(), []);
  useEffect(() => {
    const el = textarea.current;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [value]);
  function dictate() {
    if (listening) {
      recognition.current?.abort();
      return;
    }
    type SpeechWindow = Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const w = window as SpeechWindow;
    const Speech = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Speech)
      return toast.info(
        "Voice input requires a browser with speech recognition. Try Chrome or Safari.",
      );
    const mic = new Speech();
    recognition.current = mic;
    mic.lang = "en-US";
    mic.onresult = (e) => {
      setValue((v) =>
        (v + " " + e.results[0][0].transcript).trim().slice(0, 2000),
      );
      textarea.current?.focus();
    };
    mic.onerror = (e) => {
      if (e.error !== "aborted")
        toast.error(
          "Voice input failed. Check microphone access or type a question.",
        );
    };
    mic.onend = () => setListening(false);
    try {
      mic.start();
      setListening(true);
    } catch {
      toast.error("Could not start voice input.");
    }
  }
  function submit() {
    if (!value.trim() || chat.loading || !chat.current) return;
    recognition.current?.abort();
    chat.ask(value, year, mode);
    setValue("");
  }
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <textarea
        ref={textarea}
        rows={1}
        placeholder={
          listening ? "Listening…" : "Ask about F1, strategy or results…"
        }
        aria-label="Question"
        value={value}
        maxLength={2000}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="tools">
        <label className="picker">
          <AudioLines size={18} className="red" />
          {mode}
          <ChevronDown size={14} />
          <select
            aria-label="Answer style"
            value={mode}
            onChange={(e) => onMode(e.target.value)}
          >
            {modes.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <i className="divider" />
        <SeasonSelect year={year} onYear={onYear} />
        <button
          type="button"
          className={"icon mic " + (listening ? "red" : "")}
          aria-label={listening ? "Stop listening" : "Voice input"}
          onClick={dictate}
        >
          <Mic size={20} />
        </button>
        {chat.loading ? (
          <button
            type="button"
            className="send"
            aria-label="Stop response"
            onClick={chat.stop}
          >
            <Square size={16} fill="currentColor" />
          </button>
        ) : (
          <button
            className="send"
            disabled={!value.trim() || !chat.current}
            aria-label="Send question"
          >
            <ArrowUp size={24} strokeWidth={2.4} />
          </button>
        )}
      </div>
    </form>
  );
}

function Starters({
  ask,
  year,
}: {
  ask: (question: string) => void;
  year: number;
}) {
  const [index, setIndex] = useState(0);
  const standings = seasons.find((s) => s.year === year).drivers;
  return (
    <div className="briefing">
      <section>
        <div className="row">
          <h2>Paddock questions</h2>
          <button
            className="action muted"
            onClick={() => setIndex((i) => i + 1)}
          >
            <Shuffle size={16} />
            Shuffle
          </button>
        </div>
        <button
          className="ask-row"
          onClick={() => ask("What’s happening on track right now?")}
        >
          <span className="thumb timing-thumb" />
          <span>
            <small>Race timing</small>What’s happening on track right now?
          </span>
          <ArrowUpRight size={17} />
        </button>
        {topics.map(({ title, questions }, i) => (
          <button
            key={title}
            className="ask-row"
            onClick={() => ask(questions[index % questions.length])}
          >
            <span className={"thumb photo-" + i} />
            <span>
              <small>{title}</small>
              {questions[index % questions.length]}
            </span>
            <ArrowUpRight size={17} />
          </button>
        ))}
      </section>
      <section>
        <div className="row">
          <h2>{year} standings</h2>
          <a className="action" href="#standings">
            View all <ArrowUpRight size={15} />
          </a>
        </div>
        <div className="mini-standing">
          <span>Pos</span>
          <span>Driver</span>
          <span>Wins</span>
          <span>Pts</span>
        </div>
        {standings.slice(0, 5).map((d, i) => (
          <button
            key={d.code}
            className="mini-standing"
            onClick={() =>
              ask("How did " + d.name + " finish in " + year + "?")
            }
          >
            <span>{i + 1}</span>
            <strong>
              <i style={{ background: teamColor(d.team) }} />
              {d.name}
            </strong>
            <span>{d.wins}</span>
            <b>{d.points}</b>
          </button>
        ))}
      </section>
    </div>
  );
}
export function PitChat(props: Props) {
  const { chat, year, mode } = props;
  const messages = chat.current?.messages;
  const end = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (follow.current || messages?.at(-1)?.role === "user")
      end.current?.scrollIntoView({ block: "end" });
  }, [messages]);
  const composer = <Composer key={chat.current?.id} {...props} />;
  if (!messages?.length)
    return (
      <>
        <section className="feature">
          <div className="wrap">
            <span>
              <i aria-hidden="true" />
              Monza <em /> 7 Sep 2025
            </span>
            <h1>Italian Grand Prix</h1>
            <p>
              Norris leads by half a second. Follow the opening laps through
              both cars’ telemetry.
            </p>
            <div className="moment-actions">
              <a href="#timing?replay">
                <Play fill="currentColor" size={15} />
                Replay timing <span>5 min</span>
              </a>
              <a href="#timing?replay&pass">
                Jump to lap 4 <ArrowUpRight size={16} />
              </a>
            </div>
          </div>
        </section>
        <div className="wrap home">
          {composer}
          <Starters year={year} ask={(q) => chat.ask(q, year, mode)} />
        </div>
      </>
    );
  return (
    <section className="conversation wrap">
      <div className="row">
        <h2>{chat.current.name}</h2>
        <button
          className="icon"
          aria-label="Clear chat"
          onClick={() => {
            if (confirm("Clear this conversation?")) {
              chat.stop();
              chat.patch(chat.current.id, { messages: [], name: "New Chat" });
            }
          }}
        >
          <Trash2 size={17} />
        </button>
        <button className="action pill" onClick={chat.create}>
          <Plus size={16} />
          New chat
        </button>
      </div>
      <div
        className="log"
        role="log"
        aria-label="Chat messages"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 90;
        }}
      >
        {messages.map((m) =>
          m.role === "user" ? (
            <p key={m.id} className="bubble">
              {m.content}
            </p>
          ) : (
            <article key={m.id}>
              <div className="assistant">
                <AudioLines size={20} className="red" /> F1GPT{" "}
                {m.source === "guide" && <small>Built-in guide</small>}
                {m.source === "timing" && <small>Timing check</small>}
                <button
                  className="icon"
                  aria-label="Copy answer"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(m.content);
                      toast.success("Copied answer");
                    } catch {
                      toast.error(
                        "Clipboard unavailable. Select the answer to copy it.",
                      );
                    }
                  }}
                >
                  <Copy size={15} />
                </button>
              </div>
              <Markdown
                remarkPlugins={[remarkGfm]}
                disallowedElements={["img"]}
              >
                {m.content}
              </Markdown>
              {m === messages.at(-1) && !chat.loading && (
                <div className="route-links">
                  {m.source === "timing" &&
                    [
                      "Live timing update",
                      "What lap is it?",
                      "Latest race control messages",
                    ].map((question) => (
                      <button
                        key={question}
                        className="pill"
                        onClick={() => chat.ask(question, year, mode)}
                      >
                        {question}
                      </button>
                    ))}
                  {/undercut|overcut|pit stop|tyre/i.test(m.content) && (
                    <a className="pill" href="#strategy">
                      Run a strategy scenario{" "}
                      <ArrowUpRight aria-hidden size={15} />
                    </a>
                  )}
                  {/downforce|wing|halo|suspension|cockpit/i.test(
                    m.content,
                  ) && (
                    <a className="pill" href="#garage">
                      Explore the car <ArrowUpRight aria-hidden size={15} />
                    </a>
                  )}
                  {/season|podium|championship/i.test(m.content) && (
                    <a className="pill" href="#standings">
                      Explore standings <ArrowUpRight aria-hidden size={15} />
                    </a>
                  )}
                </div>
              )}
            </article>
          ),
        )}
        {chat.loading && messages.at(-1)?.role === "user" && (
          <div className="action">
            <AudioLines className="red" />
            Checking the data…
          </div>
        )}
        {chat.error && <p role="alert">{chat.error}</p>}
        {!chat.loading && (
          <button
            className="action muted"
            onClick={() => chat.ask("retry", year, mode, true)}
          >
            <RefreshCw size={14} />
            Retry
          </button>
        )}
        <div ref={end} />
      </div>
      {composer}
    </section>
  );
}

export function History({
  chat,
  close,
}: {
  chat: Chat;
  close: (goToChat?: boolean) => void;
}) {
  const [editing, setEditing] = useState("");
  const [filter, setFilter] = useState("");
  const results = chat.sessions.filter((s) =>
    [s.name, ...s.messages.map((m) => m.content)]
      .join(" ")
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  return (
    <Dialog.Root open onOpenChange={() => close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="drawer">
          <div className="row">
            <Dialog.Title>Chat history</Dialog.Title>
            <Dialog.Close className="icon" aria-label="Close history">
              <X size={21} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="muted">
            Saved in this browser
          </Dialog.Description>
          <button
            className="action pill"
            onClick={() => {
              chat.create();
              close(true);
            }}
          >
            <Plus size={17} />
            New chat
          </button>
          <input
            placeholder="Search chats"
            aria-label="Search chats"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {!results.length && <p>No matching chats.</p>}
          {results.map((s) => (
            <div className="history-item" key={s.id}>
              {editing === s.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = String(
                      new FormData(e.currentTarget).get("name"),
                    ).trim();
                    if (name) chat.patch(s.id, { name });
                    setEditing("");
                  }}
                >
                  <input
                    name="name"
                    aria-label="Chat name"
                    maxLength={80}
                    defaultValue={s.name}
                    autoFocus
                  />
                  <button className="icon" aria-label="Save name">
                    <Check size={17} />
                  </button>
                </form>
              ) : (
                <>
                  <button
                    onClick={() => {
                      chat.select(s.id);
                      close(true);
                    }}
                  >
                    <MessageSquare size={16} />
                    <span>{s.name}</span>
                  </button>
                  <button
                    className="icon"
                    aria-label="Rename"
                    onClick={() => setEditing(s.id)}
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    className="icon"
                    aria-label="Delete"
                    onClick={() => {
                      if (confirm("Delete this chat?")) chat.remove(s.id);
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </>
              )}
            </div>
          ))}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
