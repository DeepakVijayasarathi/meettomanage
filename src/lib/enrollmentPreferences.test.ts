import { describe, expect, it } from "vitest";
import { formForStudent, preferenceFields, withSavedPreferences } from "./enrollmentPreferences";

const pref = (over: Record<string, unknown> = {}) =>
  ({ hasSubmitted: true, daysPerWeek: 2, preferredDays: ["Mon", "Wed"], dayTimes: { Mon: "17:00" }, submittedAtUtc: "2026-12-01T00:00:00Z", ...over }) as never;
const student = (id: string, over: Record<string, unknown> = {}) =>
  ({ id, name: `Child ${id}`, parentId: "p1", parentName: "Parent", schedulePreference: pref(), ...over }) as never;
const toRow = (f: { id: string; childId?: string | null }) => ({ id: f.id, childId: f.childId ?? null }) as never;

describe("preferenceFields", () => {
  it("copies only the answers the parent gave", () => {
    const f = preferenceFields(pref({ schoolName: "DPS", grade: "", notes: "Peanut allergy" }));
    expect(f).toMatchObject({ daysPerWeek: 2, preferredDays: ["Mon", "Wed"], schoolName: "DPS", notes: "Peanut allergy" });
    expect("grade" in f).toBe(false);
    expect("timeZoneId" in f).toBe(false);
  });
  it("renames the date fields", () => {
    const f = preferenceFields(pref({ preferredStartDate: "2026-12-20", dateOfBirth: "2018-03-04", timeZoneId: "Australia/Melbourne" }));
    expect(f).toMatchObject({ startDate: "2026-12-20", dob: "2018-03-04", timeZoneId: "Australia/Melbourne" });
  });
});

describe("formForStudent", () => {
  it("builds an approved stand-in form carrying the child's name", () => {
    const f = formForStudent(student("c1"));
    expect(f).toMatchObject({ id: "child-c1", childId: "c1", status: "Approved", parentProfileId: "p1" });
    expect(JSON.parse(f.formDataJson)).toEqual({ childName: "Child c1" });
  });
});

describe("withSavedPreferences", () => {
  it("returns the rows untouched when nobody has saved details", () => {
    const rows = [{ id: "f1", childId: "c1" }] as never[];
    expect(withSavedPreferences(rows, [student("c1", { schedulePreference: pref({ hasSubmitted: false }) })], toRow)).toBe(rows);
  });
  it("overlays saved details onto the child's existing form row", () => {
    const out = withSavedPreferences([{ id: "f1", childId: "c1", daysPerWeek: 1 }] as never[], [student("c1")], toRow) as never as { daysPerWeek: number }[];
    expect(out).toHaveLength(1);
    expect(out[0].daysPerWeek).toBe(2);
  });
  it("adds a row for a child with saved details and no form, newest first", () => {
    const students = [
      student("c1", { schedulePreference: pref({ submittedAtUtc: "2026-12-01T00:00:00Z" }) }),
      student("c2", { schedulePreference: pref({ submittedAtUtc: "2026-12-05T00:00:00Z" }) }),
      student("c3", { schedulePreference: pref({ submittedAtUtc: "2026-12-03T00:00:00Z" }) }),
    ];
    const out = withSavedPreferences([{ id: "f9", childId: "c3" }] as never[], students, toRow) as never as { id: string }[];
    expect(out.map((r) => r.id)).toEqual(["child-c2", "child-c1", "f9"]);
  });
  it("leaves rows for children without saved details alone", () => {
    const out = withSavedPreferences([{ id: "f1", childId: "c9", daysPerWeek: 1 }, { id: "f2", childId: "c1" }] as never[], [student("c1")], toRow) as never as { id: string; daysPerWeek?: number }[];
    expect(out.find((r) => r.id === "f1")?.daysPerWeek).toBe(1);
  });
});
