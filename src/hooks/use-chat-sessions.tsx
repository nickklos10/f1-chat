import { useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { toast } from "sonner";

type Turn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  source?: string;
};
type Session = {
  id: string;
  name: string;
  messages: Turn[];
  createdAt: string;
};
function empty(): Session {
  return {
    id: nanoid(),
    name: "New Chat",
    messages: [],
    createdAt: new Date().toISOString(),
  };
}
export function useChatSessions() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [active, setActive] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const current = sessions.find((s) => s.id === active);
  const storage = useRef(true);
  useEffect(() => {
    try {
      const saved: Session[] = JSON.parse(
        localStorage.getItem("chatSessions") || "[]",
      );
      if (
        !Array.isArray(saved) ||
        saved.some(
          (s) => typeof s.name !== "string" || !Array.isArray(s.messages),
        )
      )
        throw Error();
      if (saved.length) {
        setSessions(saved);
        setActive(
          saved.find((s) => s.id === localStorage.getItem("activeChat"))?.id ||
            saved[0].id,
        );
        return;
      }
    } catch {
      storage.current = false;
      toast.error(
        "Could not read chat history. Changes will stay in this tab.",
      );
    }
    const first = empty();
    setSessions([first]);
    setActive(first.id);
  }, []);
  useEffect(() => {
    if (!sessions.length || loading || !storage.current) return;
    try {
      localStorage.setItem("chatSessions", JSON.stringify(sessions));
      localStorage.setItem("activeChat", active);
      localStorage.setItem("chatSessionsVersion", "1.0");
    } catch {
      toast.error("Chat storage is full or unavailable.");
    }
  }, [sessions, active, loading]);
  function patch(id: string, change: Partial<Session>) {
    setSessions((list) =>
      list.map((s) => (s.id === id ? { ...s, ...change } : s)),
    );
  }
  function stop() {
    request.current?.abort();
    request.current = null;
    setLoading(false);
    setError("");
  }
  function select(id: string) {
    stop();
    setActive(id);
  }
  function create() {
    const blank = sessions.find((s) => !s.messages.length);
    if (blank) return select(blank.id);
    const fresh = empty();
    setSessions((list) => [fresh, ...list]);
    select(fresh.id);
  }
  function remove(id: string) {
    const rest = sessions.filter((s) => s.id !== id);
    if (!rest.length) rest.push(empty());
    setSessions(rest);
    if (active === id) select(rest[0].id);
  }
  async function ask(text: string, year: number, mode: string, retry = false) {
    const content = text.trim();
    if (!content || !current || request.current) return;
    const user: Turn = { id: nanoid(), role: "user", content };
    const turns = retry
      ? current.messages.slice(
          0,
          current.messages.findLastIndex((m) => m.role === "user") + 1,
        )
      : [...current.messages, user];
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    patch(active, {
      messages: turns,
      ...(!current.messages.length && /^New Chat( \d+)?$/.test(current.name)
        ? { name: content.slice(0, 62) }
        : {}),
    });
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: turns
            .slice(-12)
            .map(({ role, content }) => ({ role, content })),
          year,
          mode,
        }),
      });
      if (!response.ok || !response.body) throw Error();
      const stream = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      const answer: Turn = {
        id: nanoid(),
        role: "assistant",
        content: "",
        source: response.headers.get("X-Source"),
      };
      while (true) {
        const { done, value } = await stream.read();
        if (controller.signal.aborted) return;
        if (done) break;
        answer.content += value;
        patch(active, { messages: [...turns, { ...answer }] });
      }
      if (!answer.content) throw Error();
    } catch {
      if (!controller.signal.aborted)
        setError(
          "Couldn’t complete the answer. Check your connection and retry.",
        );
    } finally {
      if (request.current === controller) {
        setLoading(false);
        request.current = null;
      }
    }
  }
  return {
    sessions,
    current,
    loading,
    error,
    ask,
    stop,
    select,
    patch,
    remove,
    create,
  };
}
