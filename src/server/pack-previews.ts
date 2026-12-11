import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { getDb } from "@/db/client";
import { books, packBooks } from "@/db/schema";
import { groupPreviewCovers } from "@/lib/packs/preview";

type Database = Awaited<ReturnType<typeof getDb>>;

/**
 * Booster art: the first few covers (by pack position) of each pack, for
 * the crimped booster wrappers on /rip, home and the feed. One batched
 * query for the whole page regardless of how many packs it shows.
 *
 * Soft-deleted books are skipped so a tombstoned cover never decorates a
 * pack; packs with no covers simply get an empty list and render the
 * wrapper without a fan.
 */
export async function loadPreviewCovers(
  database: Database,
  packIds: ReadonlyArray<string>,
  perPack = 3,
): Promise<Record<string, Array<string>>> {
  if (packIds.length === 0) return {};
  const rows = await database
    .select({ packId: packBooks.packId, coverUrl: books.coverUrl })
    .from(packBooks)
    .innerJoin(books, eq(packBooks.bookId, books.id))
    .where(
      and(
        inArray(packBooks.packId, [...packIds]),
        isNotNull(books.coverUrl),
        isNull(books.deletedAt),
      ),
    )
    .orderBy(asc(packBooks.packId), asc(packBooks.position));
  return groupPreviewCovers(rows, perPack);
}
