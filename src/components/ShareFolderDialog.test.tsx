import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShareFolderDialog } from "./ShareFolderDialog";

const api = vi.hoisted(() => ({
  listFolderAccess: vi.fn(),
  listFolderBatchAccess: vi.fn(),
  listFolderTeacherAccess: vi.fn(),
  setFolderAccess: vi.fn(),
  setFolderBatchAccess: vi.fn(),
  setFolderTeacherAccess: vi.fn(),
}));
vi.mock("@/api/resourceFolders", () => api);
vi.mock("@/api/users", () => ({ listStudents: vi.fn().mockResolvedValue([]) }));
vi.mock("@/api/batches", () => ({
  listBatches: vi.fn().mockResolvedValue([]),
  listTeacherOptions: vi.fn().mockResolvedValue([
    { teacherProfileId: "t1", userId: "u1", fullName: "Asha Rao", departmentId: null, departmentName: "Phonics" },
    { teacherProfileId: "t2", userId: "u2", fullName: "Vikram Sen", departmentId: null, departmentName: null },
  ]),
}));

describe("ShareFolderDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listFolderAccess.mockResolvedValue([]);
    api.listFolderBatchAccess.mockResolvedValue([]);
    api.listFolderTeacherAccess.mockResolvedValue([{ teacherProfileId: "t2", teacherName: "Vikram Sen", sharedAtUtc: "" }]);
    api.setFolderTeacherAccess.mockResolvedValue([]);
  });

  it("offers batches, teachers and parents, and saves only the teachers that changed", async () => {
    render(<ShareFolderDialog folderId="f1" folderName="Phonics" open onOpenChange={vi.fn()} onSaved={vi.fn()} />);

    expect(screen.getByRole("tab", { name: /Batches/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Parents/ })).toBeTruthy();
    // Radix tabs switch on mouse down.
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Teachers/ }));

    fireEvent.click(await screen.findByRole("checkbox", { name: "Share with Asha Rao" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Share with Vikram Sen" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(api.setFolderTeacherAccess).toHaveBeenCalledWith("f1", ["t1"], ["t2"]));
    expect(api.setFolderAccess).not.toHaveBeenCalled();
    expect(api.setFolderBatchAccess).not.toHaveBeenCalled();
  });
});
