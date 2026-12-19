import { describe, expect, it } from "vitest";
import type { OpeningEvent, OpeningState } from "@/lib/packs/opening";
import {
  INITIAL,
  TEAR_COMMIT,
  chooseRenderer,
  reduce,
  resist,
  ticksCrossed,
} from "@/lib/packs/opening";

const run = (events: Array<OpeningEvent>, count = 5, from = INITIAL) =>
  events.reduce<OpeningState>((s, e) => reduce(s, e, count), from);

describe("resist: the foil's give", () => {
  it("is monotone from 0 to 1", () => {
    let prev = -1;
    for (let f = 0; f <= 1.0001; f += 0.01) {
      const r = resist(f);
      expect(r).toBeGreaterThanOrEqual(prev);
      prev = r;
    }
    expect(resist(0)).toBe(0);
    expect(resist(1)).toBeCloseTo(1);
  });

  it("is stiff at the pierce, then gives", () => {
    expect(resist(0.1)).toBeLessThan(0.1);
    expect(resist(0.6)).toBeGreaterThan(0.5);
  });

  it("clamps out-of-range fingers", () => {
    expect(resist(-1)).toBe(0);
    expect(resist(2)).toBeCloseTo(1);
  });
});

describe("tearing", () => {
  it("grab starts a tear from the side you touched", () => {
    expect(run([{ type: "grab", side: "right" }])).toEqual({
      phase: "tearing",
      side: "right",
      tear: 0,
    });
  });

  it("never heals while held: dragging back keeps progress", () => {
    const s = run([
      { type: "grab", side: "left" },
      { type: "drag", finger: 0.5 },
      { type: "drag", finger: 0.2 },
    ]);
    expect(s.phase).toBe("tearing");
    expect(s.phase === "tearing" && s.tear).toBeCloseTo(resist(0.5));
  });

  it("abandoning midway springs back to sealed", () => {
    expect(
      run([
        { type: "grab", side: "left" },
        { type: "drag", finger: 0.4 },
        { type: "release" },
      ]),
    ).toEqual({ phase: "sealed" });
  });

  it("releasing past the commit point finishes the tear", () => {
    const finger = 0.75;
    expect(resist(finger)).toBeGreaterThanOrEqual(TEAR_COMMIT);
    expect(
      run([
        { type: "grab", side: "left" },
        { type: "drag", finger },
        { type: "release" },
      ]),
    ).toEqual({ phase: "torn", side: "left" });
  });

  it("dragging all the way snaps it off without letting go", () => {
    expect(
      run([
        { type: "grab", side: "right" },
        { type: "drag", finger: 1 },
      ]),
    ).toEqual({ phase: "torn", side: "right" });
  });

  it("the button plays the same snap", () => {
    expect(run([{ type: "tearButton" }]).phase).toBe("torn");
  });

  it("a drag without a grab does nothing", () => {
    expect(run([{ type: "drag", finger: 1 }, { type: "release" }])).toEqual(
      INITIAL,
    );
  });
});

describe("reveal", () => {
  const torn = run([{ type: "tearButton" }]);

  it("cards emerge face down at the first card", () => {
    expect(reduce(torn, { type: "emerged" }, 5)).toEqual({
      phase: "revealing",
      step: 0,
      faceUp: false,
    });
  });

  it("advance flips, then moves on, then finishes", () => {
    let s = reduce(torn, { type: "emerged" }, 2);
    s = reduce(s, { type: "advance" }, 2);
    expect(s).toEqual({ phase: "revealing", step: 0, faceUp: true });
    s = reduce(s, { type: "advance" }, 2);
    expect(s).toEqual({ phase: "revealing", step: 1, faceUp: false });
    s = reduce(s, { type: "advance" }, 2);
    s = reduce(s, { type: "advance" }, 2);
    expect(s).toEqual({ phase: "done" });
  });

  it("reveal all jumps to the summary", () => {
    const s = reduce(
      reduce(torn, { type: "emerged" }, 5),
      { type: "revealAll" },
      5,
    );
    expect(s).toEqual({ phase: "done" });
  });

  it("an empty pack goes straight to the summary", () => {
    expect(reduce(torn, { type: "emerged" }, 0)).toEqual({ phase: "done" });
  });

  it("ignores tear events once the reveal has started", () => {
    const s = reduce(torn, { type: "emerged" }, 5);
    expect(reduce(s, { type: "grab", side: "left" }, 5)).toBe(s);
    expect(reduce(s, { type: "tearButton" }, 5)).toBe(s);
  });
});

describe("haptic ticks", () => {
  it("counts the ticks a tear crosses, none going backwards", () => {
    expect(ticksCrossed(0, 0.1)).toBe(0);
    expect(ticksCrossed(0.1, 0.13)).toBe(1);
    expect(ticksCrossed(0, 0.5)).toBe(4);
    expect(ticksCrossed(0.5, 0.2)).toBe(0);
  });
});

describe("chooseRenderer: 3D only where it runs well and is wanted", () => {
  it("uses WebGL when available", () => {
    expect(chooseRenderer({ webgl: true, reducedMotion: false })).toBe("webgl");
  });
  it("falls back without WebGL", () => {
    expect(chooseRenderer({ webgl: false, reducedMotion: false })).toBe("css");
  });
  it("falls back for reduced motion even with WebGL", () => {
    expect(chooseRenderer({ webgl: true, reducedMotion: true })).toBe("css");
  });
  it("falls back after a lost context", () => {
    expect(
      chooseRenderer({ webgl: true, reducedMotion: false, contextLost: true }),
    ).toBe("css");
  });
  it("falls back under Save-Data", () => {
    expect(
      chooseRenderer({ webgl: true, reducedMotion: false, saveData: true }),
    ).toBe("css");
  });
});
