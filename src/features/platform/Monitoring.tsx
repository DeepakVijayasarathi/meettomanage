import { useCallback, useEffect } from "react";
import { Activity, AlertTriangle, Boxes, CheckCircle2, Cpu, Gauge, HardDrive, MemoryStick, Network, RefreshCw, Server, Settings2, Users, XCircle } from "lucide-react";
import PlatformShell, { usePlatformAdmin } from "./PlatformShell";
import { getPlatformMonitoring, type PlatformMonitoringServer, type PlatformMonitoringSummary } from "@/api/platform";
import { ConsoleHeader, Notices, StatCard, panel, smallButton, useLoader } from "./saasUi";
import MonitoringSettingsPanel from "./MonitoringSettingsPanel";
import { useState } from "react";

const EMPTY: PlatformMonitoringSummary = {
  infrastructure: { servers: [], activeAlerts: [], generatedAtUtc: "" },
  monitoringPolicy: { refreshSeconds: 30, servers: [] },
  saas: { totalTenants: 0, activeTenants: 0, provisioningTenants: 0, suspendedTenants: 0, failedTenants: 0, subscriptionStatuses: {}, usageDate: null, usage: null },
  masterDatabase: { healthy: false, latencyMs: 0 },
  runtime: { framework: "", os: "", processorCount: 0, processUptimeSeconds: 0, workingSetMb: 0, managedHeapMb: 0, threadCount: 0, gcGen0: 0, gcGen1: 0, gcGen2: 0 },
  generatedAtUtc: "",
};
const pct = (value: number) => `${Math.max(0, Math.min(100, value))}%`;
const formatUptime = (seconds: number) => { const d = Math.floor(seconds / 86400); const h = Math.floor((seconds % 86400) / 3600); return d ? `${d}d ${h}h` : `${h}h ${Math.floor((seconds % 3600) / 60)}m`; };
const formatBytes = (bytes: number) => bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(1)} GB` : `${(bytes / 1048576).toFixed(0)} MB`;
const tone = (value: number) => value >= 90 ? "bg-destructive" : value >= 75 ? "bg-warning" : "bg-success";

function Meter({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return <div><div className="mb-1 flex justify-between text-xs"><span className="font-medium">{label}</span><span className="text-muted-foreground">{value.toFixed(1)}%{hint ? ` · ${hint}` : ""}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full ${tone(value)}`} style={{ width: pct(value) }} /></div></div>;
}

function ServerPanel({ server }: { server: PlatformMonitoringServer }) {
  return <section className={`${panel} p-5`}><div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3"><span className="rounded-lg bg-muted p-2"><Server className="h-5 w-5" /></span><div><h2 className="font-semibold">{server.name}</h2><p className="text-xs text-muted-foreground">{server.hostname} · {server.cpuCores} CPU cores · uptime {formatUptime(server.uptimeSeconds)}</p></div></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${server.reachable ? "bg-success/15 text-success" : server.isOnDemand ? "bg-slate-100 text-slate-600" : "bg-destructive/15 text-destructive"}`}>{server.reachable ? "Online" : server.isOnDemand ? "Standby" : "Unreachable"}</span></div>
    {!server.reachable ? <p className="mt-4 text-sm text-muted-foreground">{server.error || "No live metrics are available."}</p> : <><div className="mt-5 grid gap-4 sm:grid-cols-3"><Meter label="CPU" value={server.cpuUsagePercent} hint={`load ${server.loadAverage1m.toFixed(2)}`} /><Meter label="Memory" value={server.memoryUsedPercent} hint={`${(server.memoryTotalMb / 1024).toFixed(1)} GB`} /><Meter label="Disk" value={server.diskUsedPercent} hint={`${server.diskTotalGb.toFixed(0)} GB`} /></div><div className="mt-4 grid gap-3 text-xs sm:grid-cols-4"><div className="rounded-lg bg-muted/50 p-3"><Network className="mb-1 h-4 w-4" /><b>{server.networkRxMbps.toFixed(2)} / {server.networkTxMbps.toFixed(2)} Mbps</b><p className="text-muted-foreground">Network RX / TX</p></div><div className="rounded-lg bg-muted/50 p-3"><HardDrive className="mb-1 h-4 w-4" /><b>{server.diskReadMbps.toFixed(2)} / {server.diskWriteMbps.toFixed(2)} MB/s</b><p className="text-muted-foreground">Disk read / write</p></div><div className="rounded-lg bg-muted/50 p-3"><Activity className="mb-1 h-4 w-4" /><b>{server.services.filter(s => s.active).length}/{server.services.length}</b><p className="text-muted-foreground">Services active</p></div><div className="rounded-lg bg-muted/50 p-3"><RefreshCw className="mb-1 h-4 w-4" /><b>{Math.round(server.agentDataAgeSeconds)}s ago</b><p className="text-muted-foreground">Metrics updated</p></div></div>{server.liveCalls && server.callQuality && <div className="mt-4 rounded-xl border border-primary/30 bg-primary/10/50 p-4"><div className="flex items-center justify-between"><h3 className="font-semibold">Jitsi live-class health</h3><span className={`rounded-full px-2 py-1 text-xs font-semibold ${server.callQuality.jvbHealthy ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"}`}>{server.callQuality.jvbHealthy ? "Bridge healthy" : "Bridge unhealthy"}</span></div><div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4"><div><b className="text-lg">{server.liveCalls.activeConferences}</b><p>Live conferences</p></div><div><b className="text-lg">{server.liveCalls.totalParticipants}</b><p>Participants</p></div><div><b className="text-lg">{server.callQuality.averageRttMs.toFixed(0)} ms</b><p>Average RTT</p></div><div><b className="text-lg">{server.callQuality.jvbStressPercent.toFixed(1)}%</b><p>Bridge stress</p></div><div><b>{server.callQuality.incomingLossPercent.toFixed(2)}% / {server.callQuality.outgoingLossPercent.toFixed(2)}%</b><p>Packet loss in / out</p></div><div><b>{server.callQuality.incomingBitrateKbps.toFixed(0)} / {server.callQuality.outgoingBitrateKbps.toFixed(0)} kbps</b><p>Bitrate in / out</p></div><div><b>{server.callQuality.endpointsSendingAudio}</b><p>Sending audio</p></div><div><b>{server.callQuality.endpointsSendingVideo}</b><p>Sending video</p></div></div></div>}{server.containerMetrics.length > 0 && <div className="mt-4"><h3 className="mb-2 text-sm font-semibold">Top containers</h3><div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-muted-foreground"><tr><th className="pb-2">Container</th><th className="pb-2">CPU</th><th className="pb-2">Memory</th></tr></thead><tbody>{server.containerMetrics.slice(0, 8).map(c => <tr key={c.name} className="border-t"><td className="py-2 font-mono">{c.name}</td><td>{c.cpuPercent.toFixed(1)}%</td><td>{c.memoryMb.toFixed(0)} MB</td></tr>)}</tbody></table></div></div>}</>}
  </section>;
}

function ServerDetails({ server }: { server: PlatformMonitoringServer }) {
  if (!server.reachable) return null;
  const memoryTotalGb = server.memoryTotalMb / 1024;
  const memoryUsedGb = memoryTotalGb * server.memoryUsedPercent / 100;
  const diskUsedGb = server.diskTotalGb * server.diskUsedPercent / 100;
  const loadPerCore = server.cpuCores > 0 ? server.loadAverage1m / server.cpuCores : 0;
  const observed = new Map(server.services.map(service => [service.name, service.active]));
  const configured = server.configuredServices ?? [];
  const serviceNames = Array.from(new Set(configured.length ? configured : server.services.map(service => service.name))).sort();
  const facts = [
    { icon: Cpu, value: `${server.cpuUsagePercent.toFixed(1)}%`, label: `${server.cpuCores} CPU cores` },
    { icon: Gauge, value: server.loadAverage1m.toFixed(2), label: `${(loadPerCore * 100).toFixed(0)}% load per core` },
    { icon: MemoryStick, value: `${memoryUsedGb.toFixed(1)} / ${memoryTotalGb.toFixed(1)} GB`, label: `${Math.max(0, memoryTotalGb - memoryUsedGb).toFixed(1)} GB memory free` },
    { icon: HardDrive, value: `${diskUsedGb.toFixed(1)} / ${server.diskTotalGb.toFixed(1)} GB`, label: `${Math.max(0, server.diskTotalGb - diskUsedGb).toFixed(1)} GB disk free` },
  ];
  return <section className={`${panel} p-5`}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Detailed capacity and services</h3><p className="mt-1 text-xs text-muted-foreground">Host resource totals, service checks and the twelve busiest containers.</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${server.agentDataAgeSeconds > 90 ? "bg-warning/15 text-warning-foreground" : "bg-success/15 text-success"}`}>Metrics {Math.round(server.agentDataAgeSeconds)}s old</span></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{facts.map(item => <div key={item.label} className="rounded-xl border bg-muted/30 p-3"><item.icon className="mb-2 h-4 w-4 text-muted-foreground" /><b className="text-sm">{item.value}</b><p className="mt-1 text-xs text-muted-foreground">{item.label}</p></div>)}</div>
    <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2 xl:grid-cols-4"><div className="rounded-lg bg-muted/50 p-3"><MemoryStick className="mb-1 h-4 w-4" /><b>{server.swapTotalMb ? `${server.swapUsedPercent.toFixed(1)}% of ${(server.swapTotalMb / 1024).toFixed(1)} GB` : "Not configured"}</b><p className="text-muted-foreground">Swap usage</p></div><div className="rounded-lg bg-muted/50 p-3"><Network className="mb-1 h-4 w-4" /><b>{server.networkRxMbps.toFixed(2)} / {server.networkTxMbps.toFixed(2)} Mbps</b><p className="text-muted-foreground">Network receive / send</p></div><div className="rounded-lg bg-muted/50 p-3"><HardDrive className="mb-1 h-4 w-4" /><b>{server.diskReadMbps.toFixed(2)} / {server.diskWriteMbps.toFixed(2)} MB/s</b><p className="text-muted-foreground">Disk read / write</p></div><div className="rounded-lg bg-muted/50 p-3"><Activity className="mb-1 h-4 w-4" /><b>{formatUptime(server.uptimeSeconds)}</b><p className="text-muted-foreground">Host uptime</p></div></div>
    {serviceNames.length > 0 && <div className="mt-5"><h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Boxes className="h-4 w-4" />Configured services</h4><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{serviceNames.map(name => { const active = observed.get(name) === true; return <div key={name} className="flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs">{active ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" />}<span className="truncate font-mono" title={name}>{name}</span><span className={`ml-auto font-semibold ${active ? "text-success" : "text-destructive"}`}>{active ? "UP" : "DOWN"}</span></div>; })}</div></div>}
    {server.containerMetrics.length > 0 && <div className="mt-5"><h4 className="mb-2 text-sm font-semibold">Container resource ranking</h4><div className="overflow-x-auto rounded-lg border"><table className="w-full text-left text-xs"><thead className="bg-muted/50 text-muted-foreground"><tr><th className="px-3 py-2">Container</th><th className="px-3 py-2">CPU</th><th className="px-3 py-2">Memory</th><th className="px-3 py-2">Host RAM</th></tr></thead><tbody>{server.containerMetrics.slice(0, 12).map(container => <tr key={container.name} className="border-t"><td className="max-w-72 truncate px-3 py-2 font-mono" title={container.name}>{container.name}</td><td className="px-3 py-2">{container.cpuPercent.toFixed(2)}%</td><td className="px-3 py-2">{container.memoryMb.toFixed(0)} MB</td><td className="px-3 py-2">{server.memoryTotalMb ? (container.memoryMb * 100 / server.memoryTotalMb).toFixed(2) : "0.00"}%</td></tr>)}</tbody></table></div></div>}
  </section>;
}

export default function PlatformMonitoring() {
  return <PlatformShell><MonitoringContent /></PlatformShell>;
}

function MonitoringContent() {
  const { token } = usePlatformAdmin();
  const [showSettings, setShowSettings] = useState(false);
  const state = useLoader(useCallback(() => getPlatformMonitoring(token), [token]), EMPTY);
  const reload = state.reload;
  const refreshSeconds = state.data.monitoringPolicy.refreshSeconds;
  useEffect(() => { const id = window.setInterval(() => void reload(), Math.max(15, refreshSeconds) * 1000); return () => window.clearInterval(id); }, [reload, refreshSeconds]);
  const d = state.data; const u = d.saas.usage;
  const thresholdWarnings = d.infrastructure.servers.flatMap(server => {
    const p = d.monitoringPolicy.servers.find(x => x.name === server.name); if (!p || p.maintenanceMode || !server.reachable) return [];
    return [["CPU", server.cpuUsagePercent, p.cpuWarningPercent], ["memory", server.memoryUsedPercent, p.memoryWarningPercent], ["disk", server.diskUsedPercent, p.diskWarningPercent]]
      .filter(([, value, limit]) => Number(value) >= Number(limit)).map(([metric, value, limit]) => `${server.name}: ${metric} ${Number(value).toFixed(1)}% (warning ${limit}%)`);
  });
  return <div className="space-y-6">
    <ConsoleHeader title="SaaS server monitoring"
      description="Platform-wide infrastructure, API runtime, database health and tenant workload. Live server metrics refresh automatically."
      actions={<>
        <button className={smallButton} onClick={() => setShowSettings(v => !v)}><Settings2 className="h-4 w-4" />Configure</button>
        <button className={smallButton} onClick={() => void state.reload()}><RefreshCw className="h-4 w-4" />Refresh</button>
      </>} />
    <Notices error={state.error} notice="" />
    {showSettings && <MonitoringSettingsPanel token={token} close={() => setShowSettings(false)} saved={() => void state.reload()} />}
    {thresholdWarnings.length > 0 && <section className={`${panel} border-warning/40 p-4 text-sm text-warning-foreground`}><b>Configured capacity warnings</b><ul className="mt-2 list-disc pl-5">{thresholdWarnings.map(x => <li key={x}>{x}</li>)}</ul></section>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Servers online" value={`${d.infrastructure.servers.filter(s => s.reachable).length}/${d.infrastructure.servers.length || "—"}`} hint={`${d.infrastructure.activeAlerts.length} active infrastructure alerts`} tone={d.infrastructure.activeAlerts.length ? "text-warning-foreground" : "text-success"} /><StatCard label="Active tenants" value={d.saas.activeTenants} hint={`${d.saas.provisioningTenants} provisioning · ${d.saas.suspendedTenants} suspended · ${d.saas.failedTenants} failed`} /><StatCard label="Master database" value={d.masterDatabase.healthy ? "Healthy" : "Unavailable"} hint={`${d.masterDatabase.latencyMs.toFixed(1)} ms connectivity check`} tone={d.masterDatabase.healthy ? "text-success" : "text-destructive"} /><StatCard label="API working set" value={`${d.runtime.workingSetMb.toFixed(0)} MB`} hint={`${d.runtime.managedHeapMb.toFixed(0)} MB managed heap · ${d.runtime.threadCount} threads`} /></div>
    {d.infrastructure.activeAlerts.length > 0 && <section className={`${panel} border-warning/40 p-5`}><h2 className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-5 w-5 text-warning-foreground" />Active infrastructure alerts</h2><div className="mt-3 space-y-2">{d.infrastructure.activeAlerts.map((a, i) => <div key={`${a.name}-${i}`} className="rounded-lg border p-3 text-sm"><b>{a.summary || a.name}</b><p className="text-xs text-muted-foreground">{a.description}{a.instance ? ` · ${a.instance}` : ""}</p></div>)}</div></section>}
    <div className="grid gap-5 xl:grid-cols-2">{d.infrastructure.servers.map(s => <div key={s.name} className="min-w-0 space-y-5"><ServerPanel server={s} /><ServerDetails server={s} /></div>)}{state.loaded && d.infrastructure.servers.length === 0 && <section className={`${panel} p-6 text-sm text-muted-foreground`}>No servers are configured in Monitoring:Servers.</section>}</div>
    <div className="grid gap-5 lg:grid-cols-2"><section className={`${panel} p-5`}><h2 className="flex items-center gap-2 font-semibold"><Users className="h-5 w-5" />SaaS workload</h2>{u ? <div className="mt-4 grid grid-cols-2 gap-3 text-sm"><StatCard label="Students" value={u.activeStudents.toLocaleString("en-IN")} /><StatCard label="Staff" value={u.staff.toLocaleString("en-IN")} /><StatCard label="Sessions this month" value={u.sessionsMonth.toLocaleString("en-IN")} hint={`${u.sessionMinutesMonth.toLocaleString("en-IN")} live minutes`} /><StatCard label="Recordings this month" value={u.recordingsMonth.toLocaleString("en-IN")} hint={`${formatBytes(u.storageBytes)} tenant storage`} /></div> : <p className="mt-4 text-sm text-muted-foreground">No tenant usage snapshot is available yet.</p>}</section><section className={`${panel} p-5`}><h2 className="flex items-center gap-2 font-semibold"><Cpu className="h-5 w-5" />API runtime</h2><dl className="mt-4 grid grid-cols-2 gap-4 text-sm"><div><dt className="text-muted-foreground">Framework</dt><dd className="font-medium">{d.runtime.framework || "—"}</dd></div><div><dt className="text-muted-foreground">Process uptime</dt><dd className="font-medium">{formatUptime(d.runtime.processUptimeSeconds)}</dd></div><div><dt className="text-muted-foreground">Logical CPUs</dt><dd className="font-medium">{d.runtime.processorCount}</dd></div><div><dt className="text-muted-foreground">Threads</dt><dd className="font-medium">{d.runtime.threadCount}</dd></div><div><dt className="text-muted-foreground">Working set</dt><dd className="font-medium">{d.runtime.workingSetMb.toFixed(1)} MB</dd></div><div><dt className="text-muted-foreground">Managed heap</dt><dd className="font-medium">{d.runtime.managedHeapMb.toFixed(1)} MB</dd></div><div className="col-span-2"><dt className="text-muted-foreground">GC collections</dt><dd className="font-medium">Gen 0: {d.runtime.gcGen0} · Gen 1: {d.runtime.gcGen1} · Gen 2: {d.runtime.gcGen2}</dd></div></dl></section></div>
    <p className="text-xs text-muted-foreground">Last generated {d.generatedAtUtc ? new Date(d.generatedAtUtc).toLocaleString() : "—"}. Usage totals use the latest daily tenant snapshots and may exclude tenants whose collection has not completed.</p>
  </div>;
}
