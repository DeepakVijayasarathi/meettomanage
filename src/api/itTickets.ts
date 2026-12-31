import { ApiError, apiFetch, readProblemMessage, tenantFileFetch } from "@/lib/api";
import { platformFile, platformRequest } from "@/api/platform";

export const MAX_TICKET_IMAGES = 5;
export const MAX_TICKET_IMAGE_BYTES = 5 * 1024 * 1024;
export const TICKET_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

const imageForm = (file: File) => {
  const form = new FormData();
  form.append("file", file);
  return form;
};

/** Uploads one at a time and returns how many failed: the ticket itself is already saved. */
export async function attachTicketImages(files: File[], upload: (file: File) => Promise<unknown>): Promise<number> {
  let failed = 0;
  for (const file of files) await upload(file).catch(() => { failed++; });
  return failed;
}

export type ItTicketType = "Bug" | "ServiceRequest" | "Feedback";
export type ItTicketPriority = "Low" | "Medium" | "High" | "Critical";
export type ItTicketStatus = "Todo" | "InProgress" | "Done" | "Closed";

export const IT_TICKET_TYPES: { value: ItTicketType; label: string }[] = [
  { value: "Bug", label: "Bug" },
  { value: "ServiceRequest", label: "Service request (SR)" },
  { value: "Feedback", label: "Feedback / suggestion" },
];
export const IT_TICKET_PRIORITIES: ItTicketPriority[] = ["Low", "Medium", "High", "Critical"];
export const IT_TICKET_STATUSES: { value: ItTicketStatus; label: string }[] = [
  { value: "Todo", label: "To do" },
  { value: "InProgress", label: "In progress" },
  { value: "Done", label: "Done" },
  { value: "Closed", label: "Closed" },
];
export const itTicketTypeLabel = (t: ItTicketType) => IT_TICKET_TYPES.find(x => x.value === t)?.label ?? t;
export const itTicketStatusLabel = (s: ItTicketStatus) => IT_TICKET_STATUSES.find(x => x.value === s)?.label ?? s;

export interface ItTicket {
  id: string; reference: string; number: number;
  type: ItTicketType; priority: ItTicketPriority; status: ItTicketStatus; source: "Tenant" | "Platform";
  title: string; description: string;
  tenantId: string | null; tenantName: string | null; raisedByName: string | null; raisedByEmail: string | null;
  resolution: string | null; assignedTo: string | null; imageCount?: number;
  createdAtUtc: string; updatedAtUtc: string; resolvedAtUtc: string | null;
}
export interface ItTicketCounts { open: number; bugs: number; serviceRequests: number; feedback: number; todo: number; inProgress: number; done: number }
export interface ItTicketInput { type: ItTicketType; priority: ItTicketPriority; title: string; description: string }
export interface ItTicketUpdate { type?: ItTicketType; priority?: ItTicketPriority; status?: ItTicketStatus; assignedTo?: string; resolution?: string }

/** Tenant administrator: raise a ticket to the IT (platform) team and follow its own tickets. */
export const tenantItTickets = {
  list: () => apiFetch<ItTicket[]>("/api/it-tickets"),
  create: (input: ItTicketInput) => apiFetch<ItTicket>("/api/it-tickets", { method: "POST", body: JSON.stringify(input) }),
  addImage: (id: string, file: File) => apiFetch<ItTicket>(`/api/it-tickets/${id}/images`, { method: "POST", body: imageForm(file) }),
  image: async (id: string, index: number) => {
    const response = await tenantFileFetch(`/api/it-tickets/${id}/images/${index}`);
    if (!response.ok) throw new ApiError(response.status, await readProblemMessage(response));
    return response.blob();
  },
};

/** Platform console "Todo Tickets": every tenant's tickets. */
export const platformItTickets = {
  list: (token: string, f: { type?: string; status?: string; search?: string } = {}) => {
    const q = new URLSearchParams();
    if (f.type) q.set("type", f.type);
    if (f.status) q.set("status", f.status);
    if (f.search) q.set("search", f.search);
    const qs = q.toString();
    return platformRequest<ItTicket[]>(`/it-tickets${qs ? `?${qs}` : ""}`, token);
  },
  counts: (token: string) => platformRequest<ItTicketCounts>("/it-tickets/counts", token),
  create: (token: string, input: ItTicketInput & { tenantId?: string | null; contactName?: string; contactEmail?: string }) =>
    platformRequest<ItTicket>("/it-tickets", token, "POST", input),
  update: (token: string, id: string, body: ItTicketUpdate) => platformRequest<ItTicket>(`/it-tickets/${id}`, token, "PUT", body),
  remove: (token: string, id: string) => platformRequest<void>(`/it-tickets/${id}`, token, "DELETE"),
  addImage: (token: string, id: string, file: File) => platformRequest<ItTicket>(`/it-tickets/${id}/images`, token, "POST", imageForm(file)),
  image: (token: string, id: string, index: number) => platformFile(`/it-tickets/${id}/images/${index}`, token),
};
