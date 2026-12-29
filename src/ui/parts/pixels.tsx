import type { CSSProperties } from "react";
import type { Bitmap } from "~/core/bitmap";
import { pictureUrl } from "~/platform/pictures";

interface Props {
  picture: Bitmap;
  /** Height of one pixel. */
  size?: string;
  className?: string;
}

/** A small picture in the color of the text. */
export function Pixels({ picture, size = "0.1875rem", className = "" }: Props) {
  return (
    <span
      className={`pixels ${className}`}
      aria-hidden="true"
      style={
        {
          "--picture": `url("${pictureUrl(picture)}")`,
          width: `calc(${picture.columns.length} * ${size})`,
          height: `calc(${picture.height} * ${size})`,
        } as CSSProperties
      }
    />
  );
}
