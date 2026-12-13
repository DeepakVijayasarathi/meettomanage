import AdminPaymentMapping from "@/features/admin/PaymentMapping";

/** The delegated portals' payment mapping page: the admin screen, limited to what this account was granted. */
export default function SubAdminPaymentMapping() {
  return <AdminPaymentMapping delegated />;
}
