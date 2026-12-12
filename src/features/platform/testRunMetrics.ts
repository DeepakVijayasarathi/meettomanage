export const passRate = (passed: number, total: number) => (total === 0 ? 0 : Math.round((passed / total) * 1000) / 10);

export const formatDuration = (ms: number) =>
  ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60_000)} m ${Math.round((ms % 60_000) / 1000)} s`;
