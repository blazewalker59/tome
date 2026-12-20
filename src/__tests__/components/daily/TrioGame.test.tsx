// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { cleanup } from "@testing-library/react";
import { renderWithRouter, screen, within } from "@test/utils";
import type { BoardBook, DailyView, PlayView } from "@/server/daily";
import type { TrioResult } from "@/lib/puzzle/play";

/**
 * The board between guesses: the trio carries over, only unambiguous
 * eliminations drop, and the selection survives a remount (reload).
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
    Promise.resolve({ trio: null, word: null, pack: "sign-in" }),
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

const tile = (id: number) =>
  screen.getByRole("button", { name: new RegExp(`^Book ${id} by`) });
const selectedIds = () =>
  screen
    .getAllByRole("button", { pressed: true })
    .map((b) => Number(/^Book (\d+)/.exec(b.getAttribute("aria-label")!)![1]));
const guessButton = () => screen.getByRole("button", { name: "Guess" });

/** Mount and wait for the board (router mounts async; hydrate is an effect). */
async function mount() {
  const r = renderWithRouter(<TrioGame view={VIEW} />);
  await r.ready;
  await screen.findByRole("button", { name: "Guess" });
  return r;
}

async function pick(...ids: Array<number>) {
  for (const id of ids) await userEvent.click(tile(id));
}

beforeEach(() => {
  window.localStorage.clear();
  hints = false;
});
afterEach(() => cleanup());

describe("selection carry-over", () => {
  it("keeps the trio after a guess; swapping one book re-enables Guess", async () => {
    await mount();
    await pick(1, 2, 7);
    await userEvent.click(guessButton());
    await screen.findByText("2 of 3 right");
    expect(selectedIds().sort()).toEqual([1, 2, 7]);
    expect(screen.getByText("Tried: swap one to guess")).toBeTruthy();
    expect(guessButton()).toHaveProperty("disabled", true);

    await userEvent.click(tile(7)); // deselect
    await userEvent.click(tile(3)); // swap in
    expect(selectedIds().sort()).toEqual([1, 2, 3]);
    expect(guessButton()).toHaveProperty("disabled", false);
  });

  it("drops all three after 0 of 3 right", async () => {
    await mount();
    await pick(7, 8, 9);
    await userEvent.click(guessButton());
    await screen.findByText("0 of 3 right");
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(screen.getByText("Pick 3 more")).toBeTruthy();
  });

  it("with hints, keeps only the picks marked in", async () => {
    hints = true;
    await mount();
    await userEvent.click(screen.getByRole("switch"));
    await pick(1, 8, 3);
    await userEvent.click(guessButton());
    await screen.findByText("2 of 3 right");
    expect(selectedIds().sort()).toEqual([1, 3]);
  });

  it("two taps in one frame both count", async () => {
    await mount();
    tile(1).click();
    tile(2).click();
    tile(3).click();
    await screen.findByText("Lock it in?");
    expect(selectedIds().sort()).toEqual([1, 2, 3]);
  });

  it("a full trio says how to swap; Clear empties it", async () => {
    await mount();
    await pick(4, 5, 6, 7);
    expect(selectedIds().sort()).toEqual([4, 5, 6]);
    expect(screen.getByText("Full: tap a pick to swap")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });

  it("survives a reload, mid-swap included", async () => {
    const first = await mount();
    await pick(1, 2, 7);
    await userEvent.click(guessButton());
    await screen.findByText("2 of 3 right");
    await userEvent.click(tile(7)); // mid-swap: two picks
    first.unmount();

    await mount();
    await screen.findByText("2 of 3 right");
    expect(selectedIds().sort()).toEqual([1, 2]);
    expect(screen.getByText("Pick 1 more")).toBeTruthy();
  });
});

describe("book context", () => {
  it("tiles show year, pages, genre and a hook; ⓘ opens the details", async () => {
    await mount();
    expect(screen.getByText("2004 · 304 pp")).toBeTruthy();
    expect(screen.getByText("Hook for book 4.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "About Book 4" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Saga #2")).toBeTruthy();
    expect(within(sheet).getByText("The full story of book 4.")).toBeTruthy();
    expect(within(sheet).getByText("2004 · 304 pages")).toBeTruthy();
    expect(sheet.textContent).not.toMatch(/★|rated|rating/i);
    // Info is not selection; the sheet can select.
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    await userEvent.click(
      within(sheet).getByRole("button", { name: "Add to your trio" }),
    );
    expect(selectedIds()).toEqual([4]);
  });
});
