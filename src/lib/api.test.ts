import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, GET_TIMEOUT_MS, apiFetch, apiFetchGlobal, getAccessToken, setAccessToken, tenantApiBaseUrl } from "./api";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("apiFetch", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn());
    // jsdom's window.location.assign isn't spy-able in place (non-configurable) —
    // replace the whole global binding instead of trying to redefine one method on it.
    vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives up on a read the server never answers, so the page can show an error", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(fetch).mockImplementation((_url, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      }));
      const pending = apiFetch("/api/sessions").catch((e) => e);
      await vi.advanceTimersByTimeAsync(GET_TIMEOUT_MS + 1);
      const err = await pending;
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).message).toMatch(/taking too long/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it("never puts a timeout on a write", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ ok: true }));
    await apiFetch("/api/sessions", { method: "POST", body: "{}" });
    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect(init?.signal).toBeUndefined();
  });

  it("attaches the stored bearer token to the request", async () => {
    setAccessToken("test-token-123");
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ ok: true }));

    await apiFetch("/api/sessions");

    const [, init] = vi.mocked(fetch).mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-token-123");
  });

  it("sends no Authorization header when signed out", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ ok: true }));

    await apiFetch("/api/sessions");

    const [, init] = vi.mocked(fetch).mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.has("Authorization")).toBe(false);
  });

  it("keeps platform-global requests outside the remembered tenant prefix", async () => {
    localStorage.setItem("trn.tenantCode", "academy-one");
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse([]));

    await apiFetchGlobal("/api/blog", undefined, false);

    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/api/blog");
  });

  it("keeps normal academy requests tenant-scoped", async () => {
    localStorage.setItem("trn.tenantCode", "academy-one");
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse([]));

    await apiFetch("/api/sessions");

    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/t/academy-one/api/sessions");
  });

  it("gives binary downloads the same tenant-aware base as JSON requests", () => {
    localStorage.setItem("trn.tenantCode", "academy-one");
    expect(tenantApiBaseUrl()).toBe("/t/academy-one");
  });

  it("returns parsed JSON on success", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ id: "abc" }));

    await expect(apiFetch("/api/sessions/abc")).resolves.toEqual({ id: "abc" });
  });

  it("returns undefined for a 204 No Content response", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(apiFetch("/api/sessions/abc")).resolves.toBeUndefined();
  });

  it("throws an ApiError carrying the RFC7807 'detail' message on failure", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse({ title: "Bad Request", detail: "Payment of 500 exceeds the outstanding balance of 200." }, 400)
    );

    await expect(apiFetch("/api/invoices/1/payments")).rejects.toMatchObject({
      status: 400,
      message: "Payment of 500 exceeds the outstanding balance of 200.",
    });
  });

  it("falls back to statusText when the error body isn't JSON", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("<html>502</html>", { status: 502, statusText: "Bad Gateway" }));

    await expect(apiFetch("/api/sessions")).rejects.toBeInstanceOf(ApiError);
  });

  it("on a 401 outside /api/auth/*, clears the session and redirects to /login", async () => {
    setAccessToken("stale-token");
    localStorage.setItem("trn.role", "admin");
    // A GET 401 is retried once before being trusted as a real expired session (see
    // apiFetch's own comment) — both the initial request and the retry need a mocked
    // response, or the second `fetch()` call resolves to undefined and blows up on
    // `response.status` before ever reaching the assertion below.
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ detail: "Unauthorized" }, 401));
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ detail: "Unauthorized" }, 401));

    await expect(apiFetch("/api/sessions")).rejects.toBeInstanceOf(ApiError);

    expect(getAccessToken()).toBeNull();
    expect(localStorage.getItem("trn.role")).toBeNull();
    expect(window.location.assign).toHaveBeenCalledWith("/login");
  });

  it("on a 401 from /api/auth/login, does NOT clear session or redirect (a wrong PIN is a normal 401 there)", async () => {
    // No token stored — this mirrors a login attempt, where the 401-implies-expired-session
    // logic must not fire (there's no session to expire, and login already shows its own error).
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ detail: "Invalid credentials." }, 401));

    await expect(apiFetch("/api/auth/login", { method: "POST" })).rejects.toBeInstanceOf(ApiError);

    expect(window.location.assign).not.toHaveBeenCalled();
  });
});
