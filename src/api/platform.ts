export const PLATFORM_TOKEN_KEY = "mtm.platformToken";
export const PLATFORM_EMAIL_KEY = "mtm.platformEmail";
export const PLATFORM_SESSION_EVENT = "mtm-platform-session";
const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export type PlatformTenant = { id: string; code: string; name: string; customDomain?: string | null; customDomainVerifiedAtUtc?: string | null; status: "Provisioning" | "Active" | "Suspended" | "Failed"; aiEnabled?: boolean; giveTurnEnabled?: boolean; createdAtUtc?: string | null };

export function clearPlatformSession() {
  sessionStorage.removeItem(PLATFORM_TOKEN_KEY);
  sessionStorage.removeItem(PLATFORM_EMAIL_KEY);
  window.dispatchEvent(new Event(PLATFORM_SESSION_EVENT));
}

/** A file behind the operator sign-in (platformRequest only reads JSON). */
export async function platformFile(path: string, token: string): Promise<Blob> {
  const response = await fetch(`${base}/api/platform${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error("The file could not be loaded.");
  return response.blob();
}

/** Separate operator credentials; never reads or overwrites a client's access token. */
export async function platformRequest<T>(path: string, token: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const multipart = body instanceof FormData;
  const response = await fetch(`${base}/api/platform${path}`, {
    method, signal, headers: { ...(!multipart ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: multipart ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401 && token && sessionStorage.getItem(PLATFORM_TOKEN_KEY) === token) clearPlatformSession();
    const problem = await response.json().catch(() => ({})) as { detail?: string; errors?: Record<string, string[]> };
    // ASP.NET model-validation failures carry per-field `errors` and no `detail`.
    const fieldErrors = problem.errors ? Object.entries(problem.errors).map(([field, msgs]) => `${field}: ${msgs.join(" ")}`).join(" · ") : "";
    throw new Error(problem.detail || fieldErrors || (response.status === 404 ? "This tenant or administration page is unavailable." : response.status === 429 ? "Too many attempts. Wait a minute and try again." : "The request could not be completed."));
  }
  return response.status === 204 ? undefined as T : await response.json() as T;
}

export interface PlatformMonitoringServer {
  name: string; hostname: string; reachable: boolean; error: string | null; isOnDemand: boolean;
  uptimeSeconds: number; loadAverage1m: number; cpuCores: number; cpuUsagePercent: number;
  memoryUsedPercent: number; memoryTotalMb: number; swapUsedPercent: number; swapTotalMb: number;
  diskUsedPercent: number; diskTotalGb: number; networkRxMbps: number; networkTxMbps: number;
  diskReadMbps: number; diskWriteMbps: number; agentDataAgeSeconds: number;
  configuredServices: string[];
  services: { name: string; active: boolean }[];
  containerMetrics: { name: string; cpuPercent: number; memoryMb: number }[];
  liveCalls?: { activeConferences: number; totalParticipants: number } | null;
  callQuality?: { averageRttMs: number; incomingLossPercent: number; outgoingLossPercent: number; incomingBitrateKbps: number; outgoingBitrateKbps: number; endpointsSendingAudio: number; endpointsSendingVideo: number; jvbStressPercent: number; jvbHealthy: boolean } | null;
}
export interface PlatformMonitoringSummary {
  infrastructure: { servers: PlatformMonitoringServer[]; activeAlerts: { name: string; severity: string; summary: string; description: string; activeSince: string; instance: string | null }[]; generatedAtUtc: string };
  monitoringPolicy: { refreshSeconds: number; servers: { name: string; maintenanceMode: boolean; cpuWarningPercent: number; memoryWarningPercent: number; diskWarningPercent: number }[] };
  saas: { totalTenants: number; activeTenants: number; provisioningTenants: number; suspendedTenants: number; failedTenants: number; subscriptionStatuses: Record<string, number>; usageDate: string | null; usage: null | { tenantSnapshots: number; activeStudents: number; staff: number; storageBytes: number; sessionMinutesMonth: number; sessionsMonth: number; recordingsMonth: number } };
  masterDatabase: { healthy: boolean; latencyMs: number };
  runtime: { framework: string; os: string; processorCount: number; processUptimeSeconds: number; workingSetMb: number; managedHeapMb: number; threadCount: number; gcGen0: number; gcGen1: number; gcGen2: number };
  generatedAtUtc: string;
}
export const getPlatformMonitoring = (token: string, signal?: AbortSignal) => platformRequest<PlatformMonitoringSummary>("/monitoring", token, "GET", undefined, signal);
export interface PlatformMonitoredServerSetting { id: string; name: string; hostname: string; instance: string; services: string[]; tracksLiveCalls: boolean; isOnDemand: boolean; maintenanceMode: boolean; sshHost: string; sshPort: number; sshUsername: string; hasSshPassword: boolean; sshPassword?: string | null; cpuWarningPercent: number; memoryWarningPercent: number; diskWarningPercent: number }
export interface PlatformMonitoringSettings { prometheusBaseUrl: string; refreshSeconds: number; servers: PlatformMonitoredServerSetting[] }
export const getPlatformMonitoringSettings = (token: string) => platformRequest<PlatformMonitoringSettings>("/monitoring/settings", token);
export const savePlatformMonitoringSettings = (token: string, value: PlatformMonitoringSettings) => platformRequest<PlatformMonitoringSettings>("/monitoring/settings", token, "PUT", value);
export const testPlatformMonitoringSsh = (token: string, id: string) => platformRequest<{ ok: boolean; message: string; latencyMs: number }>(`/monitoring/servers/${id}/test-ssh`, token, "POST");

export type ServiceStatus = "Operational" | "Degraded" | "Maintenance" | "MajorOutage";
export interface StatusPageComponentSetting { key: string; name: string; type: "Api" | "Database" | "Server" | "Service"; server?: string | null; service?: string | null; description?: string | null; manualStatus?: ServiceStatus | null }
export interface StatusPageSetting { enabled: boolean; title: string; description: string; supportUrl?: string | null; refreshSeconds: number; manualStatus?: ServiceStatus | null; incidentTitle?: string | null; incidentMessage?: string | null; incidentStartedAtUtc?: string | null; components: StatusPageComponentSetting[] }
export const getStatusPageSettings = (token: string) => platformRequest<StatusPageSetting>("/status-page-settings", token);
export const saveStatusPageSettings = (token: string, value: StatusPageSetting) => platformRequest<StatusPageSetting>("/status-page-settings", token, "PUT", value);

export interface BackupItem { code: string; name: string; db: string; status: "pending" | "dumping" | "uploading" | "success" | "failed"; size?: number; error?: string; durationMs?: number }
export interface BackupRun { id: string; trigger: "manual" | "scheduled"; status: "running" | "success" | "partial" | "failed"; startedAt: string; finishedAt: string | null; total: number; done: number; ok: number; failed: number; items: BackupItem[]; error?: string | null }
export interface BackupStatus { running: boolean; current: BackupRun | null; runs: BackupRun[] }
export interface BackupLogLine { t: string; level: "info" | "error"; msg: string }
export interface BackupFile { id: string; name: string; size: number; createdTime: string | null; db: string | null }
/** Secrets are write-only: the server returns only whether they are set, never their value. */
export type BackupMode = "time" | "interval";
export interface BackupConfig { mode: BackupMode; intervalMinutes: number; cron: string; enabled: boolean; timeZone: string; keep: number; pgDumpPath: string; driveFolderId: string; driveClientId: string; hasDriveClientSecret: boolean; hasDriveRefreshToken: boolean; driveConfigured: boolean; nextRunUtc: string | null }
export interface BackupConfigInput { mode: BackupMode; intervalMinutes: number; cron: string; enabled: boolean; timeZone: string; keep: number; pgDumpPath: string; driveFolderId: string; driveClientId: string; driveClientSecret?: string; driveRefreshToken?: string }
export const getBackupConfig = (token: string) => platformRequest<BackupConfig>("/backups/config", token);
export const saveBackupConfig = (token: string, value: BackupConfigInput) => platformRequest<BackupConfig>("/backups/config", token, "PUT", value);
export const testBackupDrive = (token: string) => platformRequest<{ ok: boolean; folder: string }>("/backups/test-drive", token, "POST");
export const getBackupStatus = (token: string, signal?: AbortSignal) => platformRequest<BackupStatus>("/backups/status", token, "GET", undefined, signal);
export const getBackupFiles = (token: string) => platformRequest<BackupFile[]>("/backups/files", token);
export const getBackupRunLog = (token: string, id: string) => platformRequest<BackupLogLine[]>(`/backups/runs/${id}/log`, token);
export const startBackupRun = (token: string) => platformRequest<{ started: boolean }>("/backups/run", token, "POST");
