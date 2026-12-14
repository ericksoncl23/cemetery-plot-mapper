import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/auth";
import {
  deleteLocalPlotPhoto,
  detectImageExtensionFromBytes,
  ensurePlotUploadsDir,
  mimeToExtension,
  PLOT_UPLOADS_DIR,
} from "@/lib/uploads";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await params;
    const plot = await prisma.plot.findUnique({ where: { id } });
    if (!plot) {
      return Response.json({ error: "Plot not found." }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return Response.json(
        { error: "Please choose an image file to upload." },
        { status: 400 }
      );
    }

    const ext = mimeToExtension(file.type);
    if (!ext) {
      return Response.json(
        {
          error:
            "Unsupported image format. Please upload a JPG, PNG, WebP, GIF, or AVIF photo.",
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return Response.json(
        { error: "Image exceeds the 15 MB limit." },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const verifiedExt = detectImageExtensionFromBytes(bytes);
    if (!verifiedExt) {
      return Response.json(
        {
          error:
            "File contents do not match a valid JPG, PNG, WebP, GIF, or AVIF image.",
        },
        { status: 400 }
      );
    }

    await ensurePlotUploadsDir();

    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
    const filename = `plot-${safeId}-${Date.now()}.${verifiedExt}`;
    const fullPath = path.join(PLOT_UPLOADS_DIR, filename);

    await fs.writeFile(fullPath, bytes);

    if (plot.headstonePhotoUrl) {
      await deleteLocalPlotPhoto(plot.headstonePhotoUrl);
    }

    const headstonePhotoUrl = `/api/uploads/${filename}`;
    const updated = await prisma.plot.update({
      where: { id },
      data: { headstonePhotoUrl },
    });

    return Response.json({
      headstonePhotoUrl: updated.headstonePhotoUrl,
    });
  } catch (error) {
    console.error("POST /api/plots/[id]/photo error:", error);
    return Response.json(
      { error: "Failed to upload plot photo." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await params;
    const plot = await prisma.plot.findUnique({ where: { id } });
    if (!plot) {
      return Response.json({ error: "Plot not found." }, { status: 404 });
    }

    if (plot.headstonePhotoUrl) {
      await deleteLocalPlotPhoto(plot.headstonePhotoUrl);
    }

    await prisma.plot.update({
      where: { id },
      data: { headstonePhotoUrl: null },
    });

    return Response.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/plots/[id]/photo error:", error);
    return Response.json(
      { error: "Failed to remove plot photo." },
      { status: 500 }
    );
  }
}
