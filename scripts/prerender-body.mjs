// Post-build step (after prerender-meta): renders each public marketing page in headless Chrome and
// writes its visible HTML into dist/<route>.html (and dist/index.html for "/"), replacing the loading
// placeholder inside #root. Crawlers that don't run JavaScript then read real page text, not 39 words.
//
// Safe by design: the app still mounts with createRoot, which replaces #root, so visitors see the same
// page as before. Any page that fails to render, renders too little text, or shows an error state keeps
// its existing file, and the whole step is skipped (exit 0) when no Chrome is found, so a build never
// fails because of this script. Set PRERENDER_CHROME to the browser binary; PRERENDER_STRICT=1 makes
// failures fatal (useful in CI while verifying).
import http from "node:http";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { PAGES } from "./seo-pages.mjs";

const dist = path.resolve(import.meta.dirname, "../dist");
const MIN_WORDS = 150;
const STRICT = process.env.PRERENDER_STRICT === "1" || process.env.CI === "true";
const MAX_RENDER_ATTEMPTS = 2;
// Blog article HTML is already written with its complete API-fetched body by prerender-meta.
// Loading the SPA here cannot improve it because outbound API requests are intentionally blocked.
const SKIP = new Set(["/blog", "/store", "/status"]);
const ERROR_MARKERS = [/page not found/i, /something went wrong/i, /could not load/i];

const CHROME_CANDIDATES = [
  process.env.PRERENDER_CHROME,
  "/usr/bin/chromium-browser",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];
const chrome = CHROME_CANDIDATES.find((p) => p && existsSync(p));
if (!chrome) {
  console.log("prerender-body: no Chrome found (set PRERENDER_CHROME); skipping");
  process.exit(STRICT ? 1 : 0);
}

const MIME = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

// Serves dist as the browser would get it from nginx, but every page route returns the plain SPA shell
// (dist/index.html as built), so what we capture is what the app renders itself.
const shell = await readFile(path.join(dist, "index.html"));
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = path.join(dist, decodeURIComponent(url.pathname));
  try {
    if (file.startsWith(dist) && path.extname(file) && file !== dist) {
      const body = await readFile(file);
      res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
      return res.end(body);
    }
  } catch { /* fall through to the shell */ }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(shell);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

/** Index just after the </div> that closes the element opened at `start` (a "<div" tag). */
function endOfDiv(html, start) {
  const re = /<div\b|<\/div>/g;
  re.lastIndex = start;
  let depth = 0;
  for (let m; (m = re.exec(html)); ) {
    depth += m[0] === "</div>" ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  throw new Error("unbalanced #root");
}

function injectRoot(html, inner) {
  const open = html.indexOf('<div id="root">');
  if (open < 0) throw new Error("no #root in shell");
  return html.slice(0, open) + `<div id="root">${inner}</div>` + html.slice(endOfDiv(html, open));
}

let browser;
try {
  browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
} catch (e) {
  server.close();
  console.warn(`prerender-body: could not start Chrome (${e.message}); skipping`);
  process.exit(STRICT ? 1 : 0);
}
// Auth/utility pages already receive static noindex metadata from prerender-meta. Rendering
// their interactive forms is unnecessary and some intentionally wait on API configuration.
const targets = [{ path: "/", file: path.join(dist, "index.html") }, ...PAGES.filter((p) => !p.noindex && !p.apiDriven && !p.path.startsWith("/blog/") && !SKIP.has(p.path)).map((p) => ({ path: p.path, file: path.join(dist, `${p.path}.html`) }))];
let wrote = 0;
const failures = [];
try {
  for (const t of targets) {
    let rendered = false;
    let lastError;
    for (let attempt = 1; attempt <= MAX_RENDER_ATTEMPTS && !rendered; attempt++) {
      const page = await browser.newPage();
      try {
        await page.setRequestInterception(true);
        // Only the local build is allowed: no API, analytics or Jitsi calls from the build machine.
        page.on("request", (req) => (req.url().startsWith(origin) || req.url().startsWith("data:") ? req.continue() : req.abort()));
        await page.setViewport({ width: 1280, height: 900 });
        // Prices and other regional details follow the visitor's time zone. Render as the main market (India, INR,
        // matching the structured data) rather than the build server's UTC.
        await page.emulateTimezone("Asia/Kolkata");
        // External requests are deliberately aborted, so networkidle0 can wait for activity that cannot help the
        // capture. DOMContentLoaded + the page's real main heading is a faster and more deterministic readiness gate.
        try {
          await page.goto(origin + t.path, { waitUntil: "domcontentloaded", timeout: 30000 });
        } catch (navigationError) {
          // A late font/chunk can keep Chromium's navigation lifecycle open after React has
          // already rendered the complete page. Content validation below is the source of truth.
          if (!await page.$("main, h1")) throw navigationError;
        }
        await page.waitForSelector("main h1, main, h1", { timeout: 20000 });
        await page.evaluate(() => document.fonts?.ready);
        const { inner, text, ld } = await page.evaluate(() => ({
          inner: document.getElementById("root").innerHTML,
          text: document.getElementById("root").innerText,
          // Structured data the page adds through Helmet (FAQ, breadcrumbs, offers...). It sits in <head>, outside #root.
          ld: [...document.head.querySelectorAll('script[type="application/ld+json"][data-rh]')].map((el) => el.textContent),
        }));
        const words = text.split(/\s+/).filter(Boolean).length;
        if (words < MIN_WORDS || ERROR_MARKERS.some((re) => re.test(text))) throw new Error(`rendered ${words} words or an error state`);
        const html = await readFile(t.file, "utf8");
        let out = injectRoot(html, inner).replace(/<noscript><h1>[\s\S]*?<\/noscript>/, "");
        const ldTags = ld.filter(Boolean).map((json) => `<script type="application/ld+json" data-prerender>${json.replace(/</g, "\\u003c")}</script>`);
        if (ldTags.length) out = out.replace("</head>", () => `  ${ldTags.join("\n    ")}\n  </head>`);
        await writeFile(t.file, out);
        wrote++;
        rendered = true;
        console.log(`prerender-body: ${t.path} (${words} words, ${ldTags.length} structured-data blocks${attempt > 1 ? `, attempt ${attempt}` : ""})`);
      } catch (e) {
        lastError = e;
        if (attempt < MAX_RENDER_ATTEMPTS) console.warn(`prerender-body: retrying ${t.path} after attempt ${attempt} (${e.message})`);
      } finally {
        await page.close();
      }
    }
    if (!rendered) {
      failures.push(`${t.path}: ${lastError?.message ?? "unknown render error"}`);
      console.warn(`prerender-body: kept existing HTML for ${t.path} after ${MAX_RENDER_ATTEMPTS} attempts (${lastError?.message ?? "unknown render error"})`);
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`prerender-body: rendered ${wrote} of ${targets.length} pages`);
if (STRICT && failures.length) process.exit(1);
