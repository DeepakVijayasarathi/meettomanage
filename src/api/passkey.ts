/** Fingerprint / face sign-in. The device keeps the key; we only remember which e-mail to sign in. */
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { apiEnabled, apiFetch, setAccessToken } from "@/lib/api";
import { setSessionTenant } from "@/lib/tenantPath";
import type { LoginResponse } from "@/api/types";

const EMAIL_KEY = "m2m.passkey.email";

export const passkeysSupported = () => apiEnabled() && browserSupportsWebAuthn();

export function passkeyEmail(): string | null {
  try {
    return localStorage.getItem(EMAIL_KEY);
  } catch {
    return null;
  }
}

export function forgetPasskey(): void {
  try {
    localStorage.removeItem(EMAIL_KEY);
  } catch {
    /* storage blocked */
  }
}

export async function enrolPasskey(pin: string): Promise<void> {
  const { challengeId, options } = await apiFetch<{ challengeId: string; options: Parameters<typeof startRegistration>[0]["optionsJSON"] }>(
    "/api/auth/passkey/register/options",
    { method: "POST", body: JSON.stringify({ pin }) },
  );
  const credential = await startRegistration({ optionsJSON: options });
  await apiFetch<void>("/api/auth/passkey/register", { method: "POST", body: JSON.stringify({ challengeId, credential }) });
  localStorage.setItem(EMAIL_KEY, options.user.name);
}

export async function loginWithPasskey(email: string): Promise<LoginResponse> {
  const { challengeId, options } = await apiFetch<{ challengeId: string; options: Parameters<typeof startAuthentication>[0]["optionsJSON"] }>(
    "/api/auth/passkey/options",
    { method: "POST", body: JSON.stringify({ email }) },
  );
  const credential = await startAuthentication({ optionsJSON: options });
  const response = await apiFetch<LoginResponse>("/api/auth/passkey/login", {
    method: "POST",
    body: JSON.stringify({ email, challengeId, credential }),
  });
  if (response.requiresTwoFactor) setSessionTenant(response.tenantCode ?? null);
  else setAccessToken(response.accessToken);
  return response;
}
