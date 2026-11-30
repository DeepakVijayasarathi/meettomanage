import { apiFetchGlobal, downloadGlobalFile } from "@/lib/api";
import type { ApiPaged, ApiPlatformDemoRequest } from "@/api/marketing";

const root = "/api/marketing/webinars";

export interface WebinarDetails {
  description: string;
  benefits: string;
  offers: string;
  start: string;
  end: string;
  bannerImage?: string | null;
  hostName?: string | null;
  hostRole?: string | null;
  hostPhoto?: string | null;
  teamName?: string | null;
  recordingUrl?: string | null;
  replayPublished?: boolean;
  confirmationEmailEnabled?: boolean;
  dayReminderEnabled?: boolean;
  hourReminderEnabled?: boolean;
  followUpEmailEnabled?: boolean;
  dayReminderHours?: number;
  finalReminderMinutes?: number;
  followUpDelayHours?: number;
  confirmationSubject?: string | null;
  confirmationBody?: string | null;
  advanceReminderSubject?: string | null;
  advanceReminderBody?: string | null;
  finalReminderSubject?: string | null;
  finalReminderBody?: string | null;
  followUpSubject?: string | null;
  followUpBody?: string | null;
}

export interface Webinar {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  isPublished: boolean;
  details: WebinarDetails;
}

export type WebinarSummary = Pick<Webinar, "id" | "slug" | "title" | "excerpt"> & Pick<WebinarDetails, "start" | "end">;
type WebinarInput = Pick<Webinar, "title" | "excerpt" | "isPublished"> & WebinarDetails;

export const listWebinars = () => apiFetchGlobal<WebinarSummary[]>(root, undefined, false);
export const getWebinar = (slug: string) => apiFetchGlobal<Webinar>(`${root}/${encodeURIComponent(slug)}`, undefined, false);
export const askWebinarQuestion = (slug: string, question: string) =>
  apiFetchGlobal<{ reply: string }>(`${root}/${encodeURIComponent(slug)}/questions`, { method: "POST", body: JSON.stringify({ question }) }, false);
export const registerForWebinar = (slug: string, input: { fullName: string; workEmail: string; phone: string; academyName: string; visitorId?: string; source?: string; medium?: string }) =>
  apiFetchGlobal<{ joinUrl?: string } | undefined>(`${root}/${encodeURIComponent(slug)}/register`, { method: "POST", body: JSON.stringify(input) }, false);
export const listManagedWebinars = () => apiFetchGlobal<Webinar[]>(`${root}/manage`);
export type WebinarRegistration = Pick<ApiPlatformDemoRequest, "id" | "fullName" | "workEmail" | "phone" | "academyName" | "createdAtUtc">;
export const listWebinarRegistrations = (id: string, page: number) =>
  apiFetchGlobal<ApiPaged<WebinarRegistration>>(`${root}/manage/${id}/registrations?page=${page}`);
export interface WebinarAnalytics {
  pageViews: number;
  visitors: number;
  formViews: number;
  formStarts: number;
  submitAttempts: number;
  trackedSubmissions: number;
  registrations: number;
  joinClicks: number;
  demoClicks: number;
  converted: number;
  sources: { name: string; count: number }[];
  dailyRegistrations: { date: string; count: number }[];
}
export const getWebinarAnalytics = (id: string) =>
  apiFetchGlobal<WebinarAnalytics>(`${root}/manage/${id}/analytics`);
export const exportWebinarRegistrations = (id: string, slug: string) =>
  downloadGlobalFile(`${root}/manage/${id}/registrations.csv`, `${slug}-registrations.csv`);
export const saveWebinar = (input: WebinarInput, id?: string) => apiFetchGlobal<void>(
  id ? `${root}/manage/${id}` : `${root}/manage`,
  { method: id ? "PUT" : "POST", body: JSON.stringify(input) },
);
export const startWebinar = (id: string) => apiFetchGlobal<{ url: string }>(`${root}/manage/${id}/host`, { method: "POST" });
export const createWebinarAttendeeLink = (id: string) =>
  apiFetchGlobal<{ url: string; expiresAtUtc: string }>(`${root}/manage/${id}/attendee-link`, { method: "POST" });
export interface WebinarSmtpSettings { isEnabled: boolean; host: string; port: number; username: string; fromAddress: string; useTls: boolean; passwordConfigured: boolean }
export const getWebinarSmtp = () => apiFetchGlobal<WebinarSmtpSettings>(`${root}/manage/smtp`);
export const saveWebinarSmtp = (input: Omit<WebinarSmtpSettings, "passwordConfigured"> & { password?: string }) =>
  apiFetchGlobal<void>(`${root}/manage/smtp`, { method: "PUT", body: JSON.stringify(input) });
export const testWebinarSmtp = (to: string) => apiFetchGlobal<{ ok: boolean; message: string }>(`${root}/manage/smtp/test`, { method: "POST", body: JSON.stringify({ to }) });
