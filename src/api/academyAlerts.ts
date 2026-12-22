import { apiFetch } from "@/lib/api";

export interface AcademyAlertSettings {
  enabled: boolean;
  teacherNoShow: boolean;
  repeatedDrops: boolean;
  missingRecording: boolean;
  lateStarts: boolean;
  emailEnabled: boolean;
  quietHoursEnabled: boolean;
  /** HH:mm, India time. */
  quietStart: string;
  quietEnd: string;
}

export interface AcademySentAlert {
  rule: string;
  title: string;
  detail: string;
  sentAtUtc: string;
}

export interface AcademyAlerts {
  settings: AcademyAlertSettings;
  recent: AcademySentAlert[];
}

export const getAcademyAlerts = (): Promise<AcademyAlerts> => apiFetch<AcademyAlerts>("/api/academy-health/alerts");

export const saveAcademyAlerts = (settings: AcademyAlertSettings): Promise<AcademyAlerts> =>
  apiFetch<AcademyAlerts>("/api/academy-health/alerts", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
