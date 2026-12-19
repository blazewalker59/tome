// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cachedRenderer,
  demoteRenderer,
  pickRenderer,
  resetRendererCache,
} from "@/components/packs/renderer";
import * as opening from "@/lib/packs/opening";

function motion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: reduce && q.includes("reduce"),
    media: q,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    onchange: null,
    dispatchEvent: vi.fn(),
  }));
}

describe("one renderer decision per session, shared by landing and opening", () => {
  beforeEach(() => {
    resetRendererCache();
    sessionStorage.clear();
    motion(false);
  });
  afterEach(() => vi.restoreAllMocks());

  it("is unknown until asked, then cached", () => {
    vi.spyOn(opening, "probeWebGL").mockReturnValue(true);
    expect(cachedRenderer()).toBeNull();
    expect(pickRenderer()).toBe("webgl");
    expect(cachedRenderer()).toBe("webgl");
  });

  it("uses CSS without a hardware context", () => {
    vi.spyOn(opening, "probeWebGL").mockReturnValue(false);
    expect(pickRenderer()).toBe("css");
  });

  it("uses CSS under reduced motion", () => {
    vi.spyOn(opening, "probeWebGL").mockReturnValue(true);
    motion(true);
    expect(pickRenderer()).toBe("css");
  });

  it("a lost context demotes to CSS for the rest of the session", () => {
    vi.spyOn(opening, "probeWebGL").mockReturnValue(true);
    expect(pickRenderer()).toBe("webgl");
    demoteRenderer("lost");
    expect(cachedRenderer()).toBe("css");
    resetRendererCache();
    expect(pickRenderer()).toBe("css");
  });
});
