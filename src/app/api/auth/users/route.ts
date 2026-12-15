import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  createDbSession,
  getSessionCookieOptions,
  hashPassword,
  requireAdminApi,
  requireStaffApi,
  revokeAllUserSessions,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import {
  changePasswordSchema,
  createUserSchema,
  parseJsonBody,
} from "@/lib/validation";
import { logAudit } from "@/lib/audit";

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
      _count: { select: { sessions: true } },
    },
  });

  return Response.json({ users });
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(request, createUserSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const { email, name, password, role } = parsed.data;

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
        role,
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

    await logAudit({
      actor: auth.user,
      action: "CREATE",
      entityType: "STAFF_USER",
      entityId: created.id,
      summary: `Created staff account ${created.email} (${created.role})`,
      after: { email: created.email, name: created.name, role: created.role },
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
    const parsed = await parseJsonBody(request, changePasswordSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const { currentPassword, newPassword } = parsed.data;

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

    // Revoke all previous sessions & issue a fresh rotated session for this device
    const nextTokenVersion = await revokeAllUserSessions(auth.user.id);
    const newToken = await createDbSession(
      { ...auth.user, tokenVersion: nextTokenVersion },
      { userAgent: request.headers.get("user-agent") }
    );
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, newToken, getSessionCookieOptions());

    await logAudit({
      actor: auth.user,
      action: "UPDATE",
      entityType: "STAFF_USER",
      entityId: auth.user.id,
      summary: "Changed password and revoked other active sessions",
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

  const target = await prisma.staffUser.findUnique({
    where: { id: targetId },
    select: { id: true, email: true, role: true },
  });

  await prisma.staffUser.delete({ where: { id: targetId } });

  await logAudit({
    actor: auth.user,
    action: "DELETE",
    entityType: "STAFF_USER",
    entityId: targetId,
    summary: `Deleted staff account ${target?.email || targetId}`,
    before: target,
  });

  return Response.json({ deleted: true });
}
