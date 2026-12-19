CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`id_token` text,
	`password` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `accounts_user_idx` ON `accounts` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_provider_uq` ON `accounts` (`provider_id`,`account_id`);--> statement-breakpoint
CREATE TABLE `book_readers` (
	`book_id` integer PRIMARY KEY NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `books` (
	`id` integer PRIMARY KEY NOT NULL,
	`slug` text,
	`title` text NOT NULL,
	`authors` text DEFAULT '[]' NOT NULL,
	`authors_text` text DEFAULT '' NOT NULL,
	`cover_url` text,
	`description` text,
	`pages` integer,
	`release_year` integer,
	`genre` text NOT NULL,
	`moods` text DEFAULT '[]' NOT NULL,
	`rating` real,
	`ratings_count` integer DEFAULT 0 NOT NULL,
	`readers_count` integer DEFAULT 0 NOT NULL,
	`rarity` text DEFAULT 'common' NOT NULL,
	`in_pool` integer DEFAULT false NOT NULL,
	`fetched_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `books_pool_idx` ON `books` (`in_pool`,`ratings_count`);--> statement-breakpoint
CREATE INDEX `books_authors_text_idx` ON `books` (`authors_text`);--> statement-breakpoint
CREATE TABLE `cards` (
	`user_id` text NOT NULL,
	`book_id` integer NOT NULL,
	`state` text DEFAULT 'proof' NOT NULL,
	`source` text NOT NULL,
	`source_ref` text,
	`acquired_at` integer DEFAULT (unixepoch()) NOT NULL,
	`started_at` integer,
	`bound_at` integer,
	`reader_number` integer,
	`pre_tome` integer DEFAULT false NOT NULL,
	`rating` real,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	PRIMARY KEY(`user_id`, `book_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `cards_user_state_idx` ON `cards` (`user_id`,`state`,`bound_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `cards_reader_number_uq` ON `cards` (`book_id`,`reader_number`) WHERE reader_number IS NOT NULL;--> statement-breakpoint
CREATE TABLE `daily_plays` (
	`user_id` text NOT NULL,
	`date` text NOT NULL,
	`moves` text NOT NULL,
	`hints` integer DEFAULT false NOT NULL,
	`won` integer NOT NULL,
	`completed_at` integer DEFAULT (unixepoch()) NOT NULL,
	PRIMARY KEY(`user_id`, `date`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `daily_puzzles` (
	`date` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`data` text NOT NULL,
	`version` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `packs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`ref` text NOT NULL,
	`book_ids` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`opened_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `packs_grant_uq` ON `packs` (`user_id`,`kind`,`ref`);--> statement-breakpoint
CREATE INDEX `packs_user_open_idx` ON `packs` (`user_id`,`opened_at`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token` text NOT NULL,
	`expires_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_unique` ON `sessions` (`token`);--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`username` text NOT NULL,
	`display_name` text,
	`avatar_url` text,
	`hardcover_username` text,
	`imported_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE TABLE `verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verifications_identifier_idx` ON `verifications` (`identifier`);