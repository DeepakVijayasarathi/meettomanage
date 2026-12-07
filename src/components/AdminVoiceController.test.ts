import { describe, expect, it } from "vitest";
import { resolveAdminVoiceCommand } from "./adminVoiceCommands";

describe("resolveAdminVoiceCommand", () => {
  it("navigates to known admin pages", () => {
    expect(resolveAdminVoiceCommand("open billing")).toMatchObject({ kind: "navigate", path: "/admin/billing" });
    expect(resolveAdminVoiceCommand("open payments")).toMatchObject({ kind: "navigate", path: "/admin/billing" });
    expect(resolveAdminVoiceCommand("go to AI insights")).toMatchObject({ kind: "navigate", path: "/admin/ai-insights" });
  });

  it("routes operational questions to grounded business analysis", () => {
    expect(resolveAdminVoiceCommand("What needs my attention today?")).toMatchObject({ kind: "query", prompt: "What needs my attention today?" });
  });

  it("opens a requested dynamic report", () => {
    expect(resolveAdminVoiceCommand("build attendance report")).toMatchObject({ kind: "navigate", path: "/admin/reports?type=attendance&generate=1" });
    expect(resolveAdminVoiceCommand("generate teacher performance report")).toMatchObject({ kind: "navigate", path: "/admin/reports?type=performance&generate=1" });
  });

  it("blocks high-impact voice actions", () => {
    expect(resolveAdminVoiceCommand("send this reminder to every parent").kind).toBe("blocked");
    expect(resolveAdminVoiceCommand("refund the last payment").kind).toBe("blocked");
    expect(resolveAdminVoiceCommand("delete this user").kind).toBe("blocked");
  });
});
