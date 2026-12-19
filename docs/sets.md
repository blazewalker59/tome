# Starter sets, finishes and packs

Shine belongs to **your copy**, never to a book. Packs are opened from one of
five curated **starter sets**, each a fixed, numbered checklist.

## Sets

| Set | Code | Books | Theme |
| --- | --- | --- | --- |
| Modern Fantasy | MF | 60 | Fantasy everyone's talking about, from book one |
| Science Fiction | SF | 77 | Starships, AIs and near futures: the sci-fi everyone recommends |
| Contemporary Fiction | CF | 72 | Modern literary and popular fiction |
| Contemporary Nonfiction | NF | 69 | True stories and big ideas worth the hype |
| Classics | CL | 72 | The books everyone means to read |

Rules: mostly recognisable, some respected deeper cuts, series openers and
standalones only, at most two books per author, one set per book.

- **Definitions:** `src/lib/sets/definitions.ts` (Hardcover ids; gap books by title + author).
- **Readable lists:** `research/tome-direction/sets-final.md`.
- **Writing them to D1:** Admin → **Sync sets**. It finds each book in the catalog, looks gap books up on Hardcover (Worker secret), upserts them, then rewrites `sets` / `set_books`. Re-run it after editing the definitions.

## Finishes and odds

Every card's finish is rolled when it's pulled (`src/lib/cards/finish.ts`):

| Finish | Cards 1–4 | Card 5 (the hit) | In a pack |
| --- | --- | --- | --- |
| Mythic | 2% | 6% | 13% (about 1 per 7 packs) |
| Holo | 8% | 24% | 54% |
| Foil | 20% | 70% | 100% |
| Standard | 70% | 0% | — |

"In a pack" is the chance of at least one card of that finish or better. The
UI shows this table (computed from the same constants) on the Packs page and
on every set page.

- **Duplicates:** your copy only gets better. A better finish replaces yours; otherwise it gains **polish**, and 3 polish raises it a tier (up to Holo; Mythic only comes from a pull).
- **Edge:** your own rating once read adds a gilt (4★) or holo (5★) edge, independent of the finish.
- **Book choice:** within a set, books you don't own are 3× as likely as ones you do.

## Packs

- **Daily** (showing up) and **Puzzle** (finishing the daily) packs: you **pick the set** when you open them on `/packs`.
- **Bonus** packs come from set milestones (25 / 50 / 75 / 100% collected) with a better card 5 (Foil+ / Holo+ / Holo+ / Mythic). Granted idempotently on any visit.
- **First Edition** (after a Hardcover import): five of your own books, pressed at Foil or better.

Any card counts toward a set's checklist: pack pulls, kept puzzle books and
Hardcover imports.

## The December 2026 reset

Migration `0001_sets_and_finishes` cleared all cards, packs, reader numbers
and puzzle plays (accounts, sessions and the catalog were kept) and dropped
the old readership-based `books.rarity`. The owner authorised it; a D1 export
and a Time Travel bookmark were taken first (see the PR).

Migration `0002_drop_stub_editions` removed three stub catalog rows the first
sync matched by mistake (guarded: only if nothing referenced them).
