import { apiFetch } from "@/lib/api";
import type { ApiResource } from "@/api/resources";

export interface ApiResourceFolder {
  id: string;
  name: string;
  description: string | null;
  parentFolderId: string | null;
  /** Files directly in this folder (not counting subfolders). */
  fileCount: number;
  subfolderCount: number;
  /** Parents this folder is shared with directly. */
  sharedParentCount: number;
  /** Batches this folder is shared with directly (every enrolled parent in them sees it). */
  sharedBatchCount: number;
  /** Teachers this folder is shared with directly. */
  sharedTeacherCount: number;
  createdAtUtc: string;
}

export interface ApiFolderAccess {
  parentProfileId: string;
  parentName: string;
  parentEmail: string;
  childNames: string;
  sharedAtUtc: string;
}

/** Who in a shared batch can open it: its teacher, its parents, or both. */
export type ApiResourceAudience = "Both" | "TeachersOnly" | "ParentsOnly";

export interface ApiFolderBatchAccess {
  batchId: string;
  batchName: string;
  courseName: string | null;
  sharedAtUtc: string;
  audience: ApiResourceAudience;
}

export const listResourceFolders = () => apiFetch<ApiResourceFolder[]>("/api/resource-folders");

export const createResourceFolder = (name: string, parentFolderId: string | null, description?: string) =>
  apiFetch<ApiResourceFolder>("/api/resource-folders", {
    method: "POST",
    body: JSON.stringify({ name, parentFolderId, description: description || null }),
  });

/** Rename and/or move (parentFolderId null = top level). */
export const updateResourceFolder = (id: string, name: string, parentFolderId: string | null, description?: string | null) =>
  apiFetch<ApiResourceFolder>(`/api/resource-folders/${id}`, {
    method: "PUT",
    body: JSON.stringify({ name, parentFolderId, description: description ?? null }),
  });

/** `deleteContents` also deletes every file and subfolder inside (the server refuses a non-empty folder otherwise). */
export const deleteResourceFolder = (id: string, deleteContents = false) =>
  apiFetch<void>(`/api/resource-folders/${id}${deleteContents ? "?deleteContents=true" : ""}`, { method: "DELETE" });

export const listFolderAccess = (id: string) => apiFetch<ApiFolderAccess[]>(`/api/resource-folders/${id}/access`);

/** Shares with / unshares from any number of parents in one call; returns who has access afterwards. */
export const setFolderAccess = (id: string, addParentProfileIds: string[], removeParentProfileIds: string[]) =>
  apiFetch<ApiFolderAccess[]>(`/api/resource-folders/${id}/access`, {
    method: "PUT",
    body: JSON.stringify({ addParentProfileIds, removeParentProfileIds }),
  });

export const listFolderBatchAccess = (id: string) => apiFetch<ApiFolderBatchAccess[]>(`/api/resource-folders/${id}/batch-access`);

/** Shares with / unshares from any number of batches in one call; returns which batches have access afterwards. */
export const setFolderBatchAccess = (
  id: string,
  addBatchIds: string[],
  removeBatchIds: string[],
  audience: ApiResourceAudience = "Both",
) =>
  apiFetch<ApiFolderBatchAccess[]>(`/api/resource-folders/${id}/batch-access`, {
    method: "PUT",
    // `audience` applies to every id in addBatchIds; a batch already shared just has its audience changed.
    body: JSON.stringify({ addBatchIds, removeBatchIds, audience }),
  });

export interface ApiFolderTeacherAccess {
  teacherProfileId: string;
  teacherName: string;
  sharedAtUtc: string;
}

export const listFolderTeacherAccess = (id: string) => apiFetch<ApiFolderTeacherAccess[]>(`/api/resource-folders/${id}/teacher-access`);

/** Shares with / unshares from any number of teachers in one call; returns who has access afterwards. */
export const setFolderTeacherAccess = (id: string, addTeacherProfileIds: string[], removeTeacherProfileIds: string[]) =>
  apiFetch<ApiFolderTeacherAccess[]>(`/api/resource-folders/${id}/teacher-access`, {
    method: "PUT",
    body: JSON.stringify({ addTeacherProfileIds, removeTeacherProfileIds }),
  });

/** Moves a file into a folder (null = top level). */
export const moveResource = (resourceId: string, folderId: string | null) =>
  apiFetch<ApiResource>(`/api/resources/${resourceId}/move`, { method: "POST", body: JSON.stringify({ folderId }) });
