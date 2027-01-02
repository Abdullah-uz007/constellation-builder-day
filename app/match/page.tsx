"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { supabase, type Person } from "@/lib/supabase";
import { avatarColors, compatibility, funnyTitle, hue, initials, tagEmoji } from "@/lib/fun";

import { sample } from "@/lib/sky";

const YES_QUIPS = [
  "Bold move. 😎",
  "Co-founder energy ⚡",
  "Hackathon soulmate?",
  "Shipping together 🚢",
  "Commit and push 💚",
  "That’s a yes from the jury",
];
const NO_QUIPS = [
  "Ouch. 🥶",
  "Left on read.",
  "Maybe next sprint.",
  "git reset --hard 💀",
  "They’ll be fine… probably",
  "Not today, recruiter.",
];
const BURST = ["🤝", "🎉", "💚", "🚀", "✨", "🔥"];

function buzz(p: number | number[]) {
  try {
    navigator.vibrate?.(p);
  } catch {}
}

function Avatar({ p, size = 88 }: { p: Person; size?: number }) {
  const [a, b] = avatarColors(p.id + p.name);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div
        aria-hidden="true"
        className="flex h-full w-full items-center justify-center rounded-full font-semibold text-[#141125] shadow-lg"
        style={{
          background: `linear-gradient(135deg, rgb(${a}) 0%, rgb(${b}) 100%)`,
          fontSize: size * 0.36,
        }}
      >
        {initials(p.name)}
      </div>
      <div className="absolute -bottom-1 -right-1 flex gap-0.5">
        {p.tags.slice(0, 3).map((t) => (
          <span
            key={t}
            aria-hidden="true"
            className="flex items-center justify-center rounded-full border border-[#33354c] bg-[#0a0b16]"
            style={{ width: size * 0.32, height: size * 0.32, fontSize: size * 0.17 }}
          >
            {tagEmoji(t)}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function MatchPage() {
  const [demo, setDemo] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [meId, setMeId] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [swiped, setSwiped] = useState<string[]>([]);
  const [history, setHistory] = useState<{ id: string; like: boolean }[]>([]);
  const [matches, setMatches] = useState<Person[]>([]);
  const [popup, setPopup] = useState<Person | null>(null);
  const [dx, setDx] = useState(0);
  const [dy, setDy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [leaving, setLeaving] = useState(0);
  const [quip, setQuip] = useState<{ id: number; text: string; yes: boolean } | null>(null);
  const [error, setError] = useState("");
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const last = useRef<{ x: number; t: number }>({ x: 0, t: 0 });
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  async function loadMatches(id: string, k: string) {
    const { data } = await supabase.rpc("my_matches", { p_id: id, p_key: k });
    if (data) setMatches(data as Person[]);
    return (data as Person[]) ?? [];
  }

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (new URLSearchParams(location.search).get("demo") === "1") {
        const profile = JSON.parse(sessionStorage.getItem("demo-star") || "null");
        setDemo(true);
        setLoaded(true);
        setPeople(profile ? [profile, ...sample] : sample);
        if (profile) {
          setMeId(profile.id);
          setKey("demo");
        }
        return;
      }
      let id: string | null = null;
      let k = "";
      try {
        id = localStorage.getItem("constellation-me");
        k = localStorage.getItem("constellation-key") || "";
        setSwiped(JSON.parse(localStorage.getItem("constellation-swiped-" + id) || "[]"));
      } catch {}
      setMeId(id);
      setKey(k);
      supabase
        .from("people")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(2000)
        .then(({ data, error }) => {
          setLoaded(true);
          if (error) setError(`Couldn’t load people: ${error.message}`);
          if (data) setPeople(data as Person[]);
        });
      if (id && k) loadMatches(id, k);

      const channel = supabase
        .channel("room")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "people" }, (payload) => {
          const p = payload.new as Person;
          setPeople((prev) => (prev.some((q) => q.id === p.id) ? prev : [...prev, p]));
        })
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "people" }, (payload) => {
          const gone = (payload.old as { id?: string })?.id;
          if (gone) setPeople((prev) => prev.filter((q) => q.id !== gone));
        })
        // someone just matched with you: confirm with the database before celebrating
        .on("broadcast", { event: "match" }, async ({ payload }) => {
          if (!id || !k || String(payload?.b ?? "") !== id) return;
          const list = await loadMatches(id, k);
          const who = list.find((p) => p.id === String(payload?.a ?? ""));
          if (who) {
            setPopup(who);
            buzz([30, 60, 30, 60, 80]);
          }
        })
        .subscribe();
      channelRef.current = channel;
    });
    return () => {
      active = false;
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, []);

  const me = people.find((p) => p.id === meId);

  // most tags in common first
  const deck = useMemo(() => {
    if (!me) return [];
    return people
      .filter((p) => p.id !== me.id && !swiped.includes(p.id))
      .map((p) => ({
        p,
        shared: p.tags.filter((t) => me.tags.includes(t)),
        compat: compatibility(me.tags, p.tags, p.id + me.id),
      }))
      .sort((a, b) => b.shared.length - a.shared.length || hue(a.p.id + me.id) - hue(b.p.id + me.id));
  }, [people, me, swiped]);

  const top = deck[0];

  function say(yes: boolean) {
    const list = yes ? YES_QUIPS : NO_QUIPS;
    setQuip({ id: Date.now(), text: list[Math.floor(Math.random() * list.length)], yes });
    setTimeout(() => setQuip((q) => (q && Date.now() - q.id > 1000 ? null : q)), 1300);
  }

  async function decide(like: boolean) {
    if (!top || !me || leaving) return;
    const target = top.p;
    setLeaving(like ? 1 : -1);
    buzz(12);
    say(like);
    setTimeout(() => {
      setSwiped((s) => {
        const next = [...s, target.id];
        try {
          if (!demo) localStorage.setItem("constellation-swiped-" + me.id, JSON.stringify(next));
        } catch {}
        return next;
      });
      setHistory((h) => [...h, { id: target.id, like }]);
      setLeaving(0);
      setDx(0);
      setDy(0);
    }, 280);
    if (!like) return;
    if (demo) {
      setTimeout(() => {
        setPopup(target);
        setMatches((prev) => [...prev, target]);
      }, 350);
      return;
    }
    const { data, error } = await supabase.rpc("like_person", {
      p_from: me.id,
      p_key: key,
      p_to: target.id,
    });
    if (error) {
      setError("Couldn’t save that swipe. Only the phone that added you can swipe as you.");
      return;
    }
    if (data) {
      setTimeout(() => {
        setPopup(target);
        buzz([30, 60, 30, 60, 80]);
      }, 350);
      loadMatches(me.id, key);
      channelRef.current?.send({ type: "broadcast", event: "match", payload: { a: me.id, b: target.id } });
    }
  }

  // only a pass can be undone; a like has already been sent
  const lastMove = history[history.length - 1];
  function undo() {
    if (!lastMove || lastMove.like || !me) return;
    setHistory((h) => h.slice(0, -1));
    setSwiped((s) => {
      const next = s.filter((x) => x !== lastMove.id);
      try {
        if (!demo) localStorage.setItem("constellation-swiped-" + me.id, JSON.stringify(next));
      } catch {}
      return next;
    });
    setQuip({ id: Date.now(), text: "Second chances ↩", yes: true });
    setTimeout(() => setQuip(null), 1300);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (popup) {
        if (e.key === "Escape" || e.key === "Enter") setPopup(null);
        return;
      }
      if (e.key === "ArrowRight") decide(true);
      if (e.key === "ArrowLeft") decide(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function onDown(e: RPointerEvent) {
    if (leaving) return;
    start.current = { x: e.clientX, y: e.clientY, t: performance.now() };
    last.current = { x: e.clientX, t: performance.now() };
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onMove(e: RPointerEvent) {
    if (!start.current) return;
    setDx(e.clientX - start.current.x);
    setDy((e.clientY - start.current.y) * 0.3);
    last.current = { x: e.clientX, t: performance.now() };
  }
  function onUp(e: RPointerEvent) {
    if (!start.current) return;
    // a quick flick counts even if the drag was short
    const v = (e.clientX - last.current.x) / Math.max(1, performance.now() - last.current.t);
    start.current = null;
    setDragging(false);
    if (dx > 110 || (dx > 40 && v > 0.4)) decide(true);
    else if (dx < -110 || (dx < -40 && v < -0.4)) decide(false);
    else {
      setDx(0);
      setDy(0);
    }
  }

  const x = leaving ? leaving * 720 : dx;
  const y = leaving ? -40 : dy;
  const pull = Math.min(Math.abs(x) / 140, 1);
  const transition = dragging
    ? "none"
    : leaving
      ? "transform 300ms cubic-bezier(0.2, 0.8, 0.2, 1)"
      : "transform 450ms cubic-bezier(0.175, 0.885, 0.32, 1.275)";

  return (
    <main className="min-h-dvh overflow-x-hidden px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] text-white">
      <div className="mx-auto max-w-md">
        <a
          href={demo ? "/?demo=1" : "/"}
          className="inline-flex min-h-[44px] items-center text-sm text-white/60 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9a3ff]"
        >
          ← Back to the map
        </a>
        <p className="mt-2 text-xs font-medium uppercase tracking-[0.2em] text-[#b9a3ff]">
          <span translate="no">Supabase</span> Builder Day · Peshawar
        </p>
        <h1 className="mt-2 text-balance text-3xl font-semibold tracking-tight">Swipe for teammates</h1>
        <p className="mt-2 text-sm text-white/60">
          {demo && <strong>Demo room · All likes simulate a match. </strong>}Swipe right on people you’d
          build with. If they swipe right on you too, it’s a match.
        </p>

        {!loaded && <p className="mt-10 text-white/60">Loading the room…</p>}

        {loaded && (!me || !key) && (
          <div className="mt-8 rounded-xl border border-[#33354c] bg-[#151627] p-5">
            <p className="font-semibold">Add yourself to the map first.</p>
            <p className="mt-1 text-sm text-white/60">
              Swiping uses the profile you added on this phone, so people know who liked them.
            </p>
            <a
              href={demo ? "/?demo=1" : "/"}
              className="mt-4 inline-flex min-h-[44px] items-center rounded-lg bg-[#b9a3ff] px-4 font-semibold text-[#141125] transition hover:bg-[#d4c7ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b9a3ff]"
            >
              Add me to the constellation
            </a>
          </div>
        )}

        {loaded && me && key && (
          <>
            <div className="relative mt-6 h-[25rem] select-none">
              {deck[1] && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl border border-[#33354c] bg-[#22233a] p-6"
                  style={{
                    transform: `scale(${0.93 + 0.07 * pull}) translateY(${14 * (1 - pull)}px)`,
                    opacity: 0.55 + 0.45 * pull,
                    transition: dragging ? "none" : "transform 300ms ease-out, opacity 300ms ease-out",
                  }}
                >
                  <Avatar p={deck[1].p} size={72} />
                </div>
              )}
              {top ? (
                <div
                  key={top.p.id}
                  role="group"
                  aria-label={`${top.p.name}. Swipe right to build together, left to pass.`}
                  onPointerDown={onDown}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  className="absolute inset-0 cursor-grab touch-none overflow-hidden rounded-2xl border border-[#33354c] bg-[#151627] p-6 shadow-2xl will-change-transform active:cursor-grabbing"
                  style={{
                    transform: `translate(${x}px, ${y}px) rotate(${x / 16}deg)`,
                    transition,
                    boxShadow:
                      x > 0
                        ? `0 0 ${40 * pull}px rgba(62,207,142,${0.45 * pull})`
                        : `0 0 ${40 * pull}px rgba(248,113,113,${0.45 * pull})`,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute right-5 top-5 rotate-12 rounded-md border-2 border-[#b9a3ff] px-2 py-0.5 text-lg font-bold text-[#b9a3ff]"
                    style={{
                      opacity: x > 0 ? pull : 0,
                      transform: `rotate(12deg) scale(${0.8 + 0.3 * pull})`,
                    }}
                  >
                    BUILD 🤝
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute left-5 top-5 rounded-md border-2 border-[#F87171] px-2 py-0.5 text-lg font-bold text-[#F87171]"
                    style={{
                      opacity: x < 0 ? pull : 0,
                      transform: `rotate(-12deg) scale(${0.8 + 0.3 * pull})`,
                    }}
                  >
                    PASS 🙅
                  </span>

                  <div className="mt-6 flex items-center gap-4">
                    <Avatar p={top.p} />
                    <div className="min-w-0">
                      <p className="break-words text-2xl font-semibold">{top.p.name}</p>
                      <p className="mt-0.5 text-sm italic text-[#b9a3ff]">
                        {funnyTitle(top.p.tags, top.p.id)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-white/60">Build compatibility</span>
                      <span className="font-semibold tabular-nums text-[#b9a3ff]">{top.compat.pct}%</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#33354c]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#b9a3ff] to-[#67e9d2]"
                        style={{ width: `${top.compat.pct}%`, transition: "width 600ms ease-out" }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-white/50">{top.compat.label}</p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {top.p.tags.map((t) => (
                      <span
                        key={t}
                        className={
                          top.shared.includes(t)
                            ? "rounded-full border border-[#b9a3ff]/60 bg-[#b9a3ff]/15 px-3 py-1 text-sm text-[#b9a3ff]"
                            : "rounded-full border border-[#33354c] px-3 py-1 text-sm text-white/70"
                        }
                      >
                        {tagEmoji(t)} #{t}
                      </span>
                    ))}
                  </div>
                  <p className="mt-4 text-sm text-white/70">
                    {top.shared.length
                      ? `You both like ${top.shared.map((t) => "#" + t).join(" ")}.`
                      : "Nothing in common yet. Opposites build great things."}
                  </p>
                  {top.p.find_me && (
                    <p className="mt-1 break-words text-sm text-white/90">
                      <span aria-hidden="true">📍 </span>
                      {top.p.find_me}
                    </p>
                  )}
                  <p className="absolute bottom-4 left-6 text-xs text-white/35">
                    {deck.length} left · drag, flick or use ← →
                  </p>
                </div>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#33354c] p-6 text-center">
                  <p className="text-4xl" aria-hidden="true">
                    🌌
                  </p>
                  <p className="mt-2 font-semibold">You’ve seen everyone.</p>
                  <p className="mt-1 text-sm text-white/60">
                    New people show up here the second they join.
                  </p>
                </div>
              )}

              {quip && (
                <p
                  key={quip.id}
                  aria-live="polite"
                  className={`toast-in pointer-events-none absolute -bottom-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border px-3 py-1 text-sm font-medium ${
                    quip.yes
                      ? "border-[#b9a3ff]/50 bg-[#0f2a1d] text-[#b9a3ff]"
                      : "border-[#F87171]/50 bg-[#2a1414] text-[#F87171]"
                  }`}
                >
                  {quip.text}
                </p>
              )}
            </div>

            <div className="mt-7 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => decide(false)}
                disabled={!top}
                aria-label="Pass"
                className="flex h-14 w-14 items-center justify-center rounded-full border border-[#33354c] bg-[#151627] text-xl text-[#F87171] transition hover:-translate-y-0.5 hover:border-[#F87171] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9a3ff] active:scale-90 disabled:opacity-40"
              >
                ✕
              </button>
              <button
                type="button"
                onClick={undo}
                disabled={!lastMove || lastMove.like}
                aria-label="Undo last pass"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#33354c] bg-[#151627] text-base text-[#67e9d2] transition hover:-translate-y-0.5 hover:border-[#67e9d2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9a3ff] active:scale-90 disabled:opacity-30"
              >
                ↩
              </button>
              <button
                type="button"
                onClick={() => decide(true)}
                disabled={!top}
                className="flex h-14 items-center justify-center gap-2 rounded-full bg-[#b9a3ff] px-6 font-semibold text-[#141125] transition hover:-translate-y-0.5 hover:bg-[#d4c7ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b9a3ff] active:scale-95 disabled:opacity-40"
              >
                🤝 Build together
              </button>
            </div>

            {error && (
              <p role="alert" className="mt-3 text-sm text-[#F87171]">
                {error}
              </p>
            )}

            <h2 className="mt-10 text-lg font-semibold">Your matches</h2>
            {matches.length === 0 ? (
              <p className="mt-1 text-sm text-white/50">
                No matches yet. When someone you liked likes you back, they show up here.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {matches.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center gap-3 rounded-lg border border-[#b9a3ff]/40 bg-[#151627] p-3"
                  >
                    <Avatar p={m} size={44} />
                    <div className="min-w-0">
                      <p className="font-semibold">{m.name}</p>
                      <p className="break-words text-sm text-white/60">
                        {m.tags.map((t) => "#" + t).join(" ")}
                        {m.find_me ? ` · 📍 ${m.find_me}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {popup && me && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="It’s a match"
          className="fixed inset-0 z-20 flex items-center justify-center overflow-hidden bg-black/75 p-6 backdrop-blur-sm"
          onClick={() => setPopup(null)}
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            {Array.from({ length: 18 }).map((_, i) => (
              <span
                key={i}
                className="float-emoji absolute bottom-0 text-4xl"
                style={{ left: `${(i * 37) % 96}%`, animationDelay: `${(i % 6) * 120}ms` }}
              >
                {BURST[i % BURST.length]}
              </span>
            ))}
          </div>
          <div className="toast-in relative w-full max-w-sm rounded-2xl border border-[#b9a3ff]/60 bg-[#151627] p-6 text-center">
            <div className="flex items-center justify-center">
              <Avatar p={me} size={72} />
              <span className="-mx-1 z-10 text-3xl" aria-hidden="true">
                🤝
              </span>
              <Avatar p={popup} size={72} />
            </div>
            <p className="mt-4 text-2xl font-semibold text-[#b9a3ff]">It’s a match!</p>
            <p className="mt-2 text-white/80">
              You and {popup.name} both want to build together.
              {popup.find_me ? ` Find them at 📍 ${popup.find_me}.` : " Go find them in the room."}
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => setPopup(null)}
              className="mt-5 min-h-[44px] w-full rounded-lg bg-[#b9a3ff] font-semibold text-[#141125] transition hover:bg-[#d4c7ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b9a3ff]"
            >
              Keep swiping
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
