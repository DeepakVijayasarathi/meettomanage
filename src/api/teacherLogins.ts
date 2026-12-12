import { apiFetch } from "@/lib/api";

export interface TeacherLoginTiming { id: string; name: string; email: string; status: string; lastLoginAtUtc: string | null; loginCount: number; logins: string[] }

/** Teachers' sign-in times between two instants (the server allows up to 92 days). */
export const listTeacherLoginTimings = (from: Date, to: Date) =>
  apiFetch<TeacherLoginTiming[]>(`/api/teacher-login-timings?fromUtc=${encodeURIComponent(from.toISOString())}&toUtc=${encodeURIComponent(to.toISOString())}`);
