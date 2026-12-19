import { describe, expect, it } from "vitest";
import { WEEKLY_ROTATION } from "@/lib/puzzle/schedule";
import { entryStage, introFor } from "@/lib/puzzle/intro";

describe("entryStage: where today's visit starts", () => {
  it("a fresh day opens on the intro card", () => {
    expect(entryStage(null, false)).toBe("intro");
    expect(entryStage({ moves: 0, status: "playing" }, false)).toBe("intro");
  });

  it("a game in progress resumes straight into the board", () => {
    expect(entryStage({ moves: 2, status: "playing" }, false)).toBe("resume");
  });

  it("a finished game opens on the result, won or lost", () => {
    expect(entryStage({ moves: 3, status: "won" }, false)).toBe("done");
    expect(entryStage({ moves: 4, status: "lost" }, false)).toBe("done");
  });

  it("a game finished on another device opens on the result", () => {
    expect(entryStage(null, true)).toBe("done");
    expect(entryStage({ moves: 0, status: "playing" }, true)).toBe("done");
  });

  it("local progress wins over a stale server record mid-game", () => {
    expect(entryStage({ moves: 1, status: "playing" }, true)).toBe("resume");
  });
});

describe("introFor: today's rules in one sentence", () => {
  const opts = { targetCents: 370, maxGuesses: 4, maxMisses: 6, letters: 7 };

  it("has copy for every mode in the rotation", () => {
    for (const mode of WEEKLY_ROTATION) {
      const c = introFor(mode, opts);
      expect(c.rule.length, mode).toBeGreaterThan(20);
      expect(c.example, mode).toBeTruthy();
      expect(c.turns, mode).toBeTruthy();
    }
  });

  it("shows the target where the mode has one", () => {
    expect(introFor("exact", opts).rule).toContain("★3.70");
    expect(introFor("closest", opts).rule).toContain("★3.70");
    expect(introFor("highest", opts).rule).not.toContain("★");
  });

  it("states the guesses allowed", () => {
    expect(introFor("highest", opts).turns).toMatch(/^4 guesses/);
    expect(introFor("author", opts).turns).toMatch(/^6 guesses/);
  });

  it("word modes show the letter count, never the word breaks", () => {
    const c = introFor("title", { ...opts, letters: 7 });
    expect(c.example).toBe("_______  7 letters");
  });
});
