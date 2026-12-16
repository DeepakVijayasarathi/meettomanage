/** Fingerprint / face sign-in. The device keeps the key; we only remember which e-mail to sign in. */
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { apiEnabled, apiFetch, setAccessToken } from "@/lib/api";
import { setSessionTenant } from "@/lib/tenantPath";
import type { LoginResponse } from "@/api/types";

const EMAIL_KEY = "m2m.passkey.email";
/** Which registered key is this device's, so removing it from the list also forgets it here. */
const CREDENTIAL_KEY = "m2m.passkey.credential";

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
    localStorage.removeItem(CREDENTIAL_KEY);
  } catch {
    /* storage blocked */
  }
}

function rememberCredential(id: string): void {
  try {
    localStorage.setItem(CREDENTIAL_KEY, id);
  } catch {
    /* storage blocked */
  }
}

export interface PasskeyDevice {
  id: string;
  credentialId: string;
  deviceName: string;
  addedAtUtc: string;
  lastUsedAtUtc: string | null;
  /** False once a PIN change has retired the key. */
  active: boolean;
}

export const listPasskeyDevices = () => apiFetch<PasskeyDevice[]>("/api/auth/passkey/devices");

export function isThisDevice(device: PasskeyDevice): boolean {
  try {
    return localStorage.getItem(CREDENTIAL_KEY) === device.credentialId;
  } catch {
    return false;
  }
}

/**
 * Removes a key from the account and, when it is this device's, the local sign-in hint. Keys enrolled before the
 * id was remembered can't be matched, so removing the account's last one also forgets a hint for that account.
 */
export async function removePasskeyDevice(device: PasskeyDevice, wasLast: boolean, accountEmail: () => Promise<string>): Promise<void> {
  await apiFetch<void>(`/api/auth/passkey/devices/${device.id}`, { method: "DELETE" });
  if (isThisDevice(device)) {
    forgetPasskey();
    return;
  }
  const hint = passkeyEmail();
  if (!wasLast || !hint) return;
  const email = await accountEmail().catch(() => null);
  if (email?.toLowerCase() === hint.toLowerCase()) forgetPasskey();
}

export async function enrolPasskey(pin: string): Promise<void> {
  const { challengeId, options } = await apiFetch<{ challengeId: string; options: Parameters<typeof startRegistration>[0]["optionsJSON"] }>(
    "/api/auth/passkey/register/options",
    { method: "POST", body: JSON.stringify({ pin }) },
  );
  const credential = await startRegistration({ optionsJSON: options });
  await apiFetch<void>("/api/auth/passkey/register", { method: "POST", body: JSON.stringify({ challengeId, credential }) });
  localStorage.setItem(EMAIL_KEY, options.user.name);
  rememberCredential(credential.id);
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
  rememberCredential(credential.id);
  if (response.requiresTwoFactor) setSessionTenant(response.tenantCode ?? null);
  else setAccessToken(response.accessToken);
  return response;
}
