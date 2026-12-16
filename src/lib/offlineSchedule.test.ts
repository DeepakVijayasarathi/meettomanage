// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { ApiClassSession } from "@/api/sessions";
import { clearAuthStorage } from "@/lib/authStorage";
import { OFFLINE_SCHEDULE_KEY, offlineScheduleOwner, saveOfflineChildren, saveOfflineSchedule } from "@/lib/offlineSchedule";

const token = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`;

function signIn(sub: string, role = "parent") {
  localStorage.setItem("trn.accessToken", token(sub));
  localStorage.setItem("trn.role", role);
}

function session(title: string, offsetHours: number, extra: Partial<ApiClassSession> = {}): ApiClassSession {
  const start = Date.now() + offsetHours * 3_600_000;
  return {
    batchName: title,
    teacherName: "Asha",
    type: "Regular",
    status: "Scheduled",
    scheduledStartAtUtc: new Date(start).toISOString(),
    scheduledEndAtUtc: new Date(start + 3_600_000).toISOString(),
    meetingRoomId: "secret-room",
    childIds: ["c1"],
    ...extra,
  } as ApiClassSession;
}

/** Runs the script of the real offline page against the current storage. */
function renderOfflinePage(): string {
  const html = readFileSync(resolve(process.cwd(), "public/offline.html"), "utf8");
  const page = new DOMParser().parseFromString(html, "text/html");
  document.body.innerHTML = page.body.innerHTML;
  new Function(page.querySelector("script")!.textContent!)();
  return document.getElementById("schedule")!.textContent!;
}

const save = (sessions: ApiClassSession[]) => saveOfflineSchedule(offlineScheduleOwner(), sessions);

describe("offline schedule", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("saves the timetable without join details and the offline page shows it", () => {
    signIn("u1");
    saveOfflineChildren(offlineScheduleOwner(), [
      { id: "c1", firstName: "Mira", lastName: "K" },
      { id: "c2", firstName: "Dev", lastName: "K" },
    ]);
    save([session("Maths", 24), session("Old class", -72), session("Moved", 24, { status: "Rescheduled" })]);

    expect(localStorage.getItem(OFFLINE_SCHEDULE_KEY)).not.toMatch(/secret-room|meetingRoomId|h\./);
    const text = renderOfflinePage();
    expect(text).toContain("Saved data from");
    expect(text).toContain("Maths");
    expect(text).toContain("Mira K · Asha");
    expect(text).not.toMatch(/Old class|Moved/);
  });

  it("is wiped on logout", () => {
    signIn("u1");
    save([session("Maths", 24)]);
    clearAuthStorage();
    expect(localStorage.getItem(OFFLINE_SCHEDULE_KEY)).toBeNull();
    expect(renderOfflinePage()).toBe("");
  });

  it("is never shown to, or written for, another user", () => {
    signIn("u1");
    const firstUser = offlineScheduleOwner();
    save([session("Maths", 24)]);
    signIn("u2");
    expect(renderOfflinePage()).toBe("");
    saveOfflineSchedule(firstUser, [session("Late reply", 24)]); // arrives after the switch
    expect(localStorage.getItem(OFFLINE_SCHEDULE_KEY)).not.toContain("Late reply");
  });

  it("saves nothing for other roles or a view-as tab", () => {
    signIn("u1", "student");
    save([session("Maths", 24)]);
    expect(localStorage.getItem(OFFLINE_SCHEDULE_KEY)).toBeNull();

    sessionStorage.setItem("trn.viewAs", JSON.stringify({ parentName: "P", expiresAtUtc: "" }));
    sessionStorage.setItem("trn.accessToken", token("u3"));
    sessionStorage.setItem("trn.role", "parent");
    save([session("Maths", 24)]);
    expect(sessionStorage.getItem(OFFLINE_SCHEDULE_KEY)).toBeNull();
  });
});
