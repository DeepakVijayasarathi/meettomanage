import AdminBatches from "@/features/admin/Batches";

/** The delegated portals' batch page: the admin screen, limited to what this account was granted. */
export default function SubAdminBatches() {
  return <AdminBatches delegated />;
}
