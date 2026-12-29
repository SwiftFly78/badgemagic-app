import { type Bitmap, fromHex } from "../bitmap";
import type { Speed } from "../message";
import drawn from "./drawn";
import recorded from "./recorded";

export interface Preset {
  id: string;
  speed: Speed;
  frames: Bitmap[];
}

const SLOWER: Record<string, Speed> = { smiley: 6, ghost: 7, invader: 7, skull: 7 };

let presets: Preset[] | undefined;

export function animationPresets(): readonly Preset[] {
  presets ??= [
    ...Object.entries(drawn).map(([id, draw]) => ({ id, frames: draw() })),
    ...Object.entries(recorded).map(([id, data]) => ({
      id,
      frames: data.split(" ").map((hex) => fromHex(hex)),
    })),
  ].map((preset) => ({ ...preset, speed: SLOWER[preset.id] ?? 8 }));
  return presets;
}
