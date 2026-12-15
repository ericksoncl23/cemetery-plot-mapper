import {
  getAuthenticatedStaff,
  revokeAllUserSessions,
  revokeCurrentSession,
} from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request) {
  const user = await getAuthenticatedStaff();
  let revokeAll = false;
  try {
    const body = await request.json();
    revokeAll = Boolean(body?.revokeAll);
  } catch {
    // empty body is fine
  }

  if (user && revokeAll) {
    await revokeAllUserSessions(user.id);
    await logAudit({
      actor: user,
      action: "AUTH",
      entityType: "STAFF_USER",
      entityId: user.id,
      summary: "Revoked all active sessions",
    });
  }

  await revokeCurrentSession();
  return Response.json({ ok: true });
}
