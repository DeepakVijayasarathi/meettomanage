import AdminCourses from "@/features/admin/Courses";

/** The delegated portals' courses page: the admin screen, limited to what this account was granted. */
export default function SubAdminCourses() {
  return <AdminCourses delegated />;
}
