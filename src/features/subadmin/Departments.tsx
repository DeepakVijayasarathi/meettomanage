import AdminDepartments from "@/features/admin/Departments";

/** The delegated portals' departments page: the admin screen, limited to what this account was granted. */
export default function SubAdminDepartments() {
  return <AdminDepartments delegated />;
}
