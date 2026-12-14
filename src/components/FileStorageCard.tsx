import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { InlineAlert } from "@/components/InlineAlert";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { apiEnabled, userMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ApiStorageStatus, ApiStorageSync } from "@/api/storage";

/** The calls the card needs; the academy and the platform tenant page each supply their own (different URLs and auth). */
export interface FileStorageApi {
  status: () => Promise<ApiStorageStatus>;
  sync: (to: "local" | "s3") => Promise<ApiStorageSync>;
  setProvider: (provider: "S3" | "Local") => Promise<ApiStorageStatus>;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

/** Where this tenant's uploaded files live (S3 or the server's disk), with the sync buttons and safety checks. */
export function FileStorageCard({ api, canEdit }: { api: FileStorageApi; canEdit: boolean }) {
  const [status, setStatus] = useState<ApiStorageStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<"local" | "s3" | null>(null);
  const [switchTo, setSwitchTo] = useState<"S3" | "Local" | null>(null);
  const running = status?.sync?.running ?? false;

  useEffect(() => {
    if (!apiEnabled()) return;
    let cancelled = false;
    const load = () =>
      api.status()
        .then((s) => !cancelled && (setStatus(s), setError(null)))
        .catch((err) => !cancelled && setError(userMessage(err, "Couldn't load the storage status.")));
    load();
    // Poll while a sync runs so the progress moves on its own.
    const id = running ? setInterval(load, 2000) : undefined;
    return () => {
      cancelled = true;
      if (id) clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  if (!apiEnabled()) return null;

  async function sync(to: "local" | "s3") {
    setStarting(to);
    setError(null);
    try {
      const started = await api.sync(to);
      setStatus((s) => (s ? { ...s, sync: started } : s));
    } catch (err) {
      setError(userMessage(err, "Couldn't start the sync."));
    } finally {
      setStarting(null);
    }
  }

  async function switchProvider(provider: "S3" | "Local") {
    setError(null);
    try {
      setStatus(await api.setProvider(provider));
      setSwitchTo(null);
    } catch (err) {
      setError(userMessage(err, "Couldn't switch file storage."));
      setSwitchTo(null);
    }
  }

  const s = status?.sync;
  const done = s ? s.copied + s.skipped + s.failed : 0;
  const percent = s && s.total > 0 ? Math.round((done / s.total) * 100) : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>File storage</CardTitle>
        <CardDescription>
          Uploaded resources and class presentations are stored in{" "}
          <span className="font-semibold text-foreground">{status ? (status.provider === "Local" ? "this server's disk" : "S3 (object storage)") : "…"}</span>.
          New uploads go there. Files already uploaded keep opening from wherever they are; use Sync to copy them
          across. Sync only copies — nothing is ever deleted — and files already copied are skipped, so it's safe to run
          again.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {status && (
          <p className="text-sm text-muted-foreground">
            On this server: {status.localFileCount} file{status.localFileCount === 1 ? "" : "s"} ({formatBytes(status.localBytes)})
            {status.localFreeBytes != null && ` · ${formatBytes(status.localFreeBytes)} free on the disk`}
            {!status.s3Configured && " · S3 isn't set up on this server, so there's nothing to sync with."}
          </p>
        )}
        {status && status.portalFiles > 0 && (() => {
          const missing = status.portalFiles - status.portalFilesOnServer;
          if (missing === 0) {
            return (
              <p className="text-sm font-medium text-success">
                Ready: all {status.portalFiles} files the portal uses are on this server.
              </p>
            );
          }
          return (
            <p className={cn("text-sm font-medium", status.provider === "Local" && !status.s3Configured ? "text-destructive" : "text-warning-foreground")}>
              {missing} of the {status.portalFiles} files the portal uses {missing === 1 ? "is" : "are"} not on this server yet
              {status.provider === "Local"
                ? status.s3Configured
                  ? " — they're opened from S3 for now. Run Sync S3 → this server to bring them over."
                  : " — and S3 isn't set up, so they can't be opened. Copy them to this server."
                : " — run Sync S3 → this server before switching to local storage."}
            </p>
          );
        })()}
        {status?.localFolderMounted === false && (
          <InlineAlert variant="error" bordered>
            The storage folder on this server ({status.localPath}) isn't connected to the server's disk, so files kept there
            would be lost on the next deploy. Syncing to this server is blocked until it is mounted
            {status.provider === "Local" && " — and new uploads are at risk right now"}.
          </InlineAlert>
        )}

        {status && (
          <div className="flex flex-col gap-2">
            <Label>Store new files in</Label>
            <div className="inline-flex w-fit rounded-lg border border-border p-1" role="radiogroup" aria-label="Store new files in">
              {(["S3", "Local"] as const).map((option) => {
                const active = status.provider === option;
                const unavailable = option === "S3" ? !status.s3Configured : status.localFolderMounted === false;
                return (
                  <Button
                    key={option}
                    size="sm"
                    variant={active ? "default" : "ghost"}
                    role="radio"
                    aria-checked={active}
                    disabled={!canEdit || active || unavailable || running}
                    onClick={() => setSwitchTo(option)}
                  >
                    {option === "S3" ? "S3 (object storage)" : "This server's disk"}
                  </Button>
                );
              })}
            </div>
            {!status.s3Configured && (
              <p className="text-xs text-muted-foreground">S3 isn't set up on this server, so files can only be kept on its disk.</p>
            )}
          </div>
        )}

        {canEdit && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={() => sync("local")} disabled={running || starting !== null || !status?.s3Configured}>
              {starting === "local" ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Sync S3 → this server
            </Button>
            <Button variant="outline" onClick={() => sync("s3")} disabled={running || starting !== null || !status?.s3Configured}>
              {starting === "s3" ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Sync this server → S3
            </Button>
          </div>
        )}

        {s && (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <p className="font-medium text-foreground">
              {s.running ? "Syncing" : "Last sync"}: {s.to === "local" ? "S3 → this server" : "this server → S3"}
              {s.running && s.total > 0 && ` — ${done} of ${s.total} (${percent}%)`}
            </p>
            {s.running && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-label={`${percent}% done`}>
                <div className="h-full bg-primary transition-all" style={{ width: `${percent}%` }} />
              </div>
            )}
            {!s.running && !s.error && (
              <p className={s.failed === 0 ? "font-medium text-success" : "font-medium text-destructive"}>
                {s.copied} copied ({formatBytes(s.copiedBytes)}), {s.skipped} already there, {s.failed} failed
                {s.failed === 0 ? " — all files are in place." : "."}
              </p>
            )}
            {s.ignored > 0 && (
              <p className="text-xs text-muted-foreground">
                {s.ignored} other item{s.ignored === 1 ? "" : "s"} in S3 {s.ignored === 1 ? "isn't" : "aren't"} used by this site
                (such as class recordings, or the other site's uploads when UAT and live share a bucket) and{" "}
                {s.ignored === 1 ? "was" : "were"} left where {s.ignored === 1 ? "it is" : "they are"}.
              </p>
            )}
            {s.error && <p className="font-medium text-destructive">{s.error}</p>}
            {s.failedFiles.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-muted-foreground">
                {s.failedFiles.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {error && <p className="text-sm font-medium text-destructive">{error}</p>}
      </CardContent>
      <ConfirmDialog
        open={switchTo !== null}
        onOpenChange={(open) => !open && setSwitchTo(null)}
        title={switchTo === "Local" ? "Store new files on this server?" : "Store new files in S3?"}
        description={
          <>
            New uploads will go to {switchTo === "Local" ? "this server's disk" : "S3"} straight away. Files already
            uploaded stay where they are and keep opening — nothing is moved or deleted. To copy them across, press{" "}
            {switchTo === "Local" ? "Sync S3 → this server" : "Sync this server → S3"} afterwards.
          </>
        }
        confirmLabel="Switch"
        onConfirm={() => (switchTo ? switchProvider(switchTo) : undefined)}
      />
    </Card>
  );
}
