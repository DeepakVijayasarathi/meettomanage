import type { BackgroundChoice } from "./virtualBackground";

/**
 * Ready-made backgrounds for the call, like Meet's "Apply visual effects": blur, then illustrated
 * (cartoon) scenes and colour gradients. Each scene is a self-contained SVG drawn here, so there are
 * no image files to host or load; the same data URL is used for the thumbnail and the live effect.
 */

const W = 1280;
const H = 720;

function svg(body: string, defs = "") {
  return `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs>${body}</svg>`
  )}`;
}
const grad = (id: string, a: string, b: string, vertical = true) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 1}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

function classroom() {
  const books = ["#ef4444", "#3b82f6", "#f59e0b", "#10b981", "#8b5cf6", "#ec4899"]
    .map((c, i) => `<rect x="${60 + i * 34}" y="${150 + (i % 2) * 10}" width="26" height="${90 - (i % 2) * 10}" rx="3" fill="${c}"/>`)
    .join("");
  return svg(
    `<rect width="${W}" height="${H}" fill="#fde9c9"/><rect y="560" width="${W}" height="160" fill="#c98f55"/>
     <rect x="330" y="90" width="620" height="340" rx="16" fill="#8a5a2b"/><rect x="346" y="106" width="588" height="308" rx="8" fill="#2f5d50"/>
     <text x="400" y="230" font-family="Comic Sans MS, Chalkboard SE, sans-serif" font-size="92" fill="#fff" opacity=".9">A B C  1 2 3</text>
     <path d="M400 300 q60 -40 120 0 t120 0 t120 0" stroke="#fde68a" stroke-width="8" fill="none" stroke-linecap="round"/>
     <rect x="1040" y="90" width="170" height="210" rx="10" fill="#bde3ff" stroke="#8a5a2b" stroke-width="12"/><circle cx="1125" cy="170" r="38" fill="#fde047"/>
     <rect x="40" y="130" width="230" height="130" rx="6" fill="#8a5a2b"/><rect x="48" y="138" width="214" height="114" fill="#fbd9a6"/>${books}
     <rect x="40" y="260" width="230" height="10" fill="#8a5a2b"/>
     <circle cx="1130" cy="520" r="46" fill="#ef4444"/><rect x="1122" y="470" width="16" height="30" fill="#16a34a"/>`
  );
}
function space() {
  let stars = "";
  for (let i = 0; i < 90; i++) {
    const x = (i * 197) % W;
    const y = (i * 311) % H;
    stars += `<circle cx="${x}" cy="${y}" r="${1 + (i % 3)}" fill="#fff" opacity="${0.4 + (i % 5) / 8}"/>`;
  }
  return svg(
    `<rect width="${W}" height="${H}" fill="url(#g)"/>${stars}
     <circle cx="1010" cy="190" r="110" fill="#fb923c"/><ellipse cx="1010" cy="190" rx="190" ry="34" fill="none" stroke="#fde68a" stroke-width="10" transform="rotate(-18 1010 190)"/>
     <circle cx="260" cy="520" r="70" fill="#60a5fa"/><circle cx="240" cy="500" r="18" fill="#93c5fd"/><circle cx="640" cy="120" r="30" fill="#f472b6"/>`,
    grad("g", "#1e1b4b", "#0f172a")
  );
}
function forest() {
  const tree = (x: number, s: number, c: string) =>
    `<rect x="${x - 10 * s}" y="${470 - 10 * s}" width="${20 * s}" height="${90 * s}" fill="#7c4a21"/><polygon points="${x},${200 + (1 - s) * 120} ${x - 90 * s},${420} ${x + 90 * s},${420}" fill="${c}"/><polygon points="${x},${290 + (1 - s) * 100} ${x - 110 * s},${520 - 10 * s} ${x + 110 * s},${520 - 10 * s}" fill="${c}"/>`;
  return svg(
    `<rect width="${W}" height="${H}" fill="url(#g)"/><circle cx="1050" cy="150" r="70" fill="#fef08a"/>
     <ellipse cx="300" cy="640" rx="620" ry="170" fill="#4ade80"/><ellipse cx="1000" cy="680" rx="560" ry="170" fill="#22c55e"/>
     ${tree(180, 1, "#15803d")}${tree(420, 0.8, "#16a34a")}${tree(860, 1, "#15803d")}${tree(1120, 0.85, "#16a34a")}`,
    grad("g", "#bae6fd", "#e0f2fe")
  );
}
function beach() {
  return svg(
    `<rect width="${W}" height="400" fill="url(#g)"/><circle cx="220" cy="140" r="80" fill="#fde047"/>
     <rect y="360" width="${W}" height="140" fill="#38bdf8"/><path d="M0 400 q80 -30 160 0 t160 0 t160 0 t160 0 t160 0 t160 0 t160 0 t160 0" stroke="#e0f2fe" stroke-width="6" fill="none"/>
     <path d="M0 480 q320 -70 640 -20 t640 10 V${H} H0z" fill="#fde68a"/>
     <rect x="1000" y="250" width="18" height="260" fill="#92400e" transform="rotate(8 1000 250)"/>
     <path d="M1010 260 q-120 -40 -190 40 M1010 260 q-40 -110 -140 -90 M1010 260 q60 -110 160 -60 M1010 260 q120 -10 170 60" stroke="#16a34a" stroke-width="22" fill="none" stroke-linecap="round"/>`,
    grad("g", "#7dd3fc", "#e0f2fe")
  );
}
function city() {
  let b = "";
  const xs = [40, 190, 330, 480, 640, 790, 930, 1080];
  xs.forEach((x, i) => {
    const h = 220 + ((i * 97) % 200);
    b += `<rect x="${x}" y="${H - h - 60}" width="120" height="${h}" fill="${i % 2 ? "#334155" : "#475569"}"/>`;
    for (let r = 0; r < Math.floor(h / 50); r++) for (let c = 0; c < 3; c++) b += `<rect x="${x + 14 + c * 36}" y="${H - h - 40 + r * 50}" width="20" height="26" fill="${(r + c + i) % 3 ? "#fde68a" : "#1e293b"}"/>`;
  });
  return svg(`<rect width="${W}" height="${H}" fill="url(#g)"/><circle cx="980" cy="200" r="90" fill="#fde68a" opacity=".9"/>${b}<rect y="${H - 60}" width="${W}" height="60" fill="#1e293b"/>`, grad("g", "#fb923c", "#7c3aed"));
}
function rainbow() {
  const arcs = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#8b5cf6"]
    .map((c, i) => `<path d="M${180 + i * 26} 600 a${460 - i * 26} ${460 - i * 26} 0 0 1 ${(460 - i * 26) * 2} 0" stroke="${c}" stroke-width="26" fill="none"/>`)
    .join("");
  const cloud = (x: number, y: number) => `<g fill="#fff"><circle cx="${x}" cy="${y}" r="34"/><circle cx="${x + 40}" cy="${y - 14}" r="44"/><circle cx="${x + 90}" cy="${y}" r="34"/><rect x="${x}" y="${y}" width="90" height="34"/></g>`;
  return svg(`<rect width="${W}" height="${H}" fill="url(#g)"/>${arcs}${cloud(150, 150)}${cloud(930, 110)}${cloud(1000, 400)}<ellipse cx="640" cy="720" rx="800" ry="150" fill="#4ade80"/>`, grad("g", "#7dd3fc", "#e0f2fe"));
}
function library() {
  const colors = ["#ef4444", "#3b82f6", "#f59e0b", "#10b981", "#8b5cf6", "#ec4899", "#14b8a6"];
  let shelves = "";
  for (let s = 0; s < 3; s++) {
    const y = 90 + s * 200;
    shelves += `<rect x="40" y="${y + 150}" width="${W - 80}" height="14" fill="#7c4a21"/>`;
    for (let i = 0; i < 26; i++) shelves += `<rect x="${60 + i * 46}" y="${y + 40 + ((i * 7) % 4) * 8}" width="34" height="${110 - ((i * 7) % 4) * 8}" rx="3" fill="${colors[(i + s) % colors.length]}"/>`;
  }
  return svg(`<rect width="${W}" height="${H}" fill="#fbe7c6"/>${shelves}`);
}
function underwater() {
  let bubbles = "";
  for (let i = 0; i < 18; i++) bubbles += `<circle cx="${(i * 173) % W}" cy="${(i * 97) % H}" r="${6 + (i % 4) * 5}" fill="none" stroke="#fff" opacity=".6" stroke-width="3"/>`;
  const fish = (x: number, y: number, c: string) => `<g transform="translate(${x} ${y})"><ellipse rx="54" ry="30" fill="${c}"/><polygon points="50,0 92,-28 92,28" fill="${c}"/><circle cx="-26" cy="-6" r="6" fill="#fff"/><circle cx="-26" cy="-6" r="3" fill="#111"/></g>`;
  return svg(`<rect width="${W}" height="${H}" fill="url(#g)"/>${bubbles}${fish(300, 260, "#fb923c")}${fish(860, 420, "#f472b6")}${fish(1020, 200, "#facc15")}<path d="M0 ${H} q60 -160 120 0 M200 ${H} q50 -220 110 0 M1100 ${H} q60 -190 120 0" fill="#16a34a"/>`, grad("g", "#38bdf8", "#0c4a6e"));
}
const gradient = (a: string, b: string) => svg(`<rect width="${W}" height="${H}" fill="url(#g)"/>`, grad("g", a, b, false));

export interface BackgroundPreset {
  id: string;
  label: string;
  choice: BackgroundChoice;
  /** Thumbnail image (data URL) for illustrated/colour presets; undefined for none/blur. */
  thumb?: string;
}

const image = (id: string, label: string, url: string): BackgroundPreset => ({ id, label, choice: { kind: "image", url }, thumb: url });

let cached: BackgroundPreset[] | null = null;

/** Built lazily (the SVGs are only needed once someone opens the picker). */
export function backgroundPresets(): BackgroundPreset[] {
  if (cached) return cached;
  cached = [
    { id: "none", label: "No effect", choice: { kind: "none" } },
    { id: "blur-light", label: "Slight blur", choice: { kind: "blur", strength: "light" } },
    { id: "blur-strong", label: "Blur", choice: { kind: "blur", strength: "strong" } },
    image("classroom", "Cartoon classroom", classroom()),
    image("library", "Library", library()),
    image("space", "Space", space()),
    image("forest", "Forest", forest()),
    image("beach", "Beach", beach()),
    image("rainbow", "Rainbow park", rainbow()),
    image("underwater", "Underwater", underwater()),
    image("city", "City sunset", city()),
    image("orange", "Warm orange", gradient("#FFB067", "#F25C05")),
    image("ocean", "Ocean", gradient("#7DD3FC", "#1D4ED8")),
    image("mint", "Mint", gradient("#86EFAC", "#166534")),
    image("night", "Night", gradient("#475569", "#0F172A")),
  ];
  return cached;
}
