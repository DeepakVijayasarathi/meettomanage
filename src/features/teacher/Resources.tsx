import { compareNames } from "@/lib/naturalOrder";
import { INITIALS_TEXT, initialsStyle } from "@/lib/initialsColor";
import { useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronRight, Download, Eye, EyeOff, FileText, Check, Folder, FolderOpen, Loader2, Upload, Video } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { FileDropzone } from "@/components/FileDropzone";
import { InlineAlert } from "@/components/InlineAlert";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { RESOURCES } from "@/data/resources";
import { BATCHES, getBatchById } from "@/data/batches";
import { CHART_PALETTE } from "@/lib/roles";
import { cn, formatDate } from "@/lib/utils";
import { apiEnabled, userMessage } from "@/lib/api";
import { useApiData } from "@/api/hooks";
import {
  downloadMyResource,
  listMyResourceFolders,
  listMyResources,
  openResourceInViewer,
  uploadMyResource,
  viewerKind,
  type ApiResource,
  type ApiTeacherResourceFolder,
  type ApiResourceType,
} from "@/api/resources";
import { listMySessions } from "@/api/sessions";
import type { Resource } from "@/types";

const TEACHER_ID = "t-1";

/** Normalized shape the screen renders, unified across demo mock and API. */
interface ViewResource {
  id: string;
  title: string;
  // "other" only ever comes from reading the API's generic ResourceType.Other back —
  // it doesn't mean "recording" (see TYPE_FROM_API below), so it's kept out of the
  // shared Resource["type"] union rather than mislabeled as one of its real members.
  type: Resource["type"] | "other";
  batchName: string;
  uploadedOn: string;
  downloadable: boolean;
  folderId: string | null;
  mimeType: string | null;
  /** API mode: visibility is granted per parent, not one flag — undefined means "managed per parent," not hidden. */
  visibleToParents?: boolean;
  sizeLabel?: string;
}

interface BatchOption {
  id: string;
  name: string;
}

const TYPE_META: Record<Resource["type"] | "other", { label: string; icon: typeof BookOpen; hex: string }> = {
  book: { label: "Book", icon: BookOpen, hex: CHART_PALETTE[0] },
  worksheet: { label: "Worksheet", icon: FileText, hex: CHART_PALETTE[3] },
  recording: { label: "Recording", icon: Video, hex: CHART_PALETTE[4] },
  other: { label: "Document", icon: FileText, hex: CHART_PALETTE[2] },
};

// Frontend type -> API ResourceType (recordings live in SessionRecordings; upload generic as Other)
const API_TYPE: Record<Resource["type"], ApiResourceType> = {
  book: "ReadingBook",
  worksheet: "Worksheet",
  recording: "Other",
};

// The backend's ResourceType enum has no dedicated "recording" value — uploads made here as
// "recording" round-trip as generic "Other", same as any other non-book/worksheet upload. So
// reading "Other" back can't assume it was a recording; it's shown as a neutral "Document"
// instead of claiming a type the API never actually confirmed.
const TYPE_FROM_API: Record<ApiResourceType, Resource["type"] | "other"> = {
  ReadingBook: "book",
  Worksheet: "worksheet",
  Other: "other",
};

function formatSize(bytes: number | null): string | undefined {
  if (bytes == null) return undefined;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function apiToView(r: ApiResource): ViewResource {
  return {
    id: r.id,
    title: r.title,
    type: TYPE_FROM_API[r.type],
    batchName: r.batchName ?? "General",
    uploadedOn: r.createdAtUtc.slice(0, 10),
    downloadable: r.isDownloadable,
    folderId: r.folderId,
    mimeType: r.mimeType,
    // Real visibility is granted per parent (admin's Resource Access grants), not one
    // flag on the resource — leave unknown here rather than claim every parent sees it.
    visibleToParents: undefined,
    sizeLabel: formatSize(r.fileSizeBytes),
  };
}

export default function TeacherResources() {
  const { toast } = useToast();
  const usingApi = apiEnabled();

  // Demo roster (mock) — filtered to this teacher's batches.
  const demoBatches = BATCHES.filter((b) => b.teacherId === TEACHER_ID);
  const demoBatchIds = demoBatches.map((b) => b.id);
  const demoView: ViewResource[] = RESOURCES.filter((r) => r.batchId && demoBatchIds.includes(r.batchId)).map((r) => ({
    id: r.id,
    title: r.title,
    type: r.type,
    batchName: r.batchId ? getBatchById(r.batchId)?.name ?? "General" : "General",
    uploadedOn: r.uploadedOn,
    downloadable: r.downloadable,
    folderId: r.folderId ?? null,
    mimeType: null,
    visibleToParents: r.visibleToParents,
    sizeLabel: r.sizeLabel,
  }));

  // Real resources for the signed-in teacher's batches.
  const { data: apiResources, loading, error, reload } = useApiData<ApiResource[]>(
    () => listMyResources(),
    []
  );
  const { data: apiFolders, loading: foldersLoading, error: foldersError } = useApiData<ApiTeacherResourceFolder[]>(
    () => listMyResourceFolders(),
    []
  );
  // The teacher's batches (for the upload dropdown) are derived from their sessions.
  const { data: apiSessions } = useApiData(() => listMySessions(), []);

  const [localAdds, setLocalAdds] = useState<ViewResource[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<Resource["type"]>("worksheet");
  // Multi-batch visibility: the teacher chooses which of their batches see this material.
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  // Set once the user has tried to upload with a required field missing -- gates the
  // per-field error messages below so they don't show up before the user has interacted.
  const [uploadAttempted, setUploadAttempted] = useState(false);

  const batchOptions: BatchOption[] = useMemo(() => {
    if (!usingApi) return demoBatches.map((b) => ({ id: b.id, name: b.name }));
    const seen = new Map<string, string>();
    for (const s of apiSessions) {
      if (s.batchId && s.batchName && !seen.has(s.batchId)) seen.set(s.batchId, s.batchName);
    }
    return [...seen].map(([id, name]) => ({ id, name }));
  }, [usingApi, apiSessions, demoBatches]);

  const resources: ViewResource[] = usingApi
    ? [...localAdds, ...apiResources.map(apiToView)]
    : [...localAdds, ...demoView];
  const folders = usingApi ? apiFolders : [];
  const folderById = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders]);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const folderChain = useMemo(() => {
    const chain: ApiTeacherResourceFolder[] = [];
    let cursor = currentFolderId ? folderById.get(currentFolderId) : undefined;
    while (cursor && chain.length < 20) {
      chain.unshift(cursor);
      cursor = cursor.parentFolderId ? folderById.get(cursor.parentFolderId) : undefined;
    }
    return chain;
  }, [currentFolderId, folderById]);
  const subfolders = useMemo(
    () => folders
      .filter((folder) => (folder.parentFolderId && folderById.has(folder.parentFolderId) ? folder.parentFolderId : null) === currentFolderId)
      .sort((a, b) => compareNames(a.name, b.name)),
    [currentFolderId, folderById, folders]
  );
  const filesHere = useMemo(
    () => resources.filter((resource) => (resource.folderId && folderById.has(resource.folderId) ? resource.folderId : null) === currentFolderId),
    [currentFolderId, folderById, resources]
  );

  useEffect(() => {
    if (currentFolderId && !folderById.has(currentFolderId)) setCurrentFolderId(null);
  }, [currentFolderId, folderById]);

  // Nothing is pre-picked unless there's only one batch to choose: a silently pre-selected first
  // batch got toggled OFF when the teacher tapped it, leaving none selected and Upload disabled
  // (reported as "one batch won't save, two batches will").
  const defaultBatchIds = useMemo(() => (batchOptions.length === 1 ? [batchOptions[0].id] : []), [batchOptions]);

  useEffect(() => {
    // Keep the same array when there's nothing to pre-pick: swapping one empty array for a new
    // one re-renders, and when the batch list is rebuilt each render that looped forever.
    setSelectedBatchIds((prev) => (prev.length > 0 || defaultBatchIds.length === 0 ? prev : defaultBatchIds));
  }, [defaultBatchIds]);

  function toggleBatch(id: string) {
    setSelectedBatchIds((prev) => (prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id]));
  }

  useEffect(() => {
    if (!confirmation) return;
    const timer = setTimeout(() => setConfirmation(null), 5000);
    return () => clearTimeout(timer);
  }, [confirmation]);

  function resetUploadForm() {
    setTitle("");
    setType("worksheet");
    setSelectedBatchIds(defaultBatchIds);
    setFile(null);
    setUploadError(null);
    setUploadAttempted(false);
  }

  async function handleUpload() {
    setUploadAttempted(true);
    if (!title.trim() || selectedBatchIds.length === 0) return;
    const batchLabel = batchOptions
      .filter((b) => selectedBatchIds.includes(b.id))
      .map((b) => b.name)
      .join(", ");

    if (usingApi) {
      if (!file) {
        setUploadError("Please choose a file to upload.");
        return;
      }
      setSubmitting(true);
      setUploadError(null);
      try {
        await uploadMyResource(file, {
          title: title.trim(),
          type: API_TYPE[type],
          batchIds: selectedBatchIds,
          isDownloadable: type === "worksheet",
        });
        setConfirmation(`"${title.trim()}" uploaded — visible to ${batchLabel}.`);
        setUploadOpen(false);
        resetUploadForm();
        reload();
        toast({ variant: "success", title: "Resource uploaded", description: `Visible to ${batchLabel}.` });
      } catch (e) {
        const message = userMessage(e, "Upload failed. Please try again.");
        setUploadError(message);
        toast({ variant: "error", title: "Upload failed", description: message });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Demo mode: optimistic local add, not persisted.
    const newResource: ViewResource = {
      id: `r-new-${Date.now()}`,
      title: title.trim(),
      type,
      batchName: batchLabel || "General",
      uploadedOn: "2026-07-09",
      downloadable: type !== "recording",
      visibleToParents: false,
      sizeLabel: file ? "New upload" : undefined,
      folderId: null,
      mimeType: null,
    };
    setLocalAdds((prev) => [newResource, ...prev]);
    setConfirmation(`"${newResource.title}" uploaded — pending admin visibility review. (Demo only — not persisted.)`);
    setUploadOpen(false);
    resetUploadForm();
  }

  async function handleDownload(resource: ViewResource) {
    if (!usingApi) {
      setDownloadingId(resource.id);
      setTimeout(() => setDownloadingId(null), 1600);
      return;
    }
    setDownloadingId(resource.id);
    try {
      await downloadMyResource(resource.id, resource.title);
    } catch (e) {
      // The upload dialog is very likely closed at this point (downloads are triggered
      // from the resource grid, not the dialog) — uploadError's paragraph only renders
      // inside that dialog, so a failure here needs its own visible feedback: a toast.
      const message = userMessage(e, "Download failed. Please try again.");
      toast({ variant: "error", title: "Download failed", description: message });
    } finally {
      setDownloadingId(null);
    }
  }

  function handleOpen(resource: ViewResource) {
    if (!usingApi || !viewerKind(resource)) return;
    if (!openResourceInViewer(resource)) {
      toast({ variant: "error", title: "Couldn't open the file", description: "Allow pop-ups for this site, then try again." });
    }
  }

  return (
    <div>
      <PageHeader
        title="Resources"
        description="Books, worksheets and recordings tied to your batches."
        actions={
          <Dialog
            open={uploadOpen}
            onOpenChange={(open) => {
              setUploadOpen(open);
              if (!open) resetUploadForm();
            }}
          >
            {usingApi && batchOptions.length === 0 ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>
                    <Button disabled>
                      <Upload className="h-4 w-4" /> Upload resource
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>You have no batches assigned yet.</TooltipContent>
              </Tooltip>
            ) : (
              <Button onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" /> Upload resource
              </Button>
            )}
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Upload a resource</DialogTitle>
                <DialogDescription>Share a book, worksheet or recording with one of your batches. Visibility to parents is admin-controlled.</DialogDescription>
              </DialogHeader>

              <div className="flex flex-col gap-4">
                <FileDropzone label="Drag & drop or click to upload" onFile={(f) => setFile(f)} />
                {uploadAttempted && usingApi && !file && (
                  <p role="alert" className="text-xs text-destructive">Please choose a file to upload.</p>
                )}

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="resource-title">
                    Title <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="resource-title"
                    placeholder="e.g. Blending Sounds Worksheet — Week 4"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    aria-invalid={uploadAttempted && !title.trim()}
                  />
                  {uploadAttempted && !title.trim() && (
                    <p role="alert" className="text-xs text-destructive">Title is required.</p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="resource-type-select">Type</Label>
                    <Select value={type} onValueChange={(v) => setType(v as Resource["type"])}>
                      <SelectTrigger id="resource-type-select">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="book">Book</SelectItem>
                        <SelectItem value="worksheet">Worksheet</SelectItem>
                        <SelectItem value="recording">Recording</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label id="resource-visible-batches-label">
                      Visible to batches <span className="text-destructive">*</span>
                    </Label>
                    <div role="group" aria-labelledby="resource-visible-batches-label" className="flex flex-wrap gap-1.5">
                      {batchOptions.map((b) => (
                        <Button
                          key={b.id}
                          type="button"
                          variant="pill"
                          size="pill"
                          aria-pressed={selectedBatchIds.includes(b.id)}
                          onClick={() => toggleBatch(b.id)}
                        >
                          {selectedBatchIds.includes(b.id) && <Check className="h-3 w-3" />}
                          {b.name}
                        </Button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">Pick one or more batches — the material shows only to those batches.</p>
                    {uploadAttempted && selectedBatchIds.length === 0 && (
                      <p role="alert" className="text-xs text-destructive">Select at least one batch.</p>
                    )}
                  </div>
                </div>

                <p className="text-xs text-muted-foreground">
                  Fields marked <span className="text-destructive">*</span> are required before you can upload.
                </p>
                {uploadError && <p className="text-sm font-medium text-destructive">{uploadError}</p>}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setUploadOpen(false)}>
                  Cancel
                </Button>
                <Button disabled={submitting} onClick={handleUpload}>
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {submitting ? "Uploading…" : "Upload"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      {confirmation && (
        <InlineAlert variant="success" bordered className="mb-5">
          {confirmation}
        </InlineAlert>
      )}

      {usingApi && error && (
        <InlineAlert variant="error" bordered className="mb-5">
          Couldn't load your resources: {error}
        </InlineAlert>
      )}
      {usingApi && foldersError && (
        <InlineAlert variant="error" bordered className="mb-5">
          Couldn't load your folder structure: {foldersError}
        </InlineAlert>
      )}

      {usingApi && (loading || foldersLoading) ? (
        <p className="text-sm text-muted-foreground">Loading your resources…</p>
      ) : resources.length === 0 && folders.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="No resources yet"
          description="Resources uploaded by you or the admin team for your batches will appear here."
        />
      ) : (
        <>
          <nav className="mb-4 flex flex-wrap items-center gap-1 text-sm" aria-label="Folder path">
            <button type="button" className="rounded px-1 font-medium hover:bg-muted" onClick={() => setCurrentFolderId(null)}>
              All resources
            </button>
            {folderChain.map((folder) => (
              <span key={folder.id} className="flex items-center gap-1">
                <ChevronRight className="h-3 w-3" aria-hidden />
                <button type="button" className="rounded px-1 font-medium hover:bg-muted" onClick={() => setCurrentFolderId(folder.id)}>
                  {folder.name}
                </button>
              </span>
            ))}
          </nav>
          {subfolders.length === 0 && filesHere.length === 0 ? (
            <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              {currentFolderId ? "This folder is empty." : "No resources are available to you yet."}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {subfolders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setCurrentFolderId(folder.id)}
                  className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/50 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Folder className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{folder.name}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
                </button>
              ))}
              {filesHere.map((resource) => {
                const meta = TYPE_META[resource.type];
                const Icon = meta.icon;
                return (
                  <Card key={resource.id} className="flex flex-col transition-shadow hover:shadow-pop">
                    <CardHeader className="flex-row items-start gap-3 space-y-0">
                      <span
                        className={cn(INITIALS_TEXT, "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl")}
                        style={initialsStyle(meta.hex, "1A")}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <CardTitle className="text-sm leading-snug">{resource.title}</CardTitle>
                        <p className="mt-1 text-xs text-muted-foreground">{resource.batchName}</p>
                      </div>
                    </CardHeader>
                    <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{meta.label}</Badge>
                        {resource.visibleToParents === undefined ? (
                          <Badge variant="outline" className="gap-1">
                            <Eye className="h-3 w-3" /> Visibility managed by admin
                          </Badge>
                        ) : (
                          <Badge variant={resource.visibleToParents ? "success" : "muted"} className="gap-1">
                            {resource.visibleToParents ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                            {resource.visibleToParents ? "Visible to parents" : "Hidden from parents"}
                          </Badge>
                        )}
                        <Badge variant={resource.downloadable ? "secondary" : "muted"}>
                          {resource.downloadable ? "Downloadable" : "View only"}
                        </Badge>
                      </div>

                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Uploaded {formatDate(resource.uploadedOn, "short")}</span>
                        {resource.sizeLabel && <span>{resource.sizeLabel}</span>}
                      </div>

                      <div className="flex gap-2">
                        {usingApi && viewerKind(resource) && (
                          <Button size="sm" variant="outline" className="flex-1" onClick={() => handleOpen(resource)}>
                            <Eye className="h-3.5 w-3.5" /> Open
                          </Button>
                        )}
                        {resource.downloadable ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="flex-1"
                            disabled={downloadingId === resource.id}
                            onClick={() => handleDownload(resource)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            {downloadingId === resource.id ? "Downloading…" : "Download"}
                          </Button>
                        ) : !usingApi || !viewerKind(resource) ? (
                          <Button size="sm" variant="outline" className="flex-1" disabled>
                            {resource.type === "recording" ? "Preview unavailable" : "View only"}
                          </Button>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      <p className={cn("mt-6 text-xs text-muted-foreground")}>
        Only admins can toggle parent visibility or downloadability for a resource. Contact the academic coordinator to request a change.
      </p>
    </div>
  );
}
