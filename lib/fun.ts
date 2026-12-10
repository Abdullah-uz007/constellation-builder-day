// Same title logic as the map page, so a person gets the same title on both pages.

export function hue(s: string) {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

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

const TAG_EMOJI: Record<string, string> = {
  ai: "🤖", ml: "🧠", dl: "🧠", python: "🐍", flutter: "🐦", nextjs: "▲", react: "⚛️",
  supabase: "⚡", design: "🎨", ux: "🧭", fintech: "💸", edtech: "📚", healthtech: "🩺",
  gamedev: "🎮", unity: "🕹️", web3: "⛓️", startups: "🚀", agritech: "🌾", climate: "🌍",
  data: "📊", backend: "🛠️", frontend: "🖼️", mobile: "📱", security: "🔐", devops: "🔧",
  rust: "🦀", javascript: "🟨",
};

export function tagEmoji(t: string) {
  return TAG_EMOJI[t] ?? "✨";
}

// same no-violet palette as the map
const PALETTE = ["62,207,142", "56,189,248", "245,166,35", "248,113,113", "45,212,191", "250,204,21", "251,146,60", "163,230,53", "96,165,250", "244,114,182"];

export function avatarColors(seed: string) {
  const h = hue(seed);
  return [PALETTE[h % PALETTE.length], PALETTE[(h * 7 + 3) % PALETTE.length]];
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

// half real (shared tags), half fun; it is a hackathon
export function compatibility(mine: string[], theirs: string[], seed: string) {
  const shared = theirs.filter((t) => mine.includes(t)).length;
  const union = new Set([...mine, ...theirs]).size || 1;
  const pct = Math.min(99, Math.round(38 + (shared / union) * 52 + (hue(seed) % 10)));
  const label =
    pct >= 80 ? "Pair-programming destiny" : pct >= 62 ? "Strong merge potential" : pct >= 48 ? "Worth a chai" : "Merge conflicts likely 😅";
  return { pct, label };
}

export function funnyTitle(tags: string[], id: string) {
  const a = tags[0] || "mystery";
  const b = tags[1] || a;
  const adj = ROLE[a]?.[0] ?? pick(ADJ, id + a);
  const noun = ROLE[b]?.[1] ?? `${cap(b)} ${pick(NOUN, id + b)}`;
  return `The ${adj} ${noun}`;
}
