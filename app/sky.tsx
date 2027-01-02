import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Minus,
  Scan,
  Maximize,
  Minimize,
  BrainCircuit,
  Palette,
  CodeXml,
  Database,
  Zap,
  Smartphone,
  Rocket,
  Hash,
  Atom,
} from "lucide-react";
import { layout } from "@/lib/sky";
import type { Person } from "@/lib/supabase";

const icons: Record<string, typeof Hash> = {
  ai: BrainCircuit,
  ml: BrainCircuit,
  design: Palette,
  react: Atom,
  python: CodeXml,
  supabase: Zap,
  flutter: Smartphone,
  startups: Rocket,
  data: Database,
};
function Dust() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    function paint() {
      const el = canvas.current;
      if (!el) return;
      const ctx = el.getContext("2d")!;
      const d = Math.min(2, devicePixelRatio);
      const w = innerWidth,
        h = innerHeight;
      el.width = w * d;
      el.height = h * d;
      ctx.scale(d, d);
      let seed = 212;
      function rand() {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      }
      for (let i = 0; i < (w * h) / 365; i++) {
        const x = rand() * w,
          y = rand() * h,
          r = 0.28 + rand() ** 6 * 1.1;
        ctx.fillStyle = "rgba(197,205,255," + (0.12 + rand() * 0.72) + ")";
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 7);
        ctx.fill();
        if (i % 210 === 0) {
          ctx.fillRect(x - 0.45, y - 4, 0.9, 8);
          ctx.fillRect(x - 4, y - 0.45, 8, 0.9);
          const bright = ctx.createRadialGradient(x, y, 0, x, y, 11);
          bright.addColorStop(0, "#b8bbff3a");
          bright.addColorStop(1, "#818afa00");
          ctx.fillStyle = bright;
          ctx.fillRect(x - 11, y - 11, 22, 22);
        }
      }
    }
    paint();
    window.addEventListener("resize", paint);
    return () => window.removeEventListener("resize", paint);
  }, []);
  return <canvas ref={canvas} className="dust" aria-hidden />;
}
export function Sky({
  people,
  tags,
  w,
  h,
  selected,
  filter,
  pulse,
  me,
  choose,
  clear,
}: {
  people: Person[];
  tags: string[];
  w: number;
  h: number;
  selected: string | null;
  filter: string;
  pulse: string;
  me?: string;
  choose: (id: string) => void;
  clear: () => void;
}) {
  const { stars, links } = useMemo(() => layout(people, tags, w, h), [people, tags, w, h]);
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  const [hover, setHover] = useState("");
  const [full, setFull] = useState(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const pinch = useRef(0);
  const active = hover || selected || (filter ? "tag:" + filter : "");
  const lit = new Set([active]);
  for (const { from, to } of links)
    if (from.id === active || to.id === active) {
      lit.add(from.id);
      lit.add(to.id);
    }
  const narrow = w < 760;
  function zoom(f: number, x = 0, y = 0) {
    setView((v) => {
      const z = Math.min(9, Math.max(0.4, v.z * f));
      return { x: x - ((x - v.x) * z) / v.z, y: y - ((y - v.y) * z) / v.z, z };
    });
  }
  const target = stars.find((s) => s.id === selected);
  const shiftX = target
    ? Math.max(narrow ? 0 : -190, Math.min(narrow ? 0 : w / 2 - 525, target.x * view.z + view.x)) -
      target.x * view.z -
      view.x
    : 0;
  const shiftY = target
    ? (narrow ? -h * 0.21 : Math.max(-h * 0.31, Math.min(h * 0.31, target.y * view.z + view.y))) -
      target.y * view.z -
      view.y
    : 0;
  const cx = w / 2 + (narrow ? 0 : 104),
    cy = h / 2 + (narrow ? 24 : 0);
  useEffect(() => {
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  const scale =
    Math.min(1.25, view.z ** 0.48) *
    Math.min(1, Math.max(0.44, Math.sqrt(((w - (narrow ? 0 : 280)) * h) / (stars.length * 14200))));
  return (
    <>
      <Dust />
      <svg
        className="galaxy"
        width={w}
        height={h}
        aria-label="Interactive map of builders and interests"
        onWheel={(e) => zoom(Math.exp(-e.deltaY * 0.0016), e.clientX - cx, e.clientY - cy)}
        onTouchStart={(e) => {
          if (e.touches.length === 2) {
            const [a, b] = Array.from(e.touches);
            pinch.current = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length !== 2 || !pinch.current) return;
          const [a, b] = Array.from(e.touches);
          const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          zoom(
            distance / pinch.current,
            (a.clientX + b.clientX) / 2 - cx,
            (a.clientY + b.clientY) / 2 - cy,
          );
          pinch.current = distance;
        }}
        onTouchEnd={() => {
          if (pinch.current) {
            drag.current = null;
            pinch.current = 0;
          }
        }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, left: view.x, top: view.y, moved: false };
          if (e.target === e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => {
          if (!drag.current?.moved && e.target === e.currentTarget) clear();
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (pinch.current || !d || !e.buttons) return;
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y;
          if (Math.hypot(dx, dy) > 5) {
            d.moved = true;
            setView((v) => ({ ...v, x: d.left + dx, y: d.top + dy }));
          }
        }}
      >
        <g transform={`translate(${cx + view.x + shiftX} ${cy + view.y + shiftY})`}>
          <g pointerEvents="none" transform={`scale(${view.z})`}>
            {[0.32, 0.48, 0.66].map((r, i) => (
              <ellipse
                key={r}
                rx={w * r}
                ry={h * r * 0.86}
                transform="rotate(-18)"
                fill="none"
                stroke="#a4a4ff"
                strokeOpacity=".13"
                strokeDasharray={i === 1 ? "3 8" : "1 5"}
              />
            ))}
            {links.map(({ from, to }) => {
              const highlight = active === from.id || active === to.id;
              return (
                <line
                  key={from.id + to.id}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={to.color}
                  strokeOpacity={highlight ? 0.95 : active ? 0.065 : from.color === to.color ? 0.54 : 0.31}
                  strokeWidth={(highlight ? 1.8 : 1) / view.z}
                />
              );
            })}
          </g>
          {stars.map((s) => {
            const Icon = Object.hasOwn(icons, s.label) ? icons[s.label] : Hash;
            const hot = active === s.id,
              show = lit.has(s.id) || me === s.id || pulse === s.id;
            const k = hot ? 1.14 : Math.max(show ? 0.93 : s.hub ? 0.68 : 0.64, scale);
            const limit = narrow ? 9 : 14;
            const label = s.label.length > limit ? s.label.slice(0, limit - 1) + "…" : s.label;
            return (
              <g
                key={s.id}
                transform={`translate(${s.x * view.z} ${s.y * view.z}) scale(${k})`}
                className={"star" + (s.hub ? " hub" : "")}
                color={s.color}
                opacity={active && !show ? 0.18 : 1}
                role="button"
                aria-label={s.label}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") choose(s.id);
                }}
                onMouseEnter={() => setHover(s.id)}
                onMouseLeave={() => setHover("")}
                onClick={() => {
                  if (!drag.current?.moved) {
                    setHover("");
                    choose(s.id);
                  }
                }}
              >
                <circle r={s.hub ? 26 : 17} fill="transparent" />
                {s.hub ? (
                  <g>
                    <circle
                      r={stars.length < 120 ? 95 : 26}
                      fill={s.color}
                      opacity=".065"
                      style={{ filter: stars.length < 120 ? "blur(26px)" : "none" }}
                      pointerEvents="none"
                    />
                    <circle r="29" fill="none" stroke="currentColor" opacity=".35" strokeDasharray="2 3" />
                    <circle
                      r="23"
                      fill="#101022"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      className="glowing"
                    />
                    <circle r="22" fill="currentColor" opacity=".16" />
                    <Icon x="-12" y="-12" size="24" />
                  </g>
                ) : (
                  <g>
                    <circle r="6.2" fill="currentColor" className="glowing" />
                    <circle r="4" fill="#fff" />
                    <path d="M-16 0L-2 -1L0 -16L2 -1L16 0L2 1L0 16L-2 1Z" fill="white" opacity=".75" />
                  </g>
                )}
                {(show || hot) && (
                  <circle
                    className={pulse === s.id ? "pulse" : ""}
                    r={s.hub ? 34 : 14}
                    stroke="currentColor"
                    fill="none"
                  />
                )}
                {(s.hub || show || scale > 0.5) && (
                  <text
                    textAnchor="middle"
                    y={s.hub ? 48 : 27}
                    fill={s.hub ? s.color : "#e3e5f7"}
                    fontSize={s.hub ? 16 : 13}
                    fontWeight={s.hub ? 650 : 450}
                  >
                    {s.hub ? "#" : ""}
                    {label}
                    {s.id === me ? " (you)" : ""}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="tools glass">
        <button title="Zoom in" onClick={() => zoom(1.3)}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => zoom(1 / 1.3)}>
          <Minus />
        </button>
        <button
          title="Fit map"
          onClick={() => {
            setView({ x: 0, y: 0, z: 1 });
            clear();
          }}
        >
          <Scan />
        </button>
        <button
          title="Toggle fullscreen"
          onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
    </>
  );
}
