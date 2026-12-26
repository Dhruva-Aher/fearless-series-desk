export function comparePatchesDescending(a: string, b: string): number {
  const patchA = a.split(".").map(Number);
  const patchB = b.split(".").map(Number);

  for (let i = 0; i < Math.max(patchA.length, patchB.length); i++) {
    const diff = (patchB[i] ?? 0) - (patchA[i] ?? 0);
    if (diff !== 0) return diff;
  }

  return 0;
}