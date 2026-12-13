/**
 * Server Monitoring reads the shared infrastructure (every academy's servers, backups, recorders). The API refuses it to
 * every academy account ("reserved for the service operator"), so against a real backend the menu entry and the page are
 * hidden from academy users instead of showing a screen that is permanently empty or contradicts itself.
 */
export function isOperatorOnlyPath(path: string): boolean {
  return /^\/(?:admin|itadmin|executive)\/monitoring(?:\/|$)/i.test(path.replace(/\/+$/, "") + "/");
}
