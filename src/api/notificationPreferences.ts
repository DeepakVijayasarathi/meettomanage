import { apiFetch } from "@/lib/api";

/** Push only: the in-app bell and emails are not affected. */
export interface NotificationPreferences {
  classes: boolean;
  fees: boolean;
  learning: boolean;
  announcements: boolean;
  /** "HH:mm" in the account's time zone; both null means no quiet hours. */
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  classStartingDuringQuietHours: boolean;
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>("/api/notifications/preferences");
}

export async function updateNotificationPreferences(input: NotificationPreferences): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>("/api/notifications/preferences", { method: "PUT", body: JSON.stringify(input) });
}
