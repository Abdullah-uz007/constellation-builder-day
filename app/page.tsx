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

// ---- funny titles: "The <adjective from tag 1> <noun from tag 2>"
const ROLE: Record<string, [string, string]> = {
  ai: ["Prompt-Whispering", "Oracle"],
  ml: ["Gradient-Descending", "Wizard"],
  dl: ["Deeply Layered", "Neural Netter"],
  python: ["Indentation-Obsessed", "Pythonista"],
  flutter: ["Cross-Platform", "Hummingbird"],
  nextjs: ["Server-Rendered", "Shipper"],
  react: ["Re-rendering", "Hook Master"],
  supabase: ["Row-Level-Secure", "Postgres Pilot"],
  design: ["Pixel-Perfect", "Whisperer"],
  ux: ["Empathetic", "Button Mover"],
  fintech: ["Money-Moving", "Ledger Lord"],
  edtech: ["Lesson-Planning", "Professor"],
  healthtech: ["Bedside", "Bug Doctor"],
  gamedev: ["Frame-Dropping", "Boss Fighter"],
  unity: ["C#-Wielding", "Engine Tamer"],
  web3: ["Gas-Fee-Paying", "Degen"],
  startups: ["Pivot-Ready", "Founder"],
  agritech: ["Crop-Optimising", "Farmer 2.0"],
  climate: ["Planet-Saving", "Carbon Counter"],
  data: ["Spreadsheet-Slaying", "Data Monk"],
  backend: ["Never-Sleeping", "API Butler"],
  frontend: ["CSS-Centering", "Div Wrangler"],
  mobile: ["Thumb-Friendly", "App Smith"],
  security: ["Paranoid", "Gatekeeper"],
  devops: ["Pipeline-Fixing", "Firefighter"],
  rust: ["Borrow-Checked", "Crustacean"],
  javascript: ["Undefined-Fearing", "Scripter"],
};
const ADJ = ["Caffeinated", "Mysterious", "Sleep-Deprived", "Unstoppable", "Legendary", "Chaotic Good"];
const NOUN = ["Builder", "Tinkerer", "Hacker", "Maker", "Wizard"];

function pick<T>(arr: T[], key: string) {
  return arr[hue(key) % arr.length];
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function funnyTitle(tags: string[], id: string) {
  const a = tags[0] || "mystery";
  const b = tags[1] || a;
  const adj = ROLE[a]?.[0] ?? pick(ADJ, id + a);
  const noun = ROLE[b]?.[1] ?? `${cap(b)} ${pick(NOUN, id + b)}`;
  return `The ${adj} ${noun}`;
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
  const pool = tags.flatMap((t) => OPENERS[t] ?? []);
  const all = pool.length ? pool : GENERIC;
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
  const [qrBig, setQrBig] = useState(false);
  useEffect(() => {
    if (!qrBig) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setQrBig(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [qrBig]);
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
  peopleRef.current = people;
  const meIdRef = useRef<string | null>(null);
  meIdRef.current = meId;
  const channelRef = useRef<any>(null);
  const waveRef = useRef(new Map<string, number>());
  const lastEmojiRef = useRef(0);
  const lastWaveRef = useRef(0);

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

  // Escape clears the selection and closes the phone form
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (selected) clearSelection();
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  // wait a frame so the info card is gone before measuring the free area
  function clearSelection() {
    setSelected(null);
    setTimeout(() => fit(700), 30);
  }

  function showPerson(id: string) {
    setSelected(id);
    fit(700, groupIds(id), 230);
  }

  function pushToast(text: string, actionId?: string) {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-2), { id, text, actionId }]);
    setTimeout(() => setToasts((t) => t.filter((q) => q.id !== id)), 8000);
  }

  function addFloat(e: string) {
    if (!EMOJIS.includes(e)) return;
    const id = Math.random().toString(36).slice(2);
    const x = 6 + Math.random() * 88;
    setFloats((f) => [...f.slice(-40), { id, e, x }]);
    setTimeout(() => setFloats((f) => f.filter((q) => q.id !== id)), 3300);
  }

  // names and places come from our own table, never from the broadcast payload
  function onWave(pl: any) {
    const all = peopleRef.current;
    const target = all.find((p) => p.id === String(pl?.to ?? ""));
    const sender = all.find((p) => p.id === String(pl?.from ?? ""));
    if (!target || !sender) return;
    waveRef.current.set(target.id, Date.now());
    if (target.id === meIdRef.current) {
      const shared = sender.tags.filter((t) => target.tags.includes(t));
      pushToast(
        `👋 ${sender.name} waved at you` +
          (shared.length ? ` · you both like ${shared.map((t) => "#" + t).join(" ")}` : "") +
          (sender.find_me ? ` · 📍 ${sender.find_me}` : ""),
        sender.id
      );
    }
  }

  function sendEmoji(e: string) {
    const now = Date.now();
    if (now - lastEmojiRef.current < 1200) return;
    lastEmojiRef.current = now;
    channelRef.current?.send({ type: "broadcast", event: "emoji", payload: { e } });
  }

  function sendWave(to: string) {
    if (!meId) return;
    const now = Date.now();
    if (now - lastWaveRef.current < 4000) {
      pushToast("Easy there. One wave every few seconds 😅");
      return;
    }
    lastWaveRef.current = now;
    channelRef.current?.send({ type: "broadcast", event: "wave", payload: { to, from: meId } });
    const name = peopleRef.current.find((p) => p.id === to)?.name ?? "them";
    pushToast(`Wave sent to ${name} 👋 Now go say hi.`);
  }

  // frame the graph in the empty space between the headline and the form
  function freeArea() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const mobile = W < 640;
    const top = headerRef.current?.getBoundingClientRect().bottom ?? 0;
    const formRect = formRef.current?.getBoundingClientRect();
    // phones: leave room for the collapsed button only; the open form sits over the graph
    // desktop: keep clear of the emoji bar bottom-left
    const bottom = mobile ? (formRect && formRect.height < 150 ? formRect.top : H) : H - 76;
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
  function fit(ms = 700, ids?: Set<string>, cardSpace = 120) {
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
    const top = ids ? a.top + cardSpace : a.top;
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
    const all = peopleRef.current;
    const ids = new Set<string>([id]);
    if (id.startsWith("tag:")) {
      const tag = id.slice(4);
      for (const p of all) if (p.tags.includes(tag)) ids.add(p.id);
      return ids;
    }
    const p = all.find((q) => q.id === id);
    if (!p) return ids;
    for (const t of p.tags) ids.add("tag:" + t);
    for (const q of all) if (q.tags.some((t) => p.tags.includes(t))) ids.add(q.id);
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
      setHasKey(!!localStorage.getItem("constellation-key"));
    } catch {}

    supabase
      .from("people")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(2000)
      .then(({ data, error }) => {
        setLoaded(true);
        if (error) {
          setError(`Couldn’t load the room: ${error.message}. Refresh to try again.`);
          setErrField("form");
        }
        if (data) {
          setPeople(data as Person[]);
          setTimeout(() => fit(0), 900);
          setTimeout(() => fit(800), 2500);
        }
      });

    // one channel: database inserts + broadcast reactions and waves
    const channel = supabase
      .channel("room", { config: { broadcast: { self: true } } })
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "people" },
        (payload) => {
          const p = payload.new as Person;
          addPerson(p, true);
          setTimeout(() => {
            if (p.id !== meIdRef.current)
              pushToast(`✨ ${p.name} just landed as ${funnyTitle(p.tags, p.id)}`, p.id);
          }, 1500);
        }
      )
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "people" }, (payload) => {
        const id = (payload.old as { id?: string })?.id;
        if (id) setPeople((prev) => prev.filter((q) => q.id !== id));
      })
      .on("broadcast", { event: "emoji" }, ({ payload }) => addFloat(String(payload?.e ?? "")))
      .on("broadcast", { event: "wave" }, ({ payload }) => onWave(payload))
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    channelRef.current = channel;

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
        person: null as Person | null,
        shared: [] as string[],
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
    const myTags = people.find((q) => q.id === meId)?.tags ?? [];
    return {
      ids,
      tags,
      title: p.name,
      sub: matches.length ? `${tagLine} · connected to ${list(matches)}` : `${tagLine} · no matches yet`,
      person: p as Person | null,
      shared: p.id === meId ? [] : p.tags.filter((t) => myTags.includes(t)),
    };
  }, [selected, people, meId]);

  function addChip(t: string) {
    const cur = tagText
      .split(",")
      .map(cleanTag)
      .filter(Boolean);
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
    const tags = [...new Set(tagText.split(",").map(cleanTag).filter(Boolean))].slice(0, 3);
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
    addPerson(p, true);
    setSelected(p.id);
    setOpen(false);
    setName("");
    setTagText("");
    setFindMe("");
    // let the new star fly in, then frame you and everyone you match
    setTimeout(() => fit(1000, groupIds(p.id), 200), 2600);
  }

  async function removeMe() {
    if (!meId) return;
    if (!window.confirm("Remove yourself from the constellation? This can’t be undone.")) return;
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
    setTimeout(() => fit(800), 300);
  }

  const me = people.find((p) => p.id === meId);
  const myMatches = me
    ? people.filter((p) => p.id !== me.id && p.tags.some((t) => me.tags.includes(t))).length
    : 0;

  return (
    <main className="fixed inset-0 touch-manipulation overflow-hidden text-white">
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
              clearSelection();
            } else {
              setSelected(node.id);
              fit(700, groupIds(node.id), node.kind === "tag" ? 110 : 230);
            }
          }}
          onBackgroundClick={() => {
            if (selected) clearSelection();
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

            // someone waved at this star: a hand floats up and a yellow ring spreads
            const waved = waveRef.current.get(node.id);
            const wAge = waved ? Date.now() - waved : Infinity;
            if (wAge < 3500) {
              const t = wAge / 3500;
              ctx.globalAlpha = 1 - t;
              ctx.beginPath();
              ctx.arc(node.x, node.y, r + (24 * t) / scale, 0, 2 * Math.PI);
              ctx.strokeStyle = "rgba(250,204,21,1)";
              ctx.lineWidth = 2 / scale;
              ctx.stroke();
              ctx.font = `${20 / scale}px sans-serif`;
              ctx.textAlign = "center";
              ctx.textBaseline = "bottom";
              ctx.fillText("👋", node.x, node.y - r - (4 + 14 * t) / scale);
            }
            ctx.globalAlpha = 1;
          }}
          autoPauseRedraw={false}
        />
      )}

      {/* keeps the headline readable when graph lines pass behind it */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-[#121212] via-[#121212]/70 to-transparent sm:h-72"
      />

      {/* emoji rain from everyone in the room */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {floats.map((f) => (
          <span key={f.id} className="float-emoji absolute bottom-0 text-4xl" style={{ left: `${f.x}%` }}>
            {f.e}
          </span>
        ))}
      </div>

      <div
        aria-live="polite"
        className="pointer-events-none absolute left-4 right-4 top-[max(1rem,env(safe-area-inset-top))] z-10 flex flex-col gap-2 sm:left-auto sm:right-8 sm:top-8 sm:w-80"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast-in pointer-events-auto break-words rounded-lg border border-[#3ECF8E]/40 bg-[#1C1C1C]/95 p-3 text-sm shadow-lg backdrop-blur-md"
          >
            <p>{t.text}</p>
            {t.actionId && (
              <button
                type="button"
                onClick={() => showPerson(t.actionId!)}
                className="mt-1 min-h-[44px] rounded text-xs font-medium text-[#3ECF8E] transition hover:text-[#5BE0A3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] sm:min-h-[28px]"
              >
                Show me on the map
              </button>
            )}
          </div>
        ))}
      </div>

      {loaded && people.length === 0 && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-8 text-center text-sm text-white/50">
          No stars yet. Add yourself and be the first.
        </p>
      )}

      <div
        ref={headerRef}
        className="enter pointer-events-none absolute left-0 top-0 max-w-2xl px-5 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:p-8"
      >
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#3ECF8E]">
          <span translate="no">Supabase</span> Builder Day · Peshawar
        </p>
        <h1 className="mt-2 text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Everyone here, connected by what they build
        </h1>
        <p aria-live="polite" className="mt-3 flex items-center gap-2 text-sm tabular-nums text-white/60">
          <span
            aria-hidden="true"
            className={`inline-block h-2 w-2 shrink-0 rounded-full ${live ? "bg-[#3ECF8E] animate-pulse motion-reduce:animate-none" : "bg-white/30"}`}
          />
          {loaded ? (
            <span>
              {people.length} people · {sharedCount} shared interests · {live ? "live" : "connecting…"}
              {people.length > 0 && " · tap a star"}
            </span>
          ) : (
            <span>Loading the room…</span>
          )}
        </p>
        {focus && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto relative mt-4 max-w-xs rounded-lg border border-[#2E2E2E] bg-[#1C1C1C]/90 p-3 pr-11 backdrop-blur-md lg:max-w-sm"
          >
            <p className="break-words font-semibold">
              {focus.title}
              {focus.person?.id === meId && <span className="font-normal text-white/50"> (you)</span>}
            </p>
            {focus.person && (
              <p className="mt-0.5 text-sm italic text-[#3ECF8E]">
                {funnyTitle(focus.person.tags, focus.person.id)}
              </p>
            )}
            {focus.person?.find_me && (
              <p className="mt-2 break-words text-sm text-white/90">
                <span aria-hidden="true">📍 </span>
                <span className="sr-only">Find them at: </span>
                {focus.person.find_me}
              </p>
            )}
            {focus.person && focus.person.id !== meId && (
              <div className="mt-2 rounded-md border border-[#2E2E2E] bg-[#121212] p-2">
                <p className="text-xs text-white/50">
                  {focus.shared.length
                    ? `You both like ${focus.shared.map((t) => "#" + t).join(" ")}. Walk over and say:`
                    : "Walk over and say:"}
                </p>
                <p className="mt-0.5 text-sm">
                  “{opener(focus.shared.length ? focus.shared : focus.person.tags, roll + hue(focus.person.id))}”
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-4">
                  <button
                    type="button"
                    onClick={() => setRoll((r) => r + 1)}
                    className="min-h-[44px] rounded text-xs font-medium text-[#3ECF8E] transition hover:text-[#5BE0A3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] sm:min-h-[28px]"
                  >
                    <span aria-hidden="true">🎲 </span>Another line
                  </button>
                  <button
                    type="button"
                    onClick={() => sendWave(focus.person!.id)}
                    disabled={!me}
                    className="min-h-[44px] rounded text-xs font-medium text-[#FACC15] transition hover:text-[#FDE047] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[28px]"
                  >
                    <span aria-hidden="true">👋 </span>Wave at {focus.person.name.split(" ")[0]}
                  </button>
                </div>
                {!me && (
                  <p className="text-xs text-white/40">Add yourself first so they know who waved.</p>
                )}
              </div>
            )}
            <p className="mt-2 break-words text-sm text-white/70">{focus.sub}</p>
            <button
              type="button"
              onClick={clearSelection}
              aria-label="Clear selection"
              className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-lg text-lg text-white/50 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E]"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        )}
      </div>

      <div
        ref={formRef}
        className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 sm:bottom-8 sm:left-auto sm:right-8 sm:w-80 lg:w-96"
      >
        {!open && (
          <div role="group" aria-label="Send a reaction to everyone" className="mb-2 flex justify-center gap-2 sm:hidden">
            {EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => sendEmoji(e)}
                aria-label={`Send ${e} to everyone`}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#2E2E2E] bg-[#1C1C1C]/90 text-xl backdrop-blur-md transition hover:-translate-y-0.5 hover:border-[#3ECF8E]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] active:scale-90"
              >
                {e}
              </button>
            ))}
          </div>
        )}
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="min-h-[48px] w-full rounded-lg bg-[#3ECF8E] text-sm font-semibold text-[#0b1a12] shadow-lg transition hover:bg-[#5BE0A3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E] active:scale-[0.98] sm:hidden"
          >
            {me
              ? `You’re the green star · ${myMatches} ${myMatches === 1 ? "match" : "matches"}`
              : "Add yourself to the constellation"}
          </button>
        )}
        <form
          onSubmit={onSubmit}
          noValidate
          className={`${open ? "block" : "hidden"} relative rounded-xl border border-[#2E2E2E] bg-[#1C1C1C]/90 p-4 backdrop-blur-md sm:block`}
        >
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close form"
            className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg text-xl text-white/60 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] sm:hidden"
          >
            <span aria-hidden="true">×</span>
          </button>
          {me ? (
            <p className="mb-3 pr-8 text-sm text-[#3ECF8E] sm:pr-0">
              You’re the green star, a.k.a. <em>{funnyTitle(me.tags, me.id)}</em>. {myMatches}{" "}
              {myMatches === 1 ? "person shares" : "people share"} a tag with you. Tap a star for an icebreaker.
              <span className="mt-2 flex flex-wrap items-center gap-x-4">
                <a
                  href="/match"
                  className="inline-flex min-h-[44px] items-center font-semibold text-[#FACC15] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] sm:min-h-[28px]"
                >
                  🤝 Swipe for teammates →
                </a>
                {hasKey && (
                  <button
                    type="button"
                    onClick={removeMe}
                    className="inline-flex min-h-[44px] items-center text-xs text-white/50 underline-offset-4 hover:text-[#F87171] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] sm:min-h-[28px]"
                  >
                    Remove me
                  </button>
                )}
              </span>
            </p>
          ) : (
            <p className="mb-3 pr-8 text-sm text-white/70 sm:pr-0">
              Add your name and up to three things you build or care about. You’ll light up next to
              everyone who shares them.
            </p>
          )}
          <label htmlFor="name" className="mb-1 block text-xs font-medium text-white/60">
            Name
          </label>
          <input
            id="name"
            name="name"
            ref={nameRef}
            autoComplete="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errField === "name") {
                setError("");
                setErrField(null);
              }
            }}
            placeholder="Your name…"
            maxLength={40}
            aria-invalid={errField === "name"}
            aria-describedby={errField === "name" ? "field-error" : undefined}
            className="mb-3 min-h-[44px] w-full rounded-lg border border-[#2E2E2E] bg-[#121212] px-3 text-base outline-none transition placeholder:text-white/35 focus:border-[#3ECF8E] focus:ring-1 focus:ring-[#3ECF8E] aria-[invalid=true]:border-red-400/70 sm:text-sm"
          />
          {errField === "name" && (
            <p id="field-error" aria-live="polite" className="-mt-2 mb-3 text-xs text-red-300">
              {error}
            </p>
          )}
          <label htmlFor="tags" className="mb-1 block text-xs font-medium text-white/60">
            Up to 3 tags, comma separated
          </label>
          <input
            id="tags"
            name="tags"
            ref={tagsRef}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={tagText}
            onChange={(e) => {
              setTagText(e.target.value);
              if (errField === "tags") {
                setError("");
                setErrField(null);
              }
            }}
            placeholder="ai, flutter, climate…"
            aria-invalid={errField === "tags"}
            aria-describedby={errField === "tags" ? "field-error" : undefined}
            className="mb-3 min-h-[44px] w-full rounded-lg border border-[#2E2E2E] bg-[#121212] px-3 text-base outline-none transition placeholder:text-white/35 focus:border-[#3ECF8E] focus:ring-1 focus:ring-[#3ECF8E] aria-[invalid=true]:border-red-400/70 sm:text-sm"
          />
          {errField === "tags" && (
            <p id="field-error" aria-live="polite" className="-mt-2 mb-3 text-xs text-red-300">
              {error}
            </p>
          )}
          {popular.length > 0 && (
            <div className="mb-3">
              <p className="mb-1.5 text-xs text-white/40">Popular here, tap to add</p>
              <div className="flex flex-wrap gap-1.5">
                {popular.map((t) => {
                  const on = chosen.includes(t);
                  const full = chosen.length >= 3 && !on;
                  return (
                    <button
                      type="button"
                      key={t}
                      onClick={() => addChip(t)}
                      aria-pressed={on}
                      disabled={full}
                      className={`min-h-[44px] rounded-full border px-3 text-xs transition hover:-translate-y-px active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3ECF8E] disabled:pointer-events-none disabled:opacity-35 sm:min-h-[30px] ${
                        on
                          ? "border-[#3ECF8E] bg-[#3ECF8E]/10"
                          : "border-[#2E2E2E] bg-[#121212] hover:border-[#3ECF8E]/60"
                      }`}
                      style={{ color: tagColor(t) }}
                    >
                      {on ? "✓ " : ""}#{t}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <label htmlFor="findme" className="mb-1 block text-xs font-medium text-white/60">
            Where to find you <span className="font-normal text-white/40">(optional, shown to everyone)</span>
          </label>
          <input
            id="findme"
            name="findme"
            autoComplete="off"
            value={findMe}
            onChange={(e) => setFindMe(e.target.value)}
            placeholder="Table 4, green hoodie…"
            maxLength={60}
            className="mb-3 min-h-[44px] w-full rounded-lg border border-[#2E2E2E] bg-[#121212] px-3 text-base outline-none transition placeholder:text-white/35 focus:border-[#3ECF8E] focus:ring-1 focus:ring-[#3ECF8E] sm:text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#3ECF8E] text-sm font-semibold text-[#0b1a12] transition hover:bg-[#5BE0A3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E] active:scale-[0.98] disabled:opacity-60"
          >
            {busy && (
              <span
                aria-hidden="true"
                className="h-4 w-4 animate-spin rounded-full border-2 border-[#0b1a12]/30 border-t-[#0b1a12] motion-reduce:animate-none"
              />
            )}
            {busy ? "Adding…" : me ? "Add someone else" : "Add me to the constellation"}
          </button>
          {errField === "form" && (
            <p aria-live="polite" className="mt-2 text-xs text-red-300">
              {error}
            </p>
          )}
        </form>
      </div>

      {/* laptops and projectors only: on a phone you are already here */}
      <button
        type="button"
        onClick={() => setQrBig(true)}
        aria-label="Show a big QR code so others can join"
        className="absolute bottom-24 left-8 hidden flex-col items-center gap-1.5 rounded-xl border border-[#2E2E2E] bg-[#1C1C1C]/90 p-3 backdrop-blur-md transition hover:-translate-y-0.5 hover:border-[#3ECF8E]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] lg:flex"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/qr.svg" alt="" width={112} height={112} className="rounded-md bg-white p-1" />
        <span className="text-xs font-medium text-white/70">Scan to join · tap to enlarge</span>
      </button>

      {qrBig && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Scan to join"
          onClick={() => setQrBig(false)}
          className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-5 bg-[#121212]/95 p-6 text-center backdrop-blur-sm"
        >
          <p className="text-balance text-3xl font-semibold sm:text-5xl">Scan to join the constellation</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/qr.svg"
            alt="QR code for constellation-eight-woad.vercel.app"
            className="aspect-square h-auto w-[min(70vw,58vh)] rounded-2xl bg-white p-4"
          />
          <p className="text-lg text-white/70" translate="no">
            constellation-eight-woad.vercel.app
          </p>
          <p className="text-sm text-white/40">Tap anywhere or press Esc to close</p>
        </div>
      )}

      <div
        role="group"
        aria-label="Send a reaction to everyone"
        className="absolute bottom-8 left-8 hidden items-center gap-2 sm:flex"
      >
        {EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => sendEmoji(e)}
            aria-label={`Send ${e} to everyone`}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-[#2E2E2E] bg-[#1C1C1C]/90 text-xl backdrop-blur-md transition hover:-translate-y-0.5 hover:border-[#3ECF8E]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3ECF8E] active:scale-90"
          >
            {e}
          </button>
        ))}
        <span className="ml-1 hidden text-xs text-white/40 lg:inline">React. Everyone sees it.</span>
      </div>
    </main>
  );
}
