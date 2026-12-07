export type VoiceCommand =
  | { kind: "navigate"; path: string; response: string }
  | { kind: "query"; prompt: string; response: string }
  | { kind: "blocked"; response: string }
  | { kind: "help"; response: string };

const destinations: Array<{ terms: string[]; path: string; label: string }> = [
  { terms: ["dashboard", "home", "overview"], path: "/admin", label: "Admin Dashboard" },
  { terms: ["ai insights", "command center", "business copilot", "ai center"], path: "/admin/ai-insights", label: "AI Command Center" },
  { terms: ["students", "users", "people"], path: "/admin/users", label: "Users" },
  { terms: ["fees", "billing", "payments", "finance"], path: "/admin/billing", label: "Billing & Finance" },
  { terms: ["classes", "sessions", "schedule"], path: "/admin/sessions", label: "Sessions" },
  { terms: ["homework", "tests", "assignments"], path: "/admin/homework", label: "Homework & Tests" },
  { terms: ["reports", "analytics"], path: "/admin/reports", label: "Reports & Analytics" },
  { terms: ["courses"], path: "/admin/courses", label: "Courses" },
  { terms: ["batches"], path: "/admin/batches", label: "Batches" },
  { terms: ["recordings"], path: "/admin/recordings", label: "Recordings" },
  { terms: ["email", "bulk email"], path: "/admin/bulk-email", label: "Bulk Email" },
  { terms: ["settings", "branding"], path: "/admin/settings", label: "Settings" },
];
const riskyPatterns = [/\bdelete\b/, /\bremove\b/, /\brefund\b/, /\bpay\b/, /\bsend\b/, /\bpublish\b/, /\bsuspend\b/, /\bapprove\b/, /\breject\b/, /\bchange password\b/, /\breset pin\b/, /\bcreate user\b/, /\benroll\b/];

export function resolveAdminVoiceCommand(raw: string): VoiceCommand {
  const text = raw.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return { kind: "help", response: "Say a destination or ask a business question." };
  if (riskyPatterns.some((pattern) => pattern.test(text))) return { kind: "blocked", response: "For safety, voice control cannot send, delete, approve, pay, suspend, or change records. I can open the relevant page or analyze the situation for you." };
  if (/^(build|generate|create|show)\b/.test(text) && text.includes("report")) {
    const type = text.includes("attendance") ? "attendance" : text.includes("teacher") || text.includes("performance") ? "performance" : text.includes("conversion") || text.includes("enrollment") ? "conversion" : "revenue";
    return { kind: "navigate", path: `/admin/reports?type=${type}&generate=1`, response: `Opening the dynamic ${type} report.` };
  }
  if (/^(open|go to|show|take me to|navigate to|visit)\b/.test(text)) {
    const match = destinations.find((item) => item.terms.some((term) => text.includes(term)));
    return match ? { kind: "navigate", path: match.path, response: `Opening ${match.label}.` } : { kind: "help", response: "I could not match that page. Try dashboard, users, billing, sessions, homework, reports, AI insights, courses, batches, recordings, email, or settings." };
  }
  if (/^(help|what can you do|voice commands)$/.test(text)) return { kind: "help", response: "I can open admin pages, build reports, read a live business analysis, and answer questions about collections, students, classes, costs, and growth. High-impact actions always stay manual." };
  return { kind: "query", prompt: raw.trim(), response: "Reviewing live academy data." };
}
