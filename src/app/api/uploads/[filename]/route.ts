import fs from "node:fs/promises";
import path from "node:path";
import {
  extensionToMime,
  isSafeUploadFilename,
  PLOT_UPLOADS_DIR,
} from "@/lib/uploads";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> }
) {
  const { filename } = await params;

  if (!isSafeUploadFilename(filename)) {
    return new Response("Invalid filename", { status: 400 });
  }

  try {
    const filePath = path.join(PLOT_UPLOADS_DIR, filename);
    const buffer = await fs.readFile(filePath);
    const contentType = extensionToMime(filename);

    return new Response(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
