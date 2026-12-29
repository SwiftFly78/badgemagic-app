import { describe, expect, it } from "vitest";
import { brushPoints, cellAt, clampView, firstView, reveal, straighten, zoomAt } from "./view";

const phone = { width: 390, height: 420 };
const desktop = { width: 1200, height: 500 };

describe("view", () => {
  it("shows a whole page on large screens and big LEDs on phones", () => {
    const large = firstView(desktop, 44, false);
    expect(large.pitch * 44).toBeLessThan(1200);
    expect(large.pitch * 44).toBeGreaterThan(1000);
    expect(firstView(phone, 44, true)).toMatchObject({ pitch: 22, x: -1.5 });
  });

  it("centers small pictures and stops at the edges", () => {
    const small = clampView({ pitch: 20, x: 99, y: 99 }, desktop, 10);
    expect(small.x).toBeCloseTo(-25);
    expect(clampView({ pitch: 20, x: 999, y: 0 }, phone, 100).x).toBeCloseTo(101.5 - 19.5);
    expect(clampView({ pitch: 20, x: -50, y: 0 }, phone, 100).x).toBe(-1.5);
  });

  it("zooms around the pointer", () => {
    const view = clampView({ pitch: 20, x: 30, y: 0 }, phone, 100);
    const at = { x: 200, y: 200 };
    const zoomed = zoomAt(view, 1.5, at, phone, 100);
    expect(zoomed.pitch).toBe(30);
    expect(cellAt(zoomed, at).x).toBe(cellAt(view, at).x);
    expect(zoomAt(view, 1000, at, phone, 100).pitch).toBe(64);
  });

  it("brings a box into view", () => {
    const view = clampView({ pitch: 20, x: 0, y: 0 }, phone, 100);
    const box = { x: 50, y: 0, width: 5, height: 5 };
    const moved = reveal(view, box, phone, 100);
    expect(moved.x).toBeGreaterThan(30);
    expect(moved.x).toBeLessThan(50);
    expect(reveal(moved, box, phone, 100)).toBe(moved);
  });
});

describe("tools", () => {
  it("draws straight lines and equal sides", () => {
    expect(straighten({ x: 0, y: 0 }, { x: 9, y: 2 }, true)).toEqual({ x: 9, y: 0 });
    expect(straighten({ x: 0, y: 0 }, { x: 1, y: -9 }, true)).toEqual({ x: 0, y: -9 });
    expect(straighten({ x: 0, y: 0 }, { x: -8, y: 7 }, true)).toEqual({ x: -8, y: 8 });
    expect(straighten({ x: 5, y: 5 }, { x: 1, y: 6 }, false)).toEqual({ x: 1, y: 9 });
  });

  it("has brushes of different size", () => {
    expect(brushPoints({ x: 3, y: 3 }, 1)).toEqual([{ x: 3, y: 3 }]);
    expect(brushPoints({ x: 3, y: 3 }, 2)).toHaveLength(4);
    expect(brushPoints({ x: 3, y: 3 }, 3)[0]).toEqual({ x: 2, y: 2 });
  });
});
