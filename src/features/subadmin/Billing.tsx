import AdminBilling from "@/features/admin/Billing";

/** The delegated portals' billing page: the admin screen, limited to what this account was granted. */
export default function SubAdminBilling() {
  return <AdminBilling delegated />;
}
