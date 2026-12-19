/**
 * Word modes: guess a hidden name from clue cards, as one run of letters.
 *
 *   author  "Name the Author": a genre, a career span, a rating band and,
 *           one by one, a few of their book titles.
 *   title   "Name the Title": genre + year, moods, length, a masked first
 *           line of the description, and finally the author.
 *
 * The answer is one unbroken run of letter blanks (no word gaps). Each turn
 * the player types a full guess of that length; a wrong guess is a miss,
 * keeps any right-position letters, and uncovers the next clue card. Six
 * misses ends the game. (Rules in "Play" below.)
 *
 * Clues are built deterministically from Hardcover data, never by a model at
 * runtime: everything comes from the catalog row, so the same date always
 * yields the same puzzle and there's nothing to hallucinate. Every clue is
 * checked so it can't contain the answer (an author's surname inside a
 * title, a title word inside the blurb); books that would leak are skipped.
 */

import type {
  PuzzleBook,
  WordClue,
  WordMode,
  WordPuzzle,
} from "@/lib/puzzle/types";
import { hashSeed, mulberry32, randInt, shuffled } from "@/lib/puzzle/rng";
import { puzzleNumber } from "@/lib/puzzle/schedule";

export const WORD_VERSION = "word-v2";
export const MAX_MISSES = 6;
export const START_CLUES = 2;

export class WordGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WordGenerationError";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Letters
// ─────────────────────────────────────────────────────────────────────────────

/** Uppercase, diacritics folded ("Gabriel García Márquez" → "GABRIEL GARCIA MARQUEZ"). */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

/** Just the guessable letters, for comparing full-name solves. */
export function lettersOnly(s: string): string {
  return fold(s).replace(/[^A-Z]/g, "");
}

/** Words of a name or title worth checking for leaks (≥3 letters, folded). */
export function significantWords(s: string): Array<string> {
  return fold(s)
    .split(/[^A-Z]+/)
    .filter((w) => w.length >= 3);
}

const STOP = new Set([
  "THE",
  "AND",
  "FOR",
  "WITH",
  "FROM",
  "THAT",
  "THIS",
  "ARE",
  "YOU",
  "HER",
  "HIS",
  "NOT",
  "BUT",
  "ALL",
  "ONE",
  "OUT",
  "WAS",
  "ITS",
]);

/** True if `text` contains any of `words` as a whole word (folded). */
export function leaks(text: string, words: ReadonlyArray<string>): boolean {
  const hay = ` ${fold(text).replace(/[^A-Z]+/g, " ")} `;
  return words.some((w) => hay.includes(` ${w} `) || hay.includes(` ${w}S `));
}

// ─────────────────────────────────────────────────────────────────────────────
// Clue text helpers
// ─────────────────────────────────────────────────────────────────────────────

export function formatGenreLabel(genre: string): string {
  return genre
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function firstSentence(text: string): string {
  const clean = text
    .replace(/[*_#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const m = /^(.{30,200}?[.!?])(\s|$)/.exec(clean);
  return m ? m[1]! : clean.slice(0, 180);
}

/** Replace any of `words` in `text` with a same-length row of ▢. */
export function maskWords(text: string, words: ReadonlyArray<string>): string {
  if (words.length === 0) return text;
  return text.replace(/[\p{L}']+/gu, (token) =>
    words.includes(fold(token).replace(/[^A-Z]/g, "")) ||
    words.includes(
      fold(token)
        .replace(/[^A-Z]/g, "")
        .replace(/S$/, ""),
    )
      ? "▢".repeat(Math.min(token.length, 8))
      : token,
  );
}

function ratingBand(avg: number): string {
  if (avg >= 4.3) return "Readers adore them: ★4.3 or higher on average";
  if (avg >= 4.0) return "Readers rate them ★4.0–4.3 on average";
  if (avg >= 3.7) return "Readers rate them ★3.7–4.0 on average";
  return "Readers are divided: under ★3.7 on average";
}

// ─────────────────────────────────────────────────────────────────────────────
// Generators
// ─────────────────────────────────────────────────────────────────────────────

export interface WordOptions {
  salt?: string;
  /** Answers used recently (author names / book ids as strings) to avoid. */
  exclude?: ReadonlyArray<string>;
}

interface AuthorCandidate {
  name: string;
  books: Array<PuzzleBook>;
  visible: Array<PuzzleBook>;
}

function nameWordsOf(name: string): Array<string> {
  return significantWords(name).filter((w) => !STOP.has(w));
}

/** Authors with enough non-leaking titles to clue from. */
export function authorCandidates(
  pool: ReadonlyArray<PuzzleBook>,
): Array<AuthorCandidate> {
  const byAuthor = new Map<string, Array<PuzzleBook>>();
  for (const b of pool) {
    const name = b.authors[0]?.trim();
    if (!name) continue;
    const list = byAuthor.get(name) ?? [];
    list.push(b);
    byAuthor.set(name, list);
  }
  const out: Array<AuthorCandidate> = [];
  for (const [name, books] of byAuthor) {
    const letters = lettersOnly(name);
    if (letters.length < 6 || letters.length > 24) continue;
    if (fold(name).split(/\s+/).length < 2) continue;
    if (/\d/.test(name)) continue;
    const words = nameWordsOf(name);
    const visible = books
      .filter((b) => !leaks(b.title, words))
      .sort((a, b) => a.readersCount - b.readersCount || a.id - b.id);
    if (books.length >= 3 && visible.length >= 2)
      out.push({ name, books, visible });
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : 1));
}

export function generateAuthorPuzzle(
  date: string,
  pool: ReadonlyArray<PuzzleBook>,
  options: WordOptions = {},
): WordPuzzle {
  const rng = mulberry32(
    hashSeed(`tome-daily:${WORD_VERSION}:${date}:author:${options.salt ?? ""}`),
  );
  const all = authorCandidates(pool);
  const fresh = all.filter((c) => !(options.exclude ?? []).includes(c.name));
  const candidates = fresh.length > 0 ? fresh : all;
  if (candidates.length === 0) {
    throw new WordGenerationError(
      "No author has 3+ books with clue-safe titles",
    );
  }
  const pick = candidates[randInt(rng, candidates.length)]!;
  return {
    kind: "word",
    mode: "author",
    date,
    number: puzzleNumber(date),
    answer: pick.name,
    clues: authorClues(pick),
    startClues: START_CLUES,
    revealBookIds: pick.books.map((b) => b.id),
    genre: majorityGenre(pick.books),
    stats: statsFor(pick.name, candidates.length),
  };
}

function majorityGenre(books: ReadonlyArray<PuzzleBook>): string {
  const counts = new Map<string, number>();
  for (const b of books) counts.set(b.genre, (counts.get(b.genre) ?? 0) + 1);
  return [...counts].sort(
    (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
  )[0]![0];
}

export function authorClues(c: AuthorCandidate): Array<WordClue> {
  const years = c.books.map((b) => b.year).filter((y): y is number => !!y);
  const avg = c.books.reduce((s, b) => s + b.rating, 0) / c.books.length;
  const clues: Array<WordClue> = [
    {
      label: "Shelf",
      text: `${formatGenreLabel(majorityGenre(c.books))} · ${c.books.length} books in Tome's catalog`,
    },
  ];
  if (years.length > 0) {
    const lo = Math.min(...years);
    const hi = Math.max(...years);
    clues.push({
      label: "Career",
      text: lo === hi ? `Published in ${lo}` : `Published ${lo}–${hi}`,
    });
  }
  clues.push({ label: "Readers", text: ratingBand(avg) });
  // Titles last, least-read first: the famous one is the final giveaway.
  for (const b of c.visible.slice(0, 4)) {
    clues.push({ label: "Wrote", text: b.title });
  }
  return clues;
}

export function titleCandidates(
  pool: ReadonlyArray<PuzzleBook>,
): Array<PuzzleBook> {
  return pool
    .filter((b) => {
      const letters = lettersOnly(b.title);
      if (letters.length < 5 || letters.length > 26) return false;
      if (/\d/.test(b.title)) return false;
      if (fold(b.title).split(/\s+/).length > 6) return false;
      const author = b.authors[0] ?? "";
      if (!author) return false;
      // A title containing its author's name would be given away by clue 5.
      if (leaks(b.title, nameWordsOf(author))) return false;
      return true;
    })
    .sort((a, b) => a.id - b.id);
}

export function generateTitlePuzzle(
  date: string,
  pool: ReadonlyArray<PuzzleBook>,
  options: WordOptions = {},
): WordPuzzle {
  const rng = mulberry32(
    hashSeed(`tome-daily:${WORD_VERSION}:${date}:title:${options.salt ?? ""}`),
  );
  const all = titleCandidates(pool);
  const fresh = all.filter(
    (b) => !(options.exclude ?? []).includes(String(b.id)),
  );
  const candidates = shuffled(rng, fresh.length > 0 ? fresh : all);
  for (const book of candidates) {
    const clues = titleClues(book);
    if (clues.length < 4) continue;
    return {
      kind: "word",
      mode: "title",
      date,
      number: puzzleNumber(date),
      answer: book.title,
      clues,
      startClues: START_CLUES,
      revealBookIds: [book.id],
      genre: book.genre,
      stats: statsFor(book.title, all.length),
    };
  }
  throw new WordGenerationError("No book has enough clue-safe data");
}

export function titleClues(book: PuzzleBook): Array<WordClue> {
  const words = significantWords(book.title).filter((w) => !STOP.has(w));
  const clues: Array<WordClue> = [
    {
      label: "Shelf",
      text: `${formatGenreLabel(book.genre)}${book.year ? ` · ${book.year}` : ""}`,
    },
  ];
  const feel: Array<string> = [];
  if (book.moods.length > 0) feel.push(book.moods.join(", "));
  if (book.pages) feel.push(`${book.pages} pages`);
  if (feel.length > 0) clues.push({ label: "Feel", text: feel.join(" · ") });
  clues.push({
    label: "Readers",
    text: `★${book.rating.toFixed(2)} from ${book.ratingsCount.toLocaleString("en-US")} Hardcover ratings`,
  });
  if (book.description) {
    const line = maskWords(firstSentence(book.description), words);
    if (!leaks(line, words)) clues.push({ label: "Opens", text: line });
  }
  clues.push({ label: "Author", text: `by ${book.authors[0]}` });
  return clues.filter((c) => !leaks(c.text, words));
}

function statsFor(answer: string, candidates: number) {
  const letters = lettersOnly(answer);
  return {
    candidates,
    letters: letters.length,
    distinctLetters: new Set(letters).size,
  };
}

export function generateWordPuzzle(
  date: string,
  mode: WordMode,
  pool: ReadonlyArray<PuzzleBook>,
  options: WordOptions = {},
): WordPuzzle {
  return mode === "author"
    ? generateAuthorPuzzle(date, pool, options)
    : generateTitlePuzzle(date, pool, options);
}

// ─────────────────────────────────────────────────────────────────────────────
// Play
// ─────────────────────────────────────────────────────────────────────────────
//
// The answer is shown as ONE unbroken run of letter blanks: "New Moon" is 7
// blanks, solved by typing "newmoon". No word gaps, so the length tells you
// nothing about how many words there are. Each turn is a full guess of
// exactly that many letters (case, spaces and punctuation ignored). A wrong
// guess is a miss and unlocks the next clue card. Each letter is marked the
// Wordle way: green (right letter, right place; it stays revealed in the
// blanks), yellow (in the answer, elsewhere), grey (not in the answer, or
// already accounted for). Six misses and the shelf wins.

export type WordMove = { solve: string };

/** Per-letter verdict on a guess. */
export type Mark = "correct" | "present" | "absent";

const MARK_RANK: Record<Mark, number> = { absent: 0, present: 1, correct: 2 };

/**
 * Wordle scoring with duplicate letters handled properly: greens first, then
 * yellows only while the answer still has unclaimed copies of that letter.
 * `guess` and `target` are folded letters of the same length.
 *
 *   target NEWMOON, guess NNNNNNN → N at 1 and 7 green, the rest grey
 *   target NEWMOON, guess MOONNEW → all yellow
 */
export function scoreGuess(guess: string, target: string): Array<Mark> {
  const marks = new Array<Mark>(target.length).fill("absent");
  const left = new Map<string, number>();
  for (let i = 0; i < target.length; i++) {
    if (guess[i] === target[i]) marks[i] = "correct";
    else left.set(target[i]!, (left.get(target[i]!) ?? 0) + 1);
  }
  for (let i = 0; i < target.length; i++) {
    if (marks[i] === "correct") continue;
    const n = left.get(guess[i]!) ?? 0;
    if (n > 0) {
      marks[i] = "present";
      left.set(guess[i]!, n - 1);
    }
  }
  return marks;
}

/** Best thing known about each letter so far (for the keyboard). */
export function letterStates(
  results: ReadonlyArray<Pick<WordMoveResult, "letters" | "marks">>,
): Record<string, Mark> {
  const out: Record<string, Mark> = {};
  for (const r of results) {
    if (!r.marks) continue;
    [...r.letters].forEach((ch, i) => {
      const m = r.marks![i]!;
      if (!out[ch] || MARK_RANK[m] > MARK_RANK[out[ch]]) out[ch] = m;
    });
  }
  return out;
}

export interface WordMoveResult {
  move: WordMove;
  /** The guess as compared: folded letters only. */
  letters: string;
  hit: boolean;
  /** Per answer position: did this guess have the right letter there? */
  matches: Array<boolean>;
  /** Per letter of the guess: green / yellow / grey (Wordle rules). */
  marks: Array<Mark>;
  /** True for a repeated guess: ignored, costs nothing. */
  repeat: boolean;
}

export interface WordState {
  /** One entry per answer LETTER: the letter, or null if still hidden. */
  mask: Array<string | null>;
  misses: number;
  results: Array<WordMoveResult>;
  cluesShown: number;
  status: "playing" | "won" | "lost";
}

export class InvalidMoveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMoveError";
  }
}

export function parseMove(raw: unknown): WordMove {
  if (typeof raw === "object" && raw !== null) {
    const r = raw as { solve?: unknown };
    if (
      typeof r.solve === "string" &&
      lettersOnly(r.solve).length > 0 &&
      r.solve.length <= 80
    ) {
      return { solve: r.solve.trim() };
    }
  }
  throw new InvalidMoveError("A move is { solve: 'your guess' }");
}

/** The answer's letters as displayed once solved (accents kept, uppercase). */
function displayLetters(answer: string): Array<string> {
  return [...answer]
    .filter((ch) => /^[A-Z]$/.test(fold(ch)))
    .map((ch) => ch.toUpperCase());
}

/** Replay moves from scratch. Moves after the game ends are ignored. */
export function replayWord(
  puzzle: Pick<WordPuzzle, "answer" | "clues" | "startClues">,
  moves: ReadonlyArray<WordMove>,
): WordState {
  const target = lettersOnly(puzzle.answer);
  const shown = displayLetters(puzzle.answer);
  const found = new Array<boolean>(target.length).fill(false);
  const results: Array<WordMoveResult> = [];
  const tried = new Set<string>();
  let misses = 0;
  let solved = false;

  for (const move of moves) {
    if (solved || misses >= MAX_MISSES) break;
    const letters = lettersOnly(move.solve);
    // Wrong-length guesses are refused outright (the UI won't send them).
    if (letters.length !== target.length) continue;
    const matches = [...target].map((ch, i) => letters[i] === ch);
    const marks = scoreGuess(letters, target);
    if (tried.has(letters)) {
      results.push({ move, letters, hit: false, matches, marks, repeat: true });
      continue;
    }
    tried.add(letters);
    const hit = letters === target;
    if (hit) solved = true;
    else misses++;
    matches.forEach((m, i) => m && (found[i] = true));
    results.push({ move, letters, hit, matches, marks, repeat: false });
  }

  const status = solved ? "won" : misses >= MAX_MISSES ? "lost" : "playing";
  const reveal = status !== "playing";
  return {
    mask: shown.map((ch, i) => (reveal || found[i] ? ch : null)),
    misses,
    results,
    cluesShown: Math.min(
      puzzle.clues.length,
      puzzle.startClues + misses + (reveal ? puzzle.clues.length : 0),
    ),
    status,
  };
}
