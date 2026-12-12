// Gamepad support for booth cabinets whose arcade button is wired through a
// USB encoder that shows up as a gamepad. Any button on any connected pad acts
// as THE button. This module stays free of DOM globals: the caller passes in
// the pad list (from navigator.getGamepads()) on every poll.

/** The parts of a Gamepad button this module reads. */
export interface PadButtonLike {
  readonly value: number;
}

/** The parts of a Gamepad this module reads. */
export interface PadLike {
  readonly connected: boolean;
  readonly buttons: readonly PadButtonLike[];
}

export type PadList = readonly (PadLike | null | undefined)[];

export type PadEdge = "press" | "release" | null;

/**
 * A button counts as down at this value. Digital buttons only report 0 or 1,
 * so this threshold only matters for analog triggers. It is applied to the
 * value rather than to `pressed`, since browsers set `pressed` on triggers at
 * a lower, browser-specific threshold.
 */
export const TRIGGER_THRESHOLD = 0.5;

function anyButtonDown(pad: PadLike): boolean {
  return pad.buttons.some((b) => b.value >= TRIGGER_THRESHOLD);
}

/** Tracks the combined button state of all pads and reports edges between polls. */
export class PadTracker {
  /** Whether any button on any connected pad was down at the last poll. */
  held = false;
  /** Whether any pad was connected at the last poll. */
  connected = false;

  /**
   * Reads the current pads and returns "press" or "release" when the combined
   * state changed since the last poll, otherwise null. A pad that disappears
   * from the list or reports connected = false no longer holds the button.
   */
  poll(pads: PadList): PadEdge {
    let down = false;
    let connected = false;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      connected = true;
      if (!down && anyButtonDown(pad)) down = true;
    }
    this.connected = connected;
    if (down === this.held) return null;
    this.held = down;
    return down ? "press" : "release";
  }
}
