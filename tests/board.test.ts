import { describe, expect, it } from "vitest";
import { decodeToggles, encodeToggles } from "../src/board";

describe("toggle encoding", () => {
  it("round-trips", () => {
    const t = [0, 5, 6, 300, 301, 7199];
    expect(decodeToggles(encodeToggles(t))).toEqual(t);
    expect(decodeToggles(encodeToggles([]))).toEqual([]);
  });
});
