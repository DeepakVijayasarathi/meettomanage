import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Wifi } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { userMessage } from "@/lib/api";
import { getAcademyDiagnostics, isDiagnosticsUnavailable, verdictView, type AcademyDiagnostics, type DiagnosticsRange } from "@/api/academyDiagnostics";

const RANGES: { value: DiagnosticsRange; label: string }[] = [{ value: "24h", label: "24 hours" }, { value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }];
const TONE: Record<string, string> = {
  bad: "border-destructive/30 bg-destructive/5",
  warn: "border-warning/40 bg-warning/5",
  info: "border-border bg-muted/40",
  ok: "border-success/30 bg-success/5",
};
const pct = (n: number) => `${n.toFixed(n % 1 ? 1 : 0)}%`;

/** "Diagnostics" tab: why connections dropped (student network vs device vs our server). Hidden if the API is older. */
export default function AcademyHealthDiagnostics({ onUnavailable }: { onUnavailable?: () => void }) {
  const [range, setRange] = useState<DiagnosticsRange>("7d");
  const [data, setData] = useState<AcademyDiagnostics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);
  const unavailable = useRef(onUnavailable);
  useEffect(() => { unavailable.current = onUnavailable; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await getAcademyDiagnostics(range);
      if (!alive.current) return;
      if (!d) { unavailable.current?.(); return; }
      setData(d); setError(null);
    } catch (e) {
      if (!alive.current) return;
      if (isDiagnosticsUnavailable(e)) { unavailable.current?.(); return; }
      setError(userMessage(e, "Couldn't load connection diagnostics."));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [range]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4" data-testid="diagnostics">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Why video connections dropped: the participant's network or device, or our server.</p>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Diagnostics range" className="inline-flex rounded-md border p-0.5">
            {RANGES.map((r) => (
              <button key={r.value} type="button" aria-pressed={range === r.value} onClick={() => setRange(r.value)}
                className={cn("rounded px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", range === r.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{r.label}</button>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className={cn("mr-1 h-3.5 w-3.5", loading && "animate-spin")} aria-hidden />Refresh</Button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {loading && !data && <Skeleton className="h-32 w-full" />}

      {data && (
        <>
          <Card className="p-4" data-testid="diag-summary">
            <p className="text-sm font-semibold">Client or server?</p>
            <p className="mt-1 text-sm">{data.serverVsClient.summary || "No connection incidents with a clear cause in this period."}</p>
            <dl className="mt-3 flex gap-6 text-sm">
              <div><dt className="text-xs text-muted-foreground">Client-side incidents</dt><dd className="text-2xl font-bold tabular-nums" data-testid="diag-client">{data.serverVsClient.clientSideIncidents}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Server-side incidents</dt><dd className="text-2xl font-bold tabular-nums" data-testid="diag-server">{data.serverVsClient.serverSideIncidents}</dd></div>
            </dl>
          </Card>

          <section aria-label="Verdicts" className="space-y-2">
            {data.verdicts.length === 0 ? (
              <EmptyState icon={Wifi} title="No connection problems to explain" description="When someone's video drops, you'll see here whether it was their network, their device or our server." />
            ) : data.verdicts.map((v, i) => {
              const view = verdictView(v.verdict);
              return (
                <Card key={`${v.sessionId}-${v.participant}-${i}`} data-testid="verdict-card" data-verdict={v.verdict} className={cn("p-4", TONE[view.tone])}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border bg-background px-2 py-0.5 text-xs font-semibold">{view.label}</span>
                    <span className="text-sm font-medium">{v.participant}{v.role ? ` (${v.role})` : ""}</span>
                    <span className="text-xs text-muted-foreground">in {v.className}</span>
                  </div>
                  <p className="mt-2 text-sm">{v.reason || view.advice}</p>
                  {v.reason && <p className="mt-1 text-xs text-muted-foreground">{view.advice}</p>}
                  {v.evidence && <p className="mt-1 text-xs text-muted-foreground">Evidence: {v.evidence}</p>}
                </Card>
              );
            })}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h3 className="mb-2 text-sm font-semibold">Devices</h3>
              {data.devices.length === 0 ? <p className="text-sm text-muted-foreground">No device data yet. It appears once students join classes with the latest app.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead scope="col">Device</TableHead><TableHead scope="col">Browser</TableHead><TableHead scope="col">OS</TableHead><TableHead scope="col" className="text-right">Sessions</TableHead><TableHead scope="col" className="text-right">Drops</TableHead><TableHead scope="col" className="text-right">Drop rate</TableHead></TableRow></TableHeader>
                  <TableBody>{data.devices.map((d) => (
                    <TableRow key={`${d.deviceClass}-${d.browser}-${d.os}`} data-testid="device-row"><TableCell className="capitalize">{d.deviceClass}</TableCell><TableCell>{d.browser}</TableCell><TableCell>{d.os}</TableCell><TableCell className="text-right tabular-nums">{d.sessions}</TableCell><TableCell className="text-right tabular-nums">{d.drops}</TableCell><TableCell className="text-right tabular-nums">{pct(d.dropRatePct)}</TableCell></TableRow>
                  ))}</TableBody>
                </Table>
              )}
            </Card>
            <Card className="p-4">
              <h3 className="mb-2 text-sm font-semibold">Networks</h3>
              {data.networks.length === 0 ? <p className="text-sm text-muted-foreground">No network data yet.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead scope="col">Type</TableHead><TableHead scope="col">Quality</TableHead><TableHead scope="col" className="text-right">Sessions</TableHead><TableHead scope="col" className="text-right">Drops</TableHead><TableHead scope="col" className="text-right">Drop rate</TableHead></TableRow></TableHeader>
                  <TableBody>{data.networks.map((n) => (
                    <TableRow key={`${n.type}-${n.effectiveType}`} data-testid="network-row"><TableCell className="capitalize">{n.type}</TableCell><TableCell>{n.effectiveType}</TableCell><TableCell className="text-right tabular-nums">{n.sessions}</TableCell><TableCell className="text-right tabular-nums">{n.drops}</TableCell><TableCell className="text-right tabular-nums">{pct(n.dropRatePct)}</TableCell></TableRow>
                  ))}</TableBody>
                </Table>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
