import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "prisma/config";

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(envPath);
  } catch {
    // Ignore if already loaded
  }
}

function resolveSqliteUrl(rawUrl?: string): string {
  const raw = (rawUrl || "file:./prisma/dev.db").trim();
  if (!raw.startsWith("file:")) {
    return raw;
  }
  const rest = raw.slice("file:".length);
  if (
    rest.startsWith("./") &&
    !rest.startsWith("./prisma/") &&
    !rest.slice(2).includes("/")
  ) {
    return `file:./prisma/${rest.slice(2)}`;
  }
  return raw;
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx scripts/seed.ts",
  },
  datasource: {
    url: resolveSqliteUrl(process.env.DATABASE_URL),
  },
});
