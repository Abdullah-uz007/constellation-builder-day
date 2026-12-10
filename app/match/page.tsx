"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { supabase, type Person } from "@/lib/supabase";
import { funnyTitle, hue } from "@/lib/fun";

export default function MatchPage() {
  const [people, setPeople] = useState<Person[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [meId, setMeId] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [swiped, setSwiped] = useState<string[]>([]);
  const [matches, setMatches] = useState<Person[]>([]);
  const [popup, setPopup] = useState<Person | null>(null);
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(0);
  const [error, setError] = useState("");
  const start = useRef<number | null>(null);
  const channelRef = useRef<any>(null);
  const meRef = useRef<string | null>(null);
  meRef.current = meId;

  async function loadMatches(id: string, k: string) {
    const { data } = await supabase.rpc("my_matches", { p_id: id, p_key: k });
    if (data) setMatches(data as Person[]);
    return (data as Person[]) ?? [];
  }

  useEffect(() => {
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
        if (who) setPopup(who);
      })
      .subscribe();
    channelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const me = people.find((p) => p.id === meId);

  // most tags in common first
  const deck = useMemo(() => {
    if (!me) return [];
    return people
      .filter((p) => p.id !== me.id && !swiped.includes(p.id))
      .map((p) => ({ p, shared: p.tags.filter((t) => me.tags.includes(t)) }))
      .sort((a, b) => b.shared.length - a.shared.length || hue(a.p.id + me.id) - hue(b.p.id + me.id));
  }, [people, me, swiped]);

  const top = deck[0];

  async function decide(like: boolean) {
    if (!top || !me || leaving) return;
    const target = top.p;
    setLeaving(like ? 1 : -1);
    setTimeout(() => {
      setSwiped((s) => {
        const next = [...s, target.id];
        try {
          localStorage.setItem("constellation-swiped-" + me.id, JSON.stringify(next));
        } catch {}
        return next;
      });
      setLeaving(0);
      setDx(0);
    }, 260);
    if (!like) return;
    const { data, error } = await supabase.rpc("like_person", { p_from: me.id, p_key: key, p_to: target.id });
    if (error) {
      setError("Couldn’t save that swipe. Only the phone that added you can swipe as you.");
      return;
    }
    if (data) {
      setPopup(target);
      loadMatches(me.id, key);
      channelRef.current?.send({ type: "broadcast", event: "match", payload: { a: me.id, b: target.id } });
    }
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
    start.current = e.clientX;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onMove(e: RPointerEvent) {
    if (start.current !== null) setDx(e.clientX - start.current);
  }
  function onUp() {
    if (start.current === null) return;
    start.current = null;
    if (dx > 110) decide(true);
    else if (dx < -110) decide(false);
    else setDx(0);
  }

  const x = leaving ? leaving * 700 : dx;

  return (
    <main className="min-h-dvh px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] text-white">
      <div className="mx-auto max-w-md">
        <a
          href="/"
          className="inline-flex min-h-[44px] items-center text-sm text-white/60 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E]"
        >
          ← Back to the map
        </a>
        <p className="mt-2 text-xs font-medium uppercase tracking-[0.2em] text-[#3ECF8E]">
          <span translate="no">Supabase</span> Builder Day · Peshawar
        </p>
        <h1 className="mt-2 text-balance text-3xl font-semibold tracking-tight">Swipe for teammates</h1>
        <p className="mt-2 text-sm text-white/60">
          Swipe right on people you’d build with. If they swipe right on you too, it’s a match.
        </p>

        {!loaded && <p className="mt-10 text-white/60">Loading the room…</p>}

        {loaded && (!me || !key) && (
          <div className="mt-8 rounded-xl border border-[#2E2E2E] bg-[#1C1C1C] p-5">
            <p className="font-semibold">Add yourself to the map first.</p>
            <p className="mt-1 text-sm text-white/60">
              Swiping uses the profile you added on this phone, so people know who liked them.
            </p>
            <a
              href="/"
              className="mt-4 inline-flex min-h-[44px] items-center rounded-lg bg-[#3ECF8E] px-4 font-semibold text-[#0b1a12] transition hover:bg-[#5BE0A3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E]"
            >
              Add me to the constellation
            </a>
          </div>
        )}

        {loaded && me && key && (
          <>
            <div className="relative mt-6 h-[22rem] select-none">
              {deck[1] && (
                <div className="absolute inset-0 scale-95 rounded-2xl border border-[#2E2E2E] bg-[#171717] opacity-60" />
              )}
              {top ? (
                <div
                  role="group"
                  aria-label={`${top.p.name}. Swipe right to build together, left to pass.`}
                  onPointerDown={onDown}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  className="absolute inset-0 cursor-grab touch-none rounded-2xl border border-[#2E2E2E] bg-[#1C1C1C] p-6 shadow-2xl active:cursor-grabbing"
                  style={{
                    transform: `translateX(${x}px) rotate(${x / 18}deg)`,
                    transition: start.current === null ? "transform 260ms ease-out" : "none",
                  }}
                >
                  {x > 40 && (
                    <span className="absolute right-5 top-5 rotate-12 rounded-md border-2 border-[#3ECF8E] px-2 py-0.5 text-sm font-bold text-[#3ECF8E]">
                      BUILD
                    </span>
                  )}
                  {x < -40 && (
                    <span className="absolute left-5 top-5 -rotate-12 rounded-md border-2 border-[#F87171] px-2 py-0.5 text-sm font-bold text-[#F87171]">
                      PASS
                    </span>
                  )}
                  <p className="mt-6 text-3xl font-semibold">{top.p.name}</p>
                  <p className="mt-1 italic text-[#3ECF8E]">{funnyTitle(top.p.tags, top.p.id)}</p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {top.p.tags.map((t) => (
                      <span
                        key={t}
                        className={
                          top.shared.includes(t)
                            ? "rounded-full border border-[#3ECF8E]/60 bg-[#3ECF8E]/15 px-3 py-1 text-sm text-[#3ECF8E]"
                            : "rounded-full border border-[#2E2E2E] px-3 py-1 text-sm text-white/70"
                        }
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                  <p className="mt-5 text-sm text-white/70">
                    {top.shared.length
                      ? `You both like ${top.shared.map((t) => "#" + t).join(" ")}.`
                      : "Nothing in common yet. Opposites build great things."}
                  </p>
                  {top.p.find_me && (
                    <p className="mt-2 break-words text-sm text-white/90">
                      <span aria-hidden="true">📍 </span>
                      {top.p.find_me}
                    </p>
                  )}
                  <p className="absolute bottom-5 left-6 text-xs text-white/35">
                    {deck.length} left · drag or use ← →
                  </p>
                </div>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#2E2E2E] p-6 text-center">
                  <p className="font-semibold">You’ve seen everyone.</p>
                  <p className="mt-1 text-sm text-white/60">New people show up here as they join.</p>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-center gap-4">
              <button
                type="button"
                onClick={() => decide(false)}
                disabled={!top}
                className="min-h-[52px] flex-1 rounded-full border border-[#2E2E2E] bg-[#1C1C1C] font-semibold text-white/80 transition hover:border-[#F87171] hover:text-[#F87171] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] active:scale-95 disabled:opacity-40"
              >
                ✕ Pass
              </button>
              <button
                type="button"
                onClick={() => decide(true)}
                disabled={!top}
                className="min-h-[52px] flex-1 rounded-full bg-[#3ECF8E] font-semibold text-[#0b1a12] transition hover:bg-[#5BE0A3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E] active:scale-95 disabled:opacity-40"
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
                  <li key={m.id} className="rounded-lg border border-[#3ECF8E]/40 bg-[#1C1C1C] p-3">
                    <p className="font-semibold">{m.name}</p>
                    <p className="text-sm text-white/60">
                      {m.tags.map((t) => "#" + t).join(" ")}
                      {m.find_me ? ` · 📍 ${m.find_me}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {popup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="It’s a match"
          className="fixed inset-0 z-20 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
          onClick={() => setPopup(null)}
        >
          <div className="toast-in w-full max-w-sm rounded-2xl border border-[#3ECF8E]/60 bg-[#1C1C1C] p-6 text-center">
            <p className="text-5xl" aria-hidden="true">
              🤝
            </p>
            <p className="mt-3 text-2xl font-semibold text-[#3ECF8E]">It’s a match!</p>
            <p className="mt-2 text-white/80">
              You and {popup.name} both want to build together.
              {popup.find_me ? ` Find them at 📍 ${popup.find_me}.` : " Go find them in the room."}
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => setPopup(null)}
              className="mt-5 min-h-[44px] w-full rounded-lg bg-[#3ECF8E] font-semibold text-[#0b1a12] transition hover:bg-[#5BE0A3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E]"
            >
              Keep swiping
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
