import { useMemo } from "react";
import { platformRequest } from "@/api/platform";
import type { ApiStorageStatus, ApiStorageSync } from "@/api/storage";
import { FileStorageCard, type FileStorageApi } from "@/components/FileStorageCard";

/** Where the selected tenant's uploaded files live. Operated by the platform admin, not by the academy itself. */
export default function TenantStorage({ tenantId, token }: { tenantId: string; token: string }) {
  const api = useMemo<FileStorageApi>(() => ({
    status: () => platformRequest<ApiStorageStatus>(`/tenants/${tenantId}/storage`, token),
    sync: to => platformRequest<ApiStorageSync>(`/tenants/${tenantId}/storage/sync`, token, "POST", { to }),
    setProvider: provider => platformRequest<ApiStorageStatus>(`/tenants/${tenantId}/storage/provider`, token, "PUT", { provider }),
  }), [tenantId, token]);
  return <FileStorageCard api={api} canEdit />;
}
