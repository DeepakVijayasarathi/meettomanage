import Permissions from "@/features/admin/Permissions";

/** The delegated portals' permissions page: a read-only view of this account's own grants (the editor stays admin-only). */
export default function SubAdminPermissions() {
  return <Permissions delegated />;
}
