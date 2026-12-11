// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fireEvent, renderWithProviders } from "@test/utils";
import { Booster } from "@/components/Booster";

const covers = [
  "https://img.test/a.jpg",
  "https://img.test/b.jpg",
  "https://img.test/c.jpg",
];

describe("<Booster>", () => {
  it("shows bespoke pack art when it loads", () => {
    const { container } = renderWithProviders(
      <Booster
        name="Fantasy"
        covers={covers}
        coverImageUrl="https://art.test/pack.png"
      />,
    );
    const imgs = [...container.querySelectorAll("img")].map((i) =>
      i.getAttribute("src"),
    );
    expect(imgs).toEqual(["https://art.test/pack.png"]);
  });

  it("falls back to the cover fan when the bespoke art fails to load", () => {
    const { container } = renderWithProviders(
      <Booster
        name="Fantasy"
        covers={covers}
        coverImageUrl="https://blocked.test/pack.png"
      />,
    );
    fireEvent.error(container.querySelector("img")!);
    const imgs = [...container.querySelectorAll("img")].map((i) =>
      i.getAttribute("src"),
    );
    expect(imgs).toEqual(covers);
  });

  it("renders the fan when there is no bespoke art, capped at three", () => {
    const { container } = renderWithProviders(
      <Booster
        name="Fantasy"
        covers={[...covers, "https://img.test/d.jpg", null]}
      />,
    );
    expect(container.querySelectorAll(".booster-covers img")).toHaveLength(3);
  });

  it("is decorative — the wrapping control carries the name", () => {
    const { container } = renderWithProviders(<Booster name="Fantasy" />);
    expect(container.querySelector(".booster")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
