import fs from "node:fs/promises";
import path from "node:path";

export const PLOT_UPLOADS_DIR = path.join(process.cwd(), "uploads", "plots");

const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

export function isSafeUploadFilename(filename: string): boolean {
  return (
    Boolean(filename) &&
    SAFE_FILENAME_RE.test(filename) &&
    !filename.includes("..")
  );
}

export function mimeToExtension(mimeType: string): string | null {
  switch (mimeType.toLowerCase()) {
    case "image/jpeg":
    case "image/jpg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/avif":
      return "avif";
    default:
      return null;
  }
}

/**
 * Inspect file magic bytes to verify the uploaded payload is genuinely a supported raster image.
 * Prevents spoofed Content-Type uploads (e.g. HTML/SVG/JS renamed as .jpg).
 */
export function detectImageExtensionFromBytes(
  bytes: Buffer
): "jpg" | "png" | "webp" | "gif" | "avif" | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }

  // GIF: GIF87a or GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "gif";
  }

  // WebP: RIFF....WEBP
  if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }

  // AVIF: ....ftypavif or ....ftypavis
  if (bytes.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = bytes.subarray(8, 12).toString("ascii");
    if (brand === "avif" || brand === "avis" || brand === "mif1") {
      return "avif";
    }
  }

  return null;
}

export function extensionToMime(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".avif":
      return "image/avif";
    default:
      return "application/octet-stream";
  }
}

export async function ensurePlotUploadsDir(): Promise<void> {
  await fs.mkdir(PLOT_UPLOADS_DIR, { recursive: true });
}

export async function deleteLocalPlotPhoto(
  photoUrl: string | null | undefined
): Promise<void> {
  if (!photoUrl || !photoUrl.startsWith("/api/uploads/")) return;
  const filename = photoUrl.slice("/api/uploads/".length).split("?")[0];
  if (!isSafeUploadFilename(filename)) return;

  try {
    await fs.unlink(path.join(PLOT_UPLOADS_DIR, filename));
  } catch {
    // Ignore if already removed
  }
}
