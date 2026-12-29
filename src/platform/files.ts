/** Opens the file dialog. An empty list means that nothing was chosen. */
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement("input"), {
      type: "file",
      accept,
      multiple,
    });
    input.addEventListener("change", () => resolve([...(input.files ?? [])]));
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

export const IMAGE_TYPES = "image/*";
export const BADGE_TYPES = ".json,.badge,application/json";

export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Removes what is not allowed in file names. */
export function fileName(name: string, extension: string): string {
  const clean = name
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `${clean.slice(0, 60) || "badge"}.${extension}`;
}

export function canShareFiles(): boolean {
  const file = new File([""], "badge.json", { type: "application/json" });
  return !!navigator.canShare?.({ files: [file] });
}
