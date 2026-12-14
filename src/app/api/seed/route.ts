import { NextRequest } from "next/server";
import { clearAllPlotsOnly, seedDatabase } from "@/lib/seed-data";
import { requireAdminApi } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const action = request.nextUrl.searchParams.get("action");
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    if (action === "clear") {
      const cleared = await clearAllPlotsOnly();
      return Response.json(cleared);
    }

    const result = await seedDatabase(true);
    return Response.json(result);
  } catch (error) {
    console.error("POST /api/seed error:", error);
    return Response.json(
      { error: "Failed to update sample cemetery workspace" },
      { status: 500 }
    );
  }
}
