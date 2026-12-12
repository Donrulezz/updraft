import { describe, expect, it } from "vitest";
import { PadTracker, type PadLike } from "../src/gamepad";

/** A connected pad whose buttons have the given values (1 = down, 0 = up). */
function padWith(...values: number[]): PadLike {
  return { connected: true, buttons: values.map((value) => ({ value })) };
}

describe("PadTracker", () => {
  it("reports a press edge once, then nothing while held", () => {
    const t = new PadTracker();
    expect(t.poll([padWith(0, 0)])).toBeNull();
    expect(t.poll([padWith(1, 0)])).toBe("press");
    expect(t.held).toBe(true);
    expect(t.poll([padWith(1, 0)])).toBeNull();
  });

  it("reports a release edge once", () => {
    const t = new PadTracker();
    t.poll([padWith(1)]);
    expect(t.poll([padWith(0)])).toBe("release");
    expect(t.held).toBe(false);
    expect(t.poll([padWith(0)])).toBeNull();
  });

  it("stays held while any of two held buttons is still down", () => {
    const t = new PadTracker();
    expect(t.poll([padWith(1, 0)])).toBe("press");
    expect(t.poll([padWith(1, 1)])).toBeNull();
    expect(t.poll([padWith(0, 1)])).toBeNull();
    expect(t.held).toBe(true);
    expect(t.poll([padWith(0, 0)])).toBe("release");
  });

  it("treats buttons on two pads as one button", () => {
    const t = new PadTracker();
    expect(t.poll([padWith(1), padWith(0)])).toBe("press");
    expect(t.poll([padWith(0), padWith(1)])).toBeNull();
    expect(t.poll([padWith(0), padWith(0)])).toBe("release");
  });

  it("counts an analog trigger as pressed from 0.5", () => {
    const t = new PadTracker();
    expect(t.poll([padWith(0.3)])).toBeNull();
    expect(t.poll([padWith(0.49)])).toBeNull();
    expect(t.poll([padWith(0.5)])).toBe("press");
    expect(t.poll([padWith(0.8)])).toBeNull();
    expect(t.poll([padWith(0.2)])).toBe("release");
  });

  it("releases when the holding pad disconnects", () => {
    const t = new PadTracker();
    t.poll([padWith(1)]);
    expect(t.connected).toBe(true);
    // Browsers leave a null in the pad's slot after it disconnects.
    expect(t.poll([null])).toBe("release");
    expect(t.held).toBe(false);
    expect(t.connected).toBe(false);
  });

  it("releases when the holding pad reports connected = false", () => {
    const t = new PadTracker();
    t.poll([padWith(1)]);
    expect(t.poll([{ connected: false, buttons: [{ value: 1 }] }])).toBe("release");
  });

  it("stays held when one pad disconnects while another is still held", () => {
    const t = new PadTracker();
    t.poll([padWith(1), padWith(1)]);
    expect(t.poll([null, padWith(1)])).toBeNull();
    expect(t.held).toBe(true);
  });
});
