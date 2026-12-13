import AdminProgressReports from "@/features/admin/ProgressReports";

/** The delegated portals' progress reports page: the admin screen, limited to what this account was granted. */
export default function SubAdminProgressReports() {
  return <AdminProgressReports delegated />;
}
