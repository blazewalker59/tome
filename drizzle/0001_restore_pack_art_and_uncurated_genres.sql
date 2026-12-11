-- Data-only migration (no schema change). Every statement is guarded so it
-- only touches rows still in the exact state it was written for: re-running
-- it, or running it on a database without these rows (local dev, the
-- integration suite), changes nothing.

-- 1. Starter-pack art: the owner's own Midjourney renders, now self-hosted
--    as static assets (public/packs/*.webp, content-hashed, immutable cache)
--    because cdn.midjourney.com forbids cross-origin embedding. Only rows
--    still pointing at the original render are rewritten, so an admin's
--    later choice of art is never overwritten.
UPDATE packs SET cover_image_url = '/packs/modern-nonfiction-starter.fcc23cfa.webp'
  WHERE slug = 'modern-nonfiction-starter'
    AND cover_image_url = 'https://cdn.midjourney.com/2cefa66a-8074-465c-aa1f-5c5d92113df4/0_1.png';
--> statement-breakpoint
UPDATE packs SET cover_image_url = '/packs/modern-romance-starter.d71eb839.webp'
  WHERE slug = 'modern-romance-starter'
    AND cover_image_url = 'https://cdn.midjourney.com/56f61951-2025-4545-8f82-ea7e359475cf/0_2.png';
--> statement-breakpoint
UPDATE packs SET cover_image_url = '/packs/modern-fantasy-starter.9293bec0.webp'
  WHERE slug = 'modern-fantasy-starter'
    AND cover_image_url = 'https://cdn.midjourney.com/f6095330-0502-4033-88e1-b8eaab4e27f5/0_2.png';
--> statement-breakpoint
UPDATE packs SET cover_image_url = '/packs/modern-sci-fi-starter.b200d333.webp'
  WHERE slug = 'modern-sci-fi-starter'
    AND cover_image_url = 'https://cdn.midjourney.com/1fc744bd-17e9-4948-b8df-2724e77c75b3/0_0.png';
--> statement-breakpoint
UPDATE packs SET cover_image_url = '/packs/modern-realist-fiction-starter.ff82e364.webp'
  WHERE slug = 'modern-realist-fiction-starter'
    AND cover_image_url = 'https://cdn.midjourney.com/bb85e6ed-86f4-4047-aede-423a0db6026c/0_3.png';
--> statement-breakpoint

-- 2. Curate genres for books ingested through paths that can't curate
--    (catalog search / user packs / reading log store the `unknown`
--    sentinel). Keyed by Hardcover id; only rows still `unknown` change.
--    Genre is display + admin metadata only: it does not feed rarity,
--    pack pools or pull weights.
UPDATE books SET genre = 'fantasy', updated_at = unixepoch()
  WHERE genre = 'unknown' AND hardcover_id IN (
    386446, -- The Way of Kings
    459452, -- Oathbringer
    369692, -- Mistborn: The Final Empire
    429039, -- The Grace of Kings
    380764, -- The Lies of Locke Lamora
    470689, -- The Bone Ship's Wake
    428290  -- A Court of Thorns and Roses
  );
--> statement-breakpoint
UPDATE books SET genre = 'science-fiction', updated_at = unixepoch()
  WHERE genre = 'unknown' AND hardcover_id = 427578; -- Project Hail Mary
--> statement-breakpoint
UPDATE books SET genre = 'romance', updated_at = unixepoch()
  WHERE genre = 'unknown' AND hardcover_id = 379737; -- It Ends With Us
--> statement-breakpoint
UPDATE books SET genre = 'literary-fiction', updated_at = unixepoch()
  WHERE genre = 'unknown' AND hardcover_id = 382278; -- Little Fires Everywhere
--> statement-breakpoint

-- 3. Author dropped at ingest: Hardcover credits Colson Whitehead as
--    "Author/Narrator", which the old exact-match role filter skipped (fixed
--    in extractAuthors). `authors` and its search key `authors_text` are
--    written together, as setAuthors() does.
UPDATE books SET authors = '["Colson Whitehead"]', authors_text = 'colson whitehead', updated_at = unixepoch()
  WHERE hardcover_id = 430515 AND authors = '[]'; -- The Nickel Boys
