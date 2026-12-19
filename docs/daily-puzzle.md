# Tome Daily

One puzzle a day at `/daily`, open to everyone (no account). Signed-in players
also earn a puzzle pack for finishing (win or lose) and can keep the day's
books as cards.

## The day

- **Boundary:** one global Tome day, midnight to midnight **America/New_York**.
  The server decides "today"; clients never send a date, so future days are
  unreachable and everyone shares the same puzzle number.
- **No public archive:** past days aren't playable. That keeps one puzzle
  pack per day simple and stops archive farming. Admin demo mode replays
  any date (below).
- **Frozen:** the first request of the day generates the puzzle and stores it
  in `daily_puzzles`; later catalog changes can't alter a board in play.

## Weekly rotation

| Day | Mode | Goal | Feedback per guess |
|---|---|---|---|
| Mon | **Highest** | the 3 highest-rated of 15 | trio average · "N of 3 right" |
| Tue | **Name the Author** | the author's name, typed in full | right-position letters stay lit; each miss unlocks the next clue card |
| Wed | **Closest** | the 3 books whose ratings are each nearest a shown target (mid-range) | average · "N of 3 right" |
| Thu | **Lowest** | the 3 lowest-rated | average · "N of 3 right" |
| Fri | **Name the Title** | a book's title, typed in full | same as Name the Author |
| Sat | **Exact** | the one trio whose average (2 dp) equals the target | average · too high/low by how much |
| Sun | **Middle** | the books ranked 7th–9th of 15 | average · "N of 3 right" |

Rating modes: 4 guesses of 3 books. Word modes: the answer is ONE unbroken run
of letter blanks ("New Moon" = 7 blanks, typed `newmoon`; no word gaps, so
length says nothing about word count). Guesses must be that many letters;
clues are a swipeable stack of cards; 6 wrong guesses ends it. **Hints are optional and OFF by default**: when switched on
before the first guess, they also mark which picks are in the answer.

### Why "Closest" works per book, not per trio average

A mid-range target can't have one clear best *trio average*: 455 trio
averages pack the middle so densely that the best and runner-up differ by a
third of a cent. Choosing the three books individually nearest the target
keeps exactly one answer with a real margin (4th-nearest ≥ 4¢ further than
3rd), and the target can sit anywhere in the middle of the board. Exact mode
keeps the trio-average idea, where uniqueness is possible (the sparse tails).

## Guarantees (tested)

Every rating-mode puzzle has exactly one best answer (checked by brute force
over all 455 trios) and a margin to the runner-up:

| Mode | Margin |
|---|---|
| Highest / Lowest | ≥ 6¢ between the 3rd and 4th book |
| Middle | ≥ 4¢ at both boundaries (6th/7th and 9th/10th) |
| Closest | 4th-nearest ≥ 4¢ further than the 3rd |
| Exact | every other trio's displayed average ≥ 2¢ away; never among the 4 most extreme trios; high/low tail chosen per day |

Boards: 15 books, ≤ 4 per genre, one per author, no duplicate titles, never
shown sorted. Generation is seeded by date (FNV-1a → mulberry32) and
versioned (`TRIO_VERSION`, `WORD_VERSION`).

Word modes are built from Hardcover data deterministically (no model at
runtime): the author's genre, book count, career span and rating band, then
their titles from least- to most-read; for titles: genre + year, moods and
length, rating, the description's first line with title words masked, and
finally the author. Every clue is checked so it can't contain the answer
(e.g. "Stephen King's Danse Macabre" is never a clue for Stephen King; a
title containing its author's name is never a title puzzle). Answers don't
repeat within 120 days.

## Share strings

Spoiler-free, mode-aware:

```
Tome Daily #21 · Highest ⬆️        Tome Daily #26 · Exact ★3.79 🎯     Tome Daily #22 · Name the Author ✍️
🟩⬛⬛                              🟧⬇️                               🟩🟥🟩🟥🎯
🟩🟩⬛                              🟥⬆️                               2/6 misses
🟩🟩🟩                              🟩🎯
3/4                                3/4
```

## Server boundary

`getDailyFn` sends the board (no ratings / no answer) → `playDailyFn` replays
all moves server-side each time → `finishDailyFn` reveals only after the
replay shows the game is over, records signed-in plays, grants the puzzle
pack → `saveDailyBooksFn` keeps the day's books (marked-read → bound,
rest → unread proofs).

## Admin demo mode

`/admin/demo` (ADMIN_EMAILS only, enforced on every endpoint) plays an
unstored puzzle for any date and mode (`/daily?demo=1&date=…&mode=…&salt=…`),
grants packs, and resets the admin's own cards, packs, plays and onboarding.

## Stats

`bun run puzzle:stats -- --days 365` prints per-mode generator stats from the
fixture pool. See `research/tome-direction/build/generator-stats.md` for a run.
