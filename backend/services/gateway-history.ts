// Aggregate separately from the 200 most recent raw gateway messages.
const metrics = ['temperature', 'humidity', 'light', 'soil'] as const;
type Bucket = { last: number; sums: number[]; counts: number[] };
const minute = 60_000;
function series(minutes: number, step: number) {
  return { span: minutes * minute, step: step * minute, buckets: new Map<number, Bucket>() };
}
const history = {
  '1h': series(60, 1),
  '24h': series(1440, 15),
  '7d': series(10080, 60),
};

export function recordHistory(record: Record<string, unknown>, now = Date.now()) {
  if (record.source === 'seed') return;
  const time = new Date(record.timestamp as string).getTime();
  if (!Number.isFinite(time) || time > now) return;
  const values = metrics.map(key => {
    const value = record[key];
    return typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  });
  if (!values.some(Number.isFinite)) return;
  for (const { span, step, buckets } of Object.values(history)) {
    if (time < now - span) continue;
    const start = Math.floor(time / step) * step;
    if (!buckets.has(start)) {
      for (const key of buckets.keys()) if (key + step <= now - span) buckets.delete(key);
      buckets.set(start, { last: time, sums: metrics.map(() => 0), counts: metrics.map(() => 0) });
    }
    const bucket = buckets.get(start)!;
    bucket.last = Math.max(time, bucket.last);
    values.forEach((value, i) => {
      if (Number.isFinite(value)) {
        bucket.sums[i] += value;
        bucket.counts[i]++;
      }
    });
  }
}

export function readHistory(range: keyof typeof history, now = Date.now()) {
  const { buckets, span } = history[range];
  return [...buckets.values()]
    .filter(bucket => bucket.last >= now - span)
    .sort((a, b) => a.last - b.last)
    .map(({ last, sums, counts }) => ({
      timestamp: new Date(last).toISOString(),
      ...Object.fromEntries(metrics.map((key, i) => [
        key, counts[i] ? Math.round(10 * sums[i] / counts[i]) / 10 : null,
      ])),
    }));
}
