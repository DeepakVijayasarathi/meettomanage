export interface AdminAction { id: string; priority: "High" | "Medium" | "Low"; title: string; reason: string; done: boolean; }

export function parseAdminActions(content: string): AdminAction[] {
  const parsed = content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).flatMap((line, index) => {
    const match = line.replace(/^[-*\d.)\s]+/, "").match(/^ACTION\s*\|\s*(High|Medium|Low)\s*\|\s*([^|]+)\s*\|\s*(.+)$/i);
    if (!match) return [];
    const priority = `${match[1][0].toUpperCase()}${match[1].slice(1).toLowerCase()}` as AdminAction["priority"];
    return [{ id: `${Date.now()}-${index}`, priority, title: match[2].trim().slice(0, 160), reason: match[3].trim().slice(0, 500), done: false }];
  });
  if (parsed.length > 0) return parsed.slice(0, 7);
  const summary = content.replace(/[*#_`]/g, "").trim();
  return summary ? [{ id: `${Date.now()}-0`, priority: "Medium", title: "Review the AI operating brief", reason: summary.slice(0, 500), done: false }] : [];
}
