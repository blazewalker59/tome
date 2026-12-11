/**
 * Group `(packId, coverUrl)` rows — already ordered by pack position — into
 * at most `perPack` covers per pack. Pure so the booster-art selection is
 * unit-testable apart from the query that feeds it.
 */
export function groupPreviewCovers(
  rows: ReadonlyArray<{ packId: string; coverUrl: string | null }>,
  perPack = 3,
): Record<string, Array<string>> {
  const out: Record<string, Array<string>> = {};
  for (const r of rows) {
    if (!r.coverUrl) continue;
    const list = (out[r.packId] ??= []);
    if (list.length < perPack && !list.includes(r.coverUrl))
      list.push(r.coverUrl);
  }
  return out;
}
