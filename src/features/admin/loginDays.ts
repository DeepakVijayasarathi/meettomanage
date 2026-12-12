const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Groups sign-ins by local calendar day: the first and last sign-in and how many. Newest day first. */
export function summariseDays(logins: string[]) {
  const days = new Map<string, Date[]>();
  for (const iso of logins) {
    const d = new Date(iso);
    const key = dayKey(d);
    days.set(key, [...(days.get(key) ?? []), d]);
  }
  return [...days.entries()].map(([key, list]) => {
    const sorted = list.sort((a, b) => a.getTime() - b.getTime());
    return { key, date: sorted[0], first: sorted[0], last: sorted[sorted.length - 1], count: sorted.length };
  }).sort((a, b) => b.key.localeCompare(a.key));
}
