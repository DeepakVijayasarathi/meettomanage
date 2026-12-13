import AdminActivityBank from "@/features/admin/ActivityBank";

/** The delegated portals' activity bank page: the admin screen, limited to what this account was granted. */
export default function SubAdminActivityBank() {
  return <AdminActivityBank delegated />;
}
