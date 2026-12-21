/**
 * Book context for the puzzle board, from Hardcover's description: a short
 * hook for the tile and a fuller "about" for the info sheet.
 *
 * Descriptions are publisher copy, so besides cleaning markup this drops
 * every sentence that talks about reception instead of the book: ratings,
 * stars, reviews, readers, copies sold, bestseller lists, prizes, praise
 * quotes. On a rating board those are exactly the hints that would leak the
 * answer, and they're not what a player needs to know what a book is.
 */

import { hasNonLatin, looksEnglish } from "@/lib/catalog/quality";

/** Reception, popularity and marketing: never shown on the board. */
const RECEPTION =
  /★|\b[0-5]\.\d{1,2}\b|\b\d(?:\.\d)?\s*(?:stars?|\/\s*5|out of (?:5|five))\b|\b(?:rat(?:ed|ing|ings)|reviews?|reviewers?|readers?|goodreads|amazon|copies|millions?|best-?sell\w*|bestseller\w*|nyt|new york times|#\s?1|number one|award\w*|prize\w*|winner|acclaim\w*|critic\w*|praise\w*|masterpiece|phenomenon|sensation|greatest|magnificent|debut|of our time|instant classic|now an? (?:[\w-]+ ){0,4}(?:series|film|movie|motion picture|show|adaptation)|edition|introduction by|foreword|translated|anniversary|available|pre-?order|on sale)\b/i;

/** A praise quote: “…” —Source, or “…” (Source). */
const PRAISE_QUOTE =
  /^["“'‘].{0,240}["”'’]\s*(?:[—–-]{1,2}\s*\S|\(\s*[A-Z][^)]{1,60}\))/;

export function cleanText(raw: string): string {
  return (
    raw
      .replace(/\r/g, "")
      // Library-catalogue summaries: "A guide to …"--Provided by publisher.
      .replace(
        /["“]([^"”]{20,})["”]\s*-{1,2}\s*(?:Provided by (?:the )?publisher\.?|$)/gim,
        (_, body: string) => `${body.replace(/[.\s]+$/, "")}.`,
      )
      .replace(/<[^>]+>/g, " ")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1") // markdown links/images
      .replace(/https?:\/\/\S+/g, "")
      // Wikipedia-style asides: another script ("(Russian: Игрокъ)") or a
      // pronunciation ("(/ˈkjuːdʒoʊ/)").
      .replace(
        /\s*\((?:[^()]*[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}()][^()]*|\s*\/[^()/]+\/[^()]*)\)/gu,
        "",
      )
      .replace(/[*_#`>]+/g, "")
      .replace(/\s*\n\s*/g, "\n")
      .replace(/[ \t\u00a0]+/g, " ")
      .trim()
  );
}

/**
 * A sentence break: terminal punctuation, space, capital. Not after an
 * initial ("James S. A. Corey") or a title ("Mr. Darcy", "Dr. Jekyll").
 */
const SENTENCE_BREAK =
  /(?<=[.!?…]["”’)]?)(?<!(?:^|[\s.(])[A-Z]\.)(?<!\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Mt|Ft|Gen|Capt|Lt|Col|Prof|Rev|vs|No)\.)\s+(?=["“‘(]?[A-Z0-9])/;

/** Sentences, paragraph breaks included as boundaries. */
export function sentences(text: string): Array<string> {
  return cleanText(text)
    .split("\n")
    .flatMap((p) => p.split(SENTENCE_BREAK))
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isReception(sentence: string): boolean {
  return RECEPTION.test(sentence) || PRAISE_QUOTE.test(sentence);
}

/** Story sentences only. */
function storySentences(description: string | null | undefined) {
  // A German or Portuguese blurb tells an English reader nothing.
  if (!description || !looksEnglish(description)) return [];
  return sentences(description).filter(
    (s) =>
      !isReception(s) &&
      !hasNonLatin(s) &&
      /[a-z]/.test(s) &&
      /[.!?…]["”’)]?$/.test(s),
  );
}

/** An opening line of dialogue/epigraph, or a fragment of one. */
export function isDialogue(sentence: string): boolean {
  if (/^["“‘]/.test(sentence)) return true;
  const straight = (sentence.match(/"/g) ?? []).length;
  const open = (sentence.match(/“/g) ?? []).length;
  const close = (sentence.match(/”/g) ?? []).length;
  return straight % 2 === 1 || open !== close;
}

/** Trim at a word boundary, ending in an ellipsis. */
export function trimWords(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:—–-]+$/, "")}…`;
}

export const HOOK_MAX = 110;
export const ABOUT_MAX = 900;

/** One line: the first story sentence (long enough to say something). */
export function hookFrom(
  description: string | null | undefined,
  max = HOOK_MAX,
): string | null {
  // Prefer narration over an opening line of dialogue or an epigraph.
  const story = storySentences(description).filter((s) => s.length >= 25);
  const first = story.find((s) => !isDialogue(s)) ?? story[0];
  return first ? trimWords(first, max) : null;
}

/** The fuller description for the info sheet, whole sentences up to `max`. */
export function aboutFrom(
  description: string | null | undefined,
  max = ABOUT_MAX,
): string | null {
  const story = storySentences(description);
  if (story.length === 0) return null;
  let out = "";
  for (const s of story) {
    const next = out ? `${out} ${s}` : s;
    if (next.length > max) break;
    out = next;
  }
  return out || trimWords(story[0]!, max);
}
