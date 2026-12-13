import AdminPackages from "@/features/admin/Packages";

/** The delegated portals' packages page: the admin screen, limited to what this account was granted. */
export default function SubAdminPackages() {
  return <AdminPackages delegated />;
}
