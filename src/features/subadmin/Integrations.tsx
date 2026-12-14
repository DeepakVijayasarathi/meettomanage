import { Plug } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";

/**
 * Integrations (email, WhatsApp/SMS, payment gateway, video, recording) and file storage are configured per academy by
 * the platform operator on the platform Tenants page, so this screen no longer edits them.
 */
export default function SubAdminIntegrations() {
  return (
    <div>
      <PageHeader title="Integrations" description="Third-party services such as email, WhatsApp, payment gateways and video." />
      <EmptyState
        icon={Plug}
        title="Managed by the platform team"
        description="Integrations and file storage are set up for your academy by the platform administrator. Contact them if something needs to change."
      />
    </div>
  );
}
