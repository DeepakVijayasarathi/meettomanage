import { apiFetch } from "@/lib/api";
import { platformRequest } from "@/api/platform";

export interface AppAdoptionChannel {
  installs: number;
  activeInstalls30d: number;
  notificationOptIns30d: number;
  activeUsers24h: number;
  activeUsers7d: number;
  activeUsers30d: number;
}

export interface AppAdoption {
  web: AppAdoptionChannel;
  native: AppAdoptionChannel;
  activeUsers30d: number;
  webPushUsers: number;
  eligibleUsers: number;
}

export interface AcademyAppAdoption {
  tenantId: string;
  code: string;
  name: string;
  adoption: AppAdoption | null;
}

export const getAppAdoption = () => apiFetch<AppAdoption>("/api/app/adoption");

export const getPlatformAppAdoption = (token: string) => platformRequest<AcademyAppAdoption[]>("/app-adoption", token);

/** Share of the app installations seen in the last 30 days that have notifications on. */
export function optInPercent(channel: AppAdoptionChannel): string {
  return channel.activeInstalls30d ? `${Math.round((channel.notificationOptIns30d * 100) / channel.activeInstalls30d)}%` : "-";
}
