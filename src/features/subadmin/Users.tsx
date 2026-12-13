import AdminUsers from "@/features/admin/Users";

/** The delegated portals' users page: the admin screen, limited to what this account was granted. */
export default function SubAdminUsers() {
  return <AdminUsers delegated />;
}
