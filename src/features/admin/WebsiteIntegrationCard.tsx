import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { apiTenantPath } from "@/lib/tenantPath";

export function CopyBlock({ label, hint, value }: { label: string; hint: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { /* clipboard blocked: the text stays selectable below */ }
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <Label>{label}</Label>
        <Button type="button" size="sm" variant="outline" onClick={copy}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-muted/40 p-3 text-xs">{value}</pre>
    </div>
  );
}

/**
 * Admin "Website integration" card: the academy's own demo-booking page, an iframe snippet for its website,
 * and the public API for any other application. Everything is scoped to this academy by its /t/{code} prefix,
 * so each booking lands in this academy's own Demo Bookings list.
 */
export function WebsiteIntegrationCard() {
  const prefix = apiTenantPath();
  const origin = window.location.origin;
  const apiRoot = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? origin).replace(/\/$/, "");
  const pageUrl = `${origin}${prefix}/embed/book-demo`;
  const iframe = `<iframe src="${pageUrl}" title="Book a free demo" style="width:100%;max-width:560px;height:760px;border:0" loading="lazy"></iframe>
<script>
  // Optional: grow the frame to fit the form and react to a booking.
  window.addEventListener("message", function (e) {
    if (!e.data || e.data.source !== "meettomanage") return;
    if (e.data.type === "resize") document.querySelector('iframe[src*="/embed/book-demo"]').style.height = e.data.height + "px";
    if (e.data.type === "demo-booked") { /* e.g. fire your analytics event here */ }
  });
</script>`;
  const api = `# 1) Free times on a day
curl "${apiRoot}${prefix}/api/store/demo-availability?date=2026-12-20"

# 2) Book one of those times
curl -X POST "${apiRoot}${prefix}/api/store/demo-bookings" \\
  -H "Content-Type: application/json" \\
  -d '{"parentName":"Asha","parentEmail":"asha@example.com","parentPhone":"9876543210","childName":"Ravi","childAge":6,"preferredStartAtUtc":"2026-12-20T10:30:00Z"}'`;

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Website integration: book-a-demo form</CardTitle>
        <CardDescription>
          Let parents book a free demo from your own website or any other application. Each booking is created in this
          academy's Demo Bookings list and a teacher is assigned automatically.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!prefix && (
          <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
            Open this page from your academy address (it starts with /t/your-code) to get links that include your academy code.
          </p>
        )}
        <CopyBlock label="Link" hint="Share this page, or use it as the target of a 'Book a demo' button on your website." value={pageUrl} />
        <CopyBlock label="Embed code" hint="Paste into your website's HTML where the form should appear." value={iframe} />
        <CopyBlock label="API for other applications" hint="For a CRM, chatbot or form builder. Public and rate-limited; no login needed." value={api} />
      </CardContent>
    </Card>
  );
}
