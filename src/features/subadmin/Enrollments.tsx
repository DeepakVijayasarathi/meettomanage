import AdminEnrollments from "@/features/admin/Enrollments";

/** The delegated portals' enrollment review page: the admin screen, limited to what this account was granted. */
export default function SubAdminEnrollments() {
  return <AdminEnrollments delegated />;
}
