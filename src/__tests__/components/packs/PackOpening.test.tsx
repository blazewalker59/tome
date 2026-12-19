// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithRouter, screen } from "@test/utils";
import type { CardData, Finish } from "@/lib/cards/types";
import { PackOpening } from "@/components/packs/PackOpening";
import { resetRendererCache } from "@/components/packs/renderer";

function card(name: string, finish: Finish): CardData {
  return {
    id: [...name].reduce((h, c) => h * 31 + c.charCodeAt(0), 7),
    title: `Book ${name}`,
    authors: ["Author"],
    coverUrl: `https://example.test/${name}.jpg`,
    description: "A story.",
    pageCount: 100,
    publishedYear: 2020,
    genre: "fantasy",
    moodTags: [],
    plate: {
      state: "proof",
      readerNumber: null,
      boundAt: null,
      preTome: false,
      rating: null,
      finish,
      polish: 0,
      edge: "none",
      source: "Pack",
    },
  };
}

// Pulled in this order (what the server records)…
const PULL = [
  card("mythic", "mythic"),
  card("c1", "standard"),
  card("holo", "holo"),
  card("u1", "foil"),
  card("c2", "standard"),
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

describe("<PackOpening>", () => {
  beforeEach(() => {
    resetRendererCache();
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
      <PackOpening
        cards={PULL}
        look="classics"
        title="Puzzle"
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

  it("offers the pack itself as a tear target and an explicit button", async () => {
    const { ready } = renderWithRouter(
      <PackOpening cards={PULL} look="modern-fantasy" title="Daily" />,
    );
    await ready;
    expect(
      await screen.findByRole("button", { name: "Rip Daily" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tear it open" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Daily pack · 5 cards/i)).toBeInTheDocument();
  });

  it("uses the CSS pack, never the 3D one, under reduced motion", async () => {
    const { ready, container } = renderWithRouter(
      <PackOpening cards={PULL} look="classics" title="Puzzle" />,
    );
    await ready;
    await screen.findByRole("button", { name: "Rip Puzzle" });
    expect(container.querySelector("canvas")).toBeNull();
    expect(container.querySelector(".pack-css")).not.toBeNull();
  });

  it("Enter on the pack tears it, like the button", async () => {
    const user = userEvent.setup();
    const { ready } = renderWithRouter(
      <PackOpening cards={PULL} look="classics" title="Puzzle" />,
    );
    await ready;
    (await screen.findByRole("button", { name: "Rip Puzzle" })).focus();
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText(/Card 1 of 5/, undefined, { timeout: 2000 }),
    ).toBeInTheDocument();
  });

  it("reveals most common first and saves the rarest for last", async () => {
    const { user } = await openPack();
    const seen: Array<string> = [];
    for (let i = 0; i < PULL.length; i++) {
      await user.click(screen.getByRole("button", { name: "Flip" }));
      const expected =
        i === 3
          ? /Holo pull!/i
          : i === 4
            ? /Mythic pull!/i
            : new RegExp(`Card ${i + 1} of 5`);
      const label = await screen.findByText(expected);
      seen.push(label.textContent ?? "");
      if (i < PULL.length - 1)
        await user.click(screen.getByRole("button", { name: "Next card" }));
    }
    expect(seen.slice(0, 3).every((t) => /Card \d of 5/.test(t))).toBe(true);
    expect(seen[3]).toMatch(/Holo pull!/i);
    expect(seen[4]).toMatch(/Mythic pull!/i);
  });

  it("commits once, then shows the whole pull with a finish tally", async () => {
    const { user, onComplete } = await openPack();
    await user.click(screen.getByRole("button", { name: "Reveal all" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Best pull: Mythic/)).toBeInTheDocument();
    const tally = screen.getByRole("list", { name: "Finish tally" });
    expect(tally.textContent).toContain("1 Mythic");
    expect(tally.textContent).toContain("2 Standard");
  });

  it("does not shake the stage or buzz under reduced motion", async () => {
    const { user } = await openPack();
    await user.click(screen.getByRole("button", { name: "Flip" }));
    await user.click(screen.getByRole("button", { name: "Reveal all" }));
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });

  it("an empty pack says so instead of showing nothing", async () => {
    const user = userEvent.setup();
    const { ready } = renderWithRouter(
      <PackOpening cards={[]} look="modern-fantasy" title="Daily" />,
    );
    await ready;
    await user.click(
      await screen.findByRole("button", { name: "Tear it open" }),
    );
    expect(
      await screen.findByText(/already have every book/),
    ).toBeInTheDocument();
  });
});
