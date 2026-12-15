import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const limit = Math.min(200, Math.max(1, Number(sp.get("limit") || 60)));
    const entityType = sp.get("entityType")?.trim() || undefined;
    const action = sp.get("action")?.trim() || undefined;

    const logs = await prisma.auditLog.findMany({
      where: {
        ...(entityType && entityType !== "ALL" ? { entityType } : {}),
        ...(action && action !== "ALL" ? { action } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return Response.json({ logs });
  } catch (error) {
    console.error("GET /api/audit error:", error);
    return Response.json(
      { error: "Failed to load audit log" },
      { status: 500 }
    );
  }
}
