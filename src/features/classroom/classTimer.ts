export function scheduledElapsedSeconds(scheduledStartAtUtc: string | null, nowMs: number): number | null {
  if (!scheduledStartAtUtc) return null;
  const startMs = Date.parse(scheduledStartAtUtc);
  if (!Number.isFinite(startMs) || nowMs < startMs) return null;
  return Math.floor((nowMs - startMs) / 1000);
}

export function formatElapsedSeconds(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}
