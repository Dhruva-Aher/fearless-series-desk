export function pct(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

export function evidenceChip(count: number, sampleSize: number): string {
  return `${count}/${sampleSize}`;
}
