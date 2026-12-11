import { describe, expect, it } from "vitest";
import { isRemoteConfirmed, resolveDbTarget } from "../../../scripts/_target";

describe("resolveDbTarget", () => {
  it("defaults to the local database", () => {
    expect(resolveDbTarget([])).toEqual({ target: "local", assumeYes: false });
    expect(resolveDbTarget(["--local"]).target).toBe("local");
  });

  it("only targets production with an explicit flag", () => {
    expect(resolveDbTarget(["--remote"]).target).toBe("remote");
    expect(resolveDbTarget(["--prod"]).target).toBe("remote");
    // Look-alikes do not count.
    expect(
      resolveDbTarget(["--remotely", "remote", "--production"]).target,
    ).toBe("local");
  });

  it("reads --yes, and refuses contradictory flags", () => {
    expect(resolveDbTarget(["--remote", "--yes"]).assumeYes).toBe(true);
    expect(() => resolveDbTarget(["--remote", "--local"])).toThrow(/not both/);
  });
});

describe("isRemoteConfirmed", () => {
  it("requires the exact database name", () => {
    expect(isRemoteConfirmed("tome-db")).toBe(true);
    expect(isRemoteConfirmed("  tome-db\n")).toBe(true);
    expect(isRemoteConfirmed("y")).toBe(false);
    expect(isRemoteConfirmed("yes")).toBe(false);
    expect(isRemoteConfirmed("TOME-DB")).toBe(false);
    expect(isRemoteConfirmed("")).toBe(false);
    expect(isRemoteConfirmed(null)).toBe(false);
  });
});
