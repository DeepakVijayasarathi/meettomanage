import { describe, expect, it } from "vitest";
import { parseAdminActions } from "./adminActionParser";

describe("parseAdminActions", () => {
  it("parses structured priority actions", () => {
    const actions = parseAdminActions("ACTION|High|Recover overdue fees|Five overdue invoices are present.\nACTION|Low|Review data coverage|Some cost data is missing.");
    expect(actions).toHaveLength(2);
    expect(actions[0]).toMatchObject({ priority: "High", title: "Recover overdue fees", done: false });
  });
  it("keeps an unstructured answer as a review item", () => {
    expect(parseAdminActions("Review current class notes before acting.")[0].reason).toContain("class notes");
  });
});
