import { apiFetch } from "@/lib/api";
import { platformRequest } from "@/api/platform";

/** Logo upload/removal. Tenant calls use the client's own session; operator calls use the platform token. */

export const LOGO_MAX_BYTES = 1_000_000;
export const LOGO_ACCEPT = "image/png,image/jpeg,image/webp";

export function checkLogoFile(file: File): string | null {
  if (!/\.(png|jpe?g|webp)$/i.test(file.name)) return "Choose a PNG, JPG or WebP image.";
  if (file.size > LOGO_MAX_BYTES) return "The logo must be 1 MB or smaller.";
  return null;
}

export const tenantLogo = {
  upload: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return apiFetch<{ logoUrl: string }>("/api/settings/brand-logo", { method: "POST", body });
  },
  remove: () => apiFetch<void>("/api/settings/brand-logo", { method: "DELETE" }),
};

/** Same upload, on behalf of one explicitly selected client (platform console). */
export async function uploadTenantLogoAsOperator(token: string, tenantId: string, file: File): Promise<{ logoUrl: string }> {
  const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
  const body = new FormData();
  body.append("file", file);
  const response = await fetch(`${base}/api/platform/tenants/${tenantId}/branding/logo`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({})) as { detail?: string };
    throw new Error(problem.detail || "The logo could not be uploaded.");
  }
  return await response.json() as { logoUrl: string };
}

/** The two square PNGs of a client's installed-app icon. */
export const uploadAppIconAsOperator = (token: string, tenantId: string, icons: { icon: Blob; maskable: Blob }) => {
  const body = new FormData();
  body.append("icon", icons.icon, "icon.png");
  body.append("maskable", icons.maskable, "maskable.png");
  return platformRequest<{ iconUrl: string; maskableUrl: string }>(`/tenants/${tenantId}/branding/app-icon`, token, "POST", body);
};

export const removeAppIconAsOperator = (token: string, tenantId: string) =>
  platformRequest<void>(`/tenants/${tenantId}/branding/app-icon`, token, "DELETE");

export const removeTenantLogoAsOperator = (token: string, tenantId: string) =>
  platformRequest<void>(`/tenants/${tenantId}/branding/logo`, token, "DELETE");

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
export const marketingLogoUrl = (path = "/api/platform/public/marketing-logo") => apiBase + path;

export const marketingBranding = {
  get: (token: string, signal?: AbortSignal) =>
    platformRequest<{ logoPath: string | null }>("/marketing-branding", token, "GET", undefined, signal),
  upload: (token: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return platformRequest<{ logoPath: string }>("/marketing-branding/logo", token, "POST", body);
  },
  remove: (token: string) => platformRequest<void>("/marketing-branding/logo", token, "DELETE"),
};
