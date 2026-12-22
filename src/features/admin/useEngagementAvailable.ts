import { useEffect, useState } from "react";
import { getAcademyEngagement } from "@/api/academyEngagement";

/** Whether the engagement endpoint exists for this academy; null while unknown. Any failure (older backend, no permission, outage) hides the tab. */
export function useEngagementAvailable(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    getAcademyEngagement("30d").then(
      (d) => live && setOk(!!d && typeof d === "object" && typeof (d as { overall?: unknown }).overall === "object" && Array.isArray((d as { atRisk?: unknown }).atRisk)),
      () => live && setOk(false),
    );
    return () => { live = false; };
  }, []);
  return ok;
}
