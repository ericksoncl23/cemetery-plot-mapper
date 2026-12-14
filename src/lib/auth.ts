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

export function createSessionToken(user: SessionStaffUser): string {
  const payload: SignedPayload = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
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
    return parsed;
  } catch {
    return null;
  }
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

  const dbUser = await prisma.staffUser.findUnique({
    where: { id: verified.id },
    select: { id: true, email: true, name: true, role: true },
  });

  return dbUser || null;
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
