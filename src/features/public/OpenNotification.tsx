import { Navigate, useParams } from "react-router-dom";
import { routeForPush } from "@/api/notifications";
import { apiEnabled, getAccessToken } from "@/lib/api";
import { useSession } from "@/state/session";

/** Landing route for a tapped push notification: signs in first if needed, then goes to the matching page. */
export default function OpenNotification() {
  const { target = "home", targetId } = useParams();
  const { role, homePath } = useSession();
  if (!role || (apiEnabled() && !getAccessToken())) {
    return <Navigate to="/login" replace state={{ from: { pathname: `/open/${target}${targetId ? `/${targetId}` : ""}` } }} />;
  }
  // Sub Admin preset portals have their own home; only the plain roles get per-target pages.
  const home = homePath && !homePath.startsWith(`/${role}`) ? homePath : null;
  return <Navigate to={home ?? routeForPush(target, targetId, role)} replace />;
}
