import { describe, expect, it } from "vitest";
import { COLS, isEmpty, ROWS, sameBitmap, widthOf } from "../bitmap";
import { encodeMessages, OPEN, ORIGINAL, sizeOf } from "../encode";
import { message } from "../testing";
import { animationPresets, presetOf } from ".";

describe("animations", () => {
  it("are pages that change", () => {
    expect(animationPresets()).toHaveLength(25);
    for (const { id, frames } of animationPresets()) {
      expect(frames.length, id).toBeGreaterThan(2);
      for (const frame of frames) expect([widthOf(frame), frame.height], id).toEqual([COLS, ROWS]);
      expect(
        frames.some((frame) => !isEmpty(frame)),
        id,
      ).toBe(true);
      const still = frames.filter((frame, i) => i && sameBitmap(frame, frames[i - 1]!));
      expect(still.length, id).toBeLessThan(frames.length / 2);
    }
  });

  it("are recognized after they were stored", () => {
    const [first, second] = animationPresets();
    expect(presetOf(structuredClone(second!.frames))).toBe(second);
    expect(presetOf(first!.frames.slice(1))).toBeNull();
  });

  it("leave room for other messages", () => {
    for (const { id, frames } of animationPresets())
      for (const profile of [OPEN, ORIGINAL]) {
        const content = { kind: "frames" as const, frames };
        const size = sizeOf(encodeMessages([message(content, { mode: "animation" })], profile));
        expect(size, id).toBeLessThan(3200);
      }
  });

  it("look the same every time", () => {
    const [first] = animationPresets();
    expect(animationPresets()[0]).toBe(first);
  });
});
