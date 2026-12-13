import { INITIALS_TEXT, initialsStyle } from "@/lib/initialsColor";
import { useEffect, useMemo, useState } from "react";
import { ChildSchedulePreferenceSummary } from "@/components/ChildSchedulePreferenceSummary";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, Copy, GraduationCap, HeartHandshake, KeyRound, Loader2, Mail, Mic, MessageCircle, MonitorSmartphone, Plus, ShieldCheck, ShieldOff, Sparkles, Trash2, UserCog, Users as UsersIcon, Video } from "lucide-react";
import { useBrand } from "@/lib/branding";
import { useTenantAiEnabled } from "@/lib/tenantAi";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/hooks/use-toast";
import { resetUserTwoFactor } from "@/api/auth";
import { InlineAlert } from "@/components/InlineAlert";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { UserStatusBadge, FeeStatusBadge } from "@/components/StatusBadge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { PARENTS, TEACHERS, ADMISSION_TEAM, SUB_ADMINS, getParentById } from "@/data/users";
import { CHILDREN } from "@/data/children";
import { getCourseById } from "@/data/courses";
import { DEMO_DEPARTMENTS } from "@/data/departments";
import type { AppUser, Child } from "@/types";
import { cn, formatCurrency, formatDate, getInitials, isValidEmail } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { CHART_PALETTE } from "@/lib/roles";
import { apiEnabled, userMessage } from "@/lib/api";
import { useSession } from "@/state/session";
import type { PermissionAction } from "@/lib/permissions";
import type { PermissionModuleName } from "@/api/permissions";
import { useApiData } from "@/api/hooks";
import {
  bulkImportStudents,
  bulkImportUsers,
  changeUserRole,
  createUser,
  deleteStudent,
  deleteUser,
  exportStudents,
  exportUsers,
  getCredentialChannels,
  getParentHardDeletePreview,
  getStudentHardDeletePreview,
  hardDeleteParent,
  hardDeleteStudent,
  listAllUsers,
  listStudents,
  resendCredentials,
  resetPin,
  toAppUser,
  updateStudentNotes,
  updateUser,
  type ApiDataDeletionPreview,
  type StudentRow,
} from "@/api/users";
import { BulkImportExportBar } from "@/components/BulkImportExportBar";
import { UserPinCell } from "@/components/UserPinCell";
import { openViewAsParent } from "@/lib/viewAs";
import { getStudentAnalytics, type ApiStudentAnalytics } from "@/api/reports";
import type { ApiRole } from "@/api/types";
import { applyRoleToUser, listRoles, type ApiRole as ApiRolePreset } from "@/api/roles";
import { listDepartments, type ApiDepartment } from "@/api/departments";

function UserAvatar({ name, color }: { name: string; color: string }) {
  return (
    <Avatar className="h-9 w-9">
      <AvatarFallback style={initialsStyle(color)} className={INITIALS_TEXT}>{getInitials(name)}</AvatarFallback>
    </Avatar>
  );
}

interface AddUserRoleOption {
  key: string;
  label: string;
  apiRole: ApiRole;
  roleDefinitionId?: string;
  /** The preset's slug name, used by the "apply role to an existing user" endpoint (which takes a name, not an id). */
  presetName?: string;
}

const BASE_ADD_USER_ROLES: AddUserRoleOption[] = [
  { key: "parent", label: "Parent", apiRole: "Parent" },
  { key: "teacher", label: "Teacher", apiRole: "Teacher" },
  { key: "admission", label: "Admission Team", apiRole: "AdmissionTeam" },
  { key: "subadmin", label: "Parent Relationship Manager", apiRole: "SubAdmin" },
];

// These preset names already have a dedicated base option above (or, for "admin", can
// never be self-service created) — skip them so the flattened list has no look-alike
// duplicates. "student" is also skipped: it's a real system RoleDefinition (0 permissions,
// DefaultRoute "/student"), but it exists only to back the Parent's own "Student View"
// preview — assigning it to a staff account grants nothing useful and shows up as a
// confusing "Student" badge on what's actually a Sub Admin account.
const ROLE_PRESET_NAMES_TO_SKIP = new Set(["admin", "teacher", "parent", "admission", "sub-admin", "student"]);

const ROLE_LABELS: Record<AppUser["role"], string> = {
  admin: "Admin",
  subadmin: "Relationship Manager",
  admission: "Admission Team",
  teacher: "Teacher",
  parent: "Parent",
  student: "Student",
  coordinator: "Coordinator",
  management: "Management",
  itadmin: "IT Admin",
  executive: "Founder Dashboard",
  marketing: "Marketing",
};

const FRONTEND_ROLE_TO_API: Record<string, ApiRole> = {
  parent: "Parent",
  teacher: "Teacher",
  admission: "AdmissionTeam",
  subadmin: "SubAdmin",
  admin: "Admin",
};

/**
 * The Users directory, shared by the admin portals and the delegated ones (features/subadmin/Users).
 * `delegated` applies the signed-in account's own grants, matching UsersController's
 * [HasPermission(UserManagement, ...)] gates (admins are never limited, and neither is demo mode).
 *
 * Deliberately NOT available to delegated staff, whatever they hold: changing an account's type or
 * applying a named role preset (PUT /role and the permission presets reshape which portal an account
 * gets, and the Create endpoint has no ceiling check for presets), the role-preset list itself
 * (Settings:View), two-step sign-in reset, and the Teacher-login-timings page. A delegated account can
 * create only the four base account types; the admin portal keeps the full preset list.
 */
export default function AdminUsers({ delegated = false }: { delegated?: boolean }) {
  const brand = useBrand();
  const tenantAiEnabled = useTenantAiEnabled();
  const { toast } = useToast();
  const { hasPermission } = useSession();
  const granted = (module: PermissionModuleName, action: PermissionAction) => !delegated || !apiEnabled() || hasPermission(module, action);
  // UsersController: Create -> POST /api/users, bulk-import; Edit -> PUT /api/users/{id}, reset-pin,
  // resend-credentials, student notes; Delete -> DELETE (soft and hard) for users and students.
  const canCreate = granted("UserManagement", "Create");
  const canEdit = granted("UserManagement", "Edit");
  const canDelete = granted("UserManagement", "Delete");
  // Every request on this page needs UserManagement:View: list, students, export, credential-channels
  // and POST /api/users/{id}/view-as (which lets an RM see a parent's portal, read-only).
  const canView = granted("UserManagement", "View");
  const canManage = canCreate || canEdit || canDelete;
  // GET /api/reports/students/{id}/analytics is ReportsAnalytics:View, a separate grant: without it
  // opening a student's profile would 403 every time.
  const canSeeAnalytics = granted("ReportsAnalytics", "View");
  // GET /api/departments is CourseBatchManagement:View. Without it a teacher can still be created
  // (the department is assigned afterwards from Departments) but there is no list to pick from.
  const canListDepartments = granted("CourseBatchManagement", "View");
  // GET /api/users/{id}/pin (reveal) is Settings:Edit, stricter than Reset PIN (UserManagement:Edit).
  const canRevealPin = granted("Settings", "Edit");
  const {
    data: parents,
    error: parentsError,
    reload: reloadParents,
  } = useApiData(() => listAllUsers("Parent").then((items) => items.map(toAppUser)), PARENTS);
  const { data: teachers, error: teachersError, reload: reloadTeachers } = useApiData(
    () => listAllUsers("Teacher").then((items) => items.map(toAppUser)),
    TEACHERS
  );
  const { data: staff, error: staffError, reload: reloadStaff } = useApiData(
    async () => {
      const [admission, subAdmins] = await Promise.all([listAllUsers("AdmissionTeam"), listAllUsers("SubAdmin")]);
      return [...admission, ...subAdmins].map(toAppUser);
    },
    [...ADMISSION_TEAM, ...SUB_ADMINS]
  );
  const { data: students, error: studentsError, reload: reloadStudents } = useApiData<StudentRow[]>(listStudents, CHILDREN);
  const { data: departments } = useApiData<ApiDepartment[]>(
    () => (canListDepartments ? listDepartments(false) : Promise.resolve([])),
    DEMO_DEPARTMENTS
  );

  // Batches are organized by child, not by parent, so staff look a child up far more often
  // than they look up a parent by name — but the Parents tab could only ever be searched by
  // the parent's own name/email. Each parent row now also carries its children's names (shown
  // in their own column, and picked up for free by DataTable's default search, which matches
  // against every field on the row) so a child's name finds their parent's account directly.
  const childrenByParentId = useMemo(() => {
    const childrenByParentId = new Map<string, string[]>();
    for (const s of students) {
      // In demo mode there's only one id space, so parentUserId is unset and parentId (the
      // mock ParentProfileId, e.g. "p-1") already matches a parent row's own id directly. In
      // API mode the parents list here is keyed by the parent's account id (User.Id, from the
      // Users API) which is a DIFFERENT id than the child's ParentProfileId — parentUserId is
      // the field that actually matches those rows; keying off parentId there left every real
      // parent's childrenNames empty, so neither the "Children" column nor searching a parent
      // by their child's name ever worked outside demo mode.
      const key = s.parentUserId || s.parentId;
      if (!key) continue;
      const list = childrenByParentId.get(key) ?? [];
      list.push(s.name);
      childrenByParentId.set(key, list);
    }
    return childrenByParentId;
  }, [students]);
  const parentsWithChildren = useMemo(
    () => parents.map((p) => ({ ...p, childrenNames: (childrenByParentId.get(p.id) ?? []).join(", ") })),
    [parents, childrenByParentId]
  );
  // Delegated portals show one combined "People" directory (every role in one searchable list, with a
  // Role column) instead of the admin's per-role tabs.
  const peopleWithChildren = useMemo(
    () => [...parents, ...teachers, ...staff].map((u) => ({ ...u, childrenNames: (childrenByParentId.get(u.id) ?? []).join(", ") })),
    [parents, teachers, staff, childrenByParentId]
  );
  const reloadPeople = () => {
    reloadParents();
    reloadTeachers();
    reloadStaff();
  };

  // Deep link from elsewhere in the app (e.g. a batch's roster, which has no student-detail
  // view of its own — this same dialog is the one place email/parent/login info actually
  // lives) straight to one student's own detail dialog, on the right tab.
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkStudentId = searchParams.get("studentId");
  const [activeTab, setActiveTab] = useState(deepLinkStudentId ? "students" : delegated ? "people" : "parents");

  const [detailUser, setDetailUser] = useState<AppUser | null>(null);
  const [detailChild, setDetailChild] = useState<Child | null>(null);
  useEffect(() => {
    if (!deepLinkStudentId || students.length === 0) return;
    const match = students.find((s) => s.id === deepLinkStudentId);
    if (match) {
      setDetailChild(match);
      // Consumed — closing the dialog shouldn't reopen it on the next render, and the URL
      // shouldn't keep pointing at a specific student once it's just "the Users page" again.
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("studentId");
        return next;
      }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkStudentId, students]);
  // RM special enrolment notes for the open child profile.
  const [childNotes, setChildNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  useEffect(() => {
    setChildNotes((detailChild as StudentRow | null)?.rmNotes ?? "");
  }, [detailChild]);
  // Engagement/AI analytics for the open child profile — fetched on open rather than
  // eagerly for the whole list, since it's a per-student aggregation query.
  const [analytics, setAnalytics] = useState<ApiStudentAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  useEffect(() => {
    if (!detailChild || !apiEnabled() || !canSeeAnalytics || !tenantAiEnabled) {
      setAnalytics(null);
      return;
    }
    let cancelled = false;
    setAnalyticsLoading(true);
    getStudentAnalytics(detailChild.id)
      .then((data) => {
        if (!cancelled) setAnalytics(data);
      })
      .catch(() => {
        if (!cancelled) setAnalytics(null);
      })
      .finally(() => {
        if (!cancelled) setAnalyticsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detailChild, canSeeAnalytics, tenantAiEnabled]);
  // Edit-profile dialog (name + phone + role) for any user account.
  const [editUser, setEditUser] = useState<AppUser | null>(null);
  const [editForm, setEditForm] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [editRole, setEditRole] = useState("");
  const [editDepartment, setEditDepartment] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Opens the Add User dialog on a blank form. Reopening used to show whatever was typed
  // the last time it was cancelled (and any error from that attempt), so a second "add"
  // started half-filled with a previous person's details.
  function openAddUser() {
    setAddName("");
    setAddEmail("");
    setAddPhone("");
    setAddDepartment(departments[0]?.id ?? "");
    setAddError(null);
    setAddOpen(true);
  }

  function openEdit(u: AppUser) {
    const [firstName, ...rest] = u.name.trim().split(/\s+/);
    setEditForm({
      firstName: firstName ?? "",
      lastName: rest.join(" "),
      email: u.email,
      phone: u.phone === "—" ? "" : u.phone,
    });
    setEditError(null);
    const currentOption = u.roleDefinitionId
      ? addUserRoleOptions.find((o) => o.roleDefinitionId === u.roleDefinitionId)
      : undefined;
    setEditRole(currentOption?.key ?? u.role);
    setEditDepartment(u.departmentId ?? departments[0]?.id ?? "");
    setEditUser(u);
    setDetailUser(null);
  }

  async function handleUpdateUser() {
    if (!editUser) return;
    if (!editForm.firstName.trim()) {
      setEditError("First name is required.");
      return;
    }
    if (!isValidEmail(editForm.email)) {
      setEditError("Enter a valid email address.");
      return;
    }
    if (!apiEnabled()) {
      setBanner({ ok: true, text: "Demo mode — no account actually updated." });
      setEditUser(null);
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      // Editing a teacher's own department (no role change) needs to reach this same call,
      // since a role SWITCH to Teacher below fires before TeacherProfile even exists yet.
      const editingTeacherInPlace = editUser.role === "teacher" && editRole === "teacher" && !!editDepartment;
      await updateUser(editUser.id, {
        firstName: editForm.firstName.trim(),
        lastName: editForm.lastName.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim() || undefined,
        departmentId: editingTeacherInPlace ? editDepartment : undefined,
      });

      // Admin accounts are untouchable through this action — the Role field is hidden for them. Delegated
      // staff never change an account's type or preset (see the component doc).
      if (!delegated && editUser.role !== "admin") {
        const selected = addUserRoleOptions.find((o) => o.key === editRole);
        const originalApiRole = FRONTEND_ROLE_TO_API[editUser.role];
        if (selected && selected.apiRole !== originalApiRole) {
          await changeUserRole(editUser.id, selected.apiRole);
          // Switching TO Teacher creates a fresh TeacherProfile with no department yet —
          // this second call is what actually sets it, now that the profile exists.
          if (selected.apiRole === "Teacher") {
            await updateUser(editUser.id, {
              firstName: editForm.firstName.trim(),
              lastName: editForm.lastName.trim(),
              email: editForm.email.trim(),
              phone: editForm.phone.trim() || undefined,
              departmentId: editDepartment || undefined,
            });
          }
        }
        if (selected?.apiRole === "SubAdmin" && selected.presetName && selected.roleDefinitionId !== editUser.roleDefinitionId) {
          await applyRoleToUser(editUser.id, selected.presetName);
        }
      }

      setEditUser(null);
      reloadPeople();
      toast({ variant: "success", title: "Profile updated" });
    } catch (err) {
      const message = userMessage(err, "Could not update the profile.");
      setEditError(message);
      toast({ variant: "error", title: "Couldn't update profile", description: message });
    } finally {
      setEditSaving(false);
    }
  }
  // Delete-account confirmation from the user detail dialog.
  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  // Delete-child confirmation from the child detail dialog — separate from deleteTarget
  // since a child isn't an AppUser (it has no login of its own).
  const [deleteChildTarget, setDeleteChildTarget] = useState<Child | null>(null);
  const [deletingChild, setDeletingChild] = useState(false);
  // Set once the plain delete is refused for an active batch enrolment — previously that was a
  // dead end (the error named the fix but nothing in this dialog could do it); confirming again
  // from this state withdraws every active enrolment and deletes in the same call.
  const [childDeleteNeedsWithdraw, setChildDeleteNeedsWithdraw] = useState(false);

  async function handleDeleteUser() {
    if (!deleteTarget) return;
    if (!apiEnabled()) {
      setBanner({ ok: true, text: "Demo mode — no account actually deleted." });
      setDetailUser(null);
      return;
    }
    try {
      await deleteUser(deleteTarget.id);
      setBanner({ ok: true, text: `${deleteTarget.name}'s account was deleted.` });
      setDetailUser(null);
      reloadPeople();
      toast({ variant: "success", title: "Account deleted", description: `${deleteTarget.name}'s account was removed.` });
    } catch (err) {
      const message = userMessage(err, "Could not delete the account.");
      setBanner({ ok: false, text: message });
      toast({ variant: "error", title: "Couldn't delete account", description: message });
      // Re-thrown so the confirm dialog stays open and shows the reason instead of closing as if it worked.
      throw err;
    }
  }

  async function handleDeleteChild() {
    if (!deleteChildTarget) return;
    if (!apiEnabled()) {
      setBanner({ ok: true, text: "Demo mode — no student actually removed." });
      setDetailChild(null);
      setDeleteChildTarget(null);
      return;
    }
    setDeletingChild(true);
    try {
      await deleteStudent(deleteChildTarget.id, childDeleteNeedsWithdraw);
      setBanner({ ok: true, text: `${deleteChildTarget.name}'s record was removed.` });
      setDetailChild(null);
      setDeleteChildTarget(null);
      setChildDeleteNeedsWithdraw(false);
      reloadStudents();
      toast({ variant: "success", title: "Student removed", description: `${deleteChildTarget.name}'s record was removed.` });
    } catch (err) {
      const message = userMessage(err, "Could not remove this student.");
      // The first refusal for this specific reason offers a one-click fix instead of leaving
      // the admin to separately go find and withdraw the batch enrolment themselves — hitting
      // it a second time (still refused after withdrawing) is a real, different problem, so
      // only flip into "withdraw & retry" mode the first time.
      if (!childDeleteNeedsWithdraw && message.includes("active batch enrolment")) {
        setChildDeleteNeedsWithdraw(true);
      } else {
        setBanner({ ok: false, text: message });
        toast({ variant: "error", title: "Couldn't remove student", description: message });
      }
      // Re-thrown so ConfirmDialog's own promise-rejection handling keeps the dialog open
      // (busy state clears, dialog stays up) instead of treating this catch block's silent
      // return as success and auto-closing it — which previously made the very first, blocked
      // delete attempt look like nothing happened at all, with the "Withdraw & Delete" retry
      // only appearing if the admin happened to reopen the dialog and notice the record was
      // still there.
      throw err;
    } finally {
      setDeletingChild(false);
    }
  }

  // Hard-delete (Parent) — a separate, stricter action from deleteTarget's soft delete above:
  // permanently removes the account and every mapped row across every other table (invoices,
  // payments, refunds, enrollments, engagement, ...), logged first for future reference. Fetches
  // the preview BEFORE opening the confirm dialog so the popup opens already showing exactly
  // what will be removed, rather than a spinner inside the dialog itself.
  const [hardDeleteUserTarget, setHardDeleteUserTarget] = useState<AppUser | null>(null);
  const [hardDeleteUserPreview, setHardDeleteUserPreview] = useState<ApiDataDeletionPreview | null>(null);
  const [loadingHardDeleteUserPreview, setLoadingHardDeleteUserPreview] = useState(false);

  async function openHardDeleteUser(user: AppUser) {
    if (!apiEnabled()) {
      toast({ variant: "error", title: "Not available in demo mode", description: "Hard delete needs a live backend to compute what it would remove." });
      return;
    }
    setLoadingHardDeleteUserPreview(true);
    try {
      const preview = await getParentHardDeletePreview(user.id);
      setHardDeleteUserTarget(user);
      setHardDeleteUserPreview(preview);
    } catch (err) {
      const message = userMessage(err, "Could not check what this would delete.");
      toast({ variant: "error", title: "Couldn't open delete preview", description: message });
    } finally {
      setLoadingHardDeleteUserPreview(false);
    }
  }

  async function handleHardDeleteUser() {
    if (!hardDeleteUserTarget) return;
    await hardDeleteParent(hardDeleteUserTarget.id);
    setBanner({ ok: true, text: `${hardDeleteUserTarget.name}'s account and all mapped data were permanently deleted.` });
    setDetailUser(null);
    setHardDeleteUserTarget(null);
    setHardDeleteUserPreview(null);
    reloadParents();
    reloadStudents();
    toast({
      variant: "success",
      title: "Account permanently deleted",
      description: `${hardDeleteUserTarget.name}'s account and all mapped data were removed. A copy of everything deleted is kept in the deletion log.`,
    });
  }

  // Hard-delete (Student) — same idea as the Parent flow above, scoped to just this child: never
  // touches the parent account, siblings, batches or class sessions themselves.
  const [hardDeleteChildTarget, setHardDeleteChildTarget] = useState<Child | null>(null);
  const [hardDeleteChildPreview, setHardDeleteChildPreview] = useState<ApiDataDeletionPreview | null>(null);
  const [loadingHardDeleteChildPreview, setLoadingHardDeleteChildPreview] = useState(false);

  async function openHardDeleteChild(child: Child) {
    if (!apiEnabled()) {
      toast({ variant: "error", title: "Not available in demo mode", description: "Hard delete needs a live backend to compute what it would remove." });
      return;
    }
    setLoadingHardDeleteChildPreview(true);
    try {
      const preview = await getStudentHardDeletePreview(child.id);
      setHardDeleteChildTarget(child);
      setHardDeleteChildPreview(preview);
    } catch (err) {
      const message = userMessage(err, "Could not check what this would delete.");
      toast({ variant: "error", title: "Couldn't open delete preview", description: message });
    } finally {
      setLoadingHardDeleteChildPreview(false);
    }
  }

  async function handleHardDeleteChild() {
    if (!hardDeleteChildTarget) return;
    await hardDeleteStudent(hardDeleteChildTarget.id);
    setBanner({ ok: true, text: `${hardDeleteChildTarget.name}'s record and all mapped data were permanently deleted.` });
    setDetailChild(null);
    setHardDeleteChildTarget(null);
    setHardDeleteChildPreview(null);
    reloadStudents();
    toast({
      variant: "success",
      title: "Student permanently deleted",
      description: `${hardDeleteChildTarget.name}'s record and all mapped data were removed. A copy of everything deleted is kept in the deletion log.`,
    });
  }

  /** Shared confirm-dialog body for both hard-delete flows above — a plain count-per-table list
   *  plus a headline total, so the popup shows exactly what "all mapped data" means before the
   *  admin commits to an action with no undo. */
  function renderHardDeletePreview(preview: ApiDataDeletionPreview | null, targetLabel: string) {
    if (!preview) return null;
    return (
      <div className="space-y-2 text-left">
        <p>
          Permanently deletes {targetLabel} and <strong>{preview.totalRecords}</strong> related record
          {preview.totalRecords === 1 ? "" : "s"} across {preview.items.length} table{preview.items.length === 1 ? "" : "s"}. This
          cannot be undone from the UI — a full copy of every deleted row is kept in the deletion log for future reference.
        </p>
        {preview.items.length > 0 && (
          <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border bg-muted/40 p-2.5 text-xs">
            {preview.items.map((item) => (
              <li key={item.table} className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">{item.label}</span>
                <span className="font-semibold text-foreground">{item.count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // Onboarding credential (re)send from the user detail dialog.
  const [sending, setSending] = useState<"Email" | "WhatsApp" | "Sms" | null>(null);
  const [sendResult, setSendResult] = useState<{ ok: boolean; message: string } | null>(null);
  // Which delivery channels are switched on in Settings → Integrations (is_enabled).
  // Demo mode shows both; with the API, only enabled channels get a button.
  const [channels, setChannels] = useState<{ email: boolean; whatsApp: boolean; sms: boolean }>(() =>
    apiEnabled() ? { email: false, whatsApp: false, sms: false } : { email: true, whatsApp: true, sms: true }
  );

  // Reset PIN: generates a fresh PIN and shows it here instead of sending it anywhere —
  // for when the admin wants to relay it themselves rather than rely on a delivery channel.
  const [resettingPin, setResettingPin] = useState(false);
  const [pinResult, setPinResult] = useState<{ ok: true; pin: string } | { ok: false; message: string } | null>(null);
  const [pinCopied, setPinCopied] = useState(false);

  // Two-step sign-in reset: for staff who lost their phone and recovery codes.
  async function handleResetTwoFactor() {
    if (!detailUser || !apiEnabled()) return;
    if (!window.confirm(`Turn off two-step sign-in for ${detailUser.name}? They'll sign in with just their PIN until they set it up again.`)) return;
    try {
      await resetUserTwoFactor(detailUser.id);
      toast({ variant: "success", title: "Two-step sign-in reset", description: `${detailUser.name} can now sign in with their PIN and set it up again.` });
    } catch (err) {
      toast({ variant: "error", title: "Couldn't reset two-step sign-in", description: userMessage(err, "Please try again.") });
    }
  }

  async function handleResetPin() {
    if (!detailUser) return;
    setPinResult(null);
    setPinCopied(false);
    if (!apiEnabled()) {
      // A plausible-looking demo PIN, not a real credential — this account's real PIN
      // (if any) is untouched.
      setPinResult({ ok: true, pin: String(Math.floor(1000 + Math.random() * 9000)) });
      return;
    }
    setResettingPin(true);
    try {
      const pin = await resetPin(detailUser.id);
      setPinResult({ ok: true, pin });
      toast({ variant: "success", title: "PIN reset", description: `A new PIN was generated for ${detailUser.name}.` });
    } catch (err) {
      const message = userMessage(err, "Could not reset the PIN.");
      setPinResult({ ok: false, message });
      toast({ variant: "error", title: "Couldn't reset PIN", description: message });
    } finally {
      setResettingPin(false);
    }
  }

  async function handleViewAsParent(parentId: string) {
    if (!apiEnabled()) {
      toast({ title: "Not available in demo mode", description: "View as parent needs the live system." });
      return;
    }
    try {
      await openViewAsParent(parentId);
    } catch (err) {
      toast({ variant: "error", title: "Couldn't open the parent view", description: userMessage(err, "Could not open the parent's portal.") });
    }
  }

  async function handleCopyPin(pin: string) {
    await navigator.clipboard?.writeText(pin).catch(() => undefined);
    setPinCopied(true);
    setTimeout(() => setPinCopied(false), 2000);
  }

  const [addOpen, setAddOpen] = useState(false);
  const [addRole, setAddRole] = useState("parent");
  const [addName, setAddName] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addPhone, setAddPhone] = useState("");
  const [addDepartment, setAddDepartment] = useState("");
  const [rolePresets, setRolePresets] = useState<ApiRolePreset[]>([]);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSubmitting, setAddSubmitting] = useState(false);

  // Flattened Role list: the 4 base account types plus every named role from the
  // roles API (Academic Coordinator, Management, Student, any custom ones), so picking
  // one directly creates that account — no separate "assign role" step needed.
  const addUserRoleOptions = useMemo<AddUserRoleOption[]>(() => {
    // The base "Parent Relationship Manager" option is skipped from extraPresets below
    // (it already has its own entry) — but wire it to the real "sub-admin" system preset
    // once loaded, so re-selecting it on an existing user actually re-applies that preset
    // instead of being a silent no-op. Without this, a Sub Admin whose RoleDefinitionId
    // got stamped onto the wrong preset (e.g. by hand-editing the API) could never be
    // reset back to the plain PRM default from this dialog.
    const subAdminPreset = rolePresets.find((role) => role.name === "sub-admin");
    const baseRoles = subAdminPreset
      ? BASE_ADD_USER_ROLES.map((option) =>
          option.key === "subadmin"
            ? { ...option, roleDefinitionId: subAdminPreset.id, presetName: subAdminPreset.name }
            : option
        )
      : BASE_ADD_USER_ROLES;
    const extraPresets = rolePresets
      .filter((role) => !ROLE_PRESET_NAMES_TO_SKIP.has(role.name))
      .map((role) => ({
        key: role.id,
        label: role.displayName,
        apiRole: "SubAdmin" as ApiRole,
        roleDefinitionId: role.id,
        presetName: role.name,
      }));
    return [...baseRoles, ...extraPresets];
  }, [rolePresets]);

  useEffect(() => {
    if (!apiEnabled()) return;
    // The named-role list is Settings:View, and delegated staff can't assign presets anyway.
    if (!delegated) {
      listRoles()
        .then(setRolePresets)
        .catch(() => {
          /* role dropdown just stays empty */
        });
    }
    // Only needed to offer the resend buttons, which are UserManagement:Edit.
    if (canEdit) {
      getCredentialChannels()
        .then(setChannels)
        .catch(() => {
          /* leave both hidden if we can't tell */
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clear any previous send/reset result whenever a different user's dialog opens — a
  // revealed PIN especially must not linger onto the next account viewed.
  useEffect(() => {
    setSendResult(null);
    setPinResult(null);
  }, [detailUser]);

  // Bulk resend — shared by the Parents and Teachers tabs (both list AppUser rows).
  const [selectedParentIds, setSelectedParentIds] = useState<Set<string>>(new Set());
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<Set<string>>(new Set());
  const [selectedPeopleIds, setSelectedPeopleIds] = useState<Set<string>>(new Set());
  const [bulkConfirmIds, setBulkConfirmIds] = useState<string[] | null>(null);
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkResult, setBulkResult] = useState<string | null>(null);

  async function handleBulkResend(ids: string[]) {
    if (!apiEnabled()) {
      setBulkResult(`Demo mode — no email actually sent to ${ids.length} user(s).`);
      return;
    }
    setBulkSending(true);
    setBulkResult(null);
    let succeeded = 0;
    let failed = 0;
    for (const id of ids) {
      try {
        await resendCredentials(id, "Email");
        succeeded++;
      } catch {
        failed++;
      }
    }
    setBulkResult(failed === 0 ? `Sent to all ${succeeded} selected user(s).` : `Sent to ${succeeded}, failed for ${failed}.`);
    setBulkSending(false);
    setSelectedParentIds(new Set());
    setSelectedTeacherIds(new Set());
    setSelectedPeopleIds(new Set());
  }

  async function handleResend(channel: "Email" | "WhatsApp" | "Sms") {
    if (!detailUser) return;
    if (!apiEnabled()) {
      setSendResult({ ok: true, message: `Demo mode — no ${channel} actually sent.` });
      return;
    }
    setSending(channel);
    setSendResult(null);
    try {
      await resendCredentials(detailUser.id, channel);
      setSendResult({
        ok: true,
        message: channel === "Email"
          ? `Welcome email with a new temporary PIN sent to ${detailUser.email}.`
          : `Welcome ${channel === "Sms" ? "SMS" : "WhatsApp"} with a new temporary PIN sent to ${detailUser.phone}.`,
      });
    } catch (err) {
      setSendResult({ ok: false, message: userMessage(err, `Could not send the ${channel} message.`) });
    } finally {
      setSending(null);
    }
  }

  async function handleCreateUser() {
    // Validated before the demo-mode short-circuit (as handleUpdateUser above already
    // does): checking it after meant an entirely blank form still closed the dialog with
    // a green "Demo mode — no account actually created" line, which reads as a success.
    const [firstName, ...rest] = addName.trim().split(/\s+/);
    if (!firstName || !addEmail.trim()) {
      setAddError("Name and email are required.");
      return;
    }
    if (!isValidEmail(addEmail)) {
      setAddError("Enter a valid email address.");
      return;
    }

    const roleOption = addUserRoleOptions.find((o) => o.key === addRole);
    if (!roleOption) {
      setAddError("Role is required.");
      return;
    }

    if (!apiEnabled()) {
      setBanner({ ok: true, text: "Demo mode — no account actually created." });
      setAddOpen(false);
      return;
    }

    setAddSubmitting(true);
    setAddError(null);
    try {
      await createUser({
        email: addEmail.trim(),
        firstName,
        lastName: rest.join(" "),
        phone: addPhone.trim() || undefined,
        role: roleOption.apiRole,
        departmentId: roleOption.apiRole === "Teacher" ? addDepartment || undefined : undefined,
        roleDefinitionId: roleOption.roleDefinitionId,
      });
      setAddOpen(false);
      setAddName("");
      setAddEmail("");
      setAddPhone("");
      reloadPeople();
      toast({ variant: "success", title: "User created" });
    } catch (err) {
      const message = userMessage(err, "Could not create the user.");
      setAddError(message);
      toast({ variant: "error", title: "Couldn't create user", description: message });
    } finally {
      setAddSubmitting(false);
    }
  }

  const userColumns: DataTableColumn<AppUser>[] = useMemo(
    () => [
      {
        key: "name",
        header: "Name",
        sortable: true,
        accessor: (row) => row.name,
        render: (row) => (
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar name={row.name} color={row.avatarColor} />
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">{row.name}</p>
              <p className="text-xs text-muted-foreground">{row.email}</p>
            </div>
          </div>
        ),
      },
      { key: "phone", header: "Phone", render: (row) => <span className="text-sm text-muted-foreground">{row.phone}</span> },
      {
        key: "department",
        header: "Department",
        render: (row) => (row.department ? <span className="text-sm">{row.department}</span> : <span className="text-muted-foreground">—</span>),
      },
      {
        key: "status",
        header: "Status",
        sortable: true,
        accessor: (row) => row.status,
        render: (row) => <UserStatusBadge status={row.status} />,
      },
      {
        key: "joinedOn",
        header: "Joined",
        sortable: true,
        accessor: (row) => row.joinedOn,
        render: (row) => <span className="text-sm text-muted-foreground">{formatDate(row.joinedOn)}</span>,
      },
    ],
    []
  );

  // Per-row "Reset & show PIN" -- teachers, parents and staff; students are children with no login.
  const pinColumn: DataTableColumn<AppUser> = useMemo(
    () => ({
      key: "pin",
      header: "PIN",
      render: (row) => <UserPinCell userId={row.id} userName={row.name} viewable={row.pinViewable} canReveal={canRevealPin} canReset={canEdit} />,
    }),
    [canRevealPin, canEdit]
  );

  const teacherColumns = useMemo(() => [...userColumns, pinColumn], [userColumns, pinColumn]);

  // Same as userColumns but with "Department" (always blank for a parent) swapped for
  // "Children" — both a useful column on its own (batches are organized by child) and, since
  // it's part of the row DataTable searches against, what makes searching by a child's name find
  // their parent's account.
  const parentColumns = useMemo<DataTableColumn<AppUser & { childrenNames: string }>[]>(
    () => [
      userColumns[0],
      userColumns[1],
      {
        key: "childrenNames",
        header: "Children",
        accessor: (row) => row.childrenNames,
        render: (row) => (row.childrenNames ? <span className="block w-40 whitespace-normal text-sm">{row.childrenNames}</span> : <span className="text-muted-foreground">—</span>),
      },
      userColumns[3],
      userColumns[4],
      {
        key: "pin",
        header: "PIN",
        render: (row) => <UserPinCell userId={row.id} userName={row.name} viewable={row.pinViewable} viewAs={canView} canReveal={canRevealPin} canReset={canEdit} />,
      },
    ],
    [userColumns, canView, canRevealPin, canEdit]
  );

  // Delegated portals' combined directory: every role in one list.
  const peopleColumns = useMemo<DataTableColumn<AppUser & { childrenNames: string }>[]>(
    () => [
      userColumns[0],
      userColumns[1],
      {
        key: "childrenNames",
        header: "Children",
        accessor: (row) => row.childrenNames,
        render: (row) => (row.childrenNames ? <span className="text-sm">{row.childrenNames}</span> : <span className="text-muted-foreground">—</span>),
      },
      {
        key: "role",
        header: "Role",
        sortable: true,
        accessor: (row) => row.role,
        render: (row) => <Badge variant="outline">{ROLE_LABELS[row.role]}</Badge>,
      },
      userColumns[2],
      userColumns[3],
      userColumns[4],
      // Show PIN / Reset PIN, each only for the account that holds the matching grant.
      ...(canEdit || canRevealPin ? [pinColumn] : []),
      // Its own column rather than only a button in the detail dialog: with a View-only grant
      // the rows aren't clickable, so the dialog never opens.
      ...(canView
        ? [
            {
              key: "viewAs",
              header: "Parent portal",
              render: (row: AppUser) =>
                row.role === "parent" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleViewAsParent(row.id);
                    }}
                    title="Open this parent's portal read-only in a new tab, for 30 minutes — no PIN needed"
                  >
                    <MonitorSmartphone className="h-3.5 w-3.5" />
                    View as parent
                  </Button>
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
            },
          ]
        : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userColumns, pinColumn, canEdit, canRevealPin, canView]
  );

  const studentColumns: DataTableColumn<StudentRow>[] = useMemo(
    () => [
      {
        key: "name",
        header: "Student",
        sortable: true,
        accessor: (row) => row.name,
        render: (row) => (
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar name={row.name} color={row.avatarColor} />
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">{row.name}</p>
              <p className="text-xs text-muted-foreground">
                {[row.grade, row.age ? `Age ${row.age}` : ""].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
        ),
      },
      {
        key: "parent",
        header: "Parent",
        accessor: (row) => row.parentName ?? getParentById(row.parentId)?.name ?? "",
        render: (row) => <span className="text-sm">{row.parentName ?? getParentById(row.parentId)?.name ?? "—"}</span>,
      },
      {
        key: "course",
        header: "Course",
        render: (row) => <span className="text-sm text-muted-foreground">{row.courseName ?? getCourseById(row.courseId)?.name ?? "—"}</span>,
      },
      {
        key: "attendance",
        header: "Attendance",
        sortable: true,
        accessor: (row) => row.attendancePercent ?? -1,
        render: (row) =>
          row.attendancePercent === undefined ? (
            <span className="text-xs text-muted-foreground">—</span>
          ) : (
            <div className="flex items-center gap-2">
              <Progress value={row.attendancePercent} aria-label={`Attendance ${row.attendancePercent}%`} className="h-1.5 w-16" />
              <span className="text-xs font-semibold text-muted-foreground">{row.attendancePercent}%</span>
            </div>
          ),
      },
      {
        key: "feeStatus",
        header: "Fee Status",
        sortable: true,
        accessor: (row) => row.feeStatus,
        render: (row) => <FeeStatusBadge status={row.feeStatus} />,
      },
    ],
    []
  );

  const staffColumns: DataTableColumn<AppUser>[] = useMemo(
    () => [
      ...userColumns.slice(0, 1),
      { key: "phone", header: "Phone", render: (row) => <span className="text-sm text-muted-foreground">{row.phone}</span> },
      {
        key: "role",
        header: "Role",
        render: (row) => {
          // A SubAdmin account may have a named preset applied (Management, Coordinator,
          // etc.) — show that instead of the generic base-role label whenever one's set.
          // A roleDefinitionId that doesn't resolve (e.g. a preset since excluded from this
          // list, like "student") must NOT silently fall back to the generic label — that
          // would misreport a zero-permission account as a full Parent Relationship Manager.
          const preset = row.roleDefinitionId
            ? addUserRoleOptions.find((o) => o.roleDefinitionId === row.roleDefinitionId)
            : undefined;
          const label =
            row.role === "admission"
              ? "Admission Team"
              : row.roleDefinitionId && !preset
                ? "Custom preset"
                : (preset?.label ?? "Parent Relationship Manager");
          return (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold capitalize text-foreground/80">
              {label}
            </span>
          );
        },
      },
      { ...userColumns[3] },
      { ...userColumns[4] },
      pinColumn,
    ],
    [userColumns, addUserRoleOptions, pinColumn]
  );

  return (
    <div>
      <PageHeader
        title="Users"
        description={
          !delegated
            ? "Manage parents, students, teachers, admission team and relationship managers across the platform."
            : canManage
              ? "Directory of parents, students' guardians, teachers and staff — add, edit or remove accounts here per your account's grants."
              : "Read-only directory of parents, students' guardians, teachers and staff — reach out to Admin to change an account."
        }
        actions={
          <>
            {/* The teacher-logins route only exists in the admin portals. */}
            {!delegated && (
              <Link to="../teacher-logins" relative="path" className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted">
                <Clock className="h-4 w-4" />
                Teacher login timings
              </Link>
            )}
            {canCreate && (
              <Button onClick={openAddUser}>
                <Plus className="h-4 w-4" />
                Add User
              </Button>
            )}
          </>
        }
      />

      {apiEnabled() && parentsError && (
        <InlineAlert variant="warning" className="mb-4">
          Could not reach the API ({parentsError}) — showing demo data.
        </InlineAlert>
      )}

      {banner && (
        <InlineAlert variant={banner.ok ? "success" : "warning"} className="mb-4">
          {banner.text}
        </InlineAlert>
      )}

      {bulkResult && (
        <InlineAlert variant="success" className="mb-4">
          {bulkResult}
        </InlineAlert>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          {delegated ? (
            <TabsTrigger value="people" className="gap-1.5">
              <UsersIcon className="h-4 w-4" /> People
            </TabsTrigger>
          ) : (
            <TabsTrigger value="parents" className="gap-1.5">
              <UsersIcon className="h-4 w-4" /> Parents
            </TabsTrigger>
          )}
          <TabsTrigger value="students" className="gap-1.5">
            <GraduationCap className="h-4 w-4" /> Students
          </TabsTrigger>
          {!delegated && (
            <>
              <TabsTrigger value="teachers" className="gap-1.5">
                <ShieldCheck className="h-4 w-4" /> Teachers
              </TabsTrigger>
              <TabsTrigger value="staff" className="gap-1.5">
                <UserCog className="h-4 w-4" /> Admission &amp; Sub-admins
              </TabsTrigger>
            </>
          )}
        </TabsList>

        {delegated && (
          <TabsContent value="people">
            <DataTable
              data={peopleWithChildren}
              columns={peopleColumns}
              rowKey={(row) => row.id}
              searchPlaceholder="Search users by name, email or child…"
              emptyTitle="No users yet"
              emptyDescription="Accounts will appear here once they're created."
              error={apiEnabled() ? parentsError ?? teachersError ?? staffError : null}
              onRetry={reloadPeople}
              onRowClick={canManage ? (row) => setDetailUser(row) : undefined}
              selectable={canEdit}
              selectedKeys={selectedPeopleIds}
              onSelectionChange={setSelectedPeopleIds}
              bulkActions={
                <Button size="sm" className="h-7 px-2 text-xs" disabled={bulkSending} onClick={() => setBulkConfirmIds([...selectedPeopleIds])}>
                  <Mail className="h-3 w-3" /> Resend credentials
                </Button>
              }
              toolbar={
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="text-xs font-medium text-muted-foreground">Parents</span>
                  <BulkImportExportBar
                    entityLabel="parents"
                    templateColumns={["Email", "FirstName", "LastName", "Phone"]}
                    onImport={(file) => bulkImportUsers(file, "Parent")}
                    onExport={() => exportUsers("Parent")}
                    onImported={reloadParents}
                    canImport={canCreate}
                    canExport={canView}
                  />
                  <span className="text-xs font-medium text-muted-foreground">Teachers</span>
                  <BulkImportExportBar
                    entityLabel="teachers"
                    templateColumns={["Email", "FirstName", "LastName", "Phone", "DepartmentName"]}
                    onImport={(file) => bulkImportUsers(file, "Teacher")}
                    onExport={() => exportUsers("Teacher")}
                    onImported={reloadTeachers}
                    canImport={canCreate}
                    canExport={canView}
                  />
                </div>
              }
            />
          </TabsContent>
        )}

        <TabsContent value="parents">
          <DataTable
            data={parentsWithChildren}
            columns={parentColumns}
            rowKey={(row) => row.id}
            searchPlaceholder="Search parents by name, email or their child's name…"
            onRowClick={(row) => setDetailUser(row)}
            emptyTitle="No parent accounts yet"
            emptyDescription="Parent accounts are created when a student enrolls, or you can add one directly with Add User above."
            selectable={canEdit}
            selectedKeys={selectedParentIds}
            onSelectionChange={setSelectedParentIds}
            bulkActions={
              <Button size="sm" className="h-7 px-2 text-xs" disabled={bulkSending} onClick={() => setBulkConfirmIds([...selectedParentIds])}>
                <Mail className="h-3 w-3" /> Resend credentials
              </Button>
            }
            error={apiEnabled() ? parentsError : null}
            onRetry={reloadParents}
            toolbar={
              <BulkImportExportBar
                entityLabel="parents"
                templateColumns={["Email", "FirstName", "LastName", "Phone"]}
                onImport={(file) => bulkImportUsers(file, "Parent")}
                onExport={() => exportUsers("Parent")}
                onImported={reloadParents}
                canImport={canCreate}
                canExport={canView}
              />
            }
          />
        </TabsContent>

        <TabsContent value="students">
          <DataTable
            data={students}
            columns={studentColumns}
            rowKey={(row) => row.id}
            searchPlaceholder="Search students by name…"
            onRowClick={(row) => setDetailChild(row)}
            emptyTitle="No students enrolled yet"
            emptyDescription={
              canCreate
                ? "Students appear here once a parent adds a child, or you can import a batch using the button above."
                : "Students appear here once a parent adds a child."
            }
            error={apiEnabled() ? studentsError : null}
            onRetry={reloadStudents}
            toolbar={
              <BulkImportExportBar
                entityLabel="students"
                templateColumns={["ParentEmail", "StudentFullName", "DateOfBirth", "AcademicLevel"]}
                onImport={bulkImportStudents}
                onExport={exportStudents}
                onImported={reloadStudents}
                canImport={canCreate}
                canExport={canView}
              />
            }
          />
        </TabsContent>

        <TabsContent value="teachers">
          <DataTable
            data={teachers}
            columns={teacherColumns}
            rowKey={(row) => row.id}
            searchPlaceholder="Search teachers by name or email…"
            onRowClick={(row) => setDetailUser(row)}
            emptyTitle="No teacher accounts yet"
            emptyDescription="Add your first teacher with Add User above so you can assign them to batches and sessions."
            selectable={canEdit}
            selectedKeys={selectedTeacherIds}
            onSelectionChange={setSelectedTeacherIds}
            bulkActions={
              <Button size="sm" className="h-7 px-2 text-xs" disabled={bulkSending} onClick={() => setBulkConfirmIds([...selectedTeacherIds])}>
                <Mail className="h-3 w-3" /> Resend credentials
              </Button>
            }
            error={apiEnabled() ? teachersError : null}
            onRetry={reloadTeachers}
            toolbar={
              <BulkImportExportBar
                entityLabel="teachers"
                templateColumns={["Email", "FirstName", "LastName", "Phone", "DepartmentName"]}
                onImport={(file) => bulkImportUsers(file, "Teacher")}
                onExport={() => exportUsers("Teacher")}
                onImported={reloadTeachers}
                canImport={canCreate}
                canExport={canView}
              />
            }
          />
        </TabsContent>

        <TabsContent value="staff">
          <DataTable
            data={staff}
            columns={staffColumns}
            rowKey={(row) => row.id}
            searchPlaceholder="Search staff by name…"
            onRowClick={(row) => setDetailUser(row)}
            emptyTitle="No admission or sub-admin accounts yet"
            emptyDescription="Add your first staff account with Add User above."
            error={apiEnabled() ? staffError : null}
            onRetry={reloadStaff}
          />
        </TabsContent>
      </Tabs>

      {/* User detail dialog */}
      <Dialog open={!!detailUser} onOpenChange={(open) => !open && setDetailUser(null)}>
        <DialogContent className="max-w-2xl grid-cols-[minmax(0,1fr)]">
          {detailUser && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <UserAvatar name={detailUser.name} color={detailUser.avatarColor} />
                  <div>
                    <DialogTitle>{detailUser.name}</DialogTitle>
                    <DialogDescription>{detailUser.email}</DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Phone</p>
                  <p className="mt-1 font-medium text-foreground">{detailUser.phone}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Role</p>
                  <p className="mt-1 font-medium text-foreground">{ROLE_LABELS[detailUser.role]}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Status</p>
                  <div className="mt-1">
                    <UserStatusBadge status={detailUser.status} />
                  </div>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Joined</p>
                  <p className="mt-1 font-medium text-foreground">{formatDate(detailUser.joinedOn, "long")}</p>
                </div>
                {detailUser.role === "parent" && (
                  <div className="col-span-2">
                    <p className="text-xs font-medium text-muted-foreground">Children</p>
                    <p className="mt-1 font-medium text-foreground">{(childrenByParentId.get(detailUser.id) ?? []).join(", ") || "—"}</p>
                  </div>
                )}
                {detailUser.department && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Department</p>
                    <p className="mt-1 font-medium text-foreground">{detailUser.department}</p>
                  </div>
                )}
              </div>

              {/* Onboarding: (re)send the welcome message + a fresh temporary PIN.
                  Each button appears only when its channel is switched on in Settings → Integrations. */}
              {(canEdit || (canView && detailUser.role === "parent")) && (
              <div className="mt-2 rounded-xl border border-border bg-muted/30 p-4">
                <p className="text-sm font-semibold text-foreground">Onboarding &amp; access</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Send this {detailUser.role === "parent" ? "parent" : "user"} their login and a new temporary PIN so they can sign in
                  {detailUser.role === "parent" ? " and enrol their child." : "."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {canEdit && channels.email && (
                    <Button size="sm" onClick={() => handleResend("Email")} disabled={sending !== null}>
                      {sending === "Email" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                      Send Welcome Email
                    </Button>
                  )}
                  {canEdit && channels.whatsApp && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleResend("WhatsApp")}
                      disabled={sending !== null || detailUser.phone === "—" || !detailUser.phone}
                      title={detailUser.phone === "—" || !detailUser.phone ? "No phone number on file" : undefined}
                    >
                      {sending === "WhatsApp" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                      Send WhatsApp
                    </Button>
                  )}
                  {canEdit && channels.sms && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleResend("Sms")}
                      disabled={sending !== null || detailUser.phone === "—" || !detailUser.phone}
                      title={detailUser.phone === "—" || !detailUser.phone ? "No phone number on file" : undefined}
                    >
                      {sending === "Sms" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                      Send SMS
                    </Button>
                  )}
                  {/* Doesn't depend on a delivery channel being configured — generates a new
                      PIN and shows it here for the admin to relay themselves. */}
                  {/* The backend refuses to reset an Admin account's PIN. */}
                  {canEdit && detailUser.role !== "admin" && (
                    <Button size="sm" variant="outline" onClick={handleResetPin} disabled={resettingPin}>
                      {resettingPin ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                      Reset PIN
                    </Button>
                  )}
                  {!delegated && detailUser.role !== "parent" && apiEnabled() && (
                    <Button size="sm" variant="outline" onClick={handleResetTwoFactor} title="For staff who lost the phone with their authenticator app">
                      <ShieldOff className="h-3.5 w-3.5" />
                      Reset two-step sign-in
                    </Button>
                  )}
                  {/* Troubleshoot without the parent's PIN: their portal, read-only, 30 minutes. */}
                  {canView && detailUser.role === "parent" && (
                    <Button size="sm" variant="outline" onClick={() => handleViewAsParent(detailUser.id)} title="Open this parent's portal read-only in a new tab, for 30 minutes">
                      <MonitorSmartphone className="h-3.5 w-3.5" />
                      View as parent
                    </Button>
                  )}
                </div>
                {canEdit && !(channels.email || channels.whatsApp || channels.sms) && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No delivery channel is enabled, so Reset PIN is the only way to issue new access right now —
                    turn on Email, WhatsApp or SMS in Settings &rarr; Integrations to send credentials directly.
                  </p>
                )}
                {canEdit && pinResult && (
                  pinResult.ok ? (
                    <div className="mt-3 rounded-lg border border-success/30 bg-success/10 px-3 py-2.5">
                      <p className="text-xs font-medium text-success">
                        New temporary PIN for {detailUser.name} — share it with them yourself:
                      </p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <span className="rounded-md bg-card px-2.5 py-1 font-mono text-lg font-bold tracking-[0.3em] text-foreground">
                          {pinResult.pin}
                        </span>
                        <Button size="sm" variant="outline" onClick={() => handleCopyPin(pinResult.pin)}>
                          {pinCopied ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {pinCopied ? "Copied" : "Copy"}
                        </Button>
                      </div>
                      <p className="mt-1.5 text-xs text-success/80">
                        This replaces their old PIN immediately — it won&apos;t work again.
                      </p>
                    </div>
                  ) : (
                    <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-warning/10 px-3 py-2 text-xs font-medium text-warning-foreground">
                      {pinResult.message}
                    </p>
                  )
                )}
                {sendResult && (
                  <p
                    className={cn(
                      "mt-3 flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs font-medium",
                      sendResult.ok ? "bg-success/10 text-success" : "bg-warning/10 text-warning-foreground"
                    )}
                  >
                    {sendResult.ok && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    {sendResult.message}
                  </p>
                )}
              </div>
              )}

              <DialogFooter className="border-t border-border pt-4 sm:flex-wrap sm:items-center sm:justify-between">
                {canDelete ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setDeleteTarget(detailUser)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Account
                  </Button>
                  {/* Hard delete is scoped to Parent accounts only — a Teacher/Admin/Sub Admin's
                      own data (batches, class sessions, payouts) is shared with other families'
                      records in a way a Parent's own data never is; see UserDeletionService's
                      own doc comment for the full reasoning. */}
                  {detailUser.role === "parent" && (
                    <Button
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      disabled={loadingHardDeleteUserPreview}
                      onClick={() => openHardDeleteUser(detailUser)}
                      title="Permanently deletes this account and every mapped record — invoices, payments, enrollments, engagement, everything. Logged first, but not recoverable from the UI."
                    >
                      {loadingHardDeleteUserPreview ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      Delete All Data
                    </Button>
                  )}
                </div>
                ) : (
                  <span />
                )}
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  <Button variant="outline" onClick={() => setDetailUser(null)}>
                    Close
                  </Button>
                  {canEdit && <Button onClick={() => openEdit(detailUser)}>Edit Profile</Button>}
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this account?"
        description={
          deleteTarget
            ? `${deleteTarget.name}'s account will be removed from ${brand.name}. This can't be undone from the UI.`
            : undefined
        }
        confirmLabel="Delete Account"
        destructive
        onConfirm={handleDeleteUser}
      />

      <ConfirmDialog
        open={!!deleteChildTarget}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteChildTarget(null);
            setChildDeleteNeedsWithdraw(false);
          }
        }}
        title={childDeleteNeedsWithdraw ? "Withdraw and delete this student record?" : "Delete this student record?"}
        description={
          deleteChildTarget
            ? [
                childDeleteNeedsWithdraw
                  ? `${deleteChildTarget.name} still has an active batch enrolment. Confirming will withdraw them from every batch (freeing their seat) and then remove the record.`
                  : `${deleteChildTarget.name}'s record will be removed. This is blocked if they still have an active batch enrolment or an unpaid invoice — withdraw/settle those first.`,
                // Paid invoices don't block deletion (only Pending/PartiallyPaid/Overdue do), so
                // this is the only place staff would otherwise learn that money was collected —
                // deleting the record does NOT refund it; that stays a manual step in Billing &
                // Finance. Shown only when there's actually something paid to call out.
                (deleteChildTarget as StudentRow).paidInvoiceTotal
                  ? `This student has ${formatCurrency((deleteChildTarget as StudentRow).paidInvoiceTotal!)} in paid invoices. Deleting the record will NOT refund this automatically — process a refund from Billing & Finance → Refunds if one is owed.`
                  : null,
              ]
                .filter(Boolean)
                .join(" ")
            : undefined
        }
        confirmLabel={deletingChild ? "Deleting…" : childDeleteNeedsWithdraw ? "Withdraw & Delete" : "Delete Student"}
        destructive
        onConfirm={handleDeleteChild}
      />

      <ConfirmDialog
        open={!!hardDeleteUserTarget}
        onOpenChange={(open) => {
          if (!open) {
            setHardDeleteUserTarget(null);
            setHardDeleteUserPreview(null);
          }
        }}
        title="Permanently delete all of this account's data?"
        description={hardDeleteUserTarget ? renderHardDeletePreview(hardDeleteUserPreview, `${hardDeleteUserTarget.name}'s account`) : undefined}
        confirmLabel="Delete All Data"
        destructive
        onConfirm={handleHardDeleteUser}
      />

      <ConfirmDialog
        open={!!hardDeleteChildTarget}
        onOpenChange={(open) => {
          if (!open) {
            setHardDeleteChildTarget(null);
            setHardDeleteChildPreview(null);
          }
        }}
        title="Permanently delete all of this student's data?"
        description={hardDeleteChildTarget ? renderHardDeletePreview(hardDeleteChildPreview, `${hardDeleteChildTarget.name}'s record`) : undefined}
        confirmLabel="Delete All Data"
        destructive
        onConfirm={handleHardDeleteChild}
      />

      <ConfirmDialog
        open={!!bulkConfirmIds}
        onOpenChange={(open) => !open && setBulkConfirmIds(null)}
        title={`Resend credentials to ${bulkConfirmIds?.length ?? 0} user(s)?`}
        description="Each person gets a new temporary PIN and their previous one stops working. Use this for a batch of accounts that all need a credentials reset — not routinely."
        confirmLabel="Send"
        onConfirm={() => {
          if (!bulkConfirmIds) return;
          return handleBulkResend(bulkConfirmIds).then(() => setBulkConfirmIds(null));
        }}
      />

      {/* Edit profile dialog */}
      <Dialog open={!!editUser} onOpenChange={(open) => !open && setEditUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-first">First name <span className="text-destructive">*</span></Label>
                <Input
                  id="edit-first"
                  value={editForm.firstName}
                  onChange={(e) => setEditForm((f) => ({ ...f, firstName: e.target.value }))}
                  placeholder="e.g. Simran"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-last">Last name</Label>
                <Input
                  id="edit-last"
                  value={editForm.lastName}
                  onChange={(e) => setEditForm((f) => ({ ...f, lastName: e.target.value }))}
                  placeholder="e.g. Kaur"
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-email">Email <span className="text-destructive">*</span></Label>
              <Input
                id="edit-email"
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="name@example.com"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-phone">Phone</Label>
              <Input
                id="edit-phone"
                placeholder="+91 90000 00000"
                value={editForm.phone}
                onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </div>
            {!delegated && editUser?.role !== "admin" && (
              <div className="grid gap-1.5">
                <Label htmlFor="edit-role-select">Role</Label>
                <Select value={editRole} onValueChange={setEditRole}>
                  <SelectTrigger id="edit-role-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {addUserRoleOptions.map((option) => (
                      <SelectItem key={option.key} value={option.key}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {editRole !== editUser?.role && (
                  <p className="text-xs text-muted-foreground">
                    Changing the account type only works while there&rsquo;s no history behind it yet (e.g. a parent with no
                    children, a teacher with no classes).
                  </p>
                )}
              </div>
            )}
            {editRole === "teacher" && canListDepartments && (
              <div className="grid gap-1.5">
                <Label htmlFor="edit-department-select">Department</Label>
                <Select value={editDepartment} onValueChange={setEditDepartment}>
                  <SelectTrigger id="edit-department-select">
                    <SelectValue placeholder="Select a department" />
                  </SelectTrigger>
                  <SelectContent>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          {editError && <p className="text-sm font-medium text-destructive">{editError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditUser(null)}>
              Cancel
            </Button>
            <Button onClick={handleUpdateUser} disabled={editSaving}>
              {editSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {editSaving ? "Saving…" : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Student detail dialog */}
      <Dialog open={!!detailChild} onOpenChange={(open) => !open && setDetailChild(null)}>
        <DialogContent className="max-w-2xl grid-cols-[minmax(0,1fr)]">
          {detailChild && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <UserAvatar name={detailChild.name} color={detailChild.avatarColor} />
                  <div>
                    <DialogTitle>{detailChild.name}</DialogTitle>
                    <DialogDescription>
                      {[detailChild.grade, detailChild.age ? `Age ${detailChild.age}` : ""].filter(Boolean).join(" · ")}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Parent</p>
                  <p className="mt-1 font-medium text-foreground">
                    {(detailChild as StudentRow).parentName ?? getParentById(detailChild.parentId)?.name ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Course</p>
                  <p className="mt-1 font-medium text-foreground">
                    {(detailChild as StudentRow).courseName ?? getCourseById(detailChild.courseId)?.name ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Classes Completed</p>
                  <p className="mt-1 font-medium text-foreground">{detailChild.classesCompleted}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Classes Remaining</p>
                  <p className="mt-1 font-medium text-foreground">{detailChild.classesRemaining}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Attendance</p>
                  <p className="mt-1 font-medium text-foreground">
                    {detailChild.attendancePercent === undefined ? "—" : `${detailChild.attendancePercent}%`}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Fee Status</p>
                  <div className="mt-1">
                    <FeeStatusBadge status={detailChild.feeStatus} />
                  </div>
                </div>
              </div>

              {/* AI engagement analytics — quiz accuracy, board participation, talk-time and
                  camera attentiveness from live-classroom signals, plus generated narrative
                  insights. Built server-side but never surfaced anywhere until now. */}
              {apiEnabled() && tenantAiEnabled && (
                <div className="mt-4 rounded-xl border border-border bg-muted/20 p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <p className="text-xs font-medium text-muted-foreground">AI Engagement Analytics</p>
                  </div>
                  {!canSeeAnalytics ? (
                    <p className="text-sm text-muted-foreground">Engagement analytics need Reports &amp; Analytics access, which this account doesn&apos;t have.</p>
                  ) : analyticsLoading ? (
                    <p className="text-sm text-muted-foreground">Loading…</p>
                  ) : !analytics ? (
                    <p className="text-sm text-muted-foreground">No engagement data yet — appears once this student has attended a live class.</p>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div>
                          <p className="text-lg font-bold text-foreground">{analytics.averageEngagementScore}</p>
                          <p className="text-xs text-muted-foreground">Engagement score</p>
                        </div>
                        <div>
                          <p className="text-lg font-bold text-foreground">
                            {analytics.quizAttempts > 0 ? Math.round((100 * analytics.quizCorrect) / analytics.quizAttempts) : 0}%
                          </p>
                          <p className="text-xs text-muted-foreground">Quiz accuracy ({analytics.quizAttempts} attempts)</p>
                        </div>
                        <div>
                          <p className="flex items-center gap-1 text-lg font-bold text-foreground">
                            <Mic className="h-3.5 w-3.5 text-muted-foreground" /> {Math.round(analytics.talkTimeSeconds / 60)}m
                          </p>
                          <p className="text-xs text-muted-foreground">Talk time</p>
                        </div>
                        <div>
                          <p className="flex items-center gap-1 text-lg font-bold text-foreground">
                            <Video className="h-3.5 w-3.5 text-muted-foreground" /> {Math.round(analytics.cameraOnSeconds / 60)}m
                          </p>
                          <p className="text-xs text-muted-foreground">Camera on</p>
                        </div>
                      </div>
                      {analytics.insights.length > 0 && (
                        <ul className="mt-3 flex flex-col gap-1.5 border-t border-border pt-3">
                          {analytics.insights.map((insight, i) => (
                            <li key={i} className="text-xs text-foreground/90">
                              {insight}
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              )}

              <ChildSchedulePreferenceSummary preference={(detailChild as StudentRow | null)?.schedulePreference} />

              {/* RM special enrolment notes — visible on the profile to whoever is the RM. Saving them
                  (updateStudentNotes) is UserManagement:Edit on the backend, so the field is read-only without it. */}
              <div className="mt-2 flex flex-col gap-1.5">
                <Label htmlFor="rm-notes">Relationship Manager notes</Label>
                <Textarea
                  id="rm-notes"
                  placeholder="e.g. Enrolled during the discount window; services begin after 4 months."
                  value={childNotes}
                  onChange={(e) => setChildNotes(e.target.value)}
                  rows={3}
                  disabled={!canEdit}
                />
                <p className="text-xs text-muted-foreground">Shown on this child's profile to the current RM and admins.</p>
              </div>

              <DialogFooter className="border-t border-border pt-4 sm:flex-wrap sm:items-center sm:justify-between">
                {canDelete && <div className="flex flex-wrap gap-2">
                  <Button
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setDeleteChildTarget(detailChild)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Student
                  </Button>
                  <Button
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={loadingHardDeleteChildPreview}
                    onClick={() => openHardDeleteChild(detailChild)}
                    title="Permanently deletes this student and every mapped record — enrollments, invoices, payments, attendance, engagement, everything. Logged first, but not recoverable from the UI. Never affects the parent account."
                  >
                    {loadingHardDeleteChildPreview ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    Delete All Data
                  </Button>
                </div>}
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  <Button variant="outline" onClick={() => setDetailChild(null)}>
                    Close
                  </Button>
                  {canEdit && <Button
                    disabled={savingNotes}
                    onClick={async () => {
                      if (!detailChild) return;
                      // Matches handleUpdateUser/handleCreateUser's pattern elsewhere on this
                      // page: stay clickable in demo mode and say so via the shared banner,
                      // rather than silently greying out with no explanation.
                      if (!apiEnabled()) {
                        setBanner({ ok: true, text: "Demo mode — no notes actually saved." });
                        setDetailChild(null);
                        return;
                      }
                      setSavingNotes(true);
                      try {
                        await updateStudentNotes(detailChild.id, childNotes.trim());
                        setDetailChild(null);
                      } catch {
                        /* keep dialog open on failure */
                      } finally {
                        setSavingNotes(false);
                      }
                    }}
                  >
                    {savingNotes && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {savingNotes ? "Saving…" : "Save notes"}
                  </Button>}
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Add user dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <span
              className={cn(INITIALS_TEXT, "flex h-11 w-11 items-center justify-center rounded-xl")}
              style={initialsStyle(CHART_PALETTE[4], "1A")}
            >
              <HeartHandshake className="h-5 w-5" />
            </span>
            <DialogTitle>Add New User</DialogTitle>
            <DialogDescription>
              {apiEnabled()
                ? "Create a parent, teacher or staff account. Login credentials are emailed automatically."
                : "Create a parent, teacher or staff account. This is a mock form — no data is persisted."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="add-name">Full name <span className="text-destructive">*</span></Label>
              <Input id="add-name" placeholder="e.g. Simran Kaur" value={addName} onChange={(e) => setAddName(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="add-email">Email <span className="text-destructive">*</span></Label>
              <Input id="add-email" type="email" placeholder="name@example.com" value={addEmail} onChange={(e) => setAddEmail(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="add-phone">Phone</Label>
              <Input id="add-phone" placeholder="+91 90000 00000" value={addPhone} onChange={(e) => setAddPhone(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="add-role-select">Role</Label>
              <Select value={addRole} onValueChange={setAddRole}>
                <SelectTrigger id="add-role-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {addUserRoleOptions.map((option) => (
                    <SelectItem key={option.key} value={option.key}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {addRole === "teacher" && !canListDepartments && (
              <p className="-mt-2 text-xs text-muted-foreground">
                Department can be assigned afterwards from Departments — this form creates the account without one.
              </p>
            )}
            {addRole === "teacher" && canListDepartments && (
              <div className="grid gap-1.5">
                <Label htmlFor="add-department-select">Department</Label>
                <Select value={addDepartment} onValueChange={setAddDepartment}>
                  <SelectTrigger id="add-department-select">
                    <SelectValue placeholder="Select a department" />
                  </SelectTrigger>
                  <SelectContent>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          {addError && <p className="text-sm font-medium text-destructive">{addError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateUser} disabled={addSubmitting}>
              {addSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {addSubmitting ? "Creating…" : "Create User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
