import AdminPayouts from "@/features/admin/Payouts";

/** The delegated portals' payouts page: the admin screen, limited to what this account was granted. */
export default function SubAdminPayouts() {
  return <AdminPayouts delegated />;
}
