import { apiFetch, ApiError } from "@/lib/api";

export type DiagnosticsRange = "24h" | "7d" | "30d";
export type VerdictKind = "student_network" | "device_overloaded" | "likely_server" | "unknown";

export interface DiagnosticsDevice { deviceClass: string; browser: string; os: string; sessions: number; drops: number; dropRatePct: number }
export interface DiagnosticsNetwork { type: string; effectiveType: string; sessions: number; drops: number; dropRatePct: number }
export interface DiagnosticsVerdict { sessionId: string; className: string; participant: string; role: string; verdict: VerdictKind; reason: string; evidence: string }
export interface DiagnosticsServerVsClient { clientSideIncidents: number; serverSideIncidents: number; summary: string }
export interface AcademyDiagnostics {
  range: DiagnosticsRange; devices: DiagnosticsDevice[]; networks: DiagnosticsNetwork[]; verdicts: DiagnosticsVerdict[]; serverVsClient: DiagnosticsServerVsClient;
}

export interface VerdictView { label: string; tone: "bad" | "warn" | "info" | "ok"; advice: string }

/** Plain-language mapping of a verdict code. Unknown codes from a newer server degrade to "Unclear". */
export function verdictView(v: string): VerdictView {
  switch (v) {
    case "student_network": return { label: "Their own network", tone: "warn", advice: "Suggest Wi-Fi instead of mobile data, sitting closer to the router, and closing other video apps." };
    case "device_overloaded": return { label: "Overloaded device", tone: "warn", advice: "Suggest closing other apps and tabs, or joining from a laptop instead of a phone." };
    case "likely_server": return { label: "Likely our server", tone: "bad", advice: "Several people dropped together: check the video server and the Monitoring page." };
    default: return { label: "Unclear", tone: "info", advice: "Not enough information yet. Watch whether it repeats." };
  }
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const arr = <T,>(v: unknown, f: (x: Record<string, unknown>) => T): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object").map((x) => f(x as Record<string, unknown>)) : []);

/** Tolerates missing/extra fields; returns null when the payload is clearly not a diagnostics response (old API). */
export function normalizeDiagnostics(raw: unknown): AcademyDiagnostics | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.verdicts) && !Array.isArray(r.devices) && !r.serverVsClient) return null;
  const svc = (r.serverVsClient && typeof r.serverVsClient === "object" ? r.serverVsClient : {}) as Record<string, unknown>;
  return {
    range: (["24h", "7d", "30d"].includes(str(r.range)) ? r.range : "7d") as DiagnosticsRange,
    devices: arr(r.devices, (d) => ({ deviceClass: str(d.deviceClass, "unknown"), browser: str(d.browser, "Unknown"), os: str(d.os, "Unknown"), sessions: num(d.sessions), drops: num(d.drops), dropRatePct: num(d.dropRatePct) })),
    networks: arr(r.networks, (n) => ({ type: str(n.type, "unknown"), effectiveType: str(n.effectiveType, "unknown"), sessions: num(n.sessions), drops: num(n.drops), dropRatePct: num(n.dropRatePct) })),
    verdicts: arr(r.verdicts, (v) => ({ sessionId: str(v.sessionId), className: str(v.className, "Class"), participant: str(v.participant, "Someone"), role: str(v.role), verdict: str(v.verdict, "unknown") as VerdictKind, reason: str(v.reason), evidence: str(v.evidence) })),
    serverVsClient: { clientSideIncidents: num(svc.clientSideIncidents), serverSideIncidents: num(svc.serverSideIncidents), summary: str(svc.summary) },
  };
}

export async function getAcademyDiagnostics(range: DiagnosticsRange = "7d"): Promise<AcademyDiagnostics | null> {
  return normalizeDiagnostics(await apiFetch<unknown>(`/api/academy-health/diagnostics?range=${range}`));
}

/** True when the server does not have the endpoint (older backend) or this role may not see it. */
export const isDiagnosticsUnavailable = (e: unknown) => e instanceof ApiError && [403, 404, 405, 501].includes(e.status);
