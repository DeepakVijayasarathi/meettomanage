import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const outcomes = ["Passed", "Failed", "Expected failure", "Passed on retry", "Skipped"];
const escape = (value) => String(value ?? "")
  .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
  .replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]);
const seconds = (milliseconds) => `${((milliseconds ?? 0) / 1000).toFixed(1)} s`;

function collect(suite, parents = []) {
  const group = [...parents, suite.title];
  const cases = (suite.specs ?? []).flatMap((spec) => (spec.tests ?? []).map((test) => {
    const attempts = test.results ?? [];
    const outcome = {
      expected: test.expectedStatus === "failed" ? "Expected failure" : "Passed",
      unexpected: "Failed",
      flaky: "Passed on retry",
      skipped: "Skipped",
    }[test.status] ?? "Failed";
    return {
      name: [...group.slice(1), spec.title].filter(Boolean).join(" / "),
      file: `${spec.file ?? suite.file}:${spec.line ?? 1}`,
      browser: test.projectName,
      outcome,
      duration: seconds(attempts.reduce((total, attempt) => total + attempt.duration, 0)),
      details: [
        ...(test.annotations ?? []).map(({ description }) => description),
        ...attempts.flatMap((attempt) => (attempt.errors ?? []).map((error) => error.message ?? error.value)),
      ].filter(Boolean),
    };
  }));
  return [...cases, ...(suite.suites ?? []).flatMap((child) => collect(child, group))];
}

export async function writeTestReportPdf(jsonPath, pdfPath, suiteName) {
  const report = JSON.parse(await readFile(jsonPath, "utf8"));
  const cases = report.suites.flatMap((suite) => collect(suite));
  const counts = Object.fromEntries(outcomes.map((outcome) =>
    [outcome, cases.filter((item) => item.outcome === outcome).length]));
  const generatedAt = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  }).format(new Date(report.stats.startTime));
  const totals = outcomes.map((outcome) => `<div><strong>${counts[outcome]}</strong><span>${outcome}</span></div>`).join("");
  const runErrors = report.errors.map((error) => `<pre>${escape(error.message ?? error.value)}</pre>`).join("");
  const rows = cases.map((item) => `<article>
    <div class="case"><div><strong>${escape(item.name)}</strong>
      <small>${escape(item.file)} · ${escape(item.browser)}</small></div>
      <div class="outcome ${item.outcome === "Failed" ? "failed" : ""}">${item.outcome}<small>${item.duration}</small></div>
    </div>
    ${item.details.map((detail) => `<pre>${escape(detail)}</pre>`).join("")}
  </article>`).join("");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8">
      <title>Meet to Manage Test Results</title>
      <style>
        @page { size: A4; margin: 17mm; }
        * { box-sizing: border-box; }
        body { margin: 0; color: #202622; font: 11pt/1.4 "Segoe UI", system-ui, sans-serif; }
        header { border-bottom: 2px solid #23563b; margin-bottom: 16px; padding-bottom: 12px; }
        h1 { margin: 0; font-size: 24pt; }
        h2 { font-size: 14pt; margin-bottom: 8px; }
        p { margin: 4px 0 0; }
        .brand { color: #23563b; font-weight: 650; }
        .totals { display: flex; gap: 8px; margin-bottom: 16px; }
        .totals div { flex: 1; background: #edf3ee; padding: 8px; }
        .totals strong, .totals span { display: block; }
        .totals strong { font-size: 16pt; }
        .totals span, small { font-size: 9pt; color: #465b4e; }
        article { border-bottom: 1px solid #d9e2da; padding: 8px 0; }
        .case { display: grid; grid-template-columns: 1fr 110px; gap: 12px; break-inside: avoid; }
        small { display: block; }
        .outcome { font-weight: 650; text-align: right; }
        .failed { color: #9b362f; }
        pre { white-space: pre-wrap; overflow-wrap: anywhere; margin: 6px 0; background: #f4f5f1; padding: 6px; font: 8pt/1.35 Consolas, monospace; }
      </style>
      <header><span class="brand">Meet to Manage</span><h1>Test results</h1>
        <p>${escape(suiteName)} · ${escape(generatedAt)} IST · ${cases.length} tests · ${seconds(report.stats.duration)}</p></header>
      <div class="totals">${totals}</div>
      ${runErrors ? `<h2>Run errors</h2>${runErrors}` : ""}
      <h2>Test outcomes</h2>${rows || "<p>No test cases ran.</p>"}
    </html>`);
    await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
  } finally {
    await browser.close();
  }
}
