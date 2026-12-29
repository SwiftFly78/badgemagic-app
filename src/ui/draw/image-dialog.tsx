import type { Bitmap } from "~/core/bitmap";

interface Props {
  file: Blob;
  frames?: boolean;
  onDone: (frames: Bitmap[], duration: number) => void;
  onClose: () => void;
}

export function ImageDialog(_: Props) {
  return null;
}
