import { addDays, differenceInCalendarDays, differenceInMinutes, format, subDays } from "date-fns";
import type { ClassSession, Resource } from "@/types";
import { SESSIONS } from "@/data/sessions";
import { apiEnabled } from "@/lib/api";
import { localToUtcIso } from "@/lib/datetime";

/**
 * Fixed "now" for this mock universe (today is 2026-07-09 per the product brief).
 * Keeping it as a constant — rather than `new Date()` — makes the join-window,
 * "upcoming vs past" splits and recording-expiry countdowns deterministic for the demo.
 */
export const MOCK_NOW = new Date("2026-07-09T16:25:00");

/**
 * Value -> friendly label for the enrollment form's "Preferred time slot" select
 * (see Enrollment.tsx). Shared here so any other screen rendering a submitted
 * enrollment's raw preferredTime value (e.g. Dashboard's PendingEnrollments) shows
 * the same human-readable label instead of the raw stored key ("morning").
 */
export const PREFERRED_TIME_LABELS: Record<string, string> = {
  morning: "Morning (8am–12pm)",
  afternoon: "Afternoon (12pm–4pm)",
  evening: "Evening (4pm–8pm)",
};

export const TODAY_ISO = format(MOCK_NOW, "yyyy-MM-dd");
export const YESTERDAY_ISO = format(subDays(MOCK_NOW, 1), "yyyy-MM-dd");

/** Real clock against real API sessions; the fixed demo clock against mock data. */
function now(): Date {
  return apiEnabled() ? new Date() : MOCK_NOW;
}

// session.date/startTime are the signed-in user's own timezone's wall-clock values (see
// toFrontendSession) — parse them the same way rather than the browser's own timezone, so
// join-window checks (isJoinable, minutesUntilStart) are correct no matter what
// machine/clock this runs on. Demo mode's mock SESSIONS data uses the same date/time
// shape, so this applies uniformly either way.
export function sessionStart(session: ClassSession): Date {
  return new Date(localToUtcIso(session.date, session.startTime));
}

export function minutesUntilStart(session: ClassSession): number {
  return differenceInMinutes(sessionStart(session), now());
}

// "rescheduled" marks the *old* session record a reschedule moved off of — the backend
// leaves it in place (status Rescheduled) as a historical pointer and creates a brand new
// Scheduled session for the new time. Treating "rescheduled" as joinable made that dead
// record show up as a second "Join" button alongside the real, new session.
const JOINABLE_STATUSES: ClassSession["status"][] = ["scheduled", "demo"];

// This deployment's Jitsi has no duration cap and classes legitimately run past their
// scheduled slot (JitsiLive.tsx's own "Continue Class" flow exists for exactly that) — so
// this button can't cut off the instant `duration` elapses, or a teacher/parent who gets
// disconnected from a class still genuinely running can never rejoin. The backend
// (SessionService.GetJitsiJoinAsync) is the real, authoritative gate: it allows a rejoin at
// any time once the session is actually InProgress, and only enforces this window for a
// session that was never started at all. This button's cutoff just needs to not be *more*
// restrictive than that — a generous multi-hour grace period, not the exact scheduled length.
const JOIN_WINDOW_GRACE_HOURS = 3;

/** Still within the few hours after the scheduled end during which the server lets people back in. */
function withinJoinWindow(session: ClassSession): boolean {
  return minutesUntilStart(session) > -(session.duration + JOIN_WINDOW_GRACE_HOURS * 60);
}

/** The midnight (academy time, India: UTC+5:30, no daylight saving) that ends the day `at` falls on.
 *  A class nobody has started stays open until then (backend: ClassDay.EndOfDayUtc). */
export function endOfClassDay(at: Date): number {
  const offset = 330 * 60_000;
  const day = 24 * 60 * 60_000;
  return (Math.floor((at.getTime() + offset) / day) + 1) * day - offset;
}

/** Not started yet, but its day isn't over, so it can still be taken. */
function openForItsDay(session: ClassSession): boolean {
  return now().getTime() < endOfClassDay(sessionStart(session));
}

/** The class has already started or been ended, so entering it again is a "Rejoin". */
export function isRejoin(session: ClassSession): boolean {
  return session.status === "completed" || !!session.inProgress;
}

export function joinLabel(session: ClassSession): string {
  return isRejoin(session) ? "Rejoin" : "Join";
}

/** A class is joinable from any time before it until a generous grace period past it -- also after
 *  it was ended (client: it must then show "Rejoin"). The backend is the real gatekeeper. */
export function isJoinable(session: ClassSession): boolean {
  // Client: Join is open at all times -- no "opens 10 minutes before" wait any more.
  if (session.status === "completed") return withinJoinWindow(session);
  if (!JOINABLE_STATUSES.includes(session.status)) return false;
  if (session.inProgress) return withinJoinWindow(session);
  return minutesUntilStart(session) > -(JOIN_WINDOW_GRACE_HOURS * 60) || openForItsDay(session);
}

/** Belongs in an "Upcoming" list: not over yet, or ended or running and still open to rejoin. */
export function isCurrent(session: ClassSession): boolean {
  if (isRejoin(session)) return isJoinable(session);
  return JOINABLE_STATUSES.includes(session.status) && (minutesUntilStart(session) > -session.duration || openForItsDay(session));
}

/**
 * The teacher's own "Start Class" / "Rejoin" -- open any time before the class. A class not yet
 * started stays open until midnight of its day (or 3 hours after its end, if later), then a teacher
 * no-show closes it. An ended class can be rejoined until 3 hours after its end.
 * Mirrors SessionService.GetJitsiJoinAsync's teacher rule.
 */
export function isTeacherJoinable(session: ClassSession): boolean {
  if (session.status === "noshow" && session.noShowParty === "teacher") return openForItsDay(session);
  if (session.status === "noshow" || session.status === "completed") return withinJoinWindow(session);
  if (!JOINABLE_STATUSES.includes(session.status)) return false;
  return withinJoinWindow(session) || (!session.inProgress && openForItsDay(session));
}

export function teacherJoinLabel(session: ClassSession): string {
  if (isRejoin(session)) return "Rejoin";
  return session.status === "demo" ? "Start Demo" : "Start Class";
}

export function joinHint(session: ClassSession): string {
  if (minutesUntilStart(session) <= -(JOIN_WINDOW_GRACE_HOURS * 60) && !openForItsDay(session)) return "This class has ended";
  return "Ready to join";
}

export function compareSessionAsc(a: ClassSession, b: ClassSession): number {
  return sessionStart(a).getTime() - sessionStart(b).getTime();
}

export function compareSessionDesc(a: ClassSession, b: ClassSession): number {
  return sessionStart(b).getTime() - sessionStart(a).getTime();
}

export function daysUntil(dateStr: string): number {
  return differenceInCalendarDays(new Date(dateStr), now());
}

/**
 * Recordings live on the ClassSession (recordingAvailable / recordingExpiresOn), not on the
 * Resource entry itself — find the session a "recording" type Resource corresponds to so we
 * can read its 15-day expiry window.
 */
export function findRecordingSession(resource: Resource): ClassSession | undefined {
  // The mock session lookup is demo-only — a real API resource must never pick up a
  // fabricated expiry from the demo SESSIONS table.
  if (apiEnabled()) return undefined;
  return SESSIONS.find(
    (s) => s.batchId === resource.batchId && s.date === resource.uploadedOn && s.recordingAvailable
  );
}

/** Shared by recordingExpiryLabel (mock ClassSession) and the real Recordings page (real SessionRecording.expiresAtUtc). */
export function expiryLabelFor(expiresOn: string | undefined): { label: string; expired: boolean } {
  if (!expiresOn) return { label: "Expiry unknown", expired: false };
  const days = daysUntil(expiresOn);
  if (days < 0) return { label: "Expired", expired: true };
  if (days === 0) return { label: "Expires today", expired: false };
  return { label: `Expires in ${days} day${days === 1 ? "" : "s"}`, expired: false };
}

export function recordingExpiryLabel(session: ClassSession | undefined): { label: string; expired: boolean } {
  return expiryLabelFor(session?.recordingExpiresOn);
}

/**
 * API mode: recording-type Resources have no dedicated expiry field, but they do
 * carry a real upload date (uploadedOn, from the API's createdAtUtc) — enforce the
 * same "15 days after class" policy the Recordings tab already advertises, rather
 * than showing "Expiry unknown" and letting every recording stay watchable forever.
 */
export function recordingExpiryFromUpload(resource: Resource): { label: string; expired: boolean } {
  if (!resource.uploadedOn) return { label: "Expiry unknown", expired: false };
  const expiresOn = format(addDays(new Date(`${resource.uploadedOn}T00:00:00`), 15), "yyyy-MM-dd");
  return expiryLabelFor(expiresOn);
}
