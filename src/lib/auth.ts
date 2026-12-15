import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./prisma";

export const SESSION_COOKIE_NAME = "plotmapper_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionStaffUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

interface SignedPayload extends SessionStaffUser {
  sid: string;
  tv: number;
  exp: number;
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret && secret.length >= 32) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "AUTH_SECRET must be set to a random string of at least 32 characters in production."
    );
  }
  return secret || `dev-only-plotmapper-secret-${process.env.DATABASE_URL || "local"}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function createSessionToken(
  user: SessionStaffUser,
  options?: { sid?: string; tokenVersion?: number; ttlSeconds?: number }
): string {
  const sid = options?.sid || crypto.randomBytes(16).toString("hex");
  const tv = options?.tokenVersion ?? 1;
  const ttl = options?.ttlSeconds ?? SESSION_TTL_SECONDS;
  const payload: SignedPayload = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    sid,
    tv,
    exp: Math.floor(Date.now() / 1000) + ttl,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): SignedPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(payloadB64)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as SignedPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (!parsed.sid || typeof parsed.tv !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function createDbSession(
  user: SessionStaffUser & { tokenVersion?: number },
  meta?: { ipAddress?: string | null; userAgent?: string | null }
): Promise<string> {
  const sid = crypto.randomBytes(16).toString("hex");
  const tokenVersion = user.tokenVersion ?? 1;
  const token = createSessionToken(
    { id: user.id, email: user.email, name: user.name, role: user.role },
    { sid, tokenVersion }
  );
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

  await prisma.session.create({
    data: {
      id: sid,
      userId: user.id,
      tokenHash,
      expiresAt,
      ipAddress: meta?.ipAddress?.slice(0, 120) || null,
      userAgent: meta?.userAgent?.slice(0, 250) || null,
    },
  });

  // Best-effort cleanup of expired sessions
  prisma.session
    .deleteMany({ where: { expiresAt: { lt: new Date() } } })
    .catch(() => {});

  return token;
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (raw) {
    const tokenHash = hashSessionToken(raw);
    await prisma.session
      .deleteMany({ where: { tokenHash } })
      .catch(() => {});
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  const updated = await prisma.staffUser.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });
  await prisma.session.deleteMany({ where: { userId } });
  return updated.tokenVersion;
}

/**
 * Ensures at least one initial admin account exists on first boot.
 */
export async function ensureDefaultAdmin(): Promise<void> {
  const count = await prisma.staffUser.count();
  if (count > 0) return;

  const initialEmail = (
    process.env.ADMIN_EMAIL || "admin@example.com"
  )
    .trim()
    .toLowerCase();
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  if (!envPassword && process.env.NODE_ENV === "production") {
    throw new Error(
      "ADMIN_PASSWORD must be configured in .env to initialize the first admin account in production."
    );
  }
  const initialPassword = envPassword || "ChangeThisPassword123!";

  await prisma.staffUser.create({
    data: {
      email: initialEmail,
      name: "Cemetery Administrator",
      role: "ADMIN",
      passwordHash: hashPassword(initialPassword),
    },
  });
}

export async function getAuthenticatedStaff(): Promise<SessionStaffUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;

  const verified = verifySessionToken(raw);
  if (!verified) return null;

  const tokenHash = hashSessionToken(raw);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          tokenVersion: true,
        },
      },
    },
  });

  if (!session || session.expiresAt < new Date()) {
    return null;
  }

  if (
    session.user.id !== verified.id ||
    session.user.tokenVersion !== verified.tv
  ) {
    return null;
  }

  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
  };
}

export function canWriteStaffRole(role: string): boolean {
  return ["ADMIN", "SEXTON", "TRUSTEE"].includes(role.toUpperCase());
}

export async function requireStaffApi(): Promise<
  | { user: SessionStaffUser; errorResponse?: undefined }
  | { user?: undefined; errorResponse: Response }
> {
  const user = await getAuthenticatedStaff();
  if (!user) {
    return {
      errorResponse: Response.json(
        { error: "Unauthorized — Staff login required." },
        { status: 401 }
      ),
    };
  }
  return { user };
}

export async function requireWriteStaffApi(): Promise<
  | { user: SessionStaffUser; errorResponse?: undefined }
  | { user?: undefined; errorResponse: Response }
> {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth;
  if (!canWriteStaffRole(auth.user.role)) {
    return {
      errorResponse: Response.json(
        { error: "Forbidden — Read-only Viewer role cannot modify records." },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export async function requireAdminApi(): Promise<
  | { user: SessionStaffUser; errorResponse?: undefined }
  | { user?: undefined; errorResponse: Response }
> {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth;
  if (auth.user.role !== "ADMIN") {
    return {
      errorResponse: Response.json(
        { error: "Forbidden — Administrator role required." },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}
