interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

interface DetectorClass {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}

const MAX_SIDE = 1000;
let detector: Promise<Detector | undefined> | undefined;

async function findDetector(): Promise<Detector | undefined> {
  const { BarcodeDetector } = globalThis as { BarcodeDetector?: DetectorClass };
  const formats = await BarcodeDetector?.getSupportedFormats().catch((): string[] => []);
  return BarcodeDetector && formats?.includes("qr_code")
    ? new BarcodeDetector({ formats: ["qr_code"] })
    : undefined;
}

/** The text of a QR code in the picture. */
export async function readQr(source: HTMLVideoElement | ImageBitmap): Promise<string | undefined> {
  detector ??= findDetector();
  const found = await (await detector)?.detect(source).catch(() => []);
  if (found?.[0]?.rawValue) return found[0].rawValue;
  if (found && source instanceof HTMLVideoElement) return undefined;

  const isVideo = source instanceof HTMLVideoElement;
  const width = isVideo ? source.videoWidth : source.width;
  const height = isVideo ? source.videoHeight : source.height;
  if (!width || !height) return undefined;
  const { default: jsQR } = await import("jsqr");
  const factor = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = Object.assign(document.createElement("canvas"), {
    width: Math.round(width * factor),
    height: Math.round(height * factor),
  });
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(data, canvas.width, canvas.height)?.data || undefined;
}

export async function readQrFile(file: Blob): Promise<string | undefined> {
  try {
    const picture = await createImageBitmap(file);
    try {
      return await readQr(picture);
    } finally {
      picture.close();
    }
  } catch {
    return undefined;
  }
}
