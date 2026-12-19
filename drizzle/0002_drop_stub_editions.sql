-- One-off cleanup (owner-approved): three stub editions the first sets sync
-- matched by mistake (The Emperor of All Maladies #551960, The Warmth of
-- Other Suns #716295, The Talented Mr. Ripley #1121992). The real works were
-- added by the next sync. Guarded: a row is only removed if nothing uses it.
DELETE FROM `books`
WHERE `id` IN (551960, 716295, 1121992)
  AND `in_pool` = 0
  AND `id` NOT IN (SELECT `book_id` FROM `cards`)
  AND `id` NOT IN (SELECT `book_id` FROM `set_books`)
  AND `id` NOT IN (SELECT `book_id` FROM `book_readers`);
