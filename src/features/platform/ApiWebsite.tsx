import { useState } from "react";
import { Check, Copy, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiFetchGlobal, userMessage } from "@/lib/api";
import PlatformShell from "./PlatformShell";
import { ConsoleHeader as PageHeader } from "./saasUi";
import { TenantSelector, useTenantSelection } from "./TenantSelection";
import { WebsiteIntegrationCard } from "./WebsiteIntegrationCard";

type Endpoint = {
  id: string; title: string; description: string; method: "GET" | "POST";
  /** Path after /api, e.g. "/store/plans". May carry a ?query. */
  path: string;
  /** JSON body sample for POST endpoints (copy only, never sent from this page). */
  body?: unknown;
  /** Query parameter the admin can edit before trying a GET. */
  param?: { name: string; label: string; value: string };
};

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

const ENDPOINTS: Endpoint[] = [
  { id: "plans", title: "Course list", method: "GET", path: "/store/plans", description: "Your courses and plans with their prices. Use it to show a course list on your website or in an app." },
  { id: "departments", title: "Departments (subjects)", method: "GET", path: "/store/departments", description: "Active departments, to let visitors pick a subject." },
  { id: "slots", title: "Free demo times", method: "GET", path: "/store/demo-availability", param: { name: "date", label: "Date", value: tomorrow() }, description: "Free 30-minute demo times on a day. Times are in UTC." },
  { id: "settings", title: "Academy name and branding", method: "GET", path: "/settings/public", description: "Your public settings, such as name, logo and colours." },
  { id: "rating", title: "Reviews: average rating", method: "GET", path: "/reviews/aggregate-rating", description: "Average parent rating and review count, for showing social proof." },
  {
    id: "discount", title: "Check a discount code", method: "POST", path: "/store/discount-codes/check",
    description: "Shows what a promo code would take off a course price, without using the code up. Use a plan id from the Course list.",
    body: { code: "WELCOME25", packagePlanId: "<plan id from the course list>" },
  },
  {
    id: "book", title: "Book a demo", method: "POST", path: "/store/demo-bookings",
    description: "Creates a demo booking in Demo Bookings and assigns a teacher. Choose a time from Free demo times.",
    body: { parentName: "Asha", parentEmail: "asha@example.com", parentPhone: "9876543210", childName: "Ravi", childAge: 6, preferredStartAtUtc: "2026-12-20T10:30:00Z" },
  },
  {
    id: "enquiry", title: "Send an enquiry", method: "POST", path: "/store/inquiries",
    description: "Creates an enquiry in Store Inquiries. Use a plan id from the Course list.",
    body: { packagePlanId: "<plan id from the course list>", parentName: "Asha", parentEmail: "asha@example.com", parentPhone: "9876543210", childName: "Ravi", childAge: 6, notes: "Interested in the weekend batch" },
  },
];

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ }
  }
  return (
    <Button type="button" size="sm" variant="outline" onClick={copy}>
      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : label}
    </Button>
  );
}

function EndpointCard({ endpoint, apiRoot, prefix }: { endpoint: Endpoint; apiRoot: string; prefix: string }) {
  const [param, setParam] = useState(endpoint.param?.value ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = endpoint.param ? `?${endpoint.param.name}=${encodeURIComponent(param)}` : "";
  const path = `${endpoint.path}${query}`;
  const url = `${apiRoot}/api${path}`;
  const curl = endpoint.method === "GET"
    ? `curl "${url}"`
    : `curl -X POST "${url}" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(endpoint.body)}'`;

  async function tryIt() {
    setBusy(true); setError(null); setResult(null);
    try {
      // Sent without the platform session: these are the tenant's public, anonymous endpoints.
      const data = await apiFetchGlobal<unknown>(`${prefix}/api${path}`, undefined, false);
      const text = JSON.stringify(data, null, 2);
      setResult(text.length > 3000 ? `${text.slice(0, 3000)}\n…` : text);
    } catch (err) {
      setError(userMessage(err, "The request failed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={endpoint.method === "GET" ? "secondary" : "default"}>{endpoint.method}</Badge>
          <CardTitle className="text-base">{endpoint.title}</CardTitle>
        </div>
        <CardDescription>{endpoint.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {endpoint.param && (
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-muted-foreground" htmlFor={`param-${endpoint.id}`}>{endpoint.param.label}</label>
            <Input id={`param-${endpoint.id}`} type="date" className="h-8 w-44" value={param} onChange={e => setParam(e.target.value)} />
          </div>
        )}
        <pre className="overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-muted/40 p-3 text-xs">{url}</pre>
        <div className="flex flex-wrap gap-2">
          <CopyButton value={url} label="Copy link" />
          <CopyButton value={curl} label="Copy curl" />
          {endpoint.method === "GET" && (
            <Button type="button" size="sm" onClick={tryIt} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}Try it
            </Button>
          )}
        </div>
        {endpoint.method === "POST" && (
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-muted/40 p-3 text-xs">{JSON.stringify(endpoint.body, null, 2)}</pre>
        )}
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        {result && <pre aria-label="Response" className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-background p-3 text-xs">{result}</pre>}
      </CardContent>
    </Card>
  );
}

/**
 * Platform > API & Website. Ready-to-copy links for the selected tenant's public API (course list, demo times,
 * bookings, enquiries) plus its embeddable book-a-demo form. Every address carries that tenant's /t/{code} prefix.
 */
export function ApiWebsiteLinks({ tenantCode }: { tenantCode: string }) {
  const prefix = `/t/${tenantCode}`;
  const apiRoot = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? window.location.origin).replace(/\/$/, "") + prefix;

  return (
    <div className="space-y-6">
      <WebsiteIntegrationCard tenantCode={tenantCode} />
      <div>
        <h2 className="mb-1 text-lg font-semibold">API links</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Use them from a server, a CRM or a no-code tool such as Zapier. Pages on other websites should use the embed code above, because
          browsers block direct calls from other sites. Requests are rate limited.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          {ENDPOINTS.map(endpoint => <EndpointCard key={endpoint.id} endpoint={endpoint} apiRoot={apiRoot} prefix={prefix} />)}
        </div>
      </div>
    </div>
  );
}

function ApiWebsitePage() {
  const selection = useTenantSelection();
  return (
    <div className="space-y-6">
      <PageHeader
        title="API & Website"
        description="Links the selected tenant can put into its website, chatbot, CRM or app. They need no login or key and only ever show or create that tenant's own data."
        className="mb-0"
      />
      <TenantSelector {...selection} onChange={selection.select} />
      {selection.error && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{selection.error}</p>}
      {/* Keyed so a "Try it" response never carries over to another tenant. */}
      {selection.tenant && <ApiWebsiteLinks key={selection.tenant.id} tenantCode={selection.tenant.code} />}
    </div>
  );
}

export default function ApiWebsite() {
  return <PlatformShell><ApiWebsitePage /></PlatformShell>;
}
