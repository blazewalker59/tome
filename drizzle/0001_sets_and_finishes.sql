-- Sets, per-copy finishes, pick-your-set packs; readership rarity removed.
--
-- PRODUCT RESET (authorised by the owner, Dec 2026): rarity changes meaning
-- from "a property of the book" to "a property of your copy", so every
-- existing card, pack, reader number and puzzle play is cleared. Accounts,
-- sessions and the catalog are kept. Backup + Time Travel bookmark taken
-- before this ran in production (see docs/launch-runbook.md).
DELETE FROM `cards`;--> statement-breakpoint
DELETE FROM `packs`;--> statement-breakpoint
DELETE FROM `book_readers`;--> statement-breakpoint
DELETE FROM `daily_plays`;--> statement-breakpoint
UPDATE `users` SET `imported_at` = NULL;--> statement-breakpoint
CREATE TABLE `set_books` (
	`set_slug` text NOT NULL,
	`book_id` integer NOT NULL,
	`number` integer NOT NULL,
	PRIMARY KEY(`set_slug`, `book_id`),
	FOREIGN KEY (`set_slug`) REFERENCES `sets`(`slug`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `set_books_book_uq` ON `set_books` (`book_id`);--> statement-breakpoint
CREATE TABLE `sets` (
	`slug` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`pitch` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE `cards` ADD `finish` text DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE `cards` ADD `polish` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `packs` ADD `set_slug` text;--> statement-breakpoint
ALTER TABLE `packs` ADD `hit_floor` text;--> statement-breakpoint
ALTER TABLE `packs` ADD `pulls` text;--> statement-breakpoint
ALTER TABLE `books` DROP COLUMN `rarity`;