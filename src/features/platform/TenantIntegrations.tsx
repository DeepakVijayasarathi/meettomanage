import { useMemo } from "react";
import { platformRequest } from "@/api/platform";
import type { ApiIntegration, IntegrationsApi, SaveIntegrationRequest } from "@/api/integrations";
import { EmailDeliveryCheck, IntegrationsManager, JitsiRecordingSettings } from "@/features/admin/Settings";

/**
 * The selected tenant's integrations (email, messaging, payment gateway, video, recording), managed by the platform
 * operator. Same editors the academy admin used to have, now pointed at /api/platform/tenants/{id}/integrations and
 * saved to that tenant's own database.
 */
export default function TenantIntegrations({ tenantId, token }: { tenantId: string; token: string }) {
  const api = useMemo<IntegrationsApi>(() => {
    const base = `/tenants/${tenantId}/integrations`;
    return {
      list: () => platformRequest<ApiIntegration[]>(base, token),
      create: (request: SaveIntegrationRequest) => platformRequest<ApiIntegration>(base, token, "POST", request),
      update: (id: string, request: SaveIntegrationRequest) => platformRequest<ApiIntegration>(`${base}/${id}`, token, "PUT", request),
      remove: async (id: string) => { await platformRequest<void>(`${base}/${id}`, token, "DELETE"); },
      testEmail: (to: string) => platformRequest<{ ok: boolean; message: string }>(`${base}/email/test`, token, "POST", { to }),
    };
  }, [tenantId, token]);

  return (
    <div className="flex flex-col gap-6">
      <JitsiRecordingSettings api={api} />
      <EmailDeliveryCheck api={api} canEdit />
      <IntegrationsManager api={api} canEdit />
    </div>
  );
}
