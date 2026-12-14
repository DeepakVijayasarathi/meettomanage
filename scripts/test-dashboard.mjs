import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { writeTestReportPdf } from "./test-report-pdf.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const work = resolve(root, ".test-dashboard");
const reportPointer = resolve(work, "latest-report.txt");
const ordinaryReport = resolve(root, "playwright-report");
const windows = process.platform === "win32";
const port = Number(process.env.TEST_DASHBOARD_PORT || 9325);
const host = `127.0.0.1:${port}`;
const origin = `http://${host}`;
const suites = {
  classroom: { title: "Classroom journey", args: ["classroom.spec.ts"] },
  operations: { title: "Academy operations and classroom", args: ["academy-operations.spec.ts", "classroom.spec.ts"] },
  tenants: { title: "Tenant isolation", args: ["tenant-isolation.spec.ts"] },
  menus: { title: "Menu navigation", args: ["menus.spec.ts"] },
  browser: { title: "All browser tests", args: ["--grep-invert", "staging (teacher and parent|personal room recording)"] },
};
const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
  ".webm": "video/webm", ".mp4": "video/mp4", ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8", ".pdf": "application/pdf",
};
const pdfName = "meet-to-manage-test-results.pdf";
let child;
let run = { status: "idle", suite: null, log: "", exitCode: null };

await mkdir(work, { recursive: true });
const savedName = (await readFile(reportPointer, "utf8").catch(() => "")).trim();
let latestReport = /^run-[a-f0-9-]{36}$/.test(savedName) ? resolve(work, savedName) : resolve(work, "report");

function append(output) {
  run.log = (run.log + output.toString()).slice(-120_000);
}

function start(suite, headed) {
  run = { status: "running", suite, log: "", exitCode: null };
  append(headed ? "Opening Chromium to run the tests.\n" : "Running Chromium in the background.\n");
  const reportName = `run-${randomUUID()}`;
  const pendingReport = resolve(work, reportName);
  const resultJson = `${pendingReport}.json`;
  child = spawn(process.execPath, [
    resolve(root, "node_modules/@playwright/test/cli.js"), "test",
    ...suites[suite].args, "--output", resolve(work, "results"),
    ...(headed ? ["--headed", "--workers=1"] : []),
  ], {
    cwd: root, detached: !windows, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env, FORCE_COLOR: "0", PLAYWRIGHT_HTML_OPEN: "never",
      PLAYWRIGHT_HTML_OUTPUT_DIR: pendingReport,
      TEST_DASHBOARD_RESULT_JSON: resultJson,
    },
  });
  child.stdout.on("data", append);
  child.stderr.on("data", append);
  child.on("error", (error) => append(`${error.message}\n`));
  child.once("close", async (code) => {
    const stopped = run.status === "stopping";
    if (!stopped) run.status = "reporting";
    try {
      if (!stopped && existsSync(resolve(pendingReport, "index.html"))) {
        try {
          await writeTestReportPdf(resultJson, resolve(pendingReport, pdfName), suites[suite].title);
        } catch (error) {
          append(`Could not export the PDF. ${error.message}\n`);
        }
        await writeFile(reportPointer, reportName);
        const previousReport = latestReport;
        latestReport = pendingReport;
        if (previousReport.startsWith(resolve(work, "run-"))) {
          await rm(previousReport, { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined);
        }
      }
    } catch (error) {
      append(`Could not update the saved report. ${error.message}\n`);
    } finally {
      await Promise.allSettled([
        ...(latestReport === pendingReport ? [] : [rm(pendingReport, { recursive: true, force: true })]),
        rm(resultJson, { force: true }),
      ]);
    }
    run.exitCode = code;
    run.status = stopped ? "stopped" : code === 0 ? "passed" : "failed";
    child = undefined;
  });
}

function stop() {
  if (!child?.pid || run.status !== "running") return;
  const pid = child.pid;
  run.status = "stopping";
  if (windows) {
    const kill = spawn("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
    kill.on("error", (error) => {
      if (child?.pid !== pid) return;
      append(`Could not stop the test. ${error.message}\n`);
      run.status = "running";
    });
    kill.on("exit", (code) => {
      if (code === 0 || child?.pid !== pid) return;
      append(`Could not stop the test. taskkill exited with code ${code}.\n`);
      run.status = "running";
    });
  } else {
    try {
      process.kill(-pid, "SIGTERM");
      const force = setTimeout(() => {
        if (child?.pid === pid) {
          try {
            process.kill(-pid, "SIGKILL");
          } catch (error) {
            if (error.code !== "ESRCH") append(`Could not stop the test. ${error.message}\n`);
          }
        }
      }, 5_000);
      force.unref();
    } catch (error) {
      if (error.code !== "ESRCH") {
        append(`Could not stop the test. ${error.message}\n`);
        run.status = "running";
      }
    }
  }
}

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

async function serve(response, file) {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return response.writeHead(404).end("File not found");
  const headers = { "Content-Type": mime[extname(file)] ?? "application/octet-stream" };
  if (extname(file) === ".pdf") headers["Content-Disposition"] = `attachment; filename="${pdfName}"`;
  response.writeHead(200, headers);
  const stream = createReadStream(file);
  stream.on("error", () => response.destroy());
  response.on("close", () => stream.destroy());
  stream.pipe(response);
}

function reportDirectory() {
  return existsSync(resolve(latestReport, "index.html")) ? latestReport : ordinaryReport;
}

const server = createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "SAMEORIGIN");
  if (request.headers.host !== host) return json(response, 403, { error: "Use the displayed local URL." });

  const url = new URL(request.url, origin);
  if (request.method === "POST") {
    if (request.headers.origin !== origin || request.headers["x-test-dashboard"] !== "1") {
      return json(response, 403, { error: "Open the dashboard on this computer to control a test." });
    }
    if (url.pathname === "/api/start") {
      const suite = url.searchParams.get("suite");
      if (!Object.hasOwn(suites, suite)) return json(response, 400, { error: "Choose a test suite." });
      if (child) return json(response, 409, { error: "A test run is already active." });
      start(suite, url.searchParams.get("headed") === "1");
      return json(response, 202, { status: run.status });
    }
    if (url.pathname === "/api/stop") {
      stop();
      return json(response, 202, { status: run.status });
    }
  }
  if (request.method === "GET") {
    if (url.pathname === "/api/status") {
      const report = resolve(reportDirectory(), "index.html");
      const reportVersion = (await stat(report).catch(() => null))?.mtimeMs ?? null;
      return json(response, 200, { ...run, reportVersion, pdfAvailable: existsSync(resolve(latestReport, pdfName)) });
    }
    if (url.pathname === "/") return serve(response, fileURLToPath(new URL("./test-dashboard.html", import.meta.url)));
    if (url.pathname.startsWith("/report/")) {
      const directory = reportDirectory();
      let relative;
      try {
        relative = decodeURIComponent(url.pathname.slice("/report/".length)) || "index.html";
      } catch {
        return json(response, 400, { error: "Invalid report path." });
      }
      const file = resolve(directory, relative);
      if (file.startsWith(directory + sep)) return serve(response, file);
    }
  }
  return json(response, 404, { error: "Not found." });
});
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => console.log(`Test dashboard running at ${origin}/`));
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    stop();
    server.close();
  });
}
