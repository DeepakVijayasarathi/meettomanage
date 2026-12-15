import { apiFetch, downloadFile } from "@/lib/api";
import { platformRequest } from "@/api/platform";

/** Platform billing (SaaS) types and calls. Platform-operator calls use the operator token; tenant calls use the client session. */

export type SaasStatus = "Trialing" | "Active" | "PastDue" | "Suspended" | "Expired" | "Cancelled";
export type BillingInterval = "Month" | "Year";

export interface EntitlementDef { key: string; label: string; type: "Bool" | "Number"; unit: string }
export interface PlanPriceView { id: string; billingInterval: BillingInterval; currency: string; amount: number; isActive: boolean; gatewayPlanRef?: string | null }
export interface PlanView {
  id: string; code: string; name: string; description: string | null; isPublic: boolean; isActive: boolean;
  trialDays: number; sortOrder: number; subscribers: number;
  prices: PlanPriceView[]; entitlements: { key: string; value: number }[];
}
export interface PlanInput {
  code: string; name: string; description: string | null; isPublic: boolean; isActive: boolean; trialDays: number; sortOrder: number;
  prices: { id?: string; billingInterval: BillingInterval; currency: string; amount: number; isActive: boolean; gatewayPlanRef?: string | null }[];
  entitlements: { key: string; value: number }[];
}

export interface AuditLogRow {
  id: string; occurredAtUtc: string; actor: string; action: string; httpMethod: string; path: string;
  tenantId: string | null; tenantName: string | null; statusCode: number; ipAddress: string | null; detail: string | null;
}
export interface AuditLogPage { total: number; page: number; pageSize: number; items: AuditLogRow[] }

/** Automated test runs, per module (Platform console -> Test runs). */
export type TestArea = "backend" | "web" | "mobile" | "e2e";
export interface TestTotals { total: number; passed: number; failed: number; skipped: number; durationMs: number }
/** QA level: smoke = is it alive, regression = did anything break, uat = business scenarios as a user lives them. */
export type TestLevel = "smoke" | "regression" | "uat";
export interface BrowserRunStatus { configured: boolean; queued: boolean; running: boolean; lastResult: string | null; lastBuild: number | null; lastStartedUtc: string | null }
export interface TestCaseResult { name: string; status: "passed" | "failed" | "skipped"; durationMs: number; message: string | null }
export interface TestRunSummary {
  id: string; createdAtUtc: string; startedAtUtc: string | null; source: string; environment: string | null; commit: string | null;
  totals: TestTotals; modules: number; failedModules: number;
  /** Totals per QA level (runs stored before levels existed count as regression). */
  levels?: Partial<Record<TestLevel, TestTotals>>;
}
export interface TestSuiteResult {
  area: TestArea; level?: TestLevel | null; cases?: TestCaseResult[] | null; module: string; total: number; passed: number; failed: number; skipped: number; durationMs: number;
  failures: { name: string; message: string | null }[];
}
export interface TestRunDetail extends Omit<TestRunSummary, "modules" | "failedModules"> { suites: TestSuiteResult[] }

export interface SubscriptionRow {
  tenantId: string; tenantCode: string; tenantName: string; tenantStatus: string; id: string;
  planCode: string; planName: string; status: SaasStatus;
  price: { amount: number; currency: string; interval: BillingInterval } | null;
  trialEndsAtUtc: string | null; currentPeriodEndUtc: string | null; graceEndsAtUtc: string | null;
  cancelAtPeriodEnd: boolean; suspendedByBilling: boolean; mrr: number;
  usage: { activeStudents: number; staffCount: number; storageMb: number; sessionMinutesMonth: number; sessionsMonth: number; recordingsMonth: number; date: string } | null;
  openInvoices: number; openAmount: number;
}

export interface SubscriptionDetail {
  tenantId: string; tenantName: string; tenantCode: string; tenantStatus: string; planCode: string; planName: string; status: SaasStatus;
  trialEndsAtUtc: string | null; currentPeriodEndUtc: string | null; graceEndsAtUtc: string | null; cancelAtPeriodEnd: boolean;
  events: { eventType: string; detail: string | null; actor: string; createdAtUtc: string }[];
  overrides: { key: string; value: number; expiresAtUtc: string | null; reason: string | null }[];
  effective: Record<string, number>;
  profile: { legalName: string | null; billingEmail: string | null; billingPhone: string | null; gstin: string | null; address: string | null; state: string | null } | null;
}

export interface InvoiceRow {
  id: string; invoiceNumber: string; status: "Open" | "Paid" | "Void"; subtotal: number; discountType?: "Percent" | "Amount" | null; discountPercent?: number; discountAmount?: number; taxRatePercent?: number;
  taxAmount: number; total: number; currency: string;
  issuedAtUtc: string; dueAtUtc: string; paidAtUtc: string | null; periodStartUtc: string; periodEndUtc: string; paymentUrl: string | null;
  tenantId?: string; tenantName?: string; tenantCode?: string; overdue?: boolean;
}

export interface RevenueSummary {
  mrr: number; arr: number; payingTenants: number; arpa: number; trialing: number; pastDue: number; suspended: number; expired: number; cancelled: number;
  newPaid30d: number; churned30d: number; churnRatePercent: number; trialConversionPercent: number; failedPayments30d: number;
  collected30d: number; overdueAmount: number; planDistribution: { plan: string; count: number }[];
}

export interface ReminderLogRow {
  id: string; tenantName: string; tenantCode: string; ruleKey: string; cycleKey: string; channel: string; recipient: string | null;
  status: "Pending" | "Sent" | "Failed" | "Skipped"; attempts: number; error: string | null; createdAtUtc: string; sentAtUtc: string | null;
}
export interface EmailTemplateRow { key: string; title: string; subject: string; body: string; isActive: boolean }
export interface BillingSettings { gateway: string; smtpConfigured: boolean; emailDelivery?: "SMTP" | "Resend" | "None"; signupEnabled: boolean; graceDays: number; taxRatePercent: number }
/** Operator rules (Platform console → Rules). */
export interface PlatformRules { notStartedAfterDays: number; trialEndingWindowDays: number; usageWarningPercent: number; trialFallbackPlanCode: string | null }

export interface PlanChangeResult { outcome: "invoice" | "scheduled" | "applied"; invoiceId: string | null; paymentUrl: string | null; message: string }

// ---------------------------------------------------------------- platform operator

export const saasPlatform = {
  catalog: (token: string) => platformRequest<EntitlementDef[]>("/entitlement-catalog", token),
  plans: (token: string) => platformRequest<PlanView[]>("/plans", token),
  createPlan: (token: string, body: PlanInput) => platformRequest<PlanView>("/plans", token, "POST", body),
  updatePlan: (token: string, id: string, body: PlanInput) => platformRequest<PlanView>(`/plans/${id}`, token, "PUT", body),
  subscriptions: (token: string, status?: string) => platformRequest<SubscriptionRow[]>(`/subscriptions${status ? `?status=${status}` : ""}`, token),
  subscription: (token: string, tenantId: string) => platformRequest<SubscriptionDetail>(`/tenants/${tenantId}/subscription`, token),
  assign: (token: string, tenantId: string, body: { mode: "trial" | "complimentary" | "invoice"; planCode?: string; planPriceId?: string; trialDays?: number;
    discountType?: "Percent" | "Amount"; discountValue?: number; applyGst?: boolean }) =>
    platformRequest<PlanChangeResult>(`/tenants/${tenantId}/subscription/assign`, token, "POST", body),
  extendTrial: (token: string, tenantId: string, days: number) => platformRequest<void>(`/tenants/${tenantId}/subscription/extend-trial`, token, "POST", { days }),
  cancel: (token: string, tenantId: string, immediate: boolean) => platformRequest<void>(`/tenants/${tenantId}/subscription/cancel`, token, "POST", { immediate }),
  resume: (token: string, tenantId: string) => platformRequest<PlanChangeResult>(`/tenants/${tenantId}/subscription/resume`, token, "POST"),
  setOverrides: (token: string, tenantId: string, body: { key: string; value: number; expiresAtUtc?: string | null; reason?: string | null }[]) =>
    platformRequest<void>(`/tenants/${tenantId}/entitlement-overrides`, token, "PUT", body),
  invoices: (token: string, status?: string) => platformRequest<InvoiceRow[]>(`/invoices${status ? `?status=${status}` : ""}`, token),
  markPaid: (token: string, id: string, reference?: string) => platformRequest<void>(`/invoices/${id}/mark-paid`, token, "POST", { reference }),
  adjustInvoice: (token: string, invoiceId: string, body: { discountType?: "Percent" | "Amount"; discountValue?: number; applyGst: boolean }) =>
    platformRequest<{ id: string; total: number; paymentUrl: string | null }>(`/invoices/${invoiceId}/adjust`, token, "POST", body),
  voidInvoice: (token: string, id: string) => platformRequest<void>(`/invoices/${id}/void`, token, "POST"),
  paymentLink: (token: string, id: string) => platformRequest<{ paymentUrl: string | null }>(`/invoices/${id}/payment-link`, token, "POST"),
  revenue: (token: string) => platformRequest<RevenueSummary>("/revenue", token),
  aiUsage: (token: string, month?: string) => platformRequest<PlatformAiUsage>(`/ai-usage${month ? `?month=${month}` : ""}`, token),
  reminders: (token: string) => platformRequest<ReminderLogRow[]>("/reminders", token),
  auditLog: (token: string, query: { page: number; failedOnly?: boolean; actor?: string; tenantId?: string }) => {
    const params = new URLSearchParams({ page: String(query.page), pageSize: "50" });
    if (query.failedOnly) params.set("failedOnly", "true");
    if (query.actor?.trim()) params.set("actor", query.actor.trim());
    if (query.tenantId) params.set("tenantId", query.tenantId);
    return platformRequest<AuditLogPage>(`/audit-log?${params}`, token);
  },
  testRuns: (token: string) => platformRequest<TestRunSummary[]>("/test-runs", token),
  testRun: (token: string, id: string) => platformRequest<TestRunDetail>(`/test-runs/${id}`, token),
  /** Runs the server-side smoke checks (API + public pages) and stores the result as a run. */
  runSmoke: (token: string) => platformRequest<TestRunDetail>("/test-runs/smoke", token, "POST"),
  /** Whether the Jenkins browser job is set up, and whether a run is queued or running. */
  browserStatus: (token: string) => platformRequest<BrowserRunStatus>("/test-runs/browser/status", token),
  /** Starts a real-browser (Playwright) run of one level in Jenkins; its result arrives as a normal test run. */
  runBrowser: (token: string, level: TestLevel) => platformRequest<{ message: string }>(`/test-runs/browser/${level}`, token, "POST"),
  templates: (token: string) => platformRequest<EmailTemplateRow[]>("/email-templates", token),
  saveTemplate: (token: string, key: string, body: { subject: string; body: string; isActive: boolean }) =>
    platformRequest<void>(`/email-templates/${key}`, token, "PUT", body),
  reminderSettings: (token: string) => platformRequest<{ enabled: boolean; configLocked: boolean }>("/reminders/settings", token),
  saveReminderSettings: (token: string, enabled: boolean) => platformRequest<void>("/reminders/settings", token, "PUT", { enabled }),
  runCycle: (token: string) => platformRequest<{ billingRan: boolean; usageRan: boolean }>("/billing/run-cycle", token, "POST"),
  settings: (token: string) => platformRequest<BillingSettings>("/billing/settings", token),
  rules: (token: string) => platformRequest<{ rules: PlatformRules; fallbackPlans: { code: string; name: string }[] }>("/rules", token),
  saveRules: (token: string, rules: PlatformRules) => platformRequest<PlatformRules>("/rules", token, "PUT", rules),
};

/** Fetches a platform PDF with the operator token and opens it in a new tab. */
export async function openPlatformInvoicePdf(token: string, id: string): Promise<void> {
  const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
  const response = await fetch(`${base}/api/platform/invoices/${id}/pdf`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error("The invoice PDF could not be loaded.");
  window.open(URL.createObjectURL(await response.blob()), "_blank", "noopener");
}

// ---------------------------------------------------------------- tenant administrator

export interface TenantSaasStatus {
  managed: boolean;
  planCode?: string; planName?: string; status?: SaasStatus;
  price?: { amount: number; currency: string; interval: BillingInterval } | null;
  planPriceId?: string | null; trialEndsAtUtc?: string | null; currentPeriodEndUtc?: string | null; graceEndsAtUtc?: string | null;
  cancelAtPeriodEnd?: boolean;
  pendingPlan?: { name: string; amount: number; interval: BillingInterval } | null;
  banner?: { level: "info" | "warning" | "danger"; message: string } | null;
  limits?: { key: string; label: string; unit: string; used: number; limit: number; percent: number }[];
  features?: { key: string; label: string; enabled: boolean }[];
  /** Modules the plan includes or switches off (absent on older backends). */
  modules?: { key: string; label: string; enabled: boolean }[];
  openInvoices?: { id: string; invoiceNumber: string; total: number; currency: string; dueAtUtc: string; paymentUrl: string | null }[];
  taxRatePercent?: number;
  /** Share of a plan limit at which the upgrade banner appears (Platform console → Rules). */
  usageWarningPercent?: number;
}
export interface TenantPlan { id: string; code: string; name: string; description: string | null; prices: { id: string; billingInterval: BillingInterval; currency: string; amount: number }[]; entitlements: { key: string; value: number }[] }
export interface BillingProfile { legalName: string | null; billingEmail: string | null; billingPhone: string | null; gstin: string | null; address: string | null; state: string | null }

/** Tokens used on the platform AI key in one month: every academy against its plan allowance, marketing apart. */
export interface AiFeatureRow { feature: string; requests: number; promptTokens: number; completionTokens: number; totalTokens: number }
export interface PlatformAiUsage {
  month: string;
  tenantTotalTokens: number;
  removedTenantTokens: number;
  marketing: { requests: number; usedTokens: number; features: AiFeatureRow[] };
  tenants: { tenantId: string; code: string; name: string; status: string; plan: string | null; requests: number; usedTokens: number; limit: number | null; percentUsed: number | null; features: AiFeatureRow[] }[];
}
/** This academy's AI allowance on the platform key this month. limit null = unlimited. */
export interface TenantAiUsage { month: string; usedTokens: number; limit: number | null; remaining: number | null; exhausted: boolean; features: { feature: string; requests: number; totalTokens: number }[] }

export const AI_FEATURE_LABELS: Record<string, string> = {
  mito: "Mito (students)", chatbot: "Portal chatbot", copilot: "Business copilot", "business-brief": "Business brief",
  "site-chat": "Website chat", "marketing-tools": "Marketing tools", other: "Other",
};

/** The current month and the eleven before it, newest first, as yyyy-MM. */
export function recentMonths(now = new Date()): string[] {
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  return String(value);
}

export const saasTenant = {
  status: () => apiFetch<TenantSaasStatus>("/api/saas-billing/status"),
  banner: () => apiFetch<{ banner: TenantSaasStatus["banner"] }>("/api/saas-billing/banner"),
  aiUsage: () => apiFetch<TenantAiUsage>("/api/saas-billing/ai-usage"),
  plans: () => apiFetch<TenantPlan[]>("/api/saas-billing/plans"),
  changePlan: (planPriceId: string) => apiFetch<PlanChangeResult>("/api/saas-billing/change-plan", { method: "POST", body: JSON.stringify({ planPriceId }) }),
  cancel: () => apiFetch<void>("/api/saas-billing/cancel", { method: "POST", body: JSON.stringify({}) }),
  resume: () => apiFetch<PlanChangeResult>("/api/saas-billing/resume", { method: "POST" }),
  invoices: () => apiFetch<InvoiceRow[]>("/api/saas-billing/invoices"),
  payLink: (id: string) => apiFetch<{ paymentUrl: string | null }>(`/api/saas-billing/invoices/${id}/pay-link`, { method: "POST" }),
  downloadInvoice: (id: string, number: string) => downloadFile(`/api/saas-billing/invoices/${id}/pdf`, `${number}.pdf`),
  profile: () => apiFetch<BillingProfile>("/api/saas-billing/profile"),
  saveProfile: (body: BillingProfile) => apiFetch<void>("/api/saas-billing/profile", { method: "PUT", body: JSON.stringify(body) }),
};

// ---------------------------------------------------------------- public (signup)

export interface PublicPlan { id: string; code: string; name: string; description: string | null; trialDays: number; isFree?: boolean; prices: { id: string; billingInterval: BillingInterval; currency: string; amount: number }[]; entitlements: { key: string; value: number }[] }

export interface SignupSettings { enabled: boolean; trialDays: number; platformName: string; freePlanCode?: string | null; freePlanName?: string | null }

/** Module switches are entitlements named module_*; a plan that doesn't mention one includes it. */
export const isModuleKey = (key: string) => key.startsWith("module_");

const publicBase = () => (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "") + "/api/platform/public";

async function publicRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(publicBase() + path, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({})) as { detail?: string; errors?: Record<string, string[]> };
    const fieldErrors = problem.errors ? Object.entries(problem.errors).map(([field, msgs]) => `${field}: ${msgs.join(" ")}`).join(" · ") : "";
    throw new Error(problem.detail || fieldErrors || "The request could not be completed.");
  }
  return await response.json() as T;
}

export const saasPublic = {
  settings: () => publicRequest<SignupSettings>("/signup/settings"),
  plans: () => publicRequest<PublicPlan[]>("/plans"),
  checkCode: (code: string) => publicRequest<{ available: boolean; reason: string | null }>(`/signup/check-code?code=${encodeURIComponent(code)}`),
  signup: (body: { organizationName: string; code: string; adminEmail: string; adminPin: string; acceptTerms: boolean; planCode?: string }) =>
    publicRequest<{ tenantCode: string; loginPath: string; planCode?: string; planName?: string }>("/signup", { method: "POST", body: JSON.stringify(body) }),
};

export function formatMoney(amount: number, currency = "INR"): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);
}
export function formatDay(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-";
}
