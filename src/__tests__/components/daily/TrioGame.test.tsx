// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { cleanup, fireEvent } from "@testing-library/react";
import { renderWithRouter, screen, within } from "@test/utils";
import type { BoardBook, DailyView, PlayView } from "@/server/daily";
import type { TrioResult } from "@/lib/puzzle/play";

/**
 * The rating board as a carousel: picking, jumping, keyboard, the trio
 * carrying over between guesses (and across a reload), the details sheet,
 * and no rating anywhere until the game is over.
 */

const ANSWER = [1, 2, 3];
let hints = false;

vi.mock("@/server/daily", () => ({
  playDailyFn: vi.fn(
    ({
      data,
    }: {
      data: { moves: Array<Array<number>>; hints: boolean };
    }): Promise<PlayView> =>
      Promise.resolve({
        word: null,
        trio: data.moves.map((ids): TrioResult => {
          const flags = ids.map((id) => ANSWER.includes(id)) as [
            boolean,
            boolean,
            boolean,
          ];
          const correct = flags.filter(Boolean).length;
          return {
            ids: ids as [number, number, number],
            avgCents: 400,
            solved: correct === 3,
            correct,
            deltaCents: null,
            direction: null,
            ...(hints ? { inAnswer: flags } : {}),
          };
        }),
      }),
  ),
  finishDailyFn: vi.fn(() =>
    Promise.resolve({
      trio: {
        answerIds: ANSWER,
        ratings: Object.fromEntries(
          [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => [id, 500 - id * 10]),
        ),
        ratingsCounts: {},
      },
      word: null,
      pack: "sign-in",
    }),
  ),
  saveDailyBooksFn: vi.fn(),
}));

const { TrioGame } = await import("@/components/daily/TrioGame");

function book(id: number): BoardBook {
  return {
    id,
    title: `Book ${id}`,
    authors: [`Author ${id}`],
    coverUrl: null,
    genre: "fantasy",
    year: 2000 + id,
    pages: 300 + id,
    moods: ["adventurous", "dark"],
    series: id === 4 ? { name: "Saga", position: 2 } : null,
    hook: `Hook for book ${id}.`,
    about: `The full story of book ${id}.`,
  };
}

const VIEW: DailyView = {
  date: "2026-12-21",
  number: 1,
  mode: "highest",
  label: "Highest",
  demo: false,
  nextInSeconds: 3600,
  signedIn: false,
  trio: {
    books: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(book),
    targetCents: null,
    maxGuesses: 4,
  },
  word: null,
  recorded: null,
};

async function mount() {
  const r = renderWithRouter(<TrioGame view={VIEW} />);
  await r.ready;
  await screen.findByRole("button", { name: "Guess" });
  return r;
}

const goTo = (id: number) =>
  userEvent.click(
    screen.getByRole("button", { name: new RegExp(`^Go to Book ${id}\\b`) }),
  );
const pickButton = (id: number) =>
  screen.getByRole("button", {
    name: new RegExp(`^(Pick|Remove) Book ${id}$`),
  });
async function pick(...ids: Array<number>) {
  for (const id of ids) {
    await goTo(id);
    await userEvent.click(pickButton(id));
  }
}
/** Selected books, read from the scrubber (works for any card). */
const selectedIds = () =>
  screen
    .getAllByRole("button", { name: /^Go to Book \d+ \(pick \d\)$/ })
    .map((b) => Number(/Book (\d+)/.exec(b.getAttribute("aria-label")!)![1]))
    .sort();
const focusedLabel = () =>
  screen
    .getAllByRole("button", { name: /^Go to Book/ })
    .find((b) => b.getAttribute("aria-current") === "true")!
    .getAttribute("aria-label");
const guessButton = () => screen.getByRole("button", { name: "Guess" });

beforeEach(() => {
  window.localStorage.clear();
  hints = false;
});
afterEach(() => cleanup());

describe("carousel", () => {
  it("picks the focused card; jumps from the scrubber and the tray", async () => {
    await mount();
    expect(focusedLabel()).toBe("Go to Book 1");
    await pick(5, 2);
    expect(selectedIds()).toEqual([2, 5]);
    expect(pickButton(2).getAttribute("aria-pressed")).toBe("true");
    // Tray slot 1 is Book 5: tapping it brings Book 5 into focus.
    await userEvent.click(
      screen.getByRole("button", { name: "Show pick 1: Book 5" }),
    );
    expect(focusedLabel()).toBe("Go to Book 5 (pick 1)");
    expect(
      screen.getByText(/^Book 5 of 9: Book 5 by Author 5, pick 1$/),
    ).toBeTruthy();
  });

  it("works from the keyboard: arrows move, Enter picks", async () => {
    await mount();
    const deck = screen.getByRole("region", { name: "Today's 9 books" });
    deck.focus();
    fireEvent.keyDown(deck, { key: "ArrowRight" });
    fireEvent.keyDown(deck, { key: "ArrowRight" });
    expect(focusedLabel()).toBe("Go to Book 3");
    fireEvent.keyDown(deck, { key: "Enter" });
    expect(selectedIds()).toEqual([3]);
    fireEvent.keyDown(deck, { key: "End" });
    expect(focusedLabel()).toBe("Go to Book 9");
    fireEvent.keyDown(deck, { key: "Home" });
    expect(focusedLabel()).toBe("Go to Book 1");
  });

  it("two taps in one frame both count", async () => {
    await mount();
    pickButton(1).click();
    pickButton(1).click();
    expect(
      screen.queryAllByRole("button", { name: /\(pick \d\)$/ }),
    ).toHaveLength(0);
  });
});

describe("selection carry-over", () => {
  it("keeps the trio after a guess; swapping one book re-enables Guess", async () => {
    await mount();
    await pick(1, 2, 7);
    await userEvent.click(guessButton());
    await screen.findAllByText("2 of 3 right");
    expect(selectedIds()).toEqual([1, 2, 7]);
    expect(screen.getByText("Tried: swap one to guess")).toBeTruthy();
    expect(guessButton()).toHaveProperty("disabled", true);
    await pick(7); // remove
    await pick(3);
    expect(selectedIds()).toEqual([1, 2, 3]);
    expect(guessButton()).toHaveProperty("disabled", false);
  });

  it("drops all three after 0 of 3 right and marks them ruled out", async () => {
    await mount();
    await pick(7, 8, 9);
    await userEvent.click(guessButton());
    await screen.findAllByText("0 of 3 right");
    expect(
      screen.queryAllByRole("button", { name: /\(pick \d\)$/ }),
    ).toHaveLength(0);
    expect(screen.getByText("Pick 3 more")).toBeTruthy();
    await goTo(8);
    expect(
      screen.getByRole("group", {
        name: /^8 of 9: Book 8 by Author 8, ruled out$/,
      }),
    ).toBeTruthy();
  });

  it("with hints, keeps only the picks marked in", async () => {
    hints = true;
    await mount();
    await userEvent.click(screen.getByRole("switch"));
    await pick(1, 8, 3);
    await userEvent.click(guessButton());
    await screen.findAllByText("2 of 3 right");
    expect(selectedIds()).toEqual([1, 3]);
  });

  it("a full trio says how to swap; Clear empties it", async () => {
    await mount();
    await pick(4, 5, 6);
    await goTo(7);
    await userEvent.click(pickButton(7));
    expect(selectedIds()).toEqual([4, 5, 6]);
    expect(screen.getByText("Full: tap a pick to swap")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(
      screen.queryAllByRole("button", { name: /\(pick \d\)$/ }),
    ).toHaveLength(0);
  });

  it("survives a reload, mid-swap included, and opens on the first pick", async () => {
    const first = await mount();
    await pick(5, 2, 7);
    await userEvent.click(guessButton());
    await screen.findAllByText("1 of 3 right");
    await pick(7); // mid-swap: two picks
    first.unmount();

    await mount();
    await screen.findAllByText("1 of 3 right");
    expect(selectedIds()).toEqual([2, 5]);
    expect(screen.getByText("Pick 1 more")).toBeTruthy();
    expect(focusedLabel()).toBe("Go to Book 5 (pick 1)");
  });
});

describe("book context, and nothing that leaks", () => {
  it("the focused card shows context; More opens the details sheet", async () => {
    await mount();
    await goTo(4);
    const card = screen.getByRole("group", { name: /^4 of 9: Book 4/ });
    expect(within(card).getByText("2004 · 304 pp · Saga #2")).toBeTruthy();
    expect(within(card).getByText("The full story of book 4.")).toBeTruthy();
    await userEvent.click(within(card).getByRole("button", { name: "More" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Saga #2")).toBeTruthy();
    await userEvent.click(
      within(sheet).getByRole("button", { name: "Add to your trio" }),
    );
    expect(selectedIds()).toEqual([4]);
  });

  it("no rating appears before the end; afterwards a ranked board does", async () => {
    await mount();
    // A star or an x.xx figure anywhere would be a leak.
    expect(document.body.textContent).not.toMatch(/★|\b[0-5]\.\d\d\b/);
    await pick(1, 2, 3);
    await userEvent.click(guessButton());
    const ranked = await screen.findByRole("region", {
      name: "The board, ranked",
    });
    const rows = within(ranked).getAllByRole("listitem");
    expect(rows).toHaveLength(9);
    expect(rows[0]!.textContent).toContain("Book 1");
    expect(rows[0]!.textContent).toContain("★4.90");
    // The carousel is gone once the game is over.
    expect(
      screen.queryByRole("region", { name: "Today's 9 books" }),
    ).toBeNull();
  });
});
