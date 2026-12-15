import { NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { buildBackupArchive, getBackupHealthStatus } from "@/lib/backup";
import { logAudit } from "@/lib/audit";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const format = request.nextUrl.searchParams.get("format");
    if (format === "status") {
      const status = await getBackupHealthStatus();
      return Response.json(status);
    }

    const { filename, buffer, summary } = await buildBackupArchive();

    await logAudit({
      actor: auth.user,
      action: "BACKUP",
      entityType: "SYSTEM",
      entityId: filename,
      summary: `Downloaded full backup archive (${summary.plotCount} plots, ${summary.mediaCount} photos)`,
      after: summary,
    });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/backup error:", error);
    return Response.json(
      { error: "Failed to build backup archive." },
      { status: 500 }
    );
  }
}
