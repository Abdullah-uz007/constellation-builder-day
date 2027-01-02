import type { Person } from "./supabase";
import { hue } from "./fun";

const groups = [
  ["ai", "Zara Ali", "Omar Shah", "Hina", "Arham", "Noor", "Usman", "Ali R.", "Mira"],
  ["design", "Ayesha", "Hassan", "Sara K.", "Hamza", "Rida", "Jamal"],
  ["react", "Ahmed", "Maham", "Saad", "Sam", "Fatima", "Bilal"],
  ["supabase", "Zain", "Imran", "Amina", "Rayyan", "Asad"],
  ["flutter", "Anas", "Zoya", "Nadia", "Sameer"],
  ["python", "Maryam", "Yusuf", "Taha", "Alina"],
  ["startups", "Fahad", "Sana", "Daniyal"],
];
export const sample: Person[] = groups.flatMap(([tag, ...names], i) =>
  names.map((name, j) => ({
    id: "sample-" + i + "-" + j,
    name,
    created_at: "",
    tags:
      j === 1
        ? [tag, groups[i === 0 ? 1 : i === 1 ? 2 : i === 2 ? 0 : i - 2][0]]
        : j === 3 && i > 0
          ? [tag, "ai"]
          : [tag],
  })),
);

export const colors = ["#af8aff", "#51e2c1", "#62b3ff", "#ffac67", "#ff85c0", "#ffdc69", "#76e2fd"];
export function tint(i: number) {
  return colors[Math.max(0, i) % colors.length];
}

type Point = { x: number; y: number };
export type Star = Point & { id: string; label: string; color: string; hub: boolean };
export function layout(people: Person[], tags: string[], width: number, height: number) {
  const narrow = width < 760;
  const w = Math.max(210, width - (narrow ? 77 : 390));
  const h = Math.max(235, height - (narrow ? 324 : 285));
  const points = new Map<string, Star>();
  const links: { from: Star; to: Star }[] = [];
  const centers = [
    [0.49, 0.46],
    [0.2, 0.21],
    [0.77, 0.22],
    [0.19, 0.71],
    [0.81, 0.71],
    [0.49, 0.88],
    [0.53, 0.04],
  ];
  const primary = new Map<string, Person[]>();
  for (const p of people) {
    const group = p.tags[0];
    if (!primary.has(group)) primary.set(group, []);
    primary.get(group)!.push(p);
  }
  tags.forEach((tag, i) => {
    const a = i * 2.4,
      r = 0.48 * Math.sqrt((i + 1) / tags.length);
    const [u, v] =
      tags.length === 1
        ? [0.5, 0.5]
        : tags.length <= 7
          ? centers[i]
          : [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)];
    const x = ((narrow ? v : u) - 0.5) * w,
      y = ((narrow ? u : v) - 0.5) * h;
    const id = "tag:" + tag;
    points.set(id, { x, y, id, label: tag, color: tint(i), hub: true });
    const group = primary.get(tag) || [];
    group.forEach((p, j) => {
      const angle = (2 * Math.PI * j) / group.length + hue(tag) * 0.031;
      const radius = (0.74 + (hue(p.name) % 27) / 80) * Math.min(1, Math.sqrt(8 / tags.length));
      points.set(p.id, {
        id: p.id,
        label: p.name,
        color: tint(i),
        hub: false,
        x: x + Math.cos(angle) * radius * Math.min(155, w * 0.18),
        y: y + Math.sin(angle) * radius * Math.min(119, h * 0.19),
      });
    });
  });
  for (const p of people) {
    const from = points.get(p.id);
    if (!from) continue;
    for (const t of p.tags) {
      const to = points.get("tag:" + t);
      if (to) links.push({ from, to });
    }
  }
  // Separate nearby labels without running a simulation on every frame.
  const stars = [...points.values()];
  const density = Math.min(1, Math.sqrt((w * h) / (stars.length * 5700)));
  for (let pass = 0; pass < 18; pass++) {
    const cells = new Map<string, Star[]>();
    for (const s of stars) {
      const col = Math.floor(s.x / 110),
        row = Math.floor(s.y / 95);
      for (let i = col - 1; i <= col + 1; i++)
        for (let j = row - 1; j <= row + 1; j++) {
          const near = cells.get(i + "," + j);
          if (!near) continue;
          for (const t of near) {
            const dx = s.x - t.x || 0.1,
              dy = s.y - t.y || 0.1;
            const big = s.hub || t.hub;
            const dist = Math.hypot(dx / (big ? 108 : 87), dy / (big ? 87 : 49));
            if (dist >= density) continue;
            const push = (density / dist - 1) * 0.51;
            s.x += dx * push;
            s.y += dy * push;
            t.x -= dx * push;
            t.y -= dy * push;
          }
        }
      // Reserve space for the floating map controls.
      if (narrow && s.y > h * 0.18) s.x = Math.min(s.x, w * 0.5 - 23);
      if (!narrow && s.x > w * 0.5 - 195) s.y = Math.max(s.y, 154 - height / 2);
      const key = col + "," + row;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(s);
      s.x = Math.max(-w * 0.51, Math.min(w * 0.51, s.x));
      s.y = Math.max(-h * 0.53, Math.min(h * 0.53, s.y));
    }
  }
  return { stars, links };
}
