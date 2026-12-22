import { apiEnabled, apiFetch } from "@/lib/api";

export type TelemetryKind = "ice_failed" | "reconnecting" | "reconnected" | "connection_failed" | "frozen_recovered" | "device_info";

interface NavigatorConnection { type?: string; effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean }
export interface TelemetryNetwork { type?: "wifi" | "cellular" | "ethernet" | "unknown"; effectiveType?: "4g" | "3g" | "2g" | "slow-2g"; downlinkMbps?: number; rttMs?: number; saveData?: boolean }
export interface TelemetryBody {
  sessionId: string; kind: TelemetryKind; network: TelemetryNetwork;
  browser: string; os: string; deviceClass: "mobile" | "tablet" | "desktop"; relayUsed?: boolean; detail?: string;
}

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Same kind is reported at most once per this window (a flapping link must not flood the server). */
export const MIN_GAP_MS = 15_000;
/** The server keeps at most 30 per user per session; stay well under it for one page load. */
export const MAX_PER_PAGE = 20;

const lastSent = new Map<string, number>();
let sentCount = 0;
export function resetTelemetryThrottle(): void { lastSent.clear(); sentCount = 0; }

const NET_TYPES = ["wifi", "cellular", "ethernet"];
const EFFECTIVE = ["4g", "3g", "2g", "slow-2g"];

export function collectNetwork(nav: Navigator | undefined = typeof navigator === "undefined" ? undefined : navigator): TelemetryNetwork {
  const c = (nav as (Navigator & { connection?: NavigatorConnection }) | undefined)?.connection;
  if (!c) return {};
  const out: TelemetryNetwork = {};
  if (typeof c.type === "string") out.type = NET_TYPES.includes(c.type) ? (c.type as TelemetryNetwork["type"]) : "unknown";
  if (typeof c.effectiveType === "string" && EFFECTIVE.includes(c.effectiveType)) out.effectiveType = c.effectiveType as TelemetryNetwork["effectiveType"];
  if (typeof c.downlink === "number" && Number.isFinite(c.downlink) && c.downlink >= 0) out.downlinkMbps = Math.round(c.downlink * 100) / 100;
  if (typeof c.rtt === "number" && Number.isFinite(c.rtt) && c.rtt >= 0) out.rttMs = Math.round(c.rtt);
  if (typeof c.saveData === "boolean") out.saveData = c.saveData;
  return out;
}

/** Browser/OS/device class from the user-agent: names and major versions only, never the raw string. */
export function parseUserAgent(ua: string): Pick<TelemetryBody, "browser" | "os" | "deviceClass"> {
  const m = (re: RegExp) => ua.match(re)?.[1];
  let browser = "Unknown";
  let v: string | undefined;
  if ((v = m(/(?:Edg|EdgA|EdgiOS)\/(\d+)/))) browser = `Edge ${v}`;
  else if ((v = m(/(?:OPR|Opera)\/(\d+)/))) browser = `Opera ${v}`;
  else if ((v = m(/SamsungBrowser\/(\d+)/))) browser = `Samsung Internet ${v}`;
  else if ((v = m(/(?:Chrome|CriOS)\/(\d+)/))) browser = `Chrome ${v}`;
  else if ((v = m(/(?:Firefox|FxiOS)\/(\d+)/))) browser = `Firefox ${v}`;
  else if ((v = m(/Version\/(\d+).*Safari/))) browser = `Safari ${v}`;
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "Unknown";
  const deviceClass = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? "tablet" : /Mobi|iPhone|iPod|Android/.test(ua) ? "mobile" : "desktop";
  return { browser, os, deviceClass };
}

export interface ReportOptions { detail?: string; relayUsed?: boolean; isRecordingObserver?: boolean }

/**
 * Fire-and-forget connection diagnostics. Never throws, never awaits anything the caller needs, and sends no
 * names, emails or raw user-agent: only the session id (already in the URL), coarse device/network facts.
 * Returns true when a request was actually dispatched (used by tests).
 */
export function reportClassTelemetry(sessionId: string | undefined, kind: TelemetryKind, opts: ReportOptions = {}): boolean {
  try {
    if (opts.isRecordingObserver || !sessionId || !GUID_RE.test(sessionId) || !apiEnabled()) return false;
    const now = Date.now();
    const key = `${sessionId}|${kind}`;
    const prev = lastSent.get(key);
    if (kind === "device_info" ? prev !== undefined : prev !== undefined && now - prev < MIN_GAP_MS) return false;
    if (sentCount >= MAX_PER_PAGE) return false;
    lastSent.set(key, now);
    sentCount++;
    const ua = typeof navigator === "undefined" ? "" : navigator.userAgent ?? "";
    const body: TelemetryBody = { sessionId, kind, network: collectNetwork(), ...parseUserAgent(ua) };
    if (typeof opts.relayUsed === "boolean") body.relayUsed = opts.relayUsed;
    if (opts.detail) body.detail = opts.detail.replace(/\s+/g, " ").slice(0, 300);
    void Promise.resolve(apiFetch("/api/class-telemetry", { method: "POST", body: JSON.stringify(body), keepalive: true })).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}
