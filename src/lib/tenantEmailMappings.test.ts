import { beforeEach, describe, expect, it } from "vitest";
import { readTenantEmailMappings, saveTenantEmailMappings, tenantEmailMappingRecord } from "./tenantEmailMappings";

beforeEach(() => localStorage.clear());

describe("tenant email mappings", () => {
  it("is empty by default", () => {
    expect(readTenantEmailMappings()).toEqual([]);
    expect(tenantEmailMappingRecord()).toEqual({});
  });
  it("round-trips and lower-cases keys in the record", () => {
    saveTenantEmailMappings([{ key: "Asha@Example.com", tenantCode: "readernest" }]);
    expect(readTenantEmailMappings()).toEqual([{ key: "Asha@Example.com", tenantCode: "readernest" }]);
    expect(tenantEmailMappingRecord()).toEqual({ "asha@example.com": "readernest" });
  });
  it("drops malformed entries instead of throwing", () => {
    localStorage.setItem("mtm.tenantEmailMappings", JSON.stringify([{ key: "a", tenantCode: "b" }, { key: 1 }, null, "x"]));
    expect(readTenantEmailMappings()).toEqual([{ key: "a", tenantCode: "b" }]);
  });
  it("survives corrupt JSON and a non-array value", () => {
    localStorage.setItem("mtm.tenantEmailMappings", "{not json");
    expect(readTenantEmailMappings()).toEqual([]);
    localStorage.setItem("mtm.tenantEmailMappings", JSON.stringify({ a: 1 }));
    expect(readTenantEmailMappings()).toEqual([]);
  });
});
