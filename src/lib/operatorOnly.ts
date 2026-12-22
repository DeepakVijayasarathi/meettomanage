/**
 * Server Monitoring reads the shared infrastructure (every academy's servers, backups, recorders). The API refuses it to
 * every academy account ("reserved for the service operator"), so against a real backend the menu entry and the page are
 * hidden from academy users instead of showing a screen that is permanently empty or contradicts itself.
 *
 * The one exception is the academy admin's own landing page, /admin/monitoring, which against a real backend is
 * "Academy health": a view of that academy's own classes, connections and recordings (no infrastructure).
 */
export function isAcademyHealthPath(path: string): boolean {
  return /^\/admin\/monitoring\/+$/i.test(path.replace(/\/+$/, "") + "/");
}

export function isOperatorOnlyPath(path: string): boolean {
  if (isAcademyHealthPath(path)) return false;
  return /^\/(?:admin|itadmin|executive)\/monitoring(?:\/|$)/i.test(path.replace(/\/+$/, "") + "/");
}
