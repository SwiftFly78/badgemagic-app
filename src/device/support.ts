export type System = "ios" | "android" | "windows" | "mac" | "linux" | "other";

export interface Support {
  bluetooth: boolean;
  usb: boolean;
  /** Can write a new firmware over USB. */
  flashing: boolean;
  system: System;
}

export function systemOf({
  userAgent,
  maxTouchPoints,
}: Pick<Navigator, "userAgent" | "maxTouchPoints">): System {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  // iPads pretend to be a Mac.
  if (/Macintosh/.test(userAgent)) return maxTouchPoints > 1 ? "ios" : "mac";
  if (/Android/.test(userAgent)) return "android";
  if (/Windows/.test(userAgent)) return "windows";
  return /Linux|X11|CrOS/.test(userAgent) ? "linux" : "other";
}

export function getSupport(): Support {
  return {
    bluetooth: "bluetooth" in navigator && !!navigator.bluetooth,
    usb: "hid" in navigator && !!navigator.hid,
    flashing: "usb" in navigator && !!navigator.usb,
    system: systemOf(navigator),
  };
}
