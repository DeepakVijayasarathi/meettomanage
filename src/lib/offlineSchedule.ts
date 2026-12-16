/**
 * Keeps the last-loaded class timetable of a signed-in parent or teacher on the device, so
 * public/offline.html can show it with no internet. That page is plain HTML and reads this
 * record itself — keep the two in step.
 *
 * The record lives in the same storage as the login and is listed in authStorage's AUTH_KEYS,
 * so logout and session expiry wipe it. It holds only what the timetable shows: never tokens,
 * meeting rooms or join links.
 */
import type { ApiClassSession } from "@/api/sessions";
import { authStorage, getViewAs } from "@/lib/authStorage";
import { getUserTimeZone } from "@/lib/datetime";

export const OFFLINE_SCHEDULE_KEY = "trn.offlineSchedule";
const MAX_CLASSES = 100;

interface OfflineClass {
  start: string;
  end: string;
  title: string;
  teacher: string;
  status: ApiClassSession["status"];
  childIds: string[];
}

export interface OfflineScheduleRecord {
  /** User id the data belongs to; the offline page shows nothing to anyone else. */
  owner: string;
  role: "parent" | "teacher";
  /** When the classes were loaded; null until a timetable has been loaded. */
  savedAt: string | null;
  timeZone: string;
  children: Record<string, string>;
  classes: OfflineClass[];
}

/**
 * The parent or teacher signed in right now (their user id), or null when nothing may be saved.
 * Read it before a request and pass it to the save, so a response that arrives after a logout or
 * an account switch is dropped.
 */
export function offlineScheduleOwner(): string | null {
  try {
    if (getViewAs()) return null; // staff looking at a parent's portal
    const role = authStorage().getItem("trn.role");
    if (role !== "parent" && role !== "teacher") return null;
    const payload = authStorage().getItem("trn.accessToken")?.split(".")[1];
    if (!payload) return null;
    const { sub } = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: unknown };
    return typeof sub === "string" ? sub : null;
  } catch {
    return null;
  }
}

function update(owner: string | null, patch: Partial<OfflineScheduleRecord>): void {
  if (!owner || owner !== offlineScheduleOwner()) return;
  try {
    const raw = authStorage().getItem(OFFLINE_SCHEDULE_KEY);
    const previous = raw ? (JSON.parse(raw) as OfflineScheduleRecord) : null;
    const record: OfflineScheduleRecord = {
      ...(previous?.owner === owner ? previous : { savedAt: null, children: {}, classes: [] }),
      owner,
      role: authStorage().getItem("trn.role") as OfflineScheduleRecord["role"],
      timeZone: getUserTimeZone(),
      ...patch,
    };
    authStorage().setItem(OFFLINE_SCHEDULE_KEY, JSON.stringify(record));
  } catch {
    /* storage full or blocked: offline viewing is a bonus, never break the screen */
  }
}

export function saveOfflineSchedule(owner: string | null, sessions: ApiClassSession[]): void {
  if (!Array.isArray(sessions)) return;
  const dayAgo = Date.now() - 86_400_000;
  update(owner, {
    savedAt: new Date().toISOString(),
    classes: sessions
      .filter((s) => s.status !== "Rescheduled" && Date.parse(s.scheduledEndAtUtc) > dayAgo)
      .sort((a, b) => Date.parse(a.scheduledStartAtUtc) - Date.parse(b.scheduledStartAtUtc))
      .slice(0, MAX_CLASSES)
      .map((s) => ({
        start: s.scheduledStartAtUtc,
        end: s.scheduledEndAtUtc,
        title: s.batchName ?? (s.type === "Demo" ? (s.demoChildName ? `Demo — ${s.demoChildName}` : "Demo class") : "Class session"),
        teacher: s.teacherName,
        status: s.status,
        childIds: s.childIds ?? [],
      })),
  });
}

/** Names, so a parent with more than one child can tell whose class is whose. */
export function saveOfflineChildren(owner: string | null, children: { id: string; firstName: string; lastName: string }[]): void {
  if (!Array.isArray(children)) return;
  update(owner, { children: Object.fromEntries(children.map((c) => [c.id, `${c.firstName} ${c.lastName}`.trim()])) });
}
