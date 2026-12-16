import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";

function resolveDatabaseUrl(): string {
  if (!process.env.DATABASE_URL) {
    const envPath = path.resolve(process.cwd(), ".env");
    if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
      try {
        process.loadEnvFile(envPath);
      } catch {
        // Ignore if already loaded
      }
    }
  }

  const raw = (process.env.DATABASE_URL || "file:./prisma/dev.db").trim();
  if (!raw.startsWith("file:")) {
    return raw;
  }
  const rest = raw.slice("file:".length);
  // Keep backward compatibility with Prisma 6 `file:./dev.db` / `file:./prod.db` paths stored under `./prisma/`
  if (
    rest.startsWith("./") &&
    !rest.startsWith("./prisma/") &&
    !rest.slice(2).includes("/")
  ) {
    return `file:./prisma/${rest.slice(2)}`;
  }
  return raw;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const authToken =
    process.env.TURSO_AUTH_TOKEN?.trim() ||
    process.env.DATABASE_AUTH_TOKEN?.trim() ||
    undefined;
  const adapter = new PrismaLibSql(
    {
      url: resolveDatabaseUrl(),
      ...(authToken ? { authToken } : {}),
    },
    { timestampFormat: "unixepoch-ms" }
  );
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
