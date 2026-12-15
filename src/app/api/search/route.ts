import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedStaff } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const mode = sp.get("mode");
  const staff = mode === "public" ? null : await getAuthenticatedStaff();
  const isPublic = mode === "public" || !staff;

  try {

    const q = (sp.get("q") || "").trim();
    const sectionId = sp.get("sectionId")?.trim() || undefined;
    const veteransOnly = sp.get("veteransOnly") === "1";
    const status = sp.get("status")?.trim() || undefined;
    const type = sp.get("type") === "plots" ? "plots" : "interments";
    const limit = Math.min(100, Math.max(1, Number(sp.get("limit") || 50)));
    const offset = Math.max(0, Number(sp.get("offset") || 0));

    if (type === "plots") {
      const where = {
        ...(sectionId && sectionId !== "ALL" ? { sectionId } : {}),
        ...(status && status !== "ALL" ? { status } : {}),
        ...(q
          ? {
              OR: [
                { plotNumber: { contains: q } },
                { rowLabel: { contains: q } },
                { lotNumber: { contains: q } },
                { section: { name: { contains: q } } },
              ],
            }
          : {}),
      };

      const [total, plots] = await Promise.all([
        prisma.plot.count({ where }),
        prisma.plot.findMany({
          where,
          orderBy: { plotNumber: "asc" },
          take: limit,
          skip: offset,
          include: {
            section: { select: { id: true, name: true, code: true, color: true } },
            _count: { select: { interments: true, deeds: true } },
          },
        }),
      ]);

      return Response.json({
        type: "plots",
        total,
        limit,
        offset,
        results: isPublic ? plots.map((p) => ({ ...p, notes: null })) : plots,
      });
    }

    const where = {
      ...(isPublic ? { isPublic: true } : {}),
      ...(veteransOnly ? { isVeteran: true } : {}),
      ...(sectionId && sectionId !== "ALL" ? { plot: { sectionId } } : {}),
      ...(q
        ? {
            OR: [
              { firstName: { contains: q } },
              { middleName: { contains: q } },
              { lastName: { contains: q } },
              { maidenName: { contains: q } },
              { veteranBranch: { contains: q } },
              { plot: { plotNumber: { contains: q } } },
            ],
          }
        : {}),
    };

    const [total, interments] = await Promise.all([
      prisma.interment.count({ where }),
      prisma.interment.findMany({
        where,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        take: limit,
        skip: offset,
        include: {
          plot: {
            select: {
              id: true,
              plotNumber: true,
              rowLabel: true,
              graveNumber: true,
              lat: true,
              lng: true,
              status: true,
              sectionId: true,
              section: {
                select: { id: true, name: true, code: true, color: true },
              },
            },
          },
        },
      }),
    ]);

    return Response.json({
      type: "interments",
      total,
      limit,
      offset,
      results: interments,
    });
  } catch (error) {
    console.error("GET /api/search error:", error);
    return Response.json({ error: "Search failed" }, { status: 500 });
  }
}
