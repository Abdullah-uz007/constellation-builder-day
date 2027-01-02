"use client";

import { FormEvent, useEffectEvent, useEffect, useMemo, useRef, useState } from "react";
import { supabase, Person } from "@/lib/supabase";
import { funnyTitle, initials } from "@/lib/fun";
import { sample, tint } from "@/lib/sky";
import { Sky } from "./sky";
import {
  Orbit,
  Users,
  Layers,
  QrCode,
  Plus,
  Search,
  X,
  Bookmark,
  Shuffle,
  ChevronRight,
  RefreshCw,
  MapPin,
  Hand,
  Sparkles,
  ChevronDown,
  Copy,
  ArrowRight,
} from "lucide-react";

function reactionPosition() {
  return 6 + Math.random() * 88;
}
function cleanTag(t: string) {
  return t
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9+.#-]/g, "")
    .slice(0, 20);
}

// ---- icebreakers, picked from a tag you share (or theirs)
const OPENERS: Record<string, string[]> = {
  ai: ["Which model are you secretly paying for?", "Has your agent taken your job yet?"],
  ml: ["How many GPUs did you sacrifice this week?", "Is it overfitting, or is it just you?"],
  dl: ["How deep is too deep?"],
  python: ["Tabs or spaces? Choose your fighter.", "What’s your most cursed one-liner?"],
  flutter: ["One codebase, really? Be honest.", "Hot reload saved your life today?"],
  nextjs: ["App router or pages router? Careful now.", "How many times did you clear .next today?"],
  react: ["How many useEffects is too many?", "Have you ever truly understood a re-render?"],
  supabase: ["What’s your RLS horror story?", "Did Realtime fire first try for you too?"],
  design: ["What font are you judging me in right now?", "Figma or chaos?"],
  ux: ["What’s the worst button you’ve ever pressed?", "Rate this event’s signage out of 10."],
  fintech: ["Can you explain my bank fees to me?", "Cash or card, as a builder?"],
  edtech: ["What did school never teach you?", "Best teacher you ever had?"],
  healthtech: ["Should I worry about my screen time?", "What would you fix first in a hospital?"],
  gamedev: ["Unity or Unreal? Choose carefully.", "What game ruined your sleep schedule?"],
  unity: ["How many prefabs deep are you right now?"],
  web3: ["Is it still early?", "Explain gas fees like I’m five."],
  startups: ["How many pivots so far today?", "What’s your one-line pitch, no buzzwords?"],
  agritech: ["Can AI tell me why my plants keep dying?"],
  climate: ["What’s the one thing you’d fix first?"],
};
const GENERIC = [
  "What are you building today?",
  "What broke first this morning?",
  "If your project was a snack, what would it be?",
  "What would you build with one more hour?",
];

// reactions anyone can send; incoming broadcasts outside this set are ignored
const EMOJIS = ["🔥", "🚀", "👏", "😂", "💚"];

function opener(tags: string[], seed: number) {
  const pool = tags.flatMap((t) => (Object.hasOwn(OPENERS, t) ? OPENERS[t] : []));
  const all = [...pool, ...GENERIC];
  return all[Math.abs(seed) % all.length];
}

export default function Home() {
  const [people, setPeople] = useState<Person[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [name, setName] = useState("");
  const [tagText, setTagText] = useState("");
  const [findMe, setFindMe] = useState("");
  const [roll, setRoll] = useState(0);
  const [hasKey, setHasKey] = useState(false);
  const [floats, setFloats] = useState<{ id: string; e: string; x: number }[]>([]);
  const [toasts, setToasts] = useState<{ id: string; text: string; actionId?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errField, setErrField] = useState<"name" | "tags" | "form" | null>(null);
  const [meId, setMeId] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const tagsRef = useRef<HTMLInputElement>(null);
  // latest people for timers and callbacks that outlive a render
  const peopleRef = useRef<Person[]>([]);
  const meIdRef = useRef<string | null>(null);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const [pulse, setPulse] = useState("");
  const [demo, setDemo] = useState(false);
  const [panel, setPanel] = useState("");
  const [query, setQuery] = useState("");
  const [saved, setSaved] = useState<string[]>([]);
  const [mini, setMini] = useState(false);

  const [filter, setFilter] = useState("");
  const [onlySaved, setOnlySaved] = useState(false);
  useEffect(() => {
    peopleRef.current = people;
    meIdRef.current = meId;
  }, [people, meId]);
  function close() {
    setPanel("");
    setSelected(null);
    setQuery("");
    setFilter("");
    setOnlySaved(false);
  }
  function showPerson(id: string) {
    close();
    setSelected(id);
    setRoll(0);
  }
  function openPanel(value: string) {
    close();
    setError("");
    setPanel(value);
  }
  const handleShortcut = useEffectEvent(() => openPanel("builders"));
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") close();
      if (e.key === "/" && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        handleShortcut();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const lastEmojiRef = useRef(-Infinity);
  const lastWaveRef = useRef(-Infinity);
  function pushToast(text: string, actionId?: string) {
    const id = crypto.randomUUID();
    setToasts((t) => [...t.slice(-2), { id, text, actionId }]);
    setTimeout(() => setToasts((t) => t.filter((q) => q.id !== id)), 8000);
  }

  function addFloat(e: string) {
    if (!EMOJIS.includes(e)) return;
    const id = crypto.randomUUID();
    const x = reactionPosition();
    setFloats((f) => [...f.slice(-40), { id, e, x }]);
    setTimeout(() => setFloats((f) => f.filter((q) => q.id !== id)), 3300);
  }

  // names and places come from our own table, never from the broadcast payload
  function onWave(pl: { to?: string; from?: string }) {
    const all = peopleRef.current;
    const target = all.find((p) => p.id === String(pl?.to ?? ""));
    const sender = all.find((p) => p.id === String(pl?.from ?? ""));
    if (!target || !sender) return;
    setPulse(target.id);
    setTimeout(() => setPulse(""), 2000);
    if (target.id === meIdRef.current) {
      const shared = sender.tags.filter((t) => target.tags.includes(t));
      pushToast(
        `👋 ${sender.name} waved at you` +
          (shared.length ? ` · you both like ${shared.map((t) => "#" + t).join(" ")}` : "") +
          (sender.find_me ? ` · 📍 ${sender.find_me}` : ""),
        sender.id,
      );
    }
  }

  function sendEmoji(e: string, now: number) {
    if (now - lastEmojiRef.current < 1200) return;
    lastEmojiRef.current = now;
    if (demo) return addFloat(e);
    if (!live) return pushToast("Reconnecting. Try again shortly.");
    channelRef.current?.send({ type: "broadcast", event: "emoji", payload: { e } });
  }

  function sendWave(to: string, now: number) {
    if (!meId) return;
    if (now - lastWaveRef.current < 4000) {
      pushToast("Easy there. One wave every few seconds 😅");
      return;
    }
    lastWaveRef.current = now;
    if (demo) {
      onWave({ to, from: meId });
      return pushToast("Demo wave • visible only here");
    }
    if (!live) return pushToast("Reconnecting. Try again shortly.");
    channelRef.current?.send({ type: "broadcast", event: "wave", payload: { to, from: meId } });
    const name = peopleRef.current.find((p) => p.id === to)?.name ?? "them";
    pushToast(`Wave sent to ${name} 👋 Now go say hi.`);
  }

  const receiveWave = useEffectEvent(onWave);
  function addPerson(p: Person) {
    setPeople((prev) => (prev.some((q) => q.id === p.id) ? prev : [...prev, p]));
  }
  useEffect(() => {
    let active = true;
    const resize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    resize();
    window.addEventListener("resize", resize);
    queueMicrotask(() => {
      if (!active) return;
      try {
        setSaved(JSON.parse(localStorage.getItem("star-bookmarks") || "[]"));
      } catch {}
    });
    function preview() {
      setDemo(true);
      setPeople(sample);
      setLoaded(true);
      try {
        const raw = sessionStorage.getItem("demo-star");
        if (raw) {
          const p = JSON.parse(raw);
          addPerson(p);
          setMeId(p.id);
          setHasKey(true);
        }
      } catch {}
    }
    async function connect() {
      if (new URLSearchParams(location.search).get("demo") === "1") return preview();
      const { data, error } = await supabase
        .from("people")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(2000)
        .abortSignal(AbortSignal.timeout(7000));
      if (!active) return;
      if (error) {
        preview();
        pushToast("Live room unavailable. Exploring a local demo instead.");
        return;
      }
      try {
        setMeId(localStorage.getItem("constellation-me"));
        setHasKey(!!localStorage.getItem("constellation-key"));
      } catch {}
      setPeople(data);
      setLoaded(true);

      // one channel: database inserts + broadcast reactions and waves
      const channel = supabase
        .channel("room", { config: { broadcast: { self: true } } })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "people" }, (payload) => {
          const p = payload.new as Person;
          addPerson(p);
          setTimeout(() => {
            if (p.id !== meIdRef.current)
              pushToast(`✨ ${p.name} just landed as ${funnyTitle(p.tags, p.id)}`, p.id);
          }, 1500);
        })
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "people" }, (payload) => {
          const id = (payload.old as { id?: string })?.id;
          if (id) setPeople((prev) => prev.filter((q) => q.id !== id));
        })
        .on("broadcast", { event: "emoji" }, ({ payload }) => addFloat(String(payload?.e ?? "")))
        .on("broadcast", { event: "wave" }, ({ payload }) => receiveWave(payload))
        .subscribe((status) => setLive(status === "SUBSCRIBED"));
      channelRef.current = channel;
    }
    queueMicrotask(() => {
      if (active) connect();
    });
    return () => {
      active = false;
      window.removeEventListener("resize", resize);
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, []);
  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of people) for (const t of p.tags) m.set(t, (m.get(t) || 0) + 1);
    return m;
  }, [people]);

  const popular = useMemo(
    () => [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t),
    [tagCounts],
  );

  function addChip(t: string) {
    const cur = tagText.split(",").map(cleanTag).filter(Boolean);
    if (cur.includes(t)) {
      setTagText(cur.filter((c) => c !== t).join(", "));
      return;
    }
    if (cur.length >= 3) return;
    setTagText([...cur, t].join(", "));
    if (errField === "tags") {
      setError("");
      setErrField(null);
    }
  }

  const chosen = tagText.split(",").map(cleanTag).filter(Boolean);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setErrField(null);
    const n = name.trim().slice(0, 40);
    const tags = [...new Set(chosen)];
    if (tags.length > 3) {
      setError("Choose up to three interests.");
      setErrField("tags");
      tagsRef.current?.focus();
      return;
    }
    if (!n) {
      setError("Add your name so people can find you.");
      setErrField("name");
      nameRef.current?.focus();
      return;
    }
    if (tags.length === 0) {
      setError("Add at least one tag, like ai or flutter.");
      setErrField("tags");
      tagsRef.current?.focus();
      return;
    }

    if (demo) {
      const p = { name: n, tags, id: "demo-you", find_me: findMe, created_at: "" };
      try {
        sessionStorage.setItem("demo-star", JSON.stringify(p));
      } catch {}
      setMeId(p.id);
      setHasKey(true);
      addPerson(p);
      showPerson(p.id);
      setBusy(false);
      return;
    }
    setBusy(true);
    // a secret only this device knows; it is what lets you delete yourself and swipe later
    const key = crypto.randomUUID() + crypto.randomUUID();
    const { data, error } = await supabase.rpc("add_person", {
      p_name: n,
      p_tags: tags,
      p_find_me: findMe.trim().slice(0, 60),
      p_key: key,
    });
    setBusy(false);
    if (error) {
      setError(`Couldn’t add you: ${error.message}. Check your connection and try again.`);
      setErrField("form");
      return;
    }
    const p = data as Person;
    try {
      localStorage.setItem("constellation-me", p.id);
      localStorage.setItem("constellation-key", key);
    } catch {}
    setMeId(p.id);
    setHasKey(true);

    addPerson(p);
    showPerson(p.id);
    setName("");
    setTagText("");
    setFindMe("");
  }
  async function removeMe() {
    if (!meId) return;
    if (!window.confirm("Remove yourself from the constellation? This can’t be undone.")) return;

    if (demo) {
      try {
        sessionStorage.removeItem("demo-star");
      } catch {}
      setPeople(sample);
      setMeId(null);
      setHasKey(false);
      close();
      return;
    }
    let key = "";
    try {
      key = localStorage.getItem("constellation-key") || "";
    } catch {}
    const { data, error } = await supabase.rpc("delete_person", { p_id: meId, p_key: key });
    if (error || !data) {
      pushToast("Couldn’t remove you. Only the phone that added you can do that.");
      return;
    }
    const gone = meId;
    setPeople((prev) => prev.filter((q) => q.id !== gone));
    setSelected(null);
    setMeId(null);
    setHasKey(false);
    try {
      localStorage.removeItem("constellation-me");
      localStorage.removeItem("constellation-key");
    } catch {}
    pushToast("You’re off the map. Come back any time.");
  }
  const me = people.find((p) => p.id === meId);

  const person = people.find((p) => p.id === selected);
  const shared = person?.tags.filter((t) => me?.tags.includes(t)) || [];
  const results = people.filter(
    (p) =>
      (!filter || p.tags.includes(filter)) &&
      (!onlySaved || saved.includes(p.id)) &&
      [p.name, ...p.tags].some((s) =>
        s.toLowerCase().includes(query.trim().toLowerCase().replace(/^#/, "")),
      ),
  );
  function bookmark(id: string) {
    const next = saved.includes(id) ? saved.filter((s) => s !== id) : [...saved, id];
    setSaved(next);
    try {
      localStorage.setItem("star-bookmarks", JSON.stringify(next));
    } catch {
      pushToast("Saved for this visit only.");
    }
  }
  function surprise() {
    const list = results.filter((p) => p.id !== meId && p.id !== selected);
    if (list.length) showPerson(list[Math.floor(Math.random() * list.length)].id);
    else pushToast("No other builders in this selection.");
  }
  function pickStar(id: string) {
    if (!id.startsWith("tag:")) return showPerson(id);
    const t = id.slice(4);
    close();
    setFilter(t === filter ? "" : t);
  }
  const room = "constellation-eight-woad.vercel.app";
  return (
    <main className="space">
      <Sky
        people={people}
        tags={popular}
        w={size.w}
        h={size.h}
        selected={selected}
        filter={filter}
        pulse={pulse}
        me={me?.id}
        choose={pickStar}
        clear={close}
      />
      <header>
        <div className="brand">
          <Orbit />
          Constellation
        </div>
        <nav>
          <button className={!panel || panel === "join" || panel === "qr" ? "current" : ""} onClick={close}>
            <Orbit />
            Map
          </button>
          <button className={panel === "builders" ? "current" : ""} onClick={() => setPanel("builders")}>
            <Users />
            Builders
          </button>
          <button
            onClick={() => {
              if (me) location.assign(demo ? "/match?demo=1" : "/match");
              else openPanel("match");
            }}
          >
            <Layers />
            Match
          </button>
        </nav>
        <div className="actions">
          <button title="Scan to join" className="square" onClick={() => openPanel("qr")}>
            <QrCode />
          </button>
          <button
            className="primary"
            disabled={!loaded}
            onClick={() => (me ? showPerson(me.id) : openPanel("join"))}
          >
            {me ? (
              <>
                <Sparkles />
                My star
              </>
            ) : (
              <>
                <Plus />
                Join room
              </>
            )}
          </button>
        </div>
      </header>
      <section className="event">
        <div className="eyebrow">
          <svg width="15" height="17" viewBox="0 0 20 22">
            <path fill="#42df9f" d="M11 0 1 12h8v10L19 9h-8Z" />
          </svg>{" "}
          SUPABASE <span> / </span> PESHAWAR
        </div>
        <h1>Builder Day</h1>
        <div className="stats">
          <button onClick={() => openPanel("builders")}>{people.length} builders</button> · {popular.length}{" "}
          interests
        </div>
        {demo ? (
          <button
            onClick={() => {
              history.replaceState(null, "", "/");
              location.reload();
            }}
            title="Try the live room again"
            className="status demo"
          >
            Demo room <RefreshCw size={12} />
          </button>
        ) : (
          <div className="status">
            <i style={{ color: live ? "#6cf3bc" : "#9196ae" }} />
            {live ? "Live" : loaded ? "Reconnecting" : "Connecting"}
          </div>
        )}
      </section>
      <div className="discover">
        <button className="glass search" title="Find a builder" onClick={() => openPanel("builders")}>
          <Search />
          <span>Search builders</span>
          <kbd>/</kbd>
        </button>
        <button className="glass square" title="Discover a random builder" onClick={surprise}>
          <Shuffle />
        </button>
      </div>
      {loaded && !people.length && (
        <div className="empty">
          <Sparkles />
          <h2>Be the first star</h2>
          <button className="primary" onClick={() => openPanel("join")}>
            Join room
          </button>
        </div>
      )}
      {!!popular.length && (
        <aside className={"legend glass " + (mini ? "mini" : "")}>
          <button className="legendHead" onClick={() => setMini(!mini)}>
            Interests <ChevronDown />
          </button>
          <div className="rows">
            {popular.slice(0, 7).map((t, i) => (
              <button className={filter === t ? "chosen" : ""} key={t} onClick={() => pickStar("tag:" + t)}>
                <i style={{ color: tint(i) }} />#{t}
                <span>{tagCounts.get(t)}</span>
              </button>
            ))}
            {popular.length > 7 && (
              <button onClick={() => openPanel("builders")}>
                All interests <ChevronRight />
              </button>
            )}
          </div>
        </aside>
      )}
      {filter && panel !== "builders" && (
        <div className="selection glass">
          <button onClick={() => setPanel("builders")}>
            #{filter} · {results.length} builders <ChevronRight />
          </button>
          <button title="Clear filter" onClick={close}>
            <X />
          </button>
        </div>
      )}
      <div className="reactions glass">
        {EMOJIS.map((e) => (
          <button key={e} title={"React " + e} onClick={(event) => sendEmoji(e, event.timeStamp)}>
            {e}
          </button>
        ))}
      </div>
      {floats.map((f) => (
        <span className="float-emoji" key={f.id} style={{ left: f.x + "%" }}>
          {f.e}
        </span>
      ))}
      <div className="notices" aria-live="polite">
        {toasts.map((t) => (
          <div className="glass toast-in" key={t.id}>
            {t.text}
            {t.actionId && <button onClick={() => showPerson(t.actionId!)}>View star</button>}
          </div>
        ))}
      </div>
      {person && (
        <article className="profile glass toast-in">
          <button className="dismiss" title="Close profile" onClick={close}>
            <X />
          </button>
          <div className="avatar">{initials(person.name)}</div>
          <h2>{person.name}</h2>
          <p>{funnyTitle(person.tags, person.id)}</p>
          <div className="chips">
            {person.tags.map((t) => (
              <button key={t} onClick={() => pickStar("tag:" + t)}>
                #{t}
              </button>
            ))}
          </div>
          {person.find_me && (
            <p>
              <MapPin size={15} /> {person.find_me}
            </p>
          )}
          {me === person ? (
            <>
              <p>Choose an interest to see who shares it.</p>
              {hasKey && (
                <button className="danger" onClick={removeMe}>
                  Remove my star
                </button>
              )}
            </>
          ) : (
            <>
              <div className="opener">
                <button title="Another icebreaker" onClick={() => setRoll(roll + 1)}>
                  <RefreshCw />
                </button>
                <small>{shared.length ? "Shared · " + shared.join(", ") : "Icebreaker"}</small>
                <div>{opener(shared.length ? shared : person.tags, roll)}</div>
              </div>
              <div className="actions">
                <button
                  className="primary"
                  onClick={(event) => (me ? sendWave(person.id, event.timeStamp) : openPanel("join"))}
                >
                  <Hand />
                  {me ? "Wave" : "Join to wave"}
                </button>
                <button
                  className="square"
                  title={saved.includes(person.id) ? "Unsave" : "Save builder"}
                  onClick={() => bookmark(person.id)}
                >
                  <Bookmark fill={saved.includes(person.id) ? "currentColor" : "none"} />
                </button>
              </div>
            </>
          )}
        </article>
      )}
      {panel && (
        <dialog
          key={panel}
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={close}
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="sheet">
            <button className="dismiss" title="Close" onClick={close}>
              <X />
            </button>
            {panel === "builders" && (
              <>
                <h2>
                  Builders <small>{results.length}</small>
                </h2>
                <input
                  autoFocus
                  placeholder="Search by name or interest"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <div className="actions">
                  <select aria-label="Interest" value={filter} onChange={(e) => setFilter(e.target.value)}>
                    <option value="">All interests</option>
                    {popular.map((t) => (
                      <option value={t} key={t}>
                        #{t}
                      </option>
                    ))}
                  </select>
                  <button className={onlySaved ? "chosen" : ""} onClick={() => setOnlySaved(!onlySaved)}>
                    <Bookmark />
                    Saved
                  </button>
                </div>
                <div className="directory">
                  {results.map((p) => (
                    <button key={p.id} onClick={() => showPerson(p.id)}>
                      <span className="avatar">{initials(p.name)}</span>
                      <span>
                        {p.name}
                        <small>{p.tags.map((t) => "#" + t).join(" ")}</small>
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
                  {!results.length && (
                    <p>
                      {onlySaved
                        ? "Save builders using the bookmark on their profile."
                        : "No builders found. Try another name or interest."}
                    </p>
                  )}
                </div>
              </>
            )}
            {panel === "match" && (
              <>
                <h2>Find a teammate</h2>
                <p>
                  Join with your interests to browse builder cards. Swipe right to connect. If you both say
                  yes, you’ll see a match.
                </p>
                <button className="primary" onClick={() => openPanel("join")}>
                  Join room <ArrowRight />
                </button>
              </>
            )}
            {panel === "join" && (
              <form onSubmit={onSubmit}>
                <h2>{demo ? "Join the demo" : "Join Builder Day"}</h2>
                <p>
                  {demo
                    ? "Sample builders and local interactions only. Nothing is posted to the live room."
                    : "Your star is public. Use a display name and avoid private contact details. Keep this browser to remove your star."}
                </p>
                <label>
                  Display name
                  <input
                    ref={nameRef}
                    autoFocus
                    placeholder="Your name"
                    value={name}
                    maxLength={40}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  Interests · up to three
                  <input
                    ref={tagsRef}
                    placeholder="ai, design, react"
                    value={tagText}
                    onChange={(e) => setTagText(e.target.value)}
                  />
                </label>
                <div className="chips">
                  {(popular.length ? popular : ["ai", "design", "react", "supabase"])
                    .slice(0, 7)
                    .map((t) => (
                      <button
                        type="button"
                        key={t}
                        className={chosen.includes(t) ? "chosen" : ""}
                        onClick={() => addChip(t)}
                      >
                        #{t}
                      </button>
                    ))}
                </div>
                <label>
                  Event table or team · optional
                  <input
                    value={findMe}
                    maxLength={60}
                    placeholder="Team Orbit"
                    onChange={(e) => setFindMe(e.target.value)}
                  />
                </label>
                {error && (
                  <p role="alert" className="danger">
                    {error}
                  </p>
                )}
                <button className="primary" disabled={busy}>
                  <Sparkles />
                  {busy ? "Joining…" : "Add my star"}
                </button>
              </form>
            )}
            {panel === "qr" && (
              <>
                <h2>Scan to join the live room</h2>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/qr.svg" alt={"QR for " + room} className="qr" />
                <button
                  onClick={async (e) => {
                    const btn = e.currentTarget;
                    try {
                      await navigator.clipboard.writeText("https://" + room);
                      btn.textContent = "Link copied";
                    } catch {
                      btn.textContent = room;
                    }
                  }}
                >
                  <Copy />
                  {room}
                </button>
              </>
            )}
          </div>
        </dialog>
      )}
    </main>
  );
}
