import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  createDbSession,
  ensureDefaultAdmin,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { loginSchema, parseJsonBody } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS_PER_IP_EMAIL = 10;
const MAX_ATTEMPTS_PER_IP = 25;

interface RateEntry {
  count: number;
  resetAt: number;
}

const failedAttempts = new Map<string, RateEntry>();

function pruneExpired(now: number) {
  if (failedAttempts.size < 200) return;
  for (const [key, entry] of failedAttempts) {
    if (entry.resetAt <= now) {
      failedAttempts.delete(key);
    }
  }
}

function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(
  ip: string,
  email: string,
  now: number
): { limited: boolean; retryAfterSec: number } {
  pruneExpired(now);

  const ipEntry = failedAttempts.get(`ip:${ip}`);
  if (ipEntry && ipEntry.resetAt > now && ipEntry.count >= MAX_ATTEMPTS_PER_IP) {
    return {
      limited: true,
      retryAfterSec: Math.max(1, Math.ceil((ipEntry.resetAt - now) / 1000)),
    };
  }

  const pairEntry = failedAttempts.get(`pair:${ip}:${email}`);
  if (
    pairEntry &&
    pairEntry.resetAt > now &&
    pairEntry.count >= MAX_ATTEMPTS_PER_IP_EMAIL
  ) {
    return {
      limited: true,
      retryAfterSec: Math.max(1, Math.ceil((pairEntry.resetAt - now) / 1000)),
    };
  }

  return { limited: false, retryAfterSec: 0 };
}

function recordFailure(ip: string, email: string, now: number) {
  for (const key of [`ip:${ip}`, `pair:${ip}:${email}`]) {
    const existing = failedAttempts.get(key);
    if (!existing || existing.resetAt <= now) {
      failedAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    } else {
      existing.count += 1;
    }
  }
}

function clearFailures(ip: string, email: string) {
  failedAttempts.delete(`pair:${ip}:${email}`);
}

export async function POST(request: Request) {
  try {
    await ensureDefaultAdmin();

    const parsed = await parseJsonBody(request, loginSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const { email, password } = parsed.data;

    const now = Date.now();
    const ip = getClientIp(request);
    const limit = checkRateLimit(ip, email, now);
    if (limit.limited) {
      return Response.json(
        {
          error: `Too many failed sign-in attempts. Please try again in ${Math.ceil(limit.retryAfterSec / 60)} minute(s).`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSec) },
        }
      );
    }

    const staff = await prisma.staffUser.findUnique({
      where: { email },
    });

    if (!staff || !verifyPassword(password, staff.passwordHash)) {
      recordFailure(ip, email, now);
      return Response.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    clearFailures(ip, email);

    const sessionUser = {
      id: staff.id,
      email: staff.email,
      name: staff.name,
      role: staff.role,
    };

    const token = await createDbSession(
      { ...sessionUser, tokenVersion: staff.tokenVersion },
      {
        ipAddress: ip,
        userAgent: request.headers.get("user-agent"),
      }
    );
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());

    await logAudit({
      actor: sessionUser,
      action: "AUTH",
      entityType: "STAFF_USER",
      entityId: staff.id,
      summary: `Staff sign-in from ${ip}`,
    });

    return Response.json({ user: sessionUser });
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return Response.json(
      { error: "Authentication failed." },
      { status: 500 }
    );
  }
}
