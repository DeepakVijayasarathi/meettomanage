import AdminEmailTemplates from "@/features/admin/EmailTemplates";

/** The delegated portals' email templates page: the admin screen, limited to what this account was granted. */
export default function SubAdminEmailTemplates() {
  return <AdminEmailTemplates delegated />;
}
