import AdminFeeSuspension from "@/features/admin/FeeSuspension";

/** The delegated portals' fee suspension page: the admin screen, limited to what this account was granted. */
export default function SubAdminFeeSuspension() {
  return <AdminFeeSuspension delegated />;
}
