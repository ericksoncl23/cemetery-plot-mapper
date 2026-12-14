import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  hashPassword,
  requireAdminApi,
  requireStaffApi,
  verifyPassword,
} from "@/lib/auth";

export async function GET() {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  const users = await prisma.staffUser.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
    },
  });

  return Response.json({ users });
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const name = String(body.name || "").trim();
    const password = String(body.password || "");
    const role = String(body.role || "TRUSTEE").toUpperCase();

    if (!email || !name || password.length < 8) {
      return Response.json(
        {
          error:
            "Name, email, and a password of at least 8 characters are required.",
        },
        { status: 400 }
      );
    }

    const exists = await prisma.staffUser.findUnique({ where: { email } });
    if (exists) {
      return Response.json(
        { error: "A staff account with that email already exists." },
        { status: 409 }
      );
    }

    const created = await prisma.staffUser.create({
      data: {
        email,
        name,
        role: ["ADMIN", "SEXTON", "TRUSTEE"].includes(role) ? role : "TRUSTEE",
        passwordHash: hashPassword(password),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });

    return Response.json({ user: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/auth/users error:", error);
    return Response.json(
      { error: "Failed to create staff account." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");

    if (!currentPassword || newPassword.length < 8) {
      return Response.json(
        {
          error:
            "Current password and a new password (min 8 characters) are required.",
        },
        { status: 400 }
      );
    }

    const dbUser = await prisma.staffUser.findUnique({
      where: { id: auth.user.id },
    });

    if (!dbUser || !verifyPassword(currentPassword, dbUser.passwordHash)) {
      return Response.json(
        { error: "Current password is incorrect." },
        { status: 400 }
      );
    }

    await prisma.staffUser.update({
      where: { id: auth.user.id },
      data: {
        passwordHash: hashPassword(newPassword),
      },
    });

    return Response.json({ updated: true });
  } catch (error) {
    console.error("PATCH /api/auth/users error:", error);
    return Response.json(
      { error: "Failed to update password." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const targetId = request.nextUrl.searchParams.get("id");
  if (!targetId) {
    return Response.json({ error: "User id is required." }, { status: 400 });
  }

  if (targetId === auth.user.id) {
    return Response.json(
      { error: "You cannot delete the account you are currently signed in with." },
      { status: 400 }
    );
  }

  const total = await prisma.staffUser.count();
  if (total <= 1) {
    return Response.json(
      { error: "At least one staff account must remain." },
      { status: 400 }
    );
  }

  await prisma.staffUser.delete({ where: { id: targetId } });
  return Response.json({ deleted: true });
}
