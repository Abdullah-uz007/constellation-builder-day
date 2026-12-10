/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import dynamic from "next/dynamic";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { supabase, Person } from "@/lib/supabase";

const ForceGraph2D = dynamic(() => import("react-force-graph-2d"), {
  ssr: false,
}) as any;

type GNode = {
  id: string;
  kind: "person" | "tag";
  label: string;
  count?: number;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
};

function cleanTag(t: string) {
  return t
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9+.#-]/g, "")
    .slice(0, 20);
}

function hue(s: string) {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

// Supabase green first, then warm and cool accents. No violet.
const PALETTE = [
  "62,207,142",
  "56,189,248",
  "245,166,35",
  "248,113,113",
  "45,212,191",
  "250,204,21",
  "251,146,60",
  "163,230,53",
  "96,165,250",
  "244,114,182",
];

function tagColor(s: string, a = 1) {
  return `rgba(${PALETTE[hue(s) % PALETTE.length]},${a})`;
}

export default function Home() {
  const [people, setPeople] = useState<Person[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [name, setName] = useState("");
  const [tagText, setTagText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [meId, setMeId] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const fgRef = useRef<any>(null);
  const nodesRef = useRef(new Map<string, GNode>());
  const bornRef = useRef(new Map<string, number>());
  const headerRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => fit(500), 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // frame the graph in the empty space between the headline and the form
  function freeArea() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const mobile = W < 640;
    const top = headerRef.current?.getBoundingClientRect().bottom ?? 0;
    const formRect = formRef.current?.getBoundingClientRect();
    const bottom = mobile && formRect ? formRect.top : H;
    const right = !mobile && formRect ? formRect.left : W;
    return { W, H, top, bottom, right, sx: right / 2, sy: top + (bottom - top) / 2 };
  }

  // one animation for zoom + center (two separate force-graph transitions cancel each other)
  const animRef = useRef(0);
  function animateTo(x: number, y: number, z: number, ms: number) {
    const fg = fgRef.current;
    if (!fg) return;
    cancelAnimationFrame(animRef.current);
    if (!ms) {
      fg.zoom(z);
      fg.centerAt(x, y);
      return;
    }
    const k0 = fg.zoom();
    const c0 = fg.centerAt();
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - t, 3);
      fg.zoom(k0 + (z - k0) * e);
      fg.centerAt(c0.x + (x - c0.x) * e, c0.y + (y - c0.y) * e);
      if (t < 1) animRef.current = requestAnimationFrame(step);
    };
    animRef.current = requestAnimationFrame(step);
  }

  // put graph point (x, y) in the middle of the free area at zoom z
  function moveTo(x: number, y: number, z: number, ms: number) {
    const a = freeArea();
    animateTo(x + (a.W / 2 - a.sx) / z, y + (a.H / 2 - a.sy) / z, z, ms);
  }

  // fit the whole graph, or only the given node ids (leaving room for the info card)
  function fit(ms = 700, ids?: Set<string>) {
    const fg = fgRef.current;
    if (!fg || nodesRef.current.size === 0) return;
    let bb = fg.getGraphBbox();
    if (ids) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const id of ids) {
        const n = nodesRef.current.get(id);
        if (n && n.x != null && n.y != null) {
          xs.push(n.x);
          ys.push(n.y);
        }
      }
      if (xs.length) bb = { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] };
    }
    if (!bb) return;
    const a = freeArea();
    const top = ids ? a.top + 120 : a.top;
    const pad = 40;
    const gw = Math.max(bb.x[1] - bb.x[0], 1);
    const gh = Math.max(bb.y[1] - bb.y[0], 1);
    const z = Math.max(0.2, Math.min((a.right - 2 * pad) / gw, (a.bottom - top - 2 * pad) / gh, 3));
    const x = (bb.x[0] + bb.x[1]) / 2;
    const y = (bb.y[0] + bb.y[1]) / 2;
    const sy = top + (a.bottom - top) / 2;
    animateTo(x + (a.W / 2 - a.sx) / z, y + (a.H / 2 - sy) / z, z, ms);
  }

  function groupIds(id: string) {
    const ids = new Set<string>([id]);
    if (id.startsWith("tag:")) {
      const tag = id.slice(4);
      for (const p of people) if (p.tags.includes(tag)) ids.add(p.id);
      return ids;
    }
    const p = people.find((q) => q.id === id);
    if (!p) return ids;
    for (const t of p.tags) ids.add("tag:" + t);
    for (const q of people) if (q.tags.some((t) => p.tags.includes(t))) ids.add(q.id);
    return ids;
  }

  useEffect(() => {
    const id = setInterval(() => {
      const fg = fgRef.current;
      if (!fg) return;
      fg.d3Force("charge")?.strength(-110);
      fg.d3Force("link")?.distance(45);
      fg.d3ReheatSimulation();
      clearInterval(id);
    }, 100);
    return () => clearInterval(id);
  }, []);

  function addPerson(p: Person, animate: boolean) {
    if (animate && !nodesRef.current.has(p.id)) {
      // spawn far out so the node visibly flies in
      const a = Math.random() * Math.PI * 2;
      nodesRef.current.set(p.id, {
        id: p.id,
        kind: "person",
        label: p.name,
        x: Math.cos(a) * 600,
        y: Math.sin(a) * 600,
      });
      bornRef.current.set(p.id, Date.now());
    }
    setPeople((prev) => (prev.some((q) => q.id === p.id) ? prev : [...prev, p]));
  }

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    onResize();
    window.addEventListener("resize", onResize);
    try {
      setMeId(localStorage.getItem("constellation-me"));
    } catch {}

    supabase
      .from("people")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(2000)
      .then(({ data, error }) => {
        if (error) setError(error.message);
        if (data) {
          setPeople(data as Person[]);
          setTimeout(() => fit(0), 900);
          setTimeout(() => fit(800), 2500);
        }
      });

    const channel = supabase
      .channel("people-inserts")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "people" },
        (payload) => addPerson(payload.new as Person, true)
      )
      .subscribe((status) => setLive(status === "SUBSCRIBED"));

    return () => {
      window.removeEventListener("resize", onResize);
      supabase.removeChannel(channel);
    };
  }, []);

  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of people) for (const t of p.tags) m.set(t, (m.get(t) || 0) + 1);
    return m;
  }, [people]);

  const graphData = useMemo(() => {
    const map = nodesRef.current;
    const nodes: GNode[] = [];
    const links: { source: string; target: string; tag: string }[] = [];
    for (const p of people) {
      let n = map.get(p.id);
      if (!n) {
        n = { id: p.id, kind: "person", label: p.name };
        map.set(p.id, n);
      }
      nodes.push(n);
      for (const t of p.tags) links.push({ source: p.id, target: "tag:" + t, tag: t });
    }
    for (const [t, c] of tagCounts) {
      const id = "tag:" + t;
      let n = map.get(id);
      if (!n) {
        n = { id, kind: "tag", label: t };
        map.set(id, n);
      }
      n.count = c;
      nodes.push(n);
    }
    return { nodes, links };
  }, [people, tagCounts]);

  const popular = useMemo(
    () =>
      [...tagCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([t]) => t),
    [tagCounts]
  );

  const sharedCount = useMemo(
    () => [...tagCounts.values()].filter((c) => c > 1).length,
    [tagCounts]
  );

  const focus = useMemo(() => {
    if (!selected) return null;
    const list = (names: string[]) =>
      names.slice(0, 12).join(", ") + (names.length > 12 ? ` +${names.length - 12} more` : "");
    if (selected.startsWith("tag:")) {
      const tag = selected.slice(4);
      const ids = new Set<string>([selected]);
      const names: string[] = [];
      for (const p of people)
        if (p.tags.includes(tag)) {
          ids.add(p.id);
          names.push(p.name);
        }
      return {
        ids,
        tags: new Set([tag]),
        title: "#" + tag,
        sub: `${names.length} ${names.length === 1 ? "person" : "people"}: ${list(names)}`,
      };
    }
    const p = people.find((q) => q.id === selected);
    if (!p) return null;
    const tags = new Set(p.tags);
    const ids = new Set<string>([p.id, ...p.tags.map((t) => "tag:" + t)]);
    const matches: string[] = [];
    for (const q of people)
      if (q.id !== p.id && q.tags.some((t) => tags.has(t))) {
        ids.add(q.id);
        matches.push(q.name);
      }
    const tagLine = p.tags.map((t) => "#" + t).join(" ");
    return {
      ids,
      tags,
      title: p.name,
      sub: matches.length ? `${tagLine} · connected to ${list(matches)}` : `${tagLine} · no matches yet`,
    };
  }, [selected, people]);

  function addChip(t: string) {
    const cur = tagText
      .split(",")
      .map(cleanTag)
      .filter(Boolean);
    if (cur.includes(t) || cur.length >= 3) return;
    setTagText([...cur, t].join(", "));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const n = name.trim().slice(0, 40);
    const tags = [...new Set(tagText.split(",").map(cleanTag).filter(Boolean))].slice(0, 3);
    if (!n) return setError("Add your name.");
    if (tags.length === 0) return setError("Add at least one tag.");
    setBusy(true);
    const { data, error } = await supabase
      .from("people")
      .insert({ name: n, tags })
      .select()
      .single();
    setBusy(false);
    if (error) return setError(error.message);
    const p = data as Person;
    try {
      localStorage.setItem("constellation-me", p.id);
    } catch {}
    setMeId(p.id);
    addPerson(p, true);
    setSelected(p.id);
    setOpen(false);
    setName("");
    setTagText("");
    setTimeout(() => {
      const n = nodesRef.current.get(p.id);
      if (n && n.x != null && n.y != null) moveTo(n.x, n.y, 2.2, 1000);
    }, 1800);
  }

  const me = people.find((p) => p.id === meId);
  const myMatches = me
    ? people.filter((p) => p.id !== me.id && p.tags.some((t) => me.tags.includes(t))).length
    : 0;

  return (
    <main className="fixed inset-0 overflow-hidden text-white">
      {size.w > 0 && (
        <ForceGraph2D
          ref={fgRef}
          width={size.w}
          height={size.h}
          graphData={graphData}
          backgroundColor="rgba(0,0,0,0)"
          nodeId="id"
          cooldownTime={7000}
          warmupTicks={80}
          linkColor={(l: any) =>
            focus && !focus.tags.has(l.tag)
              ? "rgba(255,255,255,0.03)"
              : tagColor(l.tag, focus ? 0.7 : 0.25)
          }
          linkWidth={(l: any) => (focus && focus.tags.has(l.tag) ? 1.6 : 1)}
          onNodeClick={(node: any) => {
            if (selected === node.id) {
              setSelected(null);
              fit(700);
            } else {
              setSelected(node.id);
              fit(700, groupIds(node.id));
            }
          }}
          onBackgroundClick={() => {
            if (selected) {
              setSelected(null);
              fit(700);
            }
          }}
          onEngineStop={() => {
            if (!selected) fit(800);
          }}
          nodePointerAreaPaint={(node: any, color: string, ctx: CanvasRenderingContext2D, scale: number) => {
            ctx.fillStyle = color;
            if (node.kind === "tag") {
              const fs = Math.min(10 + (node.count || 1) * 1.5, 22) / scale;
              const w = (node.label.length + 1) * fs * 0.62;
              ctx.fillRect(node.x - w / 2 - 3 / scale, node.y - fs * 0.7, w + 6 / scale, fs * 1.4);
              return;
            }
            ctx.beginPath();
            ctx.arc(node.x, node.y, 10 / scale, 0, 2 * Math.PI);
            ctx.fill();
          }}
          nodeCanvasObject={(node: any, ctx: CanvasRenderingContext2D, scale: number) => {
            ctx.globalAlpha = focus && !focus.ids.has(node.id) ? 0.12 : 1;
            if (node.kind === "tag") {
              const c = node.count || 1;
              const fs = Math.min(10 + c * 1.5, 22) / scale;
              ctx.font = `600 ${fs}px sans-serif`;
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillStyle = tagColor(node.label, c > 1 ? 0.95 : 0.5);
              ctx.fillText("#" + node.label, node.x, node.y);
              ctx.globalAlpha = 1;
              return;
            }
            const isMe = node.id === meId;
            const born = bornRef.current.get(node.id);
            const age = born ? Date.now() - born : Infinity;
            const r = (isMe ? 6 : 4) / Math.sqrt(scale);

            if (age < 4000) {
              const t = age / 4000;
              ctx.beginPath();
              ctx.arc(node.x, node.y, r + (30 * t) / scale, 0, 2 * Math.PI);
              ctx.strokeStyle = `rgba(62,207,142,${1 - t})`;
              ctx.lineWidth = 2 / scale;
              ctx.stroke();
            }

            ctx.beginPath();
            ctx.arc(node.x, node.y, r * 2.4, 0, 2 * Math.PI);
            ctx.fillStyle = isMe ? "rgba(62,207,142,0.3)" : "rgba(237,237,237,0.1)";
            ctx.fill();

            ctx.beginPath();
            ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
            ctx.fillStyle = isMe ? "#3ECF8E" : "#EDEDED";
            ctx.fill();

            if (isMe || scale >= 1.2 || age < 4000 || (focus && focus.ids.has(node.id))) {
              const fs = 11 / scale;
              ctx.font = `${isMe ? 700 : 400} ${fs}px sans-serif`;
              ctx.textAlign = "center";
              ctx.textBaseline = "top";
              ctx.fillStyle = isMe ? "#3ECF8E" : "rgba(237,237,237,0.8)";
              ctx.fillText(isMe ? `${node.label} (you)` : node.label, node.x, node.y + r + 2 / scale);
            }
            ctx.globalAlpha = 1;
          }}
          autoPauseRedraw={false}
        />
      )}

      <div
        ref={headerRef}
        className="enter pointer-events-none absolute left-0 top-0 max-w-2xl p-5 sm:p-8"
      >
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#3ECF8E]">
          Supabase Builder Day · Peshawar
        </p>
        <h1 className="mt-2 text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Everyone here, connected by what they build
        </h1>
        <p className="mt-3 flex items-center gap-2 text-sm text-white/60">
          <span
            className={`inline-block h-2 w-2 rounded-full ${live ? "bg-[#3ECF8E] animate-pulse motion-reduce:animate-none" : "bg-white/30"}`}
          />
          {people.length} people · {sharedCount} shared interests · {live ? "live" : "connecting"}
          {people.length > 0 && " · tap a star"}
        </p>
        {focus && (
          <div className="pointer-events-auto mt-4 max-w-sm rounded-lg border border-[#2E2E2E] bg-[#1C1C1C]/90 p-3 backdrop-blur-md">
            <p className="font-semibold">{focus.title}</p>
            <p className="mt-1 text-sm text-white/70">{focus.sub}</p>
          </div>
        )}
      </div>

      <div
        ref={formRef}
        className="absolute bottom-4 left-4 right-4 sm:bottom-8 sm:left-auto sm:right-8 sm:w-96"
      >
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-[48px] w-full rounded-lg bg-[#3ECF8E] text-sm font-semibold text-[#0b1a12] shadow-lg transition hover:bg-[#5BE0A3] active:scale-[0.98] sm:hidden"
        >
          {me
            ? `You're the green star · ${myMatches} ${myMatches === 1 ? "match" : "matches"}`
            : "Add yourself to the constellation"}
        </button>
      )}
      <form
        onSubmit={onSubmit}
        className={`${open ? "block" : "hidden"} relative rounded-xl border border-[#2E2E2E] bg-[#1C1C1C]/90 p-4 backdrop-blur-md sm:block`}
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close"
          className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center text-xl text-white/60 hover:text-white sm:hidden"
        >
          ×
        </button>
        {me ? (
          <p className="mb-3 pr-8 text-sm text-[#3ECF8E] sm:pr-0">
            You&apos;re the green star. {myMatches} {myMatches === 1 ? "person shares" : "people share"} a tag
            with you. Go find them.
          </p>
        ) : (
          <p className="mb-3 pr-8 text-sm text-white/70 sm:pr-0">
            Add your name and up to three things you build or care about. You&apos;ll light up next to
            everyone who shares them.
          </p>
        )}
        <label htmlFor="name" className="mb-1 block text-xs font-medium text-white/60">
          Name
        </label>
        <input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          maxLength={40}
          className="mb-3 min-h-[44px] w-full rounded-lg border border-[#2E2E2E] bg-[#121212] px-3 text-base outline-none transition placeholder:text-white/35 focus:border-[#3ECF8E] focus:ring-1 focus:ring-[#3ECF8E] sm:text-sm"
        />
        <label htmlFor="tags" className="mb-1 block text-xs font-medium text-white/60">
          Up to 3 tags, comma separated
        </label>
        <input
          id="tags"
          value={tagText}
          onChange={(e) => setTagText(e.target.value)}
          placeholder="ai, flutter, climate"
          className="mb-3 min-h-[44px] w-full rounded-lg border border-[#2E2E2E] bg-[#121212] px-3 text-base outline-none transition placeholder:text-white/35 focus:border-[#3ECF8E] focus:ring-1 focus:ring-[#3ECF8E] sm:text-sm"
        />
        {popular.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {popular.map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => addChip(t)}
                className="min-h-[44px] rounded-full border border-[#2E2E2E] bg-[#121212] px-3 text-xs transition hover:-translate-y-px hover:border-[#3ECF8E]/60 active:translate-y-0 sm:min-h-[30px]"
                style={{ color: tagColor(t) }}
              >
                #{t}
              </button>
            ))}
          </div>
        )}
        <button
          type="submit"
          disabled={busy}
          className="min-h-[44px] w-full rounded-lg bg-[#3ECF8E] text-sm font-semibold text-[#0b1a12] transition hover:bg-[#5BE0A3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E] active:scale-[0.98] disabled:opacity-50"
        >
          {busy ? "Adding…" : me ? "Add someone else" : "Add me to the constellation"}
        </button>
        {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
      </form>
      </div>
    </main>
  );
}
