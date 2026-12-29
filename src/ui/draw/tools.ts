import {
  Eraser,
  type LucideIcon,
  PaintBucket,
  Pencil,
  Shapes,
  SquareDashedMousePointer,
  Type,
} from "lucide-react";
import type { Tool } from "./canvas-view";

export const TOOLS: { tool: Tool; icon: LucideIcon; key: string }[] = [
  { tool: "pencil", icon: Pencil, key: "P" },
  { tool: "eraser", icon: Eraser, key: "E" },
  { tool: "shape", icon: Shapes, key: "S" },
  { tool: "fill", icon: PaintBucket, key: "F" },
  { tool: "select", icon: SquareDashedMousePointer, key: "A" },
  { tool: "text", icon: Type, key: "T" },
];
