import { inNameOrder } from "@/lib/naturalOrder";
import { ApiError, apiFetch, readProblemMessage, tenantFileFetch } from "@/lib/api";
import type { Resource } from "@/types";
import { fileNameFor, isInlineViewable } from "@/lib/fileName";

export type ApiResourceType = "ReadingBook" | "Worksheet" | "Other";

export interface ApiResource {
  id: string;
  title: string;
  type: ApiResourceType;
  mimeType: string | null;
  fileSizeBytes: number | null;
  courseId: string | null;
  batchId: string | null;
  batchName: string | null;
  folderId: string | null;
  isDownloadable: boolean;
  description: string | null;
  createdAtUtc: string;
}

const TYPE_FROM_API: Record<ApiResourceType, Resource["type"]> = {
  ReadingBook: "book",
  Worksheet: "worksheet",
  // Recordings live in SessionRecordings; generic uploads render with the recording icon
  Other: "recording",
};

function formatSize(bytes: number | null): string | undefined {
  if (bytes == null) return undefined;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function toFrontendResource(resource: ApiResource): Resource {
  return {
    id: resource.id,
    title: resource.title,
    type: TYPE_FROM_API[resource.type],
    // No per-resource category in the live API — batchName (below) is what's actually
    // real and displayed instead; courseCategory stays undefined here rather than a lie.
    batchId: resource.batchId ?? undefined,
    courseId: resource.courseId ?? undefined,
    folderId: resource.folderId ?? undefined,
    batchName: resource.batchName ?? undefined,
    mimeType: resource.mimeType ?? undefined,
    uploadedOn: resource.createdAtUtc.slice(0, 10),
    downloadable: resource.isDownloadable,
    // Real visibility is per-parent (ResourceAccess grants), not one flag on the
    // resource — leaving this undefined rather than claiming a value we don't have.
    visibleToParents: undefined,
    sizeLabel: formatSize(resource.fileSizeBytes),
  };
}

/** Removes a file from Content and Resources (and every parent/batch grant on it). */
export async function deleteResource(id: string): Promise<void> {
  await apiFetch<void>(`/api/resources/${id}`, { method: "DELETE" });
}

/** Files a registered class recording into a Content and Resources folder by reference (no copy). */
export async function addRecordingToResources(recordingId: string, folderId: string | null, title?: string): Promise<ApiResource> {
  return apiFetch<ApiResource>("/api/resources/from-recording", {
    method: "POST",
    body: JSON.stringify({ recordingId, folderId, title: title?.trim() || null }),
  });
}

export async function listResources(type?: ApiResourceType): Promise<ApiResource[]> {
  const query = type ? `?type=${type}` : "";
  return inNameOrder(await apiFetch<ApiResource[]>(`/api/resources${query}`), (r) => r.title);
}

/** Teacher portal: resources tied to the signed-in teacher's own batches. */
export async function listMyResources(type?: ApiResourceType): Promise<ApiResource[]> {
  const query = type ? `?type=${type}` : "";
  return inNameOrder(await apiFetch<ApiResource[]>(`/api/resources/mine${query}`), (r) => r.title);
}

/** Teacher portal: upload a resource to one of the teacher's own batches. */
export async function uploadMyResource(
  file: File,
  metadata: { title: string; type: ApiResourceType; batchIds: string[]; isDownloadable?: boolean; description?: string }
): Promise<ApiResource> {
  const form = new FormData();
  form.set("file", file);
  form.set("Title", metadata.title);
  form.set("Type", metadata.type);
  // Multi-batch visibility: the teacher chooses which batch(es) see the material.
  metadata.batchIds.forEach((id) => form.append("BatchIds", id));
  if (metadata.batchIds[0]) form.set("BatchId", metadata.batchIds[0]);
  form.set("IsDownloadable", String(metadata.isDownloadable ?? false));
  if (metadata.description) form.set("Description", metadata.description);
  return apiFetch<ApiResource>("/api/resources/mine", { method: "POST", body: form });
}

/**
 * Staff (Admin / Sub Admin / Admission with Content Access): opens a resource in a new browser tab so
 * it can be looked at without being saved first. The tab is opened synchronously (a popup blocker
 * only allows that inside the click) and filled once the file has been fetched. A PDF, image, video,
 * audio or text file is shown in a page titled with the resource's own name — a bare blob URL would
 * title the tab with a random id. Anything else (Word, PowerPoint, ...) is saved under its proper
 * name instead, as is everything when the browser refused the new tab.
 */
export async function openResourceInNewTab(id: string, title: string): Promise<void> {
  const tab = window.open("", "_blank");
  try {
    // Preferred: a short-lived direct link, so the browser streams the file itself instead of
    // this page first downloading all of it (a big PDF left the new tab blank for minutes).
    try {
      const view = await apiFetch<{ url: string | null }>(`/api/resources/${id}/view-url`);
      if (view.url && /^https?:\/\//i.test(view.url)) {
        if (tab) tab.location.href = view.url;
        else window.open(view.url, "_blank", "noopener");
        return;
      }
    } catch {
      // fall through to the download-and-show path below
    }

    const response = await tenantFileFetch(`/api/resources/${id}/download`);
    if (!response.ok) throw new ApiError(response.status, await readProblemMessage(response));

    // A class recording filed into Resources by reference answers with its own https URL
    // instead of file bytes — just point the tab at it.
    if (response.headers.get("content-type")?.includes("application/json")) {
      const body = (await response.clone().json().catch(() => null)) as { externalUrl?: string } | null;
      if (body?.externalUrl && /^https?:\/\//i.test(body.externalUrl)) {
        if (tab) tab.location.href = body.externalUrl;
        else window.open(body.externalUrl, "_blank", "noopener");
        return;
      }
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    // Long enough for the new tab to load the blob before it is released.
    window.setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);

    if (tab && isInlineViewable(blob.type)) {
      const doc = tab.document;
      doc.title = title;
      doc.body.style.margin = "0";
      const frame = doc.createElement("iframe");
      frame.src = url;
      frame.title = title;
      frame.style.cssText = "border:0;display:block;width:100vw;height:100vh";
      doc.body.replaceChildren(frame);
      return;
    }

    tab?.close();
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileNameFor(title, blob.type);
    anchor.click();
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** Staff: saves a copy of a resource to the computer, under its title. */
export async function downloadResource(id: string, title: string): Promise<void> {
  const response = await tenantFileFetch(`/api/resources/${id}/download`);
  if (!response.ok) throw new ApiError(response.status, await readProblemMessage(response));

  // A class recording filed into Resources by reference is a link, not a file of ours to save.
  if (response.headers.get("content-type")?.includes("application/json")) {
    const body = (await response.clone().json().catch(() => null)) as { externalUrl?: string } | null;
    if (body?.externalUrl && /^https?:\/\//i.test(body.externalUrl)) {
      window.open(body.externalUrl, "_blank", "noopener");
      return;
    }
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileNameFor(title, blob.type);
  anchor.click();
  // Not at once: some browsers start reading the file after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Teacher portal: download a resource the teacher owns. */
export async function downloadMyResource(id: string, fallbackName: string): Promise<void> {
  const response = await tenantFileFetch(`/api/resources/${id}/mine/download`);
  if (!response.ok) throw new ApiError(response.status, await readProblemMessage(response));

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileNameFor(fallbackName, blob.type);
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function uploadResource(
  file: File,
  metadata: {
    title: string;
    type: ApiResourceType;
    courseId?: string;
    batchId?: string;
    folderId?: string;
    isDownloadable?: boolean;
    description?: string;
  }
): Promise<ApiResource> {
  const form = new FormData();
  form.set("file", file);
  form.set("Title", metadata.title);
  form.set("Type", metadata.type);
  if (metadata.folderId) form.set("FolderId", metadata.folderId);
  if (metadata.courseId) form.set("CourseId", metadata.courseId);
  if (metadata.batchId) form.set("BatchId", metadata.batchId);
  form.set("IsDownloadable", String(metadata.isDownloadable ?? false));
  if (metadata.description) form.set("Description", metadata.description);
  return apiFetch<ApiResource>("/api/resources", { method: "POST", body: form });
}

/** Files above this go straight from the browser to storage in parts instead of through the API (which caps uploads at 100 MB). */
export const LARGE_UPLOAD_THRESHOLD_BYTES = 90 * 1024 * 1024;

export const needsLargeUpload = (file: File) => file.size > LARGE_UPLOAD_THRESHOLD_BYTES;

interface StartedLargeUpload {
  key: string;
  uploadId: string;
  partSizeBytes: number;
  totalParts: number;
}

const PART_URL_BATCH = 20;
const PARALLEL_PARTS = 3;
const PART_ATTEMPTS = 3;

/** PUTs one part to its presigned URL (XHR, not fetch, for upload progress) and returns the ETag storage assigns it. */
function putPart(url: string, blob: Blob, onLoaded: (loadedBytes: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => onLoaded(e.loaded);
    xhr.onerror = () => reject(new Error("The upload connection failed."));
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Storage rejected part of the upload (HTTP ${xhr.status}).`));
        return;
      }
      const eTag = xhr.getResponseHeader("ETag");
      if (!eTag) {
        // Uploaded fine, but the browser isn't allowed to read the ETag back -- a bucket CORS setting.
        reject(new Error("Storage isn't set up to accept uploads from this site yet (CORS must expose the ETag header)."));
        return;
      }
      resolve(eTag);
    };
    xhr.send(blob);
  });
}

/**
 * Multi-GB upload: the file is cut into 64 MB parts and each is PUT directly to object storage via a
 * short-lived presigned URL (three at a time, each retried), so nothing large passes through the API.
 * Then the server stitches the parts together and creates the resource. `onProgress` gets 0..1.
 */
export async function uploadLargeResource(
  file: File,
  metadata: {
    title: string;
    type: ApiResourceType;
    courseId?: string;
    batchId?: string;
    folderId?: string;
    isDownloadable?: boolean;
    description?: string;
  },
  onProgress?: (fraction: number) => void
): Promise<ApiResource> {
  const started = await apiFetch<StartedLargeUpload>("/api/resources/uploads", {
    method: "POST",
    body: JSON.stringify({ fileName: file.name, contentType: file.type || null, sizeBytes: file.size }),
  });

  const loadedByPart = new Map<number, number>();
  const report = () => {
    let total = 0;
    loadedByPart.forEach((v) => (total += v));
    onProgress?.(Math.min(1, total / file.size));
  };
  const parts: { partNumber: number; eTag: string }[] = [];

  try {
    for (let first = 1; first <= started.totalParts; first += PART_URL_BATCH) {
      const numbers = Array.from({ length: Math.min(PART_URL_BATCH, started.totalParts - first + 1) }, (_, i) => first + i);
      const urls = await apiFetch<{ partNumber: number; url: string }[]>("/api/resources/uploads/parts", {
        method: "POST",
        body: JSON.stringify({ key: started.key, uploadId: started.uploadId, partNumbers: numbers }),
      });

      const queue = [...urls];
      const worker = async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          const begin = (next.partNumber - 1) * started.partSizeBytes;
          const blob = file.slice(begin, Math.min(begin + started.partSizeBytes, file.size));
          let lastError: unknown;
          for (let attempt = 1; attempt <= PART_ATTEMPTS; attempt++) {
            try {
              const eTag = await putPart(next.url, blob, (loaded) => {
                loadedByPart.set(next!.partNumber, loaded);
                report();
              });
              loadedByPart.set(next.partNumber, blob.size);
              report();
              parts.push({ partNumber: next.partNumber, eTag });
              lastError = undefined;
              break;
            } catch (err) {
              lastError = err;
              loadedByPart.set(next.partNumber, 0);
            }
          }
          if (lastError) throw lastError;
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL_PARTS, urls.length) }, worker));
    }

    return await apiFetch<ApiResource>("/api/resources/uploads/complete", {
      method: "POST",
      body: JSON.stringify({
        ...metadata,
        contentType: file.type || null,
        key: started.key,
        uploadId: started.uploadId,
        parts,
      }),
    });
  } catch (err) {
    // Leave no orphaned parts (which storage would keep billing for).
    await apiFetch<void>("/api/resources/uploads/abort", {
      method: "POST",
      body: JSON.stringify({ key: started.key, uploadId: started.uploadId }),
    }).catch(() => undefined);
    throw err;
  }
}

/** Admin console: toggle whether a resource is downloadable (books stay view-only server-side regardless). */
export async function updateResource(id: string, isDownloadable: boolean): Promise<ApiResource> {
  return apiFetch<ApiResource>(`/api/resources/${id}`, {
    method: "PUT",
    body: JSON.stringify({ isDownloadable }),
  });
}

/** True when a resource can be loaded straight into the class Slides tab (PDF only). */
export function isPresentablePdf(resource: Pick<ApiResource, "mimeType" | "title">): boolean {
  return resource.mimeType === "application/pdf" || /\.pdf$/i.test(resource.title);
}

/**
 * Classroom "Present from Resources": fetches a resource's bytes as a File so it can go through the
 * same upload path as a deck picked from the computer. Teachers use their own-batch endpoint (so
 * they can only ever load what they have access to); staff use the staff endpoint.
 */
export async function fetchResourceAsFile(id: string, title: string, asTeacher: boolean): Promise<File> {
  const path = asTeacher ? `/api/resources/${id}/mine/download` : `/api/resources/${id}/download`;
  const response = await tenantFileFetch(path);
  if (!response.ok) throw new ApiError(response.status, await readProblemMessage(response));
  if (response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("This item is a link (for example a recording), not a file that can be presented.");
  }
  const blob = await response.blob();
  const name = /\.pdf$/i.test(title) ? title : `${title}.pdf`;
  return new File([blob], name, { type: "application/pdf" });
}

/** Kinds the in-platform viewer can draw itself (and so can be shown without offering a download). */
export function viewerKind(resource: { mimeType?: string | null; title: string }): "pdf" | "image" | "video" | "audio" | "pptx" | null {
  const mime = resource.mimeType ?? "";
  if (mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation" || /\.pptx$/i.test(resource.title)) return "pptx";
  if (mime === "application/pdf" || /\.pdf$/i.test(resource.title)) return "pdf";
  if (mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(resource.title)) return "image";
  if (mime.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(resource.title)) return "video";
  if (mime.startsWith("audio/") || /\.(mp3|wav|m4a|ogg)$/i.test(resource.title)) return "audio";
  return null;
}

/** The file's bytes for the in-platform viewer (teachers use their own-batch endpoint, staff the staff one). */
export async function fetchResourceForViewer(id: string, asTeacher: boolean): Promise<{ blob: Blob } | { externalUrl: string }> {
  // asPdf: the server sends PowerPoint as a PDF, which keeps the slides looking as they were made.
  const response = await tenantFileFetch(`/api/resources/${id}${asTeacher ? "/mine" : ""}/download?asPdf=true`);
  if (!response.ok) throw new ApiError(response.status, await readProblemMessage(response));
  if (response.headers.get("content-type")?.includes("application/json")) {
    const body = (await response.json().catch(() => null)) as { externalUrl?: string } | null;
    if (body?.externalUrl && /^https?:\/\//i.test(body.externalUrl)) return { externalUrl: body.externalUrl };
    throw new Error("This item is a link, not a file that can be shown here.");
  }
  return { blob: await response.blob() };
}

/** Opens a resource in the platform's own viewer in a new tab (view-only, with drawing tools). */
export function openResourceInViewer(resource: { id: string; title: string; mimeType?: string | null }): boolean {
  const prefix = (window.location.pathname.match(/^\/t\/[a-z][a-z0-9-]{2,49}(?=\/|$)/)?.[0]) ?? "";
  const q = new URLSearchParams({ title: resource.title, kind: viewerKind(resource) ?? "" });
  // Deliberately without "noopener": the new tab needs this tab's signed-in session (sessionStorage is copied on open).
  return !!window.open(`${prefix}/resource-viewer/${encodeURIComponent(resource.id)}?${q}`, "_blank");
}

export interface ApiTeacherResourceFolder {
  id: string;
  name: string;
  parentFolderId: string | null;
}

/** Folders (with parents) holding files this teacher can open, so the class picker can browse like Content & Resources. */
export const listMyResourceFolders = () => apiFetch<ApiTeacherResourceFolder[]>("/api/resources/mine/folders");
