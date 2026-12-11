// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithRouter, screen } from "@test/utils";
import type { CardData, Rarity } from "@/lib/cards/types";
import { PackRip } from "@/components/cards/PackRip";

function card(id: string, rarity: Rarity): CardData {
  return {
    id,
    title: `Book ${id}`,
    authors: ["Author"],
    coverUrl: `https://example.test/${id}.jpg`,
    description: "A story.",
    pageCount: 100,
    publishedYear: 2020,
    genre: "fantasy",
    rarity,
    moodTags: [],
  };
}

// Pulled in this order (what the server records)…
const PULL = [
  card("mythic", "legendary"),
  card("c1", "common"),
  card("holo", "foil"),
  card("u1", "uncommon"),
  card("c2", "common"),
];

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion: reduce"),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("<PackRip>", () => {
  beforeEach(() => {
    mockReducedMotion(true);
    Object.defineProperty(navigator, "vibrate", {
      value: vi.fn(),
      configurable: true,
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function openPack(onComplete = vi.fn()) {
    const user = userEvent.setup();
    const utils = renderWithRouter(
      <PackRip
        cards={PULL}
        packName="Modern Fantasy Starter"
        packSlug="modern-fantasy-starter"
        duplicates={[false, false, false, true, false]}
        shardsPerDupe={5}
        onComplete={onComplete}
      />,
    );
    await utils.ready;
    await user.click(
      await screen.findByRole("button", { name: "Tear it open" }),
    );
    await screen.findByText(/Card 1 of 5/, undefined, { timeout: 2000 });
    return { user, onComplete, ...utils };
  }

  it("offers both a drag target and an explicit button to open the pack", async () => {
    const { ready } = renderWithRouter(
      <PackRip cards={PULL} packName="Starter" />,
    );
    await ready;
    expect(
      await screen.findByRole("button", { name: "Rip Starter" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tear it open" }),
    ).toBeInTheDocument();
  });

  it("reveals most common first and saves the rarest for last", async () => {
    const { user } = await openPack();
    const seen: Array<string> = [];
    for (let i = 0; i < PULL.length; i++) {
      await user.click(screen.getByRole("button", { name: "Flip" }));
      const expected =
        i === 3
          ? /Holo foil pull!/i
          : i === 4
            ? /Mythic pull!/i
            : new RegExp(`Card ${i + 1} of 5`);
      const label = await screen.findByText(expected);
      seen.push(label.textContent ?? "");
      if (i < PULL.length - 1)
        await user.click(screen.getByRole("button", { name: "Next card" }));
    }
    // Commons and the uncommon show the counter; the last two are the holo
    // and the mythic, which earn callouts — the mythic last.
    expect(seen.slice(0, 3).every((t) => /Card \d of 5/.test(t))).toBe(true);
    expect(seen[3]).toMatch(/Holo foil pull!/i);
    expect(seen[4]).toMatch(/Mythic pull!/i);
  });

  it("commits once, then shows the whole pull with a rarity tally and dupe badge", async () => {
    const { user, onComplete } = await openPack();
    await user.click(screen.getByRole("button", { name: "Reveal all" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Best pull: Mythic/)).toBeInTheDocument();
    const tally = screen.getByRole("list", { name: "Rarity tally" });
    expect(tally.textContent).toContain("1 Mythic");
    expect(tally.textContent).toContain("2 Common");
    expect(screen.getAllByText(/Dupe \+5/)).toHaveLength(1);
  });

  it("does not shake the stage or buzz under reduced motion", async () => {
    const { user } = await openPack();
    await user.click(screen.getByRole("button", { name: "Reveal all" }));
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });
});
