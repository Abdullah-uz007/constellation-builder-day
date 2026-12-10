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

export function funnyTitle(tags: string[], id: string) {
  const a = tags[0] || "mystery";
  const b = tags[1] || a;
  const adj = ROLE[a]?.[0] ?? pick(ADJ, id + a);
  const noun = ROLE[b]?.[1] ?? `${cap(b)} ${pick(NOUN, id + b)}`;
  return `The ${adj} ${noun}`;
}
