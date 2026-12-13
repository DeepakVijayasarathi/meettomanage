import AdminStoreInquiries from "@/features/admin/StoreInquiries";

/** The delegated portals' store inquiries page: the admin screen, limited to what this account was granted. */
export default function SubAdminStoreInquiries() {
  return <AdminStoreInquiries delegated />;
}
