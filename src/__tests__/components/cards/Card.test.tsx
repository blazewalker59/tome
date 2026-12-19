// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import {
  renderWithProviders,
  renderWithRouter,
  screen,
  within,
} from "@test/utils";
import type { CardData } from "@/lib/cards/types";
import { Card } from "@/components/cards/Card";

const sampleCard: CardData = {
  id: 101,
  title: "Piranesi",
  authors: ["Susanna Clarke"],
  coverUrl: "https://example.test/cover.jpg",
  description:
    "A man wanders an infinite house of statues and tides. He keeps a journal.",
  pageCount: 272,
  publishedYear: 2020,
  genre: "fantasy",
  moodTags: ["dreamlike", "literary", "lonely"],
  plate: {
    state: "proof",
    readerNumber: null,
    boundAt: null,
    preTome: false,
    rating: null,
    finish: "mythic",
    polish: 0,
    edge: "none",
    source: "Pack",
  },
};

describe("<Card>", () => {
  it("exposes the card's details once to assistive tech — the decorative front is aria-hidden", () => {
    const { container } = renderWithProviders(<Card card={sampleCard} />);
    // The front face prints the title in its name bar for sighted users, but
    // it is aria-hidden, so the accessible tree carries the title exactly
    // once: as the back face's heading.
    const front = container.querySelector(".tcg-frame")!;
    expect(front).toHaveAttribute("aria-hidden", "true");
    expect(
      screen.getByRole("heading", { name: /piranesi/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("dresses the frame by this copy's finish", () => {
    const { container } = renderWithProviders(<Card card={sampleCard} />);
    expect(container.querySelector(".tcg")).toHaveAttribute(
      "data-print",
      "mythic",
    );
    const back = container.querySelector(".tcg-back") as HTMLElement;
    expect(within(back).getByText("Mythic")).toBeInTheDocument();
  });

  it("an unowned card is a Standard print", () => {
    const { container } = renderWithProviders(
      <Card card={{ ...sampleCard, plate: undefined }} />,
    );
    expect(container.querySelector(".tcg")).toHaveAttribute(
      "data-print",
      "standard",
    );
  });

  it("prints the set's collector number in the foot", () => {
    const { container } = renderWithProviders(
      <Card
        card={{
          ...sampleCard,
          set: {
            slug: "modern-fantasy",
            code: "MF",
            name: "Modern Fantasy",
            number: 12,
            total: 62,
          },
        }}
      />,
    );
    expect(container.querySelector(".tcg-foot")?.textContent).toContain(
      "MF 012/062",
    );
  });

  it("your rating adds an edge once read", () => {
    const { container } = renderWithProviders(
      <Card
        card={{
          ...sampleCard,
          plate: {
            ...sampleCard.plate!,
            state: "bound",
            rating: 5,
            edge: "holo",
          },
        }}
      />,
    );
    expect(container.querySelector(".tcg")).toHaveAttribute(
      "data-edge",
      "holo",
    );
  });

  it("limits mood keywords to 3 on both faces", () => {
    const overflowing: CardData = {
      ...sampleCard,
      moodTags: ["aa", "bb", "cc", "dd", "ee"],
    };
    const { container } = renderWithProviders(<Card card={overflowing} />);
    const back = container.querySelector(".tcg-back") as HTMLElement;
    for (const tag of ["aa", "bb", "cc"]) {
      expect(within(back).getByText(tag)).toBeInTheDocument();
    }
    expect(within(back).queryByText("dd")).not.toBeInTheDocument();
    expect(container.querySelector(".tcg-text strong")?.textContent).toBe(
      "Aa · Bb · Cc",
    );
  });

  it("has an accessible flip control describing the card", () => {
    renderWithProviders(<Card card={sampleCard} />);
    const button = screen.getByRole("button", { name: /piranesi/i });
    expect(button).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Mythic"),
    );
    expect(button.getAttribute("aria-label")).toContain("Susanna Clarke");
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("flips via transform only — both faces stay mounted, nothing is added or removed", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Card card={sampleCard} />);
    const button = screen.getByRole("button", { name: /piranesi/i });

    const faceContent = () => ({
      covers: container.querySelectorAll(".tcg-art img").length,
      backs: container.querySelectorAll(".tcg-back").length,
      descriptions: screen.getAllByText(/infinite house of statues/i).length,
    });

    const before = faceContent();
    expect(before.covers).toBe(1);
    expect(before.backs).toBe(1);

    await user.click(button);

    expect(faceContent()).toEqual(before);
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("offers a details link only once flipped to the back", async () => {
    const user = userEvent.setup();
    const { ready } = renderWithRouter(
      <Card card={sampleCard} detailHref="/book/test-card" />,
    );
    await ready;
    const flip = await screen.findByRole("button", { name: /piranesi/i });
    expect(
      screen.queryByRole("link", { name: /details/i }),
    ).not.toBeInTheDocument();
    await user.click(flip);
    expect(
      await screen.findByRole("link", { name: /open piranesi details/i }),
    ).toBeInTheDocument();
  });

  it("renders decorative thumbnails with no controls and hidden from assistive tech", () => {
    const { container } = renderWithProviders(
      <Card card={sampleCard} interactive={false} />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(container.querySelector(".tcg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("never prints UNKNOWN for an uncurated genre or a missing author", () => {
    const { container } = renderWithProviders(
      <Card
        card={{
          ...sampleCard,
          genre: "unknown",
          authors: [],
          publishedYear: 2010,
        }}
        interactive
        flippable
      />,
    );
    expect(container.textContent).not.toMatch(/unknown|\bUNK\b/i);
    expect(container.querySelector(".tcg-type")?.textContent).toBe("2010TOM");
    expect(container.querySelector(".tcg-foot")?.textContent).toBe("TOM272 pp");
    expect(
      screen.getByRole("button", { name: /^Piranesi\. Mythic card/ }),
    ).toBeInTheDocument();
  });

  it("prints the collector number when given one", () => {
    const { container } = renderWithProviders(
      <Card card={sampleCard} serial="007/020" />,
    );
    expect(container.querySelector(".tcg-foot")?.textContent).toContain(
      "FAN 007/020",
    );
  });
});
